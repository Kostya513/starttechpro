# StartTechPro — SQL, RLS, financial and lifecycle audit

**Дата:** 18 декабря 2026 г.  
**Репозиторий:** `Kostya513/starttechpro`  
**Ветка:** `connector/architecture-foundation`  
**Проверенный HEAD:** `cd0fa4dae222f1c090bad3cd0a5839343354c641`  
**Объём:** migrations 001–016, selected API routes, registration/consent flow, SQL lifecycle tests and provisioning tests.  
**Статус:** audit evidence and remediation proposals only. No SQL, application code, secrets, external services or database records were changed.

---

## 1. Executive assessment

The repository contains a meaningful relational and transactional foundation, especially around wallet operations, payment intents, YooKassa reconciliation, refunds and refund-debt handling. It is not merely a set of UI mocks: the financial migrations include row locks, idempotency checks, atomic ledger writes, refund reservation and concurrency tests.

However, the audit identified security and lifecycle issues that must be resolved before the system can be considered production-ready:

- **SEC-01 (P0):** `log_audit_event` is a `SECURITY DEFINER` function in the public schema with caller-controlled actor/action/resource fields. The migration does not revoke default function execution privileges or pin `search_path`. If public RPC exposure/default grants are active, a caller may be able to forge audit records.
- **SEC-02 (P1):** `track_event` has a similar trust-boundary problem: it is `SECURITY DEFINER`, accepts caller-supplied user/project identity and metadata, and has no explicit privilege restriction in the migration.
- **SEC-03 (P1):** `get_next_version_number` is `SECURITY DEFINER` without a pinned `search_path` or explicit execution grants/revokes. It also uses `MAX(version_number)+1`, which is not concurrency-safe by itself.
- **CONSENT-01 (P0/P1 pending legal review):** registration sends consent flags and version through client-controlled Supabase Auth user metadata. A browser checkbox is not a server-side authorization boundary. The database trigger records a timestamp based on those supplied flags; this is not sufficient evidence by itself that a specific document version was affirmatively accepted.
- **DATA-01 (P0 design risk):** several financial and business records cascade-delete when an `auth.users` row is deleted. This conflicts with the need to preserve financial ledger, payment, audit and project history unless a reviewed retention/anonymization policy explicitly governs deletion.
- **PROV-01 (P0):** mock provisioning can invoke the real wallet debit path. The existing unit tests do not exercise this side effect.
- **TEST-01 (P1):** SQL lifecycle/concurrency tests exist for finance, but the discovered repository test set does not contain dedicated role-based regression tests proving anon/authenticated callers cannot invoke sensitive definer functions or cross tenant boundaries.

These are repository-level findings. Actual exploitability and deployed behavior still depend on database grants, exposed schemas, default privileges and the live Supabase configuration, which were not accessed in this audit.

## 2. Evidence and scope

### SQL migrations reviewed

All 16 migrations currently present under `supabase/migrations` were inspected:

1. `001_financial_architecture.sql`
2. `002_legal_compliance.sql`
3. `003_payments_subscriptions.sql`
4. `004_project_versions.sql`
5. `005_analytics.sql`
6. `006_admin_tables.sql`
7. `007_support_tickets.sql`
8. `008_security_payment_hardening.sql`
9. `009_partner_referral_attribution.sql`
10. `010_welcome_notification_idempotency.sql`
11. `011_contact_intake_rate_limit.sql`
12. `012_payment_intent_idempotency.sql`
13. `013_yookassa_refund_lifecycle.sql`
14. `014_yookassa_refund_receipt_status.sql`
15. `015_refund_debt_ledger_type.sql`
16. `016_refund_operation_receipt_semantics.sql`

### Additional code and test evidence

Inspected:
- `apps/portal/src/app/register/page.tsx`
- `apps/portal/src/app/api/projects/create/route.ts`
- `apps/portal/src/app/api/orchestrator/provision/route.ts`
- `apps/portal/src/app/api/wallet/topup/route.ts`
- `apps/portal/src/app/api/yookassa/create-payment/route.ts`
- `apps/portal/src/app/api/yookassa/refund/route.ts`
- `apps/portal/src/app/api/yookassa/webhook/route.ts`
- wallet balance/transaction and project list/detail routes
- `packages/orchestrator/src/provisioner.ts`
- `packages/orchestrator/src/__tests__/provisioner.test.ts`
- `supabase/tests/payment_refund_lifecycle.sql`
- `supabase/tests/payment_concurrency.sh`

The audit did not connect to a live database, inspect production grants, execute a provider sandbox transaction, or run a destructive scenario.

## 3. Findings

### SEC-01 — Audit log RPC can undermine audit integrity

**Severity:** P0  
**Evidence:** `supabase/migrations/006_admin_tables.sql`, `log_audit_event` definition near lines 114–131.

The function:
- is declared `SECURITY DEFINER`;
- inserts into `audit_logs`, a table otherwise protected by service-role-only RLS policy;
- accepts `p_user_id`, `p_action`, `p_resource_type`, `p_resource_id`, `p_details`, `p_ip_address` and `p_user_agent` directly from its caller;
- does not derive the actor from a trusted server context;
- has no explicit `REVOKE EXECUTE FROM PUBLIC, anon, authenticated` or narrowly scoped grant in the migration;
- has no pinned `search_path`.

PostgreSQL grants EXECUTE on newly created functions to PUBLIC by default unless default privileges are changed. Because this function is in the public schema, it may also be callable through PostgREST RPC if that schema is exposed and grants permit it.

**Impact if exposed:** forged audit records can be inserted with another user's ID or with fabricated action/resource details. This can compromise incident investigation and compliance evidence.

**Required remediation:**
1. Inspect live effective privileges and exposed schemas.
2. Revoke execution from PUBLIC, anon and authenticated.
3. Grant only to the trusted server role if the function is still needed.
4. Pin an empty/safe search path and fully qualify object references.
5. Do not accept actor identity or IP address as authoritative client values; derive them in a trusted server layer.
6. Add tests proving direct anon/authenticated RPC rejection and trusted server write success.
7. Consider a dedicated audit writer boundary and append-only permissions.

Do not change the historical migration in place; create a forward-only hardening migration after live grants and dependencies are inventoried.

### SEC-02 — Analytics RPC accepts untrusted actor attribution

**Severity:** P1  
**Evidence:** `supabase/migrations/005_analytics.sql`, `track_event` near lines 111–134.

The `SECURITY DEFINER` function accepts `p_project_id` and `p_user_id` and inserts them into analytics without checking that:
- `p_user_id = auth.uid()`, where a user-context call is intended;
- the caller owns `p_project_id`;
- the event type/name/metadata is within a defined contract;
- IP/user-agent/session values were supplied by a trusted server.

The migration also does not explicitly restrict function execution privileges.

**Impact if exposed:** cross-user analytics attribution, project event injection and polluted product/business metrics. This is primarily integrity and governance risk, not direct financial mutation.

**Required remediation:** replace the generic definer RPC with either a server-only writer or an authenticated function that derives actor identity and checks project ownership. Validate event schema and metadata size. Add role/tenant isolation tests.

### SEC-03 — Version helper has an unsafe definer boundary and concurrency limitation

**Severity:** P1  
**Evidence:** `supabase/migrations/004_project_versions.sql`, `get_next_version_number` near lines 89–99.

The function is `SECURITY DEFINER`, queries `project_versions` without schema qualification, does not pin `search_path`, and has no explicit execution privilege restriction in the migration. It computes `MAX(version_number)+1`.

The table's unique constraint on `(project_id, version_number)` prevents duplicate persisted version numbers, but the helper alone cannot guarantee a unique next number under concurrent calls.

**Required remediation:** remove definer privileges if not required; otherwise pin search path, qualify all references, restrict execution and use a transactionally serialized allocation strategy (for example, lock the owning project row or use a dedicated counter). Test concurrent version creation.

### CONSENT-01 — Consent evidence is based on client-controlled Auth metadata

**Severity:** P0/P1 pending legal and product review  
**Evidence:**
- `apps/portal/src/app/register/page.tsx`, signup payload near lines 46–60;
- `supabase/migrations/008_security_payment_hardening.sql`, `handle_new_user_profile`;
- `supabase/migrations/002_legal_compliance.sql`, consent fields.

The registration UI requires the offer and privacy checkboxes and makes newsletter consent optional. It sends booleans and a document version in `supabase.auth.signUp({ options: { data: ... } })`. The database trigger then stores timestamps when those metadata booleans equal `true`.

The metadata originates from the client. A caller can bypass the UI and call the Auth endpoint directly with forged user metadata. The trigger's server-generated timestamp proves when the row was written, not that the user actually reviewed and accepted the specified document version.

**Required remediation:**
1. Treat Auth user metadata as untrusted input.
2. Define an authoritative consent submission flow that validates exact published document versions server-side.
3. Record separate acceptance events with timestamp, document/version/hash, purpose, actor/principal, capture channel and evidence metadata appropriate to the legal model.
4. Keep newsletter consent independent and optional; record withdrawal/revocation.
5. Ensure registration is rejected if required consent evidence is absent, without accepting arbitrary version strings.
6. Obtain qualified legal review of the evidence model and applicable jurisdiction before production reliance.

This finding does not establish that the current legal text is invalid; it establishes that the code-level evidence chain is insufficiently trusted.

### DATA-01 — Auth user deletion can cascade-delete financial and business history

**Severity:** P0 design risk  
**Evidence:**
- `001_financial_architecture.sql`: `user_wallets`, `wallet_transactions`, `projects`, partner/investment/license and subscription history references use `ON DELETE CASCADE`;
- `003_payments_subscriptions.sql`: `payments` and `subscriptions` reference `auth.users` with `ON DELETE CASCADE`;
- `004_project_versions.sql`: project versions cascade with project deletion;
- `006_admin_tables.sql`: audit actor uses `ON DELETE SET NULL`;
- `007_support_tickets.sql`: support actor uses `ON DELETE SET NULL`;
- `013_yookassa_refund_lifecycle.sql`: refund references payment with `ON DELETE RESTRICT`.

Deleting an Auth principal may cascade through wallets, ledger entries, payment records, subscriptions, projects and project versions. Existing refund records can block deletion through `ON DELETE RESTRICT`, producing inconsistent deletion behavior depending on a user's history.

**Impact:** potential destruction of accounting/financial evidence, project deliverables and operational history; unpredictable account deletion; retention obligations cannot be reasoned about from one consistent lifecycle.

**Required remediation:**
1. Define account closure, user deletion, anonymization, legal hold and retention policy per domain.
2. Preserve financial ledger/payment/refund records according to approved retention rules.
3. Prefer soft deletion/anonymization of principal PII with stable internal references where lawful and necessary.
4. Make project/workspace deletion a separately authorized lifecycle, not an accidental consequence of auth deletion.
5. Test users with no financial history, completed payments, refunds, partner commissions, projects and support tickets.
6. Do not alter existing FKs until retention, privacy and accounting requirements are reviewed.

### PROV-01 — Mock provisioning is not financially isolated

**Severity:** P0  
**Evidence:** `packages/orchestrator/src/provisioner.ts`, early environment gate and subsequent `checkBeforePublish` / `deductFromWallet` path; existing `provisioner.test.ts`.

Production or non-explicit mock execution returns before the billing path. But when `ALLOW_MOCK_PROVISIONING=true` in a non-production process, the function continues to the real wallet balance check and debit before simulated infrastructure steps.

The existing unit test file only tests branch-name generation, subdomain generation and environment-variable generation. It does not call `provisionProject` and does not assert no wallet mutation in mock mode.

**Impact:** a local/mock workflow connected to a non-disposable database can attempt a real wallet debit while performing no real infrastructure deployment.

**Required remediation:**
1. Separate mock and production dependency graphs.
2. Mock provisioning must receive a fake/no-op Billing port that cannot reach the real ledger.
3. A test must assert zero calls/mutations to the production billing adapter in mock mode.
4. Use disposable DB fixtures for all provisioning tests.
5. Model each provider step as idempotent with an authoritative result and a real compensation contract.
6. Deprovisioning must not mark resources deleted unless the provider confirms deletion.

### DATA-02 — Financial ledger constraints are partly application-enforced

**Severity:** P1  
**Evidence:** `001_financial_architecture.sql`, `wallet_transactions`; `008_security_payment_hardening.sql`, atomic debit/credit functions.

The wallet balance has a non-negative check and critical wallet changes are routed through atomic functions. However, the ledger table itself does not declare a positive-amount check or a database-enforced idempotency uniqueness key for all transaction categories. Some functions rely on wallet row locks and metadata lookups.

This may be intentional because the ledger uses positive magnitudes with transaction type carrying direction, but the invariant is not fully expressed in the table definition.

**Required remediation:** first inspect historical data and every writer. Then define and enforce:
- whether `amount` is always a positive magnitude;
- currency policy;
- uniqueness scope for idempotency keys;
- balance-after reconciliation semantics;
- append-only/no-update/no-delete policy;
- valid transaction type and metadata contracts.

Do not add constraints until historical rows and all writer paths have been reconciled.

### DATA-03 — Consent, account, and domain deletion policies are not yet one lifecycle

**Severity:** P1  
**Evidence:** current FKs are predominantly Principal/user-centric; Account/Workspace domain is not yet physically present.

The future Principal→Personal Account mapping must not be treated as a simple FK rename. Existing payment, wallet, referral, project and support ownership remains tied to `auth.users.id`. Account migration must preserve those IDs and domain-specific retention rules.

### API-01 — Admin task route has incomplete field validation

**Severity:** P1  
**Evidence:** `apps/internal/src/app/api/admin/tasks/route.ts`.

The POST handler validates title and bounds description, but passes assignee/project/date fields with weak format and existence validation. The route is protected by `requireAdmin`, but service-role writes still need strict input and relationship checks.

**Required remediation:** schema validation, UUID/date parsing, assignee and project existence, status/priority allowlists, strict unknown-field policy and DB-level constraints where appropriate.

### API-02 — Admin users aggregation can silently omit rows

**Severity:** P1  
**Evidence:** `apps/internal/src/app/api/admin/users/route.ts`.

Profiles are limited to 500, wallet rows and projects to 10,000, and aggregation occurs in memory. The `truncated` flag reflects only the profile limit, not independent wallet/project truncation.

**Required remediation:** server-side aggregation and explicit pagination/completeness metadata.

### PROV-02 — Deprovisioning currently logs intent instead of confirming provider deletion

**Severity:** P0 before enabling automated deprovisioning  
**Evidence:** `packages/orchestrator/src/provisioner.ts`, `deprovisionProject`.

The current implementation logs intended Vercel project/domain/branch deletions and then updates the database project status to archived. No corresponding provider delete calls are visible in the inspected implementation.

**Required remediation:** provider adapters with verified deletion receipts, retry/reconciliation, and partial failure states. A project must not be archived as fully deprovisioned if external resources remain.

## 4. What is already comparatively strong

The audit also confirms positive engineering foundations:

- Wallet debit/credit functions use row locks and transactional ledger updates.
- Payment intents are persisted before external YooKassa calls.
- Client idempotency keys are scoped to `user_id`; provider idempotency keys are unique.
- Refund intents reserve refundable amount under a payment-row lock.
- Refund settlement checks the canonical payment/refund identity and is idempotent for already-settled intents.
- Refund debt prevents a refund from making wallet balance negative; future credits repay debt before becoming spendable.
- Partner commission reversals are tied to refund settlement.
- Service-role-only functions for payment/refund settlement have explicit revokes and grants.
- Payment concurrency and refund lifecycle SQL tests exist.
- Sensitive wallet balance mutation is no longer allowed by the ordinary user wallet update policy after migration 008.
- Project API routes generally authenticate and filter by the current user's `user_id`.

These strengths should be preserved. The next architecture should wrap and extend the current Billing domain rather than replace it.

## 5. Test coverage assessment

### Confirmed repository test assets

- `supabase/tests/payment_refund_lifecycle.sql`: exercises top-up settlement, wallet spend, partial/full refunds, refund debt, debt repayment, independent admin restrictions, subscription refunds, commission reversal and idempotency.
- `supabase/tests/payment_concurrency.sh`: races wallet debits, same-key idempotency and refund reservations.
- `packages/orchestrator/src/__tests__/provisioner.test.ts`: pure helper tests only.
- Other discovered tests cover billing helpers and live-editor behavior.

### Missing test classes to add

1. Anon/authenticated/service_role privilege matrix for every `SECURITY DEFINER` function.
2. Cross-user and cross-project RLS denial tests for every user-owned table.
3. Audit log anti-forgery tests.
4. Analytics actor/project attribution tests.
5. Consent metadata spoofing and invalid document-version tests.
6. Auth deletion/retention tests for financial, project, referral and support history.
7. Provisioning mock no-charge and failure-at-each-step tests.
8. Deprovisioning partial-failure and reconciliation tests.
9. Account/Workspace migration dual-read and rollback tests.
10. Production provider sandbox tests, separately gated from CI database tests.

A passing SQL integration test run does not prove deployed database grants or provider sandbox behavior.

## 6. Recommended remediation order

### P0-A — close trust-boundary and data-loss risks
1. Inspect deployed grants, default privileges and exposed schemas.
2. Restrict `log_audit_event`; establish trusted audit actor attribution.
3. Resolve consent evidence trust model with product/legal review.
4. Approve account deletion, anonymization and financial retention semantics.
5. Isolate mock provisioning from production Billing.
6. Keep provisioning/deprovisioning disabled until provider compensation is real and tested.

### P0-B — make the security model testable
1. Create an explicit SQL function privilege inventory.
2. Add role-based tests for every definer function and sensitive table.
3. Add RLS cross-user regression suite.
4. Add immutable audit/ledger expectations and retention tests.
5. Run tests against a disposable PostgreSQL/Supabase-compatible environment.

### P1 — lifecycle and operations correctness
1. Harden `track_event` and `get_next_version_number`.
2. Complete admin task validation and users aggregation.
3. Define canonical project delivery/acceptance lifecycle.
4. Define customer/consent/support lifecycles and ownership.
5. Establish consistent failure, retry and reconciliation semantics.

### P2 — ecosystem evolution
1. Define Principal→Personal Account mapping additively.
2. Define Workspace and artifact ownership.
3. Introduce shared ecosystem API contracts and policy ports.
4. Build CONNECTOR runtime separately from admin tasks and agent history.
5. Deliver the hybrid cloud + Local Agent/Computer Use vertical slice under least privilege.

## 7. Decisions and constraints carried forward

- CONNECTOR remains an internal capability of StartTechPro, not a separate application/product.
- Existing Auth, Billing, Project and Support domains retain their current source-of-truth ownership during transition.
- `user_id` is not renamed to `account_id`.
- No migration or data rewrite is authorized by this audit.
- No Yandex resources/services are connected by this work.
- Supabase remains current infrastructure, not the selected long-term target.
- No production payment, provisioning, refund or destructive action was executed.
- External staging/production grants and provider behavior remain **UNKNOWN** until inspected in an authorized environment.

## 8. Exit criteria for the SQL/lifecycle audit

Before approving the master ecosystem architecture:
- all `SECURITY DEFINER` functions have an owner, caller model, execution grants, safe search path and test coverage;
- RLS and table privileges are verified as a combined control, not separately assumed;
- audit and analytics identities cannot be forged by untrusted callers;
- consent evidence is generated from a trusted and legally reviewed flow;
- deletion/anonymization preserves legally required financial records;
- all billing writers and ledger invariants are enumerated;
- provisioning mock mode cannot access production billing;
- provisioning/deprovisioning success is provider-verified;
- lifecycle states are documented per domain;
- tests cover tenant isolation, idempotency, concurrency, retries, rollback and deletion;
- live environment facts are explicitly separated from repository evidence.

**Conclusion:** StartTechPro has a substantial transactional Billing foundation and a usable user/project ownership baseline. The main blockers are not a need to rewrite everything, but several trust-boundary defects, incomplete retention semantics, incomplete provisioning compensation and missing security regression coverage. The safe path is additive hardening and explicit domain contracts before introducing Account/Workspace and CONNECTOR runtime tables.
