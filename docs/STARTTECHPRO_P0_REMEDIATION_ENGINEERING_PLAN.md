# StartTechPro — P0 Remediation Engineering Plan

**Версия:** 1.0  
**Дата:** 18 декабря 2026 г.  
**Статус:** WP-01, WP-02, WP-05A и WP-10 приняты и CI-верифицированы; WP-11 принят по CI #50384573651; WP-06 FK/retention audit завершён; правовые решения и реализация closure workflow остаются открытыми  
**Ветка:** `connector/architecture-foundation`  
**Baseline audited:** `connector/architecture-foundation` после документационной итерации 7  
**Область текущей итерации:** только инженерный план и критерии приёмки. Production-код, SQL, внешние ресурсы и deployments не изменялись.

## 1. Цель и правила исполнения

Этот документ переводит P0/P1 findings из:
- `docs/STARTTECHPRO_SQL_RLS_FINANCIAL_LIFECYCLE_AUDIT.md`;
- `docs/STARTTECHPRO_ECOSYSTEM_GAP_AND_COMPATIBILITY_MATRIX.md`;
- `docs/STARTTECHPRO_ARCHITECTURE_TRACEABILITY_AND_TECHNICAL_DECOMPOSITION.md`

в конкретные work packages с точками изменения, зависимостями, тестами и условиями закрытия.

**Главное правило:** сначала закрываем возможность опасного поведения, а не просто добавляем проверку в UI/API. Существующие финансовые записи, ledger semantics, idempotency, payment/refund lifecycle, Principal IDs и legacy ownership сохраняются.

### Запрещённые действия в рамках P0 remediation

До отдельной приёмки запрещено:
- включать production provisioning или автоматическое удаление внешней инфраструктуры;
- включать self-service billing, wallet top-ups или subscription sales;
- запускать миграцию на внешнюю Supabase/staging/production БД;
- создавать Яндекс-ресурсы, подключать новые провайдеры или менять инфраструктуру;
- удалять/переименовывать legacy `user_id`, финансовые таблицы или исторические записи;
- удалять/анонимизировать существующих пользователей и финансовые данные;
- публиковать текущие legal drafts как действующие договорные документы;
- считать mock, UI, лог-запись или успешный HTTP response доказательством реального внешнего эффекта.

## 2. Severity and release gates

| ID | Finding | Priority | Gate |
|---|---|---:|---|
| P0-01 | Mock provisioning reaches real Billing debit | P0 | Must close before any mock provisioning invocation is permitted |
| P0-02 | SECURITY DEFINER audit RPC may allow forged audit records | P0 | Must close before audit logs are relied on for security/compliance |
| P0-03 | Consent evidence is derived from client-controlled auth metadata | P0 | Registration and legal acceptance remain disabled until approved evidence flow exists |
| P0-04 | User deletion can cascade into business/financial evidence | P0 | No account deletion/closure automation or Account migration until retention model is approved and tested |
| P0-05 | Deprovisioning can report archive success without deleting external resources | P0 | Automated deprovisioning/destructive cleanup remains disabled |
| P0-06 | Legal offer/consent drafts conflict with current commercial positioning and contain placeholders | P0 release gate | No contract/payment/registration acceptance flow until legal approval |
| P1-01 | Analytics SECURITY DEFINER RPC can accept caller-selected attribution | P1, security gate | Close before trusting analytics for user attribution or billing decisions |
| P1-02 | Version-number helper lacks pinned search_path/grants and safe allocation semantics | P1 | Close before concurrent/version-sensitive writes are relied on |
| P1-03 | Contact form UI/API feature flags can diverge | P1 | Close before enabling public contact intake |
| P1-04 | Admin task API validation and admin user aggregation limits | P1 | Close before broad operational rollout |

Priority labels describe engineering/release risk, not a confirmed exploit. For SQL RPC findings, actual exploitability must be confirmed against effective function ACLs, default privileges, exposed schemas and deployed role configuration.

## 3. Baseline evidence — exact code locations

### 3.1. Mock provisioning and financial debit

| File | Observed code | Risk |
|---|---|---|
| `packages/orchestrator/src/provisioner.ts` | `provisionProject()` checks `NODE_ENV` and `ALLOW_MOCK_PROVISIONING`, then calls `checkBeforePublish()` and `deductFromWallet()` | Package-level mock execution can debit real wallet |
| `packages/orchestrator/src/provisioner.ts` | `rollbackStep()` logs rollback actions, including refund, without executing compensation | Logs can be mistaken for compensation |
| `packages/orchestrator/src/domain.ts` | Mock domain adapter selected under explicit env flag | Mock mode is package configuration, not an isolated no-money execution contract |
| `apps/portal/src/app/api/orchestrator/provision/route.ts` | Auth, ownership and production/mock gate before package call | Route guard does not protect other callers of package |
| `packages/orchestrator/src/billing.ts` | `deductFromWallet()` invokes atomic wallet RPC | This is a real financial mutation path |
| `packages/orchestrator/src/__tests__/provisioner.test.ts` | Tests only naming/env helper functions | No package-level no-charge or compensation tests |

### 3.2. SECURITY DEFINER functions

| Migration | Function | Observed definition | Required action |
|---|---|---|---|
| `006_admin_tables.sql` | `log_audit_event(...)` | SECURITY DEFINER; accepts user, action, resource and details from parameters; no pinned search_path or explicit ACL in this migration | Restrict execution; trusted actor resolution; pin search_path; prevent forged actor/resource |
| `005_analytics.sql` | `track_event(...)` | SECURITY DEFINER; accepts project_id/user_id/event metadata from parameters; no pinned search_path or explicit ACL in this migration | Restrict/replace with attribution-safe API; pin search_path |
| `004_project_versions.sql` | `get_next_version_number(uuid)` | SECURITY DEFINER; unqualified table reference; MAX(version_number)+1; no explicit ACL in this migration | Remove definer if unnecessary; pin search_path; explicit ACL; safe allocation transaction |

Migration `008_security_payment_hardening.sql` demonstrates the desired pattern for critical payment functions: pinned `search_path`, explicit REVOKE from PUBLIC/anon/authenticated and explicit GRANT to service_role. That hardening must not be applied mechanically to unrelated functions without checking all callers.

### 3.3. Consent and legal state

| File | Observed code | Risk |
|---|---|---|
| `apps/portal/src/app/register/page.tsx` | Browser calls `supabase.auth.signUp()` with accepted flags and `consent_version` in `options.data` | Metadata is client-controlled |
| `supabase/migrations/008_security_payment_hardening.sql` | `handle_new_user_profile()` reads those metadata values and writes server timestamps/version columns | DB timestamp does not independently prove a legally valid acceptance event |
| `supabase/migrations/002_legal_compliance.sql` | Profile consent timestamps and auth.users trigger | Initial trigger stores profile, not a complete evidence ledger |
| `legal/offer.md` | DRAFT with operator placeholders; describes subscription/wallet and automated provisioning model | Conflicts with current project-based managed-delivery public positioning |
| `legal/consent.md` | DRAFT with operator and processor details requiring confirmation | Not approved as operative consent document |

### 3.4. Retention and deletion

Earlier SQL/RLS audit identified auth-user foreign-key cascades affecting business and financial records, including wallets, payments/subscriptions and project-related records. Before any deletion policy is changed, the exact FK graph must be regenerated from the complete migrations and verified against the target DB catalog. The disposable CI schema is not evidence of deployed production data or retention obligations.

### 3.5. Deprovisioning

`packages/orchestrator/src/provisioner.ts`:
- `deprovisionProject()` loads the project;
- logs intended Vercel/domain/branch deletion;
- updates the project status to `archived`;
- returns `true` without provider deletion confirmation.

`rollbackStep()` similarly logs intended cleanup/refund actions. Neither log entry proves compensation.

### 3.6. Contact intake flag mismatch

- `apps/web/src/app/contacts/page.tsx` uses `NEXT_PUBLIC_ENABLE_CONTACT_FORM`;
- `apps/web/src/app/api/contacts/route.ts` uses `ENABLE_CONTACT_INTAKE`.

These two values can drift. The API is still the authoritative operation boundary, but UI/API state must be driven by one server-owned capability configuration.

## 4. Work package plan

## WP-00 — Baseline and regression safety

**Priority:** P0  
**Scope:** tests and reproducible baseline only  
**Files:**
- `package.json`;
- `packages/orchestrator/package.json`;
- `supabase/tests/bootstrap.sql`;
- `.github/workflows/ci.yml`;
- new focused tests under package and SQL test directories.

**Tasks:**
1. Record exact branch HEAD and CI status before each remediation batch.
2. Run current CI on the exact baseline commit; do not rely on earlier CI runs as evidence for later commits.
3. Inventory every caller of the three SECURITY DEFINER functions before changing signatures/ACLs.
4. Inventory all direct imports/callers of `provisionProject`, `deprovisionProject`, `deductFromWallet` and `checkBeforePublish`.
5. Verify disposable PostgreSQL bootstrap role setup and which Supabase roles/default privileges it models.
6. Keep existing financial lifecycle/concurrency tests unchanged as regression tests.

**Acceptance:**
- baseline results are tied to commit SHA;
- all callers of affected functions are listed;
- test harness can distinguish anon, authenticated and service_role;
- no test uses live merchant/provider credentials.

## WP-01 — Make mock provisioning incapable of charging

**Priority:** P0  
**Files:**
- `packages/orchestrator/src/provisioner.ts`;
- `packages/orchestrator/src/billing.ts` (only if a narrow port is needed; do not rewrite Billing);
- `packages/orchestrator/src/domain.ts`;
- `packages/orchestrator/src/hosting.ts`;
- `apps/portal/src/app/api/orchestrator/provision/route.ts`;
- `packages/orchestrator/src/__tests__/provisioner.test.ts`;
- new focused tests under `packages/orchestrator/src/__tests__/`.

**Design constraints:**
1. Separate simulation from live provisioning as different execution contracts, not only an environment variable.
2. Simulation must not import, receive or resolve a Billing mutation capability.
3. Live provisioning must require explicit real provider adapters and a separately approved Billing/charge policy.
4. No client-controlled request field can switch simulation into live mode or vice versa.
5. A mock adapter cannot claim a provider resource was created.
6. Do not change existing wallet RPCs, transaction types, pricing or ledger semantics in this package.

**Preferred design direction:**
- a pure `simulateProvisionProject` path with no DB, Billing or external provider side effects;
- a separate live orchestration entry point that receives typed provider and Billing ports explicitly;
- a discriminated execution mode whose simulation branch has no Billing port in its type;
- keep current API route fail-closed until real provider integration is separately accepted.

**Required tests:**
- direct call to simulation path with wallet fixtures proves zero calls to `deductFromWallet`, wallet RPC, payment provider and DB mutation;
- mock domain/hosting success cannot produce a real deployment-success state;
- `NODE_ENV=production` rejects mock execution even when env flag is true;
- unknown/missing provider adapter fails closed;
- duplicate request does not double-charge in live-mode contract tests;
- existing wallet/payment/refund tests remain green.

**Acceptance:**
- no possible simulation code path can reach Billing mutation;
- the test calls the package entry point directly, bypassing API route;
- production remains fail-closed;
- no real charge occurs in tests.

## WP-02 — Harden audit RPC and establish trusted audit writer

**Priority:** P0  
**Files:**
- new additive migration `supabase/migrations/017_audit_rpc_hardening.sql` (proposed filename; create only after caller inventory);
- `supabase/migrations/006_admin_tables.sql` as historical reference only; do not rewrite an already-applied migration;
- all discovered audit call sites;
- new SQL security tests under `supabase/tests/`.

**Tasks:**
1. Inventory every caller of `log_audit_event` in web, portal, internal, packages and SQL.
2. Check actual function ACLs using `pg_proc.proacl`, effective default privileges and exposed schemas in an authorized staging catalog when available.
3. For the new migration, pin a safe search_path and fully qualify referenced objects.
4. Revoke EXECUTE from PUBLIC, anon and authenticated explicitly.
5. Grant only the minimum role needed by the trusted server writer; likely service_role, subject to caller inventory.
6. Do not accept arbitrary actor identity from an untrusted browser. Derive user actor from verified server auth context; service operations may carry a validated actor context from trusted server code.
7. Make audit records append-only to application roles; no update/delete path for ordinary users.
8. Do not silently discard existing audit history.

**Required tests:**
- anon cannot execute;
- authenticated cannot execute unless a separately reviewed safe function is intentionally exposed;
- service_role can write;
- authenticated cannot forge another user, action, resource, IP or user-agent;
- ordinary roles cannot update/delete audit rows;
- `search_path` cannot be shadowed by an attacker-created object;
- server call sites preserve the actual actor and correlation context.

**Acceptance:**
- only trusted callers can write audit rows;
- caller identity cannot be forged through RPC parameters;
- exact ACL and search_path assertions run in CI;
- no production claims until live grants/exposed schema are verified.

## WP-03 — Harden analytics attribution RPC

**Priority:** P1 security gate  
**Files:**
- new additive migration `supabase/migrations/018_analytics_rpc_hardening.sql` (proposed sequence; coordinate with WP-02);
- `supabase/migrations/005_analytics.sql` as historical reference;
- all analytics call sites;
- new SQL tests.

**Tasks:**
1. Inventory all callers of `track_event`.
2. Decide whether analytics writes are server-only or whether authenticated client telemetry is required.
3. For server-only mode, revoke PUBLIC/anon/authenticated and grant service_role only.
4. If client telemetry is required, introduce a separate safe function that derives `user_id` from `auth.uid()`, verifies project ownership, constrains event type/name/metadata size and does not accept arbitrary IP/user-agent attribution.
5. Pin search_path and qualify objects.
6. Apply data minimization and retention to metadata/session identifiers.

**Required tests:**
- user A cannot submit analytics as user B;
- user A cannot attach events to user B's project;
- event metadata size/type validation;
- anon cannot execute privileged writer;
- service writer attribution is explicit and audited.

**Acceptance:** no caller can inject another user's/project's analytics identity.

## WP-04 — Safe project-version allocation

**Priority:** P1  
**Files:**
- new additive migration `supabase/migrations/019_project_version_rpc_hardening.sql` (proposed sequence);
- `supabase/migrations/004_project_versions.sql` as historical reference;
- all version creation call sites;
- new concurrency SQL tests.

**Tasks:**
1. Inventory all call sites of `get_next_version_number`.
2. Determine whether callers calculate a number and insert in separate transactions.
3. Remove SECURITY DEFINER if caller permissions allow; otherwise pin search_path and grant only minimum role.
4. Fully qualify `public.project_versions`.
5. Replace MAX+1 read-then-insert with an atomic allocation/insert transaction that serializes on the project row or uses another proven per-project allocator.
6. Retain `UNIQUE(project_id, version_number)` as the final invariant.
7. Return a conflict/retry outcome on duplicate/concurrent creation; never silently overwrite another version.

**Required tests:**
- concurrent version creation for the same project yields unique monotonic version numbers;
- different projects can allocate independently;
- cross-user project access is denied;
- function ACL/search_path tests;
- transaction rollback does not consume or duplicate a version unexpectedly.

**Acceptance:** no race can create duplicate versions or bypass project authorization.

## WP-05 — Trusted consent evidence and legal release gate

**Priority:** P0  
**Files:**
- `apps/portal/src/app/register/page.tsx`;
- new server-side consent endpoint/service under `apps/portal/src/app/api/` and `apps/portal/src/lib/`;
- additive migration after legal/data design approval;
- `supabase/migrations/008_security_payment_hardening.sql` as historical reference;
- `legal/offer.md`, `legal/consent.md`, privacy and public legal surfaces;
- registration and consent tests.

**Tasks:**
1. Keep `NEXT_PUBLIC_ENABLE_PUBLIC_REGISTRATION` disabled until operator, jurisdiction, offer, privacy notice, processors, retention and acceptance semantics are legally approved.
2. Stop treating browser-supplied `raw_user_meta_data` booleans/version strings as sufficient evidence.
3. Define a versioned document registry with immutable document version, content hash, effective date and publication status.
4. Define separate consent/acceptance purposes: offer acceptance, privacy/legal basis, optional newsletter. Do not bundle optional newsletter with mandatory acceptance.
5. Capture a server-generated event with server time, document version/hash, purpose, authenticated/pre-registration context, request correlation and appropriate technical evidence. Do not accept client-supplied timestamps or arbitrary document versions.
6. For pre-registration, design a short-lived, single-use consent intent bound to the registration attempt; define replay, expiry, duplicate email and abandoned-registration behavior.
7. Link the accepted evidence to Principal after successful signup without losing the original pre-registration event.
8. Make consent evidence immutable to ordinary authenticated users.
9. Decide legal retention and withdrawal behavior with counsel; consent withdrawal must not automatically erase legally required financial records.
10. Do not infer that a server-side timestamp alone proves legal sufficiency. Counsel must approve the evidence model and document text.

### WP-05A — SQL identity/trust foundation (implemented; CI verification pending)

**Additive migration:** `supabase/migrations/018_identity_trust_consent_foundation.sql`

**Regression test:** `supabase/tests/consent_evidence_security.sql`

**CI:** the PostgreSQL migration job now runs the WP-05A regression test after migration application and audit-RPC security checks.

**Implemented contracts:**
- `legal_documents`: versioned document registry with SHA-256, locale, effective date, approval reference and draft → approved → retired lifecycle. Revisions cannot be rewritten or deleted; new content requires a new revision.
- `consent_purpose_policies`: trusted, versioned purpose policy for a flow. It is intentionally empty; no legal text or purpose policy is represented as approved by this migration.
- `consent_intents`: email/locale/flow-bound, expiring, single-use intent; only a SHA-256 token hash is stored.
- `consent_intent_items`: immutable server-side snapshot of purpose decision, policy version and exact document revision/hash.
- `consent_events`: append-only evidence with Principal and future scope references, document snapshot, server occurrence/recording times and request correlation. No IP or user-agent collection is introduced.
- Auth trigger replacement: registration fails closed without a valid pending intent, matching normalized email, current policy, required decisions and approved/effective exact document snapshots. Intent consumption, profile creation, event insertion and token/legacy-claim scrubbing execute in the Auth INSERT transaction.
- Legacy profile fields remain compatibility projections. A privacy-notice acknowledgement is deliberately not projected as personal-data consent.
- RLS and explicit least-privilege grants prevent anon/authenticated access; the service role cannot directly update/delete evidence or directly insert consent events.
- No duplicate Identity/Account system is introduced. Current Auth subject is the adapter input; Account/Organization/Workspace scope remains representable without creating parallel entities now.

**Explicitly not implemented in WP-05A:**
- no approved legal documents or registration policies are seeded;
- no Consent Intent API or registration UI integration exists yet;
- the current browser registration flow does not send the new intent token and therefore remains fail-closed at the database boundary;
- external Supabase Auth signup configuration has not been inspected or changed;
- no live Supabase deployment or Auth-provider transaction behavior has been verified.

**Disposition:** SQL foundation and regression test are committed to the working branch. Acceptance remains pending CI success, SQL review and subsequent server/API integration. Registration must remain disabled until legal approval, project-level Auth controls and the complete end-to-end flow are verified.

**Required tests:**
- changing browser metadata cannot manufacture an acceptance event;
- wrong/expired/replayed intent is rejected;
- document version/hash mismatch is rejected;
- newsletter remains optional and independent;
- no registration if required current legal documents are unavailable/unapproved;
- ordinary user cannot edit or delete evidence;
- signup failure/confirmation flow does not leave a misleading accepted account;
- event is linked to correct Principal only once.

**Acceptance:**
- registration remains disabled until legal approval;
- accepted evidence is server-recorded and immutable;
- document content hash and exact version are retrievable;
- no unapproved legal document can be accepted.

**Ecosystem architecture alignment:**
- WP-05 strengthens the shared Identity & Trust foundation of StartTechPro; it must not introduce a separate registration/account system for CONNECTOR or any other capability.
- The canonical legal evidence model must be provider-neutral. Supabase Auth is the current adapter and legacy Principal source, not the conceptual owner of legal semantics.
- Consent/acceptance records must be attributable to a canonical Principal and, when the shared Account model is introduced, support an explicit and validated Account/Organization/Workspace scope without prematurely creating duplicate entities.
- Registration, authentication verification, legal acceptance and ongoing account lifecycle are distinct events and must not be conflated.
- This work package is an enabling trust capability for the single full-lifecycle StartTechPro ecosystem; it does not itself certify legal adequacy or make the overall ecosystem production-ready.

## WP-06 — Account closure, deletion and financial retention

**Priority:** P0 before account closure or Account migration  
**Files:**
- new retention design document and data inventory;
- new additive SQL migration only after legal and data-owner approval;
- FK definitions across `001_financial_architecture.sql`, `003_payments_subscriptions.sql`, `004_project_versions.sql`, `006_admin_tables.sql`, `007_support_tickets.sql`, `009_partner_referral_attribution.sql` and subsequent migrations;
- tests for deletion/retention and Account mapping.

**Tasks:**
1. Generate a complete FK graph from migrations and, later, authorized live catalog.
2. Classify every table: financial evidence, legal evidence, customer content, operational history, analytics, credentials/secrets, transient data.
3. Define retention basis and period for each class with legal counsel.
4. Separate account closure, authentication disablement, identity anonymization and legally required record retention.
5. Remove blanket destructive cascades only through additive, tested migration after impact analysis.
6. Preserve payment/refund/ledger references and audit evidence; where lawful, pseudonymize Principal-linked fields rather than deleting financial facts.
7. Define behavior for open refunds, debts, subscriptions, partner commissions, support cases and active projects.
8. Ensure no Account/Workspace migration changes legacy `user_id` ownership semantics.

**Required tests:**
- deleting/disabling auth identity does not erase required financial/refund/audit evidence;
- retention expiry is deterministic and auditable;
- active financial operations block unsafe closure;
- anonymization preserves ledger balance and reconciliation;
- restore/recovery can reconstruct required evidence.

**Acceptance:** no deletion path can silently destroy financial or legally required records. No production data operation before legal and live-schema approval.

## WP-07 — Provisioning compensation and deprovision reconciliation

**Priority:** P0 before any automated deprovisioning; otherwise remains hard-disabled  
**Files:**
- `packages/orchestrator/src/provisioner.ts`;
- `packages/orchestrator/src/domain.ts`;
- `packages/orchestrator/src/hosting.ts`;
- provider adapter contracts;
- `apps/portal/src/app/api/orchestrator/provision/route.ts`;
- package saga/compensation tests.

**Tasks:**
1. Distinguish project archive (logical lifecycle) from external resource deletion.
2. Introduce explicit provider capability and operation receipts for branch, domain, hosting and deployment actions.
3. Record each successful external side effect durably before proceeding to the next irreversible step.
4. Implement idempotent compensating actions for providers that support them.
5. If compensation is unsupported or outcome uncertain, transition to `reconciliation_required`/manual review; never report rollback success.
6. Do not refund automatically unless a verified compensation/refund policy is approved and linked to Billing's refund lifecycle.
7. Do not mark resources deleted or project fully deprovisioned until provider confirmation is persisted.
8. Keep automatic deprovisioning disabled until real provider sandbox tests pass.

**Required tests:**
- provider timeout before side effect;
- provider timeout after side effect but before response;
- duplicate compensation request;
- partial cleanup;
- provider says resource missing;
- provider rejects deletion;
- worker crash and retry;
- project cannot be marked deprovisioned while any resource is unresolved.

**Acceptance:** system reports the actual known state, not intended cleanup; unresolved outcomes are visible and recoverable.

## WP-08 — Contact intake feature-gate consistency

**Priority:** P1  
**Files:**
- `apps/web/src/app/contacts/page.tsx`;
- `apps/web/src/app/api/contacts/route.ts`;
- shared server-only capability/config module;
- page/API integration tests.

**Tasks:**
1. Replace independent UI/API flags with one server-owned capability decision.
2. Render the form state from server-resolved availability; keep API enforcement authoritative.
3. Do not rely on a public environment variable as authorization.
4. Keep rate limiting, honeypot and validation behavior intact.
5. Derive the active privacy document version from the server's approved document registry rather than trusting an arbitrary client string.
6. Return a stable disabled response and user-facing disabled state.

**Required tests:**
- enabled/disabled behavior matches between rendered page and API;
- API remains closed if UI is bypassed;
- environment/config absence fails closed;
- rate limiting and honeypot regressions remain green;
- request cannot select a stale/unapproved privacy version.

**Acceptance:** no UI/API flag drift; no request can bypass server policy.

## WP-09 — Internal operations API hardening

**Priority:** P1  
**Files:**
- `apps/internal/src/app/api/admin/tasks/route.ts`;
- `apps/internal/src/app/api/admin/users/route.ts`;
- shared validators and tests.

**Tasks:**
1. Validate title/description, task status/priority, due date, assignee and project IDs.
2. Verify referenced assignee/project exists and is eligible; do not accept arbitrary foreign IDs.3. Add bounded pagination and explicit total/hasMore/truncated response semantics to users aggregation.
4. Do not imply a bounded sample is a complete user count.
5. Preserve requireAdmin and service-role isolation.

**Acceptance:** invalid references are rejected; list endpoints disclose truncation/pagination accurately; non-admin cannot access.

## 5. Execution order and dependencies

| Order | Work package | Depends on | Why this order |
|---:|---|---|---|
| 0 | WP-00 baseline | None | Establish exact evidence and all call sites |
| 1 | WP-01 mock/Billing isolation | WP-00 | Immediate financial safety |
| 2 | WP-02 audit writer hardening | WP-00 | Prevent forged security evidence |
| 3 | WP-05 consent/legal gate design | WP-00 | Registration remains closed until valid evidence |
| 4 | WP-06 retention/deletion design | WP-00 + legal input | Prevent irreversible data loss |
| 5 | WP-07 provisioning compensation | WP-01 + provider inventory | Prevent false success and unsafe cleanup |
| 6 | WP-03 analytics attribution | WP-00 | Protect analytics trust |
| 7 | WP-04 version allocation | WP-00 | Protect concurrent project history |
| 8 | WP-08 contact flag consistency | WP-00 + legal doc registry | Enable safe public intake |
| 9 | WP-09 admin API hardening | WP-00 | Operational correctness |

WP-01 and WP-02 are the first implementation candidates. WP-05 and WP-06 require legal/domain decisions before schema or product behavior is changed. WP-07 remains fail-closed until real provider adapters and compensation semantics exist.

## 6. Required test matrix

| Test family | Required cases | Test location |
|---|---|---|
| Provisioning no-charge | Direct package simulation; zero Billing/DB/provider mutations | `packages/orchestrator/src/__tests__/` |
| Billing regression | Wallet debit/credit, idempotency, refund lifecycle and concurrency unchanged | Existing package/SQL tests |
| SQL function ACL | anon/authenticated/service_role EXECUTE matrix | `supabase/tests/` |
| SQL search_path | Shadow object cannot hijack SECURITY DEFINER function | `supabase/tests/` |
| Audit integrity | No actor spoofing; append-only behavior | `supabase/tests/` |
| Analytics integrity | No cross-user/project attribution | `supabase/tests/` |
| Consent integrity | replay, expiry, hash mismatch, optional newsletter, immutable evidence | portal API + SQL tests |
| Retention | auth deletion, anonymization, refunds, ledger and audit retention | `supabase/tests/` |
| Provisioning saga | uncertain outcomes, compensation, retry, reconciliation | orchestrator tests |
| Contact intake | UI/API parity, feature closed, rate limit, honeypot, privacy version | web tests |
| Admin API | invalid references, pagination, truncation and authorization | internal API tests |

## 7. CI and external verification gates

Current CI is a repository validation environment using PostgreSQL 16 and placeholder Supabase/YooKassa environment values. It is not a connected Supabase or YooKassa sandbox.

For every implementation commit:
1. CI must run on the exact commit SHA.
2. Typecheck, unit tests, lint and production build must pass.
3. All migrations must apply to a fresh disposable PostgreSQL database.
4. SQL privilege/RLS tests must run under distinct roles, not only postgres superuser.
5. Existing financial lifecycle and concurrency tests must pass unchanged.
6. New tests must fail against the vulnerable behavior and pass after the fix.
7. External integration checks must be marked pending until an authorized staging/sandbox environment is explicitly connected and tested.

No credentials are to be pasted into chat. No external resources are created by this plan.

## 8. Definition of done

P0 remediation is not complete until:
- mock execution cannot invoke any real Billing mutation;
- audit RPC can only be written through trusted server context;
- legal consent evidence is independently server-recorded and immutable, with counsel-approved documents;
- account closure cannot erase required financial/legal evidence;
- deprovisioning cannot report success without provider receipts;
- legal drafts are not treated as active terms;
- regression, ACL, RLS, concurrency and failure-path tests pass;
- exact commit CI is green;
- any external verification gap remains explicitly visible.

P1 work may be scheduled in the same remediation stream but must not be mislabeled P0-complete until its own tests and acceptance criteria pass.

## 9. Explicitly unresolved decisions

1. Legal operator, jurisdictions, applicable law, retention periods and processor list.
2. Whether analytics writes are server-only or need a constrained authenticated client endpoint.
3. Exact callers and intended semantics of `get_next_version_number`.
4. Which provider adapters are ever authorized for live provisioning and which compensation APIs they support.
5. Whether Account closure means disable, anonymize, delete selected data or a staged combination.
6. The final capability configuration API used by public server-rendered pages and route handlers.

These decisions are not guessed by this plan. Where a decision is unresolved, the related feature remains disabled or fail-closed.

## 10. Final engineering position

The first remediation change must eliminate the mock-to-Billing call path. The second must close the audit writer's trust boundary. Both can be tested without connecting external services or changing existing customer data.

Consent, deletion/retention and deprovisioning require more than code changes: they need approved legal/data semantics and explicit external evidence. Until those decisions are resolved, their flows stay disabled.

This plan preserves StartTechPro as one integrated ecosystem. It does not split CONNECTOR into a separate product, does not replace the financial domain, and does not authorize infrastructure migration or production rollout.

---

## 10. WP-01 implementation log — 18 December 2026

**Implementation status:** code change committed; acceptance pending automated execution of the test suite.

### Changes applied

| File | Change |
|---|---|
| `packages/orchestrator/src/provisioner.ts` | Removed Billing, domain and hosting adapter dependencies from the provisioning execution path. Added pure `simulateProvisionProject()`. `provisionProject()` now fails closed regardless of environment flags and performs no database, Billing or provider operation. Existing status-read and deprovision exports remain unchanged for separate work packages. |
| `packages/orchestrator/src/__tests__/provisioner.test.ts` | Added direct package-call regression tests asserting no Billing mutation, database client creation, domain adapter or hosting adapter calls. Added explicit production + mock-flag test and simulation-result assertions. |
| `apps/portal/src/app/api/orchestrator/provision/route.ts` | Retained authentication and changed the endpoint to return HTTP 503 until real provider adapters and an approved live execution/charging contract exist. No project read or mutation is performed by this endpoint. |

### Security properties established by the code change

1. `ALLOW_MOCK_PROVISIONING=true` cannot enable a provisioning execution path.
2. The package's `provisionProject()` entry point no longer imports or calls Billing.
3. The package's provisioning entry point no longer creates a Supabase service client or calls domain/hosting adapters.
4. The simulation function only derives branch/subdomain/environment metadata and explicitly reports `status: simulated`, `infrastructureCreated: false` and `financialOperationsPerformed: false`.
5. The API endpoint is authenticated and fail-closed with `PROVISIONING_UNAVAILABLE` / HTTP 503.

### Deliberate scope boundary

This is a safety shutdown of the legacy mock-provisioning path, not delivery of live provisioning. Real provider adapters, charge authorization, idempotent live orchestration, and truthful provider-result verification remain unimplemented and require a separate accepted work package. Existing Billing implementation, wallet RPCs, ledger semantics, and financial records were not changed.

### Validation status

- GitHub branch diff confirms exactly three modified files for WP-01.
- Regression tests have been added but have **not yet been executed** in this environment.
- No GitHub Actions workflow run is currently associated with the WP-01 head commit; CI acceptance is therefore pending.
- No live database, wallet, payment provider, external DNS or hosting resource was accessed.

**WP-01 disposition:** implementation committed; do not mark accepted or release-ready until the package tests, repository typecheck/lint/build, and existing financial regression suite pass on the exact resulting commit.

---

## 11. WP-01 verification result — 18 December 2026

**Verified commit:** `16b39dfbd78b6b4f8792c8dcb793b99dd04c86b8`  
**GitHub Actions:** [CI run #407](https://github.com/Kostya513/starttechpro/actions/runs/50364061108) — completed, conclusion `success`.

### Exact workflow evidence

| Job / step | Result |
|---|---|
| Dependency installation | Passed |
| TypeScript validation | Passed |
| Unit tests | Passed |
| Lint | Passed |
| Production build | Passed |
| PostgreSQL bootstrap and migrations | Passed |
| Payment/refund lifecycle smoke tests | Passed |
| Concurrent wallet debit, idempotency and refund reservation tests | Passed |

The unit-test log explicitly reports `src/__tests__/provisioner.test.ts` with **10 tests passed**. The orchestrator Vitest invocation reports **3 test files and 23 tests passed**. The package-level regression checks exercised direct `provisionProject()` calls with `NODE_ENV=development` and `ALLOW_MOCK_PROVISIONING=true`, and with `NODE_ENV=production` and the mock flag enabled. Assertions verify no Billing, database-client, domain or hosting adapter calls.

### Acceptance assessment

- **Package-level mock financial isolation:** verified by passing direct-call regression tests.
- **Repository build/typecheck/lint:** verified by CI.
- **Existing SQL financial regression suite:** verified by CI against the temporary PostgreSQL 16 service used by the workflow.
- **Portal route response behavior:** implementation is fail-closed and authenticated, but no dedicated route-level regression test exists at `apps/portal/src/app/api/orchestrator/provision/route.test.ts`. This remains an explicit test-coverage gap.
- **External runtime / real wallet / payment provider:** not tested and not claimed.

**WP-01 disposition:** package-level safety fix is **accepted and CI-verified**. The authenticated API route is fail-closed in code and covered by repository typecheck/build, but has no dedicated route-level regression test yet; add that test before re-enabling any provisioning endpoint. Live provisioning remains disabled.

---

## 12. WP-02 implementation log — audit RPC hardening

**Implementation status:** migration, SQL regression test and CI integration committed; automated validation pending.

### Changes applied

| File | Change |
|---|---|
| `supabase/migrations/017_audit_log_rpc_hardening.sql` | Replaces the audit writer with a schema-qualified implementation and pins `search_path` to `pg_catalog, pg_temp`. Revokes execution from `PUBLIC`, `anon`, and `authenticated`; grants only to `service_role`. |
| `supabase/tests/audit_log_security.sql` | Verifies effective function execution privileges, pinned search path, schema-qualified table access, and a successful trusted `service_role` write. Test runs in a transaction and rolls back its fixture. |
| `.github/workflows/ci.yml` | Runs the new audit RPC security test after all migrations and before existing payment/refund regression tests. |

### Compatibility and trust boundary

- The existing function signature is retained to avoid breaking a known caller contract.
- Repository inspection found the Internal audit API reads `audit_logs` using a server-side service client; no application call to `log_audit_event` was identified in the inspected source paths. The function is retained for trusted server-side use rather than dropped.
- Caller-supplied actor/resource fields remain parameters, so only trusted backend code may invoke the function. The service-role credential must never be exposed to browser code; server callers must derive actor identity from their authenticated request rather than forward untrusted identity claims.
- No historical migration was edited. The change is additive and forward-only.
- No live Supabase ACLs, exposed-schema settings or deployed function owners were inspected. The migration hardens the repository's intended state; live deployment remains a separate verification gate.

### Validation required

1. Apply all migrations 001–017 in the disposable PostgreSQL CI database.
2. Confirm anon/authenticated cannot execute the function and service_role can.
3. Confirm the service_role write succeeds and the fixture is rolled back.
4. Re-run payment/refund lifecycle and concurrency tests to detect collateral effects.

**WP-02 disposition:** implementation committed; do not mark accepted until the exact commit's CI run succeeds.

---

## 13. WP-02 verification result — 18 December 2026

**Verified commit:** `9ec17915b57832a9d70564abd6f259b9d4de53f4`  
**Verification:** GitHub Actions CI run #410 — completed successfully.

### Acceptance evidence

- Migration `017_audit_log_rpc_hardening.sql` applied successfully in the disposable PostgreSQL CI environment.
- SQL security test verified the function's effective execution privilege boundary, pinned search path, qualified object reference and trusted `service_role` write.
- The test explicitly verifies that `PUBLIC`, `anon` and `authenticated` cannot execute the privileged writer.
- Payment/refund lifecycle and concurrency regression tests passed in the same workflow.
- No historical migration was rewritten; the change is additive.

**WP-02 disposition:** audit RPC repository implementation is **accepted and CI-verified**. This is not evidence that an external Supabase deployment has been migrated or that its live ACLs were inspected. Deployment and live-catalog verification remain separate gates.

---

## 14. WP-05A implementation and verification — trusted consent evidence foundation

**Implementation commit:** `8f40651142c326f057109c57102eabbddb3f6dec`  
**GitHub Actions:** [CI run #443](https://github.com/Kostya513/starttechpro/actions/runs/50375595739) — completed, conclusion `success`.

### Changes applied

| File | Change |
|---|---|
| `supabase/migrations/018_identity_trust_consent_foundation.sql` | Adds versioned legal-document registry, trusted purpose-policy registry, expiring single-use consent intents, immutable intent items and append-only consent events. |
| `supabase/tests/consent_evidence_security.sql` | Verifies the consent evidence security boundary, immutability and trusted registration gate. |
| `supabase/tests/fixtures/registration_consent.sql` | Adds CI-only approved document/purpose fixtures and short-lived, email-bound consent intents for the test principals. No legal documents or policies are seeded into production migrations. |
| `supabase/tests/payment_refund_lifecycle.sql` | Supplies valid one-time consent intent evidence for the test accounts while retaining financial lifecycle assertions. |
| `supabase/tests/payment_concurrency.sh` | Supplies valid consent intent evidence for the concurrency test principal. |
| `.github/workflows/ci.yml` | Loads the test-only consent fixtures before the financial lifecycle and concurrency tests. |
| `docs/STARTTECHPRO_P0_REMEDIATION_ENGINEERING_PLAN.md` | Records the implementation and exact CI verification evidence. |

### Security properties established

1. Signup is rejected by the database trigger unless a valid pending one-time consent intent is supplied.
2. The intent is bound to a normalized email, expires, is single-use and stores only a token hash.
3. The server-side evidence references the exact approved document revision/hash and trusted purpose-policy version.
4. Required legal decisions are distinct from optional newsletter selection; optional newsletter consent is not inferred from mandatory acceptance.
5. Consent evidence is append-only and protected from ordinary user mutation.
6. Intent consumption, profile projection, consent-event creation and token/legacy-claim scrubbing occur in the Auth user creation transaction.
7. The legal-document and purpose-policy registries remain empty in production migrations. No unapproved legal text is treated as approved.

### Exact CI evidence on final commit

Both jobs in run #443 completed successfully:

| Job / verification | Result |
|---|---|
| PostgreSQL migrations 001–018 | Passed |
| Audit RPC privilege isolation | Passed |
| Consent evidence and registration security SQL tests | Passed |
| Trusted consent fixture setup | Passed |
| Payment/refund lifecycle and RLS invariants | Passed |
| Concurrent wallet/refund idempotency | Passed |
| TypeScript validation | Passed |
| Unit tests | Passed |
| Lint | Passed |
| Production build | Passed |

The final run is tied to the exact implementation HEAD shown above; this closes the prior concurrency-test fixture failure without weakening the production consent trigger.

### Explicit remaining limitations

- The browser registration flow has not yet been integrated with a server-side Consent Intent creation endpoint.
- No Consent Intent API/UI has been delivered in this work package.
- The production legal-document and purpose-policy registries are intentionally empty. Legal operator details, jurisdiction, retention, processors and document text still require approval by the responsible operator and qualified counsel.
- External Supabase Auth signup configuration was not inspected or changed.
- No live Supabase database or Auth-provider transaction was used. CI validates the repository migrations and a disposable PostgreSQL test environment only.
- Public registration must remain disabled/fail-closed until approved documents and policies are configured, the Consent Intent API/UI is implemented, and the external Auth configuration is independently verified.

**WP-05A disposition:** the **database trust/evidence foundation is accepted and CI-verified**. The broader registration feature, legal approval and external deployment are **not accepted or enabled**. This work strengthens the shared StartTechPro Identity & Trust domain and does not create a separate CONNECTOR identity or account system.


---

## 15. WP-06 repository audit result — account closure and financial retention

**Audit document:** `docs/STARTTECHPRO_P0_ACCOUNT_CLOSURE_AND_FINANCIAL_RETENTION_AUDIT.md`  
**Audited migration baseline:** `001–018` at `9cd34c3e8f777713d05e33189a59b9fdaa3ddc21`  
**Current working branch after audit document:** `de18a10166ecd7aceb1307b6d8109b911d24dfd0`

### Confirmed schema findings

- Direct Auth-user cascades exist for profile, wallet, wallet transaction, project, partner referral, investment, platform investor, white-label license, subscription history, payment, subscription, partner code and welcome-notification records.
- Project deletion cascades into project versions, project investments, analytics events and analytics snapshots. Tasks and agent execution history are detached with `SET NULL`.
- Audit logs and support tickets use `SET NULL` for their direct user reference; analytics events also use `SET NULL` for direct user attribution but remain project-cascade dependent.
- `payment_refunds.payment_id ON DELETE RESTRICT` can block deletion of a referenced payment while payment rows themselves cascade from Auth user deletion. This is an integrity stop, not a coherent retention policy.
- Consent events intentionally have no FK to `auth.users`, but their principal identifier may still be pseudonymous personal data and requires a documented retention basis.

### WP-06 disposition

**Repository FK/deletion audit: complete.** The current schema is not safe for a blanket Auth-user deletion workflow. No FK, table, data or runtime behavior was changed.

**Implementation remains blocked** pending approved retention periods/legal bases, operator/jurisdiction details, closure semantics, financial-obligation handling, project transfer rules and backup/processor retention decisions. Account deletion/closure automation must remain disabled.

### Next engineering action

Produce a table/column-level data classification and proposed retention matrix, then review the lifecycle design against the shared Principal/Account/Organization/Workspace model. Do not write a destructive migration until the responsible operator and qualified counsel approve the policy and the target database catalog is available for verification.


---

## 16. WP-07 implementation and verification — project provisioning lifecycle fail-closed

**Implementation HEAD:** `ecef0e9d13d7a021b48e7137912370a6692beddb`  
**GitHub Actions:** [CI run #451](https://github.com/Kostya513/starttechpro/actions/runs/50376870552) — completed successfully.

### Defects addressed

1. The project-creation API previously inserted a project row before invoking a provisioner that was already intentionally disabled. This could leave an orphaned project in a misleading `provisioning` state when the request ultimately returned an error.
2. The previous `deprovisionProject()` path logged an intended provider deletion and archived the project without confirmed provider-side deletion. That behavior could report a false-success lifecycle transition.

### Changes applied

| File | Change |
|---|---|
| `apps/portal/src/app/api/projects/create/route.ts` | Authenticates the caller, then returns `503 PROVISIONING_UNAVAILABLE` before any project insert. Removes the development/mock-flag path that could leave an orphan row. |
| `apps/portal/src/app/api/projects/create/route.test.ts` | Adds route tests for unauthenticated requests, authenticated fail-closed behavior and the legacy development mock flag. All assert that no database table access/insert is attempted. |
| `packages/orchestrator/src/provisioner.ts` | Makes `deprovisionProject()` return `false` and emit a warning until real provider adapters can confirm deletion and persist durable receipts. It no longer archives a project or claims deletion. |
| `packages/orchestrator/src/__tests__/provisioner.test.ts` | Adds a regression test asserting that deprovisioning fails closed and does not invoke the service database client. |

### Acceptance evidence

- PostgreSQL migration, audit RPC, consent evidence, payment/refund lifecycle and concurrency/idempotency job: **passed**.
- TypeScript validation: **passed**.
- Unit tests: **passed**.
- Lint: **passed**.
- Production build: **passed**.
- Both CI jobs completed with conclusion `success` on the exact HEAD above.

**WP-07 disposition:** repository-level fail-closed safeguards are **accepted and CI-verified**. This does not mean project provisioning or provider deprovisioning is implemented. Both remain unavailable until real provider adapters, durable operation state, reconciliation, authorization and end-to-end verification exist.

### Explicit boundaries

- No project infrastructure was provisioned or deleted.
- No wallet, billing, payment, DNS, hosting or external provider operation was executed.
- No live Supabase environment was accessed.
- The API intentionally returns unavailable rather than creating a project record that cannot be fulfilled.
- Future provisioning must be implemented as a lifecycle owned by the shared StartTechPro Projects domain and orchestrated by CONNECTOR—not as a separate CONNECTOR project/account subsystem.

**Next work package:** complete the table/column-level personal-data and financial-evidence classification; derive a reviewed retention matrix and account-closure lifecycle contract. Keep destructive deletion and automated closure disabled until legal/operator decisions and live-catalog verification are available.


---

## 17. WP-08 repository data classification — Principal, financial, content and evidence domains

**Classification document:** `docs/STARTTECHPRO_P0_DATA_CLASSIFICATION_AND_RETENTION_MATRIX.md`  
**Schema baseline:** migrations `001–018`, repository HEAD `70e25b1a8a02e0cc3b94033388a3dbf522e88999`  
**Classification commit:** `7e64df3cdf97491a73d64bd99b67ea39d6b70044`

### Work completed

- Classified the schema's direct identity/contact fields, stable and pseudonymous identifiers, financial/contractual records, customer-authored content, operational/security evidence, analytics and consent evidence.
- Recorded table/column-level fields for Auth/profile, wallet/ledger, payment/refund/subscription, partner/investment/licensing, projects/versions, tasks/agent executions, analytics, support/contact, notifications, audit and legal-consent tables.
- Identified JSONB/free-text/URL payloads as an unresolved content boundary requiring application-level payload inventory.
- Distinguished direct identifiers from pseudonymous identifiers; explicitly documented that NULLing a user FK or hashing an IP does not by itself anonymize the remaining record.
- Added a preliminary retention decision matrix without inventing statutory periods, legal bases or deletion SLAs.
- Recorded required ownership and tenant-isolation decisions for future Principal/Personal Account/Organization/Workspace scope.

### Key engineering conclusions

1. Financial and contractual evidence must remain reconciliable and tenant-isolated after access revocation or identity closure.
2. Projects, versions, prompts, agent input/output and files are customer content, not merely disposable provisioning metadata.
3. Analytics events currently include direct IP/user-agent fields and session identifiers; user_id nullification alone does not remove their linkability.
4. Support/contact text, JSONB payloads, audit details and provider metadata may contain additional personal data not inferable from column types.
5. Consent evidence without an Auth FK remains potentially linkable through Principal/scope IDs and correlation fields.
6. Backups, application logs, external processors and provider dashboards are outside the SQL migration baseline and require a separate inventory.

### WP-08 disposition

**Repository data classification: complete as a schema-derived inventory.**  
**Retention schedule: intentionally not approved.** The legal controller, jurisdiction, retention basis/periods, financial and contractual exceptions, customer-content rules, processor/backup behavior and deletion promises remain open decisions.

No migration, runtime behavior, RLS policy or production data was changed. No live Supabase catalog or external processor was queried. Account closure, destructive purge and provider deletion remain disabled.

### Next engineering action

Conduct an application-level data-flow inventory: identify every code path that writes to JSONB/free-text/URL fields, all logs and telemetry sinks, file/object storage and external provider records. Then reconcile that inventory with the data classes and design the shared Principal-to-Account ownership model. Do not implement purge or account closure before policy approval and live-catalog verification.


---

## 18. WP-09 application data-flow and logging audit

**Audit document:** `docs/STARTTECHPRO_APPLICATION_DATA_FLOW_AND_LOGGING_AUDIT.md`  
**Audited source HEAD:** `f400a4bdb92bc334cbc852e62bfb56baba77ba27`  
**Audit document commit:** `76b9371199a01919b39606502ee099861d9eca1c`

### Scope completed

- Traced the public contact intake route and its database-backed keyed-IP-hash rate limiter.
- Traced customer support ticket creation and retrieval.
- Traced analytics event writes, project/platform analytics reads and admin analytics.
- Inspected admin agent, audit, task and user API projections.
- Traced welcome delivery through the database idempotency record, SendPulse HTTP email API and Telegram Bot API.
- Inspected YooKassa payment creation, refund, webhook and wallet top-up paths for persisted provider evidence and logging behavior.
- Inspected project/list/live-editor/provisioning paths and the orchestrator logger.

### Confirmed source-level findings

1. Welcome Telegram notification template includes new user's name and email; the email service sends recipient address and HTML content to SendPulse.
2. Email/Telegram helpers log full provider response text on failure and return raw response bodies to callers.
3. Payment/refund handlers log provider IDs and response detail in selected error paths; financial records should retain canonical provider evidence while application logs should not duplicate raw payloads.
4. Admin agent API returns execution input/output; audit API returns details, IP and user-agent; task and support endpoints expose free text.
5. Analytics `trackEvent` accepts arbitrary metadata and session ID; admin analytics derives path/source from metadata without a central allowlist in the inspected helper.
6. Contact intake writes a client-asserted privacy boolean and version with a server timestamp; this is not equivalent to the immutable approved-document evidence in migration 018.
7. Contact intake trusts the first `x-forwarded-for` item unless the deployment proxy contract guarantees normalization.
8. The email helper comment says Yandex SMTP, while the implementation calls SendPulse's HTTP API. Actual vendor/account configuration remains unverified.
9. Sentry/DataDog/ELK are comments/TODOs in the orchestrator logger; no active integration was established by this audit.

### WP-09 disposition

**Repository application data-flow audit: complete for the inspected source paths.** It is a code-level trace, not proof of production provider use, actual transmissions or vendor contractual status. No code, database, provider configuration or external service was changed.

### Next engineering action — WP-10

Implement low-risk logging and outbound notification minimization with regression tests:
- replace raw SendPulse/Telegram error bodies with bounded safe error categories and correlation IDs;
- stop returning raw provider error bodies from helper functions;
- remove name/email from the default Telegram welcome notification (send a non-identifying event summary);
- remove raw provider response detail and direct personal identifiers from payment/refund application logs while preserving canonical financial records and correlation identifiers;
- verify no secrets, recipient identifiers or provider response bodies appear in captured logs.

Do not alter financial ledger semantics, provider idempotency, refund state transitions or external notification activation. Verify all callers and tests before changing helper contracts.


---

## 19. WP-10 implementation and verification — privacy-safe logs and notification minimization

**Verified implementation HEAD:** `bc7344101c6117860d736d2a4c47ad7626c2bf05`  
**GitHub Actions:** [CI run #475](https://github.com/Kostya513/starttechpro/actions/runs/50381108799) — completed successfully on the exact HEAD.

### Changes applied

| File | Change |
|---|---|
| `apps/portal/src/lib/safe-log.ts` | Adds a bounded safe-error logger with correlation IDs and allowlisted error codes/statuses; excludes messages, payloads, provider IDs and secrets. |
| `apps/portal/src/lib/safe-log.test.ts` | Verifies that sensitive error messages/details are not emitted. |
| `apps/portal/src/lib/email.ts` | Stops reading, logging and returning raw SendPulse rejection bodies; returns a bounded error code and correlation ID. |
| `apps/portal/src/lib/email.test.ts` | Verifies provider rejection bodies and network error text are not exposed. |
| `apps/portal/src/lib/telegram.ts` | Removes name/email from the default new-user notification and suppresses raw Telegram response bodies. |
| `apps/portal/src/lib/telegram.test.ts` | Verifies notification minimization and safe error handling. |
| `apps/portal/src/app/api/notifications/welcome/route.ts` | Uses the generic notification and records notification success only after a successful Telegram send. |
| `apps/portal/src/app/api/wallet/topup/route.ts` | Replaces raw provider/error logging with safe structured logging. |
| `apps/portal/src/app/api/yookassa/create-payment/route.ts` | Removes raw provider response details from application logs. |
| `apps/portal/src/app/api/yookassa/refund/route.ts` | Removes raw provider response details; normalizes cancellation/rejection reason; repairs string-literal syntax verified by CI. |
| `apps/portal/src/app/api/yookassa/webhook/route.ts` | Removes raw provider response details; normalizes cancellation reason; repairs string-literal syntax verified by CI. |

### Acceptance evidence

Both jobs in CI run #475 completed with conclusion `success`:

| Verification | Result |
|---|---|
| TypeScript validation | Passed |
| Unit tests | Passed |
| Lint | Passed |
| Production build | Passed |
| PostgreSQL migrations 001–018 | Passed |
| Audit RPC privilege isolation | Passed |
| Consent evidence and registration security | Passed |
| Payment/refund lifecycle and RLS invariants | Passed |
| Concurrent wallet/refund idempotency | Passed |

The first rerun exposed three malformed string literals in the refund/webhook cancellation normalization. Those were corrected in the two route files, and the full workflow passed on the resulting final HEAD above. The SQL job also passed independently.

### Security and compatibility boundaries

- Provider response bodies and raw network error messages are not copied into application logs or helper return values.
- The default Telegram new-user event no longer includes the user's name or email.
- The welcome notification's delivery timestamp now reflects the actual Telegram send result.
- Canonical provider identifiers and financial evidence remain in the financial domain records where needed for reconciliation; they are not duplicated into application logs.
- Refund/payment ledger semantics, idempotency keys and state-transition logic were not intentionally redesigned in this work package.
- Tests use mocks and CI's disposable PostgreSQL environment. No live YooKassa, SendPulse, Telegram, Supabase or production service was contacted.

**WP-10 disposition:** repository implementation is **accepted and CI-verified** on `bc7344101c6117860d736d2a4c47ad7626c2bf05`. This acceptance is limited to source code and CI validation; it does not establish provider configuration, live deployment, external transmission behavior or production log-sink configuration.


---

## 20. WP-11 audit and proposed remediation — analytics and version RPC trust boundaries

**Audit:** `docs/STARTTECHPRO_P0_RPC_TRUST_BOUNDARY_AUDIT.md`  
**Audit baseline:** WP-10 verified source HEAD `bc7344101c6117860d736d2a4c47ad7626c2bf05`  
**Status:** implementation accepted; CI #50384573651 completed successfully on exact implementation HEAD.

### Confirmed findings

- `public.track_event(...)` from migration 005 is `SECURITY DEFINER`, has no pinned `search_path`, uses an unqualified analytics table and has no explicit client/public EXECUTE revoke in migrations 005–018. Its parameters include caller-supplied Principal/project attribution and unrestricted metadata.
- No application RPC call to `track_event` was found. The existing Internal TypeScript `trackEvent` helper writes directly to `analytics_events` using the server-side service client; it is not the SQL RPC.
- `public.get_next_version_number(uuid)` from migration 004 is also `SECURITY DEFINER`, has no pinned `search_path`, uses an unqualified table and has no explicit client/public EXECUTE revoke in migrations 004–018.
- The observed caller is the Live Editor orchestrator using its server-only service client. The helper is used by `createCommit` and `rollbackToCommit`.
- Version allocation currently computes `MAX(version_number) + 1` separately from the subsequent insert. The unique constraint prevents duplicate persisted numbers but a concurrent caller may fail. The TypeScript helper also ignores the RPC error field and falls back to `Date.now()` when no value is returned.

### Proposed WP-11 implementation

1. Add migration `019_rpc_trust_boundary_hardening.sql`.
2. Recreate both functions as `SECURITY INVOKER`, pin `search_path = pg_catalog, pg_temp`, and schema-qualify table/type references.
3. Revoke execution from `PUBLIC`, `anon` and `authenticated`; grant only to `service_role`.
4. Preserve both SQL function signatures and the existing direct analytics write path; do not introduce a new RPC caller.
5. Make Live Editor version allocation fail closed on RPC error, null or invalid result instead of substituting a timestamp.
6. Add SQL privilege/definition/execution tests and focused Live Editor regression tests; run them in CI.

### Scope boundary

The `MAX + 1` allocation and later insert remain a separate transaction and are not made atomic by this ACL hardening. A subsequent work package must design an atomic create-version command with concurrency and idempotency tests. No account/workspace ownership redesign, analytics event schema redesign, live Supabase deployment or external provider operation is included.

**WP-11 disposition:** superseded by the implementation and acceptance record in section 21. The audit findings were remediated in migration 019 and the exact implementation HEAD passed both CI jobs.


---

## 21. WP-11 implementation — analytics and version RPC trust boundaries

**Implementation status:** accepted; exact implementation HEAD passed both CI jobs in GitHub Actions run #50384573651.  
**Implementation branch:** `connector/architecture-foundation`.

### Changes applied

| File | Change |
|---|---|
| `supabase/migrations/019_rpc_trust_boundary_hardening.sql` | Recreates `public.track_event` and `public.get_next_version_number` as `SECURITY INVOKER`; pins `search_path = pg_catalog, pg_temp`; schema-qualifies table/type references; revokes execution from `PUBLIC`, `anon`, and `authenticated`; grants execution only to `service_role`. |
| `supabase/tests/rpc_trust_boundary_security.sql` | Verifies exact signatures, PUBLIC/client ACL isolation, service-role grants, invoker security, pinned search paths, qualified references and trusted execution of both functions. |
| `packages/orchestrator/src/live-editor.ts` | Checks the RPC error field and rejects null, non-integer, unsafe or non-positive version numbers. Removes the `Date.now()` fallback; allocation failure now stops version creation/rollback before insert. |
| `packages/orchestrator/src/__tests__/live-editor.test.ts` | Adds regression coverage for RPC errors, invalid results and valid version allocation. |
| `.github/workflows/ci.yml` | Runs the new SQL trust-boundary test after migrations and the existing audit RPC test. |

### Compatibility and security boundaries

- Both SQL signatures and their argument names remain unchanged.
- No application caller was added for `track_event`; the existing TypeScript analytics write path remains unchanged.
- The Live Editor continues to use the server-only service client for version allocation.
- No financial ledger behavior, project ownership model, account/workspace model or analytics event schema was redesigned.
- The version allocation remains `MAX(version_number) + 1` followed by a separate insert. The unique constraint still prevents duplicate persisted numbers, but concurrent allocation can still cause an insert conflict. Atomic allocation/create remains a separate work package.
- The migration has not been deployed to a live Supabase project. CI uses a disposable PostgreSQL database; no production data or external service was accessed.

### Acceptance gates

WP-11 acceptance evidence — GitHub Actions run [#50384573651](https://github.com/Kostya513/starttechpro/actions/runs/50384573651), tied to exact implementation HEAD `a7fe05195090ea6a76c63e2671556928f0498b0c`: both jobs completed with `success`. TypeScript validation, unit tests, lint, production build, migrations 001–019, RPC trust-boundary SQL checks, consent checks, payment/refund lifecycle and concurrency checks all passed. Subsequent commit `5247cef238e54d0eff6c2cfdc580b55f52808180` only updates audit documentation. **WP-11 disposition: accepted and CI-verified; not deployed to live Supabase.**


---

## 22. WP-12 design — atomic project-version creation and idempotency

**Status:** design and source audit prepared; implementation not started.  
**Design branch:** `connector/architecture-foundation`.  
**Prerequisite:** WP-11 accepted; CI run [#50384573651](https://github.com/Kostya513/starttechpro/actions/runs/50384573651) passed both jobs.

### 22.1. Problem statement

WP-11 closed the RPC trust boundary and removed the unsafe timestamp fallback, but the current lifecycle still performs two independent requests:

1. `get_next_version_number(projectId)` calculates `MAX(version_number) + 1`;
2. the application inserts a row into `project_versions`.

Two concurrent requests can receive the same number. The unique constraint prevents duplicate persisted numbers but one operation fails instead of both creating valid sequential versions. A retry after a lost response can also create a second version because there is no request idempotency contract.

### 22.2. Source facts and compatibility

- `project_versions` has `UNIQUE(project_id, version_number)`, `project_id` references `projects`, and `parent_version_id` references a version.
- `projects` is the existing per-project ownership/root row. Locking this row provides a stable serialization key without introducing a new account/workspace model.
- The inspected Live Editor module has two write paths: `createCommit` and `rollbackToCommit`. Both currently allocate a number and insert separately.
- The Portal Live Editor versions API inspected in this audit is read-only.
- No schema, finance, project ownership or deployment redesign is needed for this work package.

### 22.3. Proposed database design

1. Add a server-only idempotency receipt table keyed by `(project_id, idempotency_key)`. It stores the normalized request payload and the resulting `project_version_id`. The same key with the same payload returns the original version; reuse with a different payload is rejected.
2. Add a `BEFORE INSERT` trigger on `public.project_versions`. It locks the owning `public.projects` row with `FOR UPDATE`, verifies the project exists, and assigns `COALESCE(MAX(version_number), 0) + 1` while that lock is held. This makes number allocation and row insertion one database transaction and also protects any remaining direct insert path from the same-project race.
3. Add a single `public.create_project_version(...)` RPC. It is `SECURITY INVOKER`, pins `search_path = pg_catalog, pg_temp`, qualifies every object, and is executable only by `service_role`. It locks the project row before checking the idempotency receipt, validates that an optional parent belongs to the same project, inserts the version, records the receipt, and returns the persisted row as one transaction.
4. Keep `UNIQUE(project_id, version_number)` as the final invariant. Do not remove or weaken it.
5. Retain `get_next_version_number(uuid)` temporarily for compatibility, but document it as advisory/deprecated and remove all application write dependencies on it. No new code may use a read-then-insert allocation sequence.

### 22.4. Application changes

- Replace the Live Editor's separate RPC allocation plus table insert with one call to `create_project_version`.
- Require a caller-supplied stable UUID idempotency key for externally retryable create operations. Internal callers must generate the key once per logical operation and reuse it across retries; do not generate a fresh key for every retry.
- Route both normal commits and rollback commits through the same atomic command.
- Verify the rollback target belongs to the requested project before copying its content.
- Preserve current version fields, status semantics, parent linkage, file snapshots and RAG context. Do not activate real deployment or billing behavior.

### 22.5. Required regression and concurrency tests

- Two concurrent different-key creates for one project both succeed and receive distinct sequential numbers.
- Two concurrent identical requests with the same key return the same version ID and create exactly one row.
- Same idempotency key with a different payload is rejected without creating another row.
- Different projects allocate independently.
- A missing project and a parent version belonging to another project are rejected.
- A failed transaction leaves neither a version row nor an idempotency receipt.
- Authenticated/anon roles cannot execute the server-only RPC; service_role can.
- Existing read history and Live Editor mapping remain compatible.
- CI must run migrations, SQL idempotency tests and a real multi-connection concurrency script against disposable PostgreSQL.

### 22.6. Scope exclusions and acceptance

No changes to finance, wallet, pricing, deployment providers, Account/Workspace architecture, project ownership semantics or production database configuration. No live Supabase deployment.

WP-12 is not implemented yet. The design is ready for architectural approval; implementation begins only after approval.

---

## 23. WP-12 implementation — atomic project-version creation and idempotency

**Implementation status:** accepted; both CI jobs passed on implementation/test HEAD \`c413847853e4cd4b1534eb3f7095f81e29255340\`.  
**GitHub Actions:** [CI run #498](https://github.com/Kostya513/starttechpro/actions/runs/50392973632).  
**Implementation branch:** \`connector/architecture-foundation\`.

### Changes applied

| File | Change |
|---|---|
| \`supabase/migrations/020_atomic_project_version_creation.sql\` | Adds private idempotency receipts, the serialized version-number trigger and the server-only atomic create RPC. |
| \`supabase/tests/project_version_atomicity.sql\` | Verifies RPC permissions, same-key replay, payload mismatch rejection, parent/project validation, independent project sequences and direct-insert trigger behavior. |
| \`supabase/tests/project_version_concurrency.sh\` | Uses independent PostgreSQL connections to verify simultaneous distinct-key creation yields versions 1 and 2, and same-key retries return one version ID and create one row. |
| \`packages/orchestrator/src/live-editor.ts\` | Routes \`createCommit\` and \`rollbackToCommit\` through one \`create_project_version\` RPC. Removes the application-side read-then-insert allocation sequence. |
| \`packages/orchestrator/src/__tests__/live-editor.test.ts\` | Verifies one-RPC creation, stable idempotency-key forwarding, fail-closed behavior and invalid-result rejection. |
| \`.github/workflows/ci.yml\` | Adds the SQL atomicity test and multi-connection concurrency script to database CI. |

### Database invariants

- \`project_versions\` retains \`UNIQUE(project_id, version_number)\`.
- Every insert takes a row lock on its owning \`projects\` row in a narrowly scoped trigger and receives the next version number inside the insert transaction. The trigger also protects legacy/direct insert paths.
- \`create_project_version\` is \`SECURITY INVOKER\`, pins \`search_path\`, validates project and parent ownership, serializes by project row, creates the version and its idempotency receipt in one transaction, and is executable only by \`service_role\`.
- The receipt key is \`(project_id, idempotency_key)\`. A replay with the same normalized payload returns the original version; a different payload under the same key is rejected.
- The legacy \`get_next_version_number(uuid)\` remains server-only for compatibility and is documented as advisory/deprecated. No Live Editor write path calls it.
- Idempotency keys are UUIDs. Callers that need retry safety across separate invocations must supply and reuse the same key; omitted keys are generated once for that invocation.

### Compatibility and scope

- Existing version fields, enum values, parent links, JSON snapshots, statuses and history reads are preserved.
- Rollback now verifies that the target version belongs to the requested project before copying it.
- No Account/Workspace redesign, financial ledger change, provider activation, deployment change or live Supabase migration is included.
- The migration has not been deployed to a live Supabase project. All database checks used disposable CI PostgreSQL.

### Acceptance evidence

CI run #498 completed with conclusion \`success\` on exact HEAD \`c413847853e4cd4b1534eb3f7095f81e29255340\`:

| Verification | Result |
|---|---|
| Migrations 001–020 | Passed |
| Existing audit RPC, consent and financial lifecycle checks | Passed |
| WP-12 RPC privilege and atomicity tests | Passed |
| Direct-insert numbering trigger regression | Passed |
| Concurrent distinct-key version creation | Passed |
| Concurrent same-key idempotent retries | Passed |
| TypeScript validation | Passed |
| Unit tests | Passed |
| Lint | Passed |
| Production build | Passed |

**WP-12 disposition:** accepted and CI-verified. Not deployed to live Supabase.


---

## 24. WP-13 account-closure runtime audit and proposed safe boundary

**Audit document:** `docs/STARTTECHPRO_P0_ACCOUNT_CLOSURE_RUNTIME_AUDIT.md`  
**Audited source HEAD:** `29e050da1323120aa6e1494d25ad6ba3b47eba96`  
**Audit commit:** `3b564105c5eb13c6c350699b9c134dd2b0e8300c`  
**Status:** read-only audit complete; WP-13A design awaits architectural approval.

### Findings

- Reconfirmed destructive Auth-user cascades across wallets, wallet ledger, projects, payments, subscriptions, partner economics, investments, licenses and notification delivery state.
- Project cascades can also remove project versions, investments, analytics events and analytics snapshots.
- Refund rows retain `ON DELETE RESTRICT` against payments; this can block some deletions but does not define a safe closure process.
- Wallet `refund_debt` and ledger repayment evidence make account deletion especially unsafe while obligations remain.
- Consent events have no Auth FK, but their Principal UUID remains linkable/pseudonymous and needs an approved retention basis.
- Inspected Portal profile/settings, Internal admin users API and Internal users page: these surfaces provide profile/password/sign-out and read-only user listing, not an account-closure workflow. This is a bounded source inspection, not proof about external Supabase dashboard operations, scripts or live configuration.
- No live database catalog, provider console, external processor or production data was accessed.

### Proposed WP-13A — non-destructive closure foundation

1. Define one shared StartTechPro Identity/Account closure state machine; CONNECTOR must consume it rather than create a parallel identity system.
2. Introduce authenticated, confirmed, idempotent closure requests and a durable assessment/decision record only after legal and data-owner decisions are approved.
3. Separate access disablement from identity erasure and data purge.
4. Block unsafe closure while payment/refund operations, refund debt, subscriptions, commissions, investments, licenses, support cases or active projects remain unresolved.
5. Preserve Principal references, legacy `user_id` ownership, all financial evidence, project history and consent evidence.
6. Add regression tests proving closure request/disablement does not delete or mutate financial, project or legal evidence.
7. Exclude FK changes, Auth deletion, anonymization and purge from WP-13A.

### Explicit blockers for destructive retention work

Legal controller/entity, jurisdiction, retention basis/period by data class, project transfer/export rules, financial obligation policy, legal holds, processor/backup behavior and a verified live PostgreSQL catalog are still unavailable. No retention periods or legal bases are to be invented.

**WP-13 disposition:** repository audit complete; implementation not started. Keep account deletion, automated closure and destructive purge disabled pending approval. WP-13A is ready for architectural review; WP-13B (retention/purge) remains blocked.


---

## 25. WP-13A technical design — non-destructive account closure foundation

**Design document:** `docs/STARTTECHPRO_WP13A_ACCOUNT_CLOSURE_TECHNICAL_DESIGN.md`  
**Design baseline:** `4898f9cec983fa1193ade44cc15877a7fd8ee673`  
**Design commit:** `5894034016294a77826dad532b3b8ff055afe8a8`  
**Status:** technical design prepared; implementation not started.

### Confirmed integration constraints

- `auth.users` remains the Principal and `profiles` remains its extension; no parallel Account/Identity domain is introduced.
- Existing registration has independent Auth triggers for wallet and profile/consent. Lifecycle initialization must be additive and must not replace them.
- Portal middleware explicitly bypasses API paths; it cannot be the only access gate.
- RLS does not constrain service-role clients. Every privileged API mutation path needs an explicit lifecycle guard.
- Existing Auth cascade FKs remain in place. A new backfilled `principal_lifecycle` FK with `ON DELETE RESTRICT` is proposed as a fail-closed barrier that blocks Auth deletion before any cascade executes.
- Closure request and withdrawal are separate from session revocation, obligation settlement, final closure and erasure.

### Proposed implementation contract

- Add `principal_lifecycle` (one row per Auth Principal, backfilled and maintained by an additive Auth INSERT trigger).
- Add idempotent `account_closure_requests` with one open request per Principal and append-only transition evidence.
- Request/withdraw RPC derives the actor from `auth.uid()`; browser cannot supply Principal ID, lifecycle state, reviewer or timestamps.
- Accepted request transitions to `closure_requested`, preserves read access needed for closure review, and blocks new business mutations.
- Enforce gates in both authenticated RLS and all service-role API mutation paths. Middleware-only or RLS-only enforcement is insufficient.
- No Auth deletion, data erasure, anonymization, FK cascade changes, automatic refunds/transfers or legal retention periods in WP-13A.
- Admin review remains unavailable until a canonical staff authorization domain is verified.

### Acceptance requirements

Full inventory of RLS policies and privileged mutation routes; SQL tests for FK RESTRICT, request idempotency/concurrency, self-only actor binding, withdrawal, denied direct writes, mutation gates and unchanged financial/project/consent evidence; route tests for all service-role paths; complete CI.

**Disposition:** technical design is documented. Implementation is gated on completion of the privileged mutation/RLS inventory and proof that every mutation path can enforce the lifecycle state. No migration or application code has been changed in this design iteration.


### WP-13A design refinement — full source route/RLS snapshot

**Inventory/design update:** `b1c7e88310859aac9ca4de222a16ad8b83dbf8e8`.

- Reviewed final RLS and grants in migrations 001–020, including profile column grants, project/version write policies, analytics event insert, support ticket insert and explicit client revokes on payments, wallets, consent, refunds and internal receipts.
- Reviewed all 25 API route files discovered in the repository tree.
- Classified user-originated service-role writes (partner claim, partner stats' GET side effect, wallet balance's GET side effect, welcome notification, top-up/payment creation, user refund), read-only service-role routes, provider-originated YooKassa webhook settlement, admin APIs and public contact intake.
- Critical correction: a blanket service-role deny would break legitimate settlement of existing payments/refunds. Webhook/reconciliation operations must remain explicitly system-originated and narrowly allowlisted, while user-originated service-role operations must be lifecycle-gated.
- Identified two GET handlers with write side effects (`partner/stats` creates partner code; `wallet/balance` can create wallet). They must be blocked during closure or refactored to read-only semantics; missing wallet should be treated as an integrity error rather than silently created during a read.
- Portal middleware bypasses all API paths, confirming it cannot be the only gate.

**Implementation status remains not started.** The technical design is now refined with the complete repository route/RLS classification. Next: implement the narrow lifecycle data model, FK RESTRICT barrier, request/withdraw RPC and direct-write gates; then integrate service-role user-route guards while preserving provider settlement and admin authorization. If full coverage cannot be proven, keep the package split and do not claim global access restriction.


### WP-13A implementation status — code and regression suite added

**Implementation snapshot:** commit `3451fd2150b271629024e19b7601f6db764e46af` (documentation snapshot; code commits precede it). CI is being rerun against the final implementation/docs HEAD.

Implemented:
- migration `021_account_closure_foundation.sql`: Principal lifecycle backfill and Auth INSERT trigger; Auth FK `ON DELETE RESTRICT`; closure request/event tables; self-bound authenticated request/withdraw RPCs; RLS read boundaries and restrictive write gates;
- authenticated API `/api/account/closure` and Settings UI controls;
- server-only lifecycle guard for user-originated service-role operations;
- guard integration for partner claim/code creation, welcome notification, wallet top-up and subscription payment creation;
- wallet balance GET made read-only (no wallet creation side effect);
- YooKassa provider webhook settlement remains allowed for existing obligations; admin refund route remains under separate admin authorization;
- SQL regression suite `supabase/tests/account_closure_foundation.sql` and helper tests `principal-lifecycle.test.ts`;
- CI step executes the new SQL suite after registration consent fixtures.

**Initial CI feedback:** migration 021 applied successfully; TypeScript validation, unit tests and lint passed. The first SQL test run exposed that the duplicate-open-request path returned the lifecycle-state error before the expected conflict. The migration was corrected to detect an existing open request before the state check. The test and full CI are being rerun; no acceptance claim until the final HEAD is green.

**No deployment:** migration 021 has not been applied to any live Supabase instance. No production Auth Principal, wallet, ledger, payment, refund, project or consent record has been modified.

**Remaining acceptance gates:** final CI green; inspect final branch diff and source branch immutability; verify that route-level user mutation guards and RLS policies are represented by tests. Admin review, access revocation, final closure, erasure and WP-13B remain out of scope.


### WP-13A — ACCEPTED

**Tested code HEAD:** `5db93a0a8fbfff39aba6bacade64e64da60bb953`  
**CI:** [Run #50395730167 — successful](https://github.com/Kostya513/starttechpro/actions/runs/50395730167)

Acceptance evidence:
- Migrations 001–021 applied successfully to disposable PostgreSQL.
- Existing audit RPC, analytics/version trust boundary and consent evidence tests passed.
- WP-13A SQL tests passed: Auth lifecycle initialization, registration trigger compatibility, confirmation requirement, idempotent request replay, duplicate-open conflict, self-only withdrawal, read preservation, blocked authenticated inserts/updates, restore after withdrawal, Auth deletion RESTRICT and unchanged wallet/ledger/project/consent evidence.
- Existing payment/refund lifecycle and concurrent wallet/refund tests passed.
- Existing atomic project-version and concurrency tests passed.
- TypeScript, unit tests, lint and production build passed.

**Scope accepted:** repository implementation and CI verification only. Migration 021 is not deployed to live Supabase. No production user or data was changed. No external Auth settings, provider settings, session revocation, final closure, anonymization, legal retention period or purge were activated.

WP-13B remains blocked by the previously documented legal, ownership, retention and live-catalog prerequisites.


---

## 26. WP-14A — privileged Principal Lifecycle enforcement

**Design/acceptance document:** `docs/STARTTECHPRO_WP14A_PRIVILEGED_PRINCIPAL_LIFECYCLE_ENFORCEMENT.md`  
**Migration:** `supabase/migrations/022_principal_lifecycle_privileged_guards.sql`  
**Tested code HEAD:** `d224eaa449139336438f34b9b97e8c50b2c48a60`  
**CI:** [Run #50399250185 — successful](https://github.com/Kostya513/starttechpro/actions/runs/50399250185)  
**Status:** ACCEPTED.

### Implemented

- Added server-side orchestrator guards in `packages/orchestrator/src/principal-lifecycle.ts`. Project ownership is resolved from the canonical `projects.user_id`, not inferred from caller-supplied identity.
- Integrated lifecycle and ownership checks into Live Editor version creation, rollback, preview, merge and A/B entry points.
- Reworked the existing version-number trigger to reject direct inserts for non-active Principals; added UPDATE/DELETE guards for project-version history.
- Recreated `create_project_version` while preserving `SECURITY INVOKER` and its signature. It now obtains a transaction-scoped Principal row lock through the narrowly granted `lock_principal_lifecycle_state(uuid)` definer helper. Existing idempotent replays remain read-only and return the original row.
- Hardened the existing `deduct_wallet_atomic` path. New debits require an existing active Principal and hold the lifecycle row lock through the transaction. The internal debit implementation is not directly executable by service roles; the public RPC remains service-role-only.
- Added database INSERT guards for new payment intents, partner codes and partner referrals. Existing payment UPDATEs remain available for provider settlement, and payment ownership cannot be reassigned.
- Updated partner claim API to reject referrals for a closing partner. Signup remains available if an optional referrer is closing: the referral edge is skipped rather than failing new account registration.
- Kept YooKassa settlement/refund RPCs and system credit operations separate from new user-initiated debits. No unverified White Label royalty or AI-usage debit bypass was introduced; trusted source-ledger evidence is still required before those obligations can be settled after closure.

### Regression and CI evidence

- SQL regression verifies privileged project-version INSERT/UPDATE/DELETE and atomic version RPC are blocked while closure is pending.
- SQL regression verifies new privileged wallet debits, payment intents, partner codes and partner referrals are blocked while closure is pending.
- SQL regression verifies provider updates to an existing payment still succeed and preserves wallet, ledger, project, payment and consent evidence.
- Existing atomic project-version idempotency and concurrency tests pass with `service_role`.
- Existing payment/refund lifecycle, wallet/refund concurrency, audit RPC, consent, TypeScript, unit tests, lint and production build all pass.

### Scope and non-deployment

WP-14A is accepted as repository implementation and disposable PostgreSQL CI verification. Migration 022 has not been deployed to live Supabase. No production Auth user, financial record, project, provider, session or account lifecycle state was modified.

**Remaining work:** external worker/cron inventory outside this repository is not proven. Trusted source ledgers for accrued AI usage and White Label royalty, staff authorization review, and destructive closure/retention work remain separate tasks with their existing prerequisites. WP-13B remains blocked.


---

## 27. WP-15 — ecosystem-wide Financial Obligation Ledger

**Architecture specification:** docs/STARTTECHPRO_WP15_FINANCIAL_OBLIGATION_LEDGER_SPECIFICATION.md  
**Specification commit:** 8eaa8b2fcbd97969833502d56b18625836b71cdc  
**Status:** WP-15A specification prepared; no implementation started.

### Approved architecture decisions

- One Financial Obligation Ledger for the entire StartTechPro ecosystem, implemented inside the Billing & Finance bounded context.
- Existing Finance remains the only source of truth for actual money movement: wallet balances, wallet_transactions, payment/refund settlement and related financial records.
- FOL records verified source evidence, approved calculation policy/version, immutable obligation snapshots, adjustments and settlement references. It is not a second wallet or money ledger.
- Existing Principal IDs and ownership remain canonical. No parallel Identity, Account or Finance system is introduced.
- All new wallet debits continue through the WP-14A Principal lifecycle gate. No AI/White Label debit bypass is allowed.
- Historical financial records are not automatically backfilled or recalculated; no duplicate charge or credit may be created during adapter migration.

### Audit findings driving the design

- Current AI billing accepts caller-provided model/token aggregates and calculates a charge in processDailyAICosts; the inspected orchestrator still simulates agent execution and blocks production execution without a real LLM provider.
- Current AI rate constants have not been established as approved, versioned commercial policy; unknown models currently fall back to a default rate.
- Current processWhiteLabelRoyalty accepts clientRevenue as a function argument and reads a mutable white_label_licenses.royalty_rate. The inspected repository did not establish a canonical client revenue/payment source or immutable contract terms history.
- Existing subscription settlement creates partner commission wallet credits inside process_yookassa_payment; refund settlement reverses commissions proportionally. FOL migration must preserve this transaction and reversal behavior without double credit.
- Existing payment/refund lifecycle, wallet atomicity, refund debt and WP-14A lifecycle guards are compatibility constraints, not replacement targets.

### Target data model

- financial_source_events — immutable, idempotent normalized source evidence;
- financial_pricing_policies — immutable approved policy revisions and effective periods;
- financial_obligations — debtor/creditor, amount, currency, policy snapshot and state;
- financial_obligation_items — calculation line items linked to source events;
- financial_obligation_adjustments — append-only corrections;
- financial_obligation_settlements — idempotent attempts linked to authoritative wallet/payment records;
- financial_obligation_events — append-only lifecycle history.

### Implementation sequence

1. WP-15B: additive SQL schema, constraints, FK RESTRICT, RLS, grants, narrow RPC and SQL security tests — accepted.
2. WP-15C: deterministic, versioned calculation engine and normalized evidence validation — accepted.
3. WP-15D: trusted policy repository reader, authenticated source-adapter boundary and engine-result-only obligation writer. This integration must not activate AI Usage or White Label.
4. WP-15E: AI Usage source adapter, only after a real provider runtime, authenticated billable evidence and approved versioned tariffs exist.
5. WP-15F: White Label revenue adapter, only after canonical client payment evidence, immutable license terms and an approved royalty base exist.
6. WP-15G: Finance settlement integration with idempotency, unknown-outcome reconciliation and WP-14A lifecycle preservation.
7. WP-15H: source-by-source migration of subscriptions, partner commissions and other approved domains, only after proving no double accounting.
8. WP-15I: worker/reconciliation operations after the actual runtime/cron environment, authorization model and operational ownership are verified.

### Release gates and non-goals

- No live Supabase deployment, external provider activation, real AI billing, White Label royalty collection or self-service billing activation.
- No automatic debit for a Principal in closure_requested; previously accrued obligations remain recorded and unsettled unless a separately approved policy permits a later action.
- No invented AI rates, White Label royalty base, tax/FX rules, retention periods, write-off authority or post-closure collection policy.
- Investment/dividend/payout flows remain gated by separate commercial, legal and operational decisions.
- Worker/cron availability is not assumed; automated processing cannot be enabled until verified.

**WP-15A disposition:** architecture and technical plan documented. WP-15B was subsequently implemented and accepted; see its acceptance record below. No live Supabase deployment, provider activation or production financial record modification occurred.

### WP-15B — implementation and security foundation (ACCEPTED)

**Acceptance record:** `docs/STARTTECHPRO_WP15B_IMPLEMENTATION_AND_SECURITY_ACCEPTANCE.md`  
**Migration:** `supabase/migrations/023_financial_obligation_ledger_foundation.sql`  
**Security tests:** `supabase/tests/financial_obligation_ledger_security.sql`  
**Concurrency tests:** `supabase/tests/financial_obligation_ledger_concurrency.sh`  
**Tested code HEAD:** `d4480ce9bbf03ecf1033c1ec1f01a7417799b4a7`  
**CI:** [Run #50405758979 — successful](https://github.com/Kostya513/starttechpro/actions/runs/50405758979)  
**Status:** ACCEPTED.

Implemented seven FOL tables, source-event and obligation idempotency, policy snapshots and immutability, line-item validation, settlement-intent reservation, append-only evidence/history, Principal/Project/Finance FK RESTRICT protections, RLS, least-privilege grants and narrow server-only RPCs.

CI applied migrations 001–023 and passed FOL security/idempotency and concurrency tests, existing audit/consent/account-closure/payment/refund/wallet/project-version regression suites, TypeScript, unit tests, lint and production build.

**Important boundary:** settlement RPC creates a pending intent only. It does not move money. Existing Finance remains the sole source of truth for monetary movement. No AI Usage/White Label adapter, automatic charge, historical backfill or production worker was activated.

Migration 023 is not deployed to live Supabase. No production user, financial record, provider or production setting was modified.

**Next WP:** WP-15C — deterministic, versioned calculation engine and evidence validation. WP-15C remains a pure calculation/evidence layer; it must not activate unapproved tariffs or perform wallet/payment operations.

### WP-15C — deterministic calculation engine (IMPLEMENTED AND ACCEPTED)

**Design:** `docs/STARTTECHPRO_WP15C_DETERMINISTIC_CALCULATION_ENGINE_DESIGN.md`  
**Acceptance record:** `docs/STARTTECHPRO_WP15C_IMPLEMENTATION_AND_CI_ACCEPTANCE.md`  
**Tested code HEAD:** `f27780fed68407fde08ac12182a7b72b1f86db39`  
**CI:** [Run #50470942670 — successful](https://github.com/Kostya513/starttechpro/actions/runs/50470942670)  
**Status:** ACCEPTED for the pure calculation and normalized evidence-validation scope.

Implemented `packages/financial-engine` (`@starttechpro/financial-engine`) with exact decimal-string/BigInt/rational arithmetic, PostgreSQL numeric boundaries, explicit rounding modes, canonical JSON and SHA-256 digests, strict evidence validation, exact-one approved policy resolution and a closed calculator registry (`unit_rate.v1`, `percentage_of_basis.v1`, `fixed_amount.v1`).

V1 is restricted to RUB/two minor-unit decimal places and quantity precision up to eight fractional digits. Unknown policy, source schema, unit, calculator, engine version or currency fails closed. Fifteen dedicated regression tests passed. CI passed dedicated package type validation/tests, repository-wide TypeScript, unit tests, lint, production build, migrations 001–023 and all existing SQL security/concurrency/payment/project-version regression tests.

A pre-existing time-dependent fixture in the FOL concurrency script was made deterministic by setting the test policy effective start to `2026-01-01T00:00:00Z`; the full subsequent CI run passed.

**Security boundary:** SHA-256 digests provide content integrity, not cryptographic authentication or proof of provider origin. The initial platform normalized schemas do not authenticate external provider events. Trusted policy loading and authenticated source adapters remain future work.

**Not activated:** no tariffs or policies were approved/seeded; no AI Usage or White Label adapters; no legacy billing changes; no obligation writer or Finance RPC integration; no settlement, wallet/payment operation, worker, cron, live migration or production configuration change.

WP-15D.1 and WP-15D.2 subsequently completed this integration foundation; see `docs/STARTTECHPRO_WP15D2_IMPLEMENTATION_AND_CI_ACCEPTANCE.md`. AI Usage and White Label remain separate gated work packages.


### WP-15D.1 — trusted FOL integration audit (COMPLETE)

**Audit record:** `docs/STARTTECHPRO_WP15D1_TRUSTED_FOL_INTEGRATION_AUDIT.md`  
**Audited HEAD:** `63e2e2e9fad68d795a569cb5501b2d3b223f9c2a`  
**Status:** read-only audit complete; WP-15D.2 subsequently approved, implemented and accepted.

Key findings:
- WP-15C has no runtime consumer or obligation writer.
- FOL policy rows are readable by service_role, but there is no controlled application policy approval workflow; no policy authoring or approval is to be invented in WP-15D.
- `record_financial_source_event` is service_role-only but accepts caller-supplied verification_method and sets verified_at unconditionally. Only a trusted adapter may call it after independently verifying the source.
- WP-15B SQL evidence digest and WP-15C TypeScript evidence digest use different canonical projections. They must be separately typed or unified through a versioned shared hash contract and golden vectors.
- `create_financial_obligation` enforces storage/idempotency invariants but does not recalculate the formula. The trusted server writer must keep engine calculation and RPC write in one internal path.
- WP-15C calculation lines need an explicit sourceEventId field; parsing it from lineKey is prohibited.
- Existing AI Usage and White Label billing inputs are caller-supplied and not trusted evidence. Existing YooKassa/subscription/partner commission settlement must not be duplicated in FOL without a separate accounting migration plan.

**WP-15D.2 implementation and acceptance:** see `docs/STARTTECHPRO_WP15D2_IMPLEMENTATION_AND_CI_ACCEPTANCE.md`. The shared `packages/financial-ledger` package, static trusted-adapter registry, server-only Supabase adapter, strict approved-policy mapper, dual-digest verification, persisted source-event read-back and engine-result-only obligation writer are implemented and accepted on HEAD `586d3e65f6716b1d036718aa73a7017ebb0b8053`; CI [#50480112044](https://github.com/Kostya513/starttechpro/actions/runs/50480112044) passed.

The database policy parameter envelope is `{ calculatorId, roundingMode, values }`. Every calculation line now has explicit `sourceEventId`. The source event's database digest and engine digest remain distinct; read-back evidence is checked against the trusted adapter draft before the obligation RPC.

**Scope limits remain:** no production source adapter, approved commercial policy, tariff seed, policy approval workflow, AI Usage/White Label/YooKassa billing integration, legacy billing redirection, settlement, wallet/payment operation, worker/cron, public API or production deployment. No migration was needed or added; no live Supabase or production data was changed.

**WP-16.1 audit:** completed; see `docs/CONNECTOR_WP16_1_CURRENT_STATE_AND_INTEGRATION_AUDIT.md` (audited HEAD `ad8b7acc5f350b0db4a404717cb305ed48ea38c1`). The audit confirms that CONNECTOR is architecturally positioned inside StartTechPro but no durable Core/Task Runtime, Model Router, governed Agent Registry, Policy/Tool Gateway, Local Agent or Computer Use runtime has been implemented. Existing `packages/orchestrator` is a mixed legacy/demo package and must not be promoted wholesale.

**Next:** WP-16.2 — consolidate and technically approve canonical runtime contracts, shared domain ownership, state machines, policy/approval boundaries, device/command contracts, migration strategy, test gates and first hybrid vertical slice. WP-16.2 is design/plan only; no runtime code or migration before its technical plan is reviewed and approved.


## 29. WP-16.2 — CONNECTOR Core & Runtime contract consolidation (APPROVED)

**Technical plan:** `docs/CONNECTOR_WP16_2_CORE_RUNTIME_CONTRACT_CONSOLIDATION_AND_TECHNICAL_PLAN.md`  
**Basis:** WP-16.1 read-only audit at `c91fcf1dd35473213ed115343800e483087f7765`.

The plan reconciles the conflicting canonical-model and P0 ERD table names, shared Identity/Account/Workspace ownership, Task state vocabulary, policy/approval names, artifact/device ownership, application ports, event/idempotency/lease semantics and the first hybrid vertical slice. It proposes the internal package boundary `packages/ecosystem-runtime`, with a later `packages/local-agent-runtime` after a desktop OS spike.

**Status:** APPROVED on 19 December 2026 as the architecture and implementation direction. No runtime code, migration, route, provider, device or external infrastructure was authorized by WP-16.2 itself.

**Approval scope:** canonical ownership/naming, task/step/attempt/device-command state machines, shared policy/approval boundary, application ports, first hybrid vertical slice and phased implementation gates. Any physical schema, migration, external provider, OS or infrastructure activation requires its own review and approval.


## 30. WP-17.1 — Ecosystem Runtime pure domain foundation (PROPOSED)

**Technical plan:** docs/CONNECTOR_WP17_1_ECOSYSTEM_RUNTIME_PURE_DOMAIN_TECHNICAL_PLAN.md  
**Architecture baseline:** approved WP-16.2; internal package packages/ecosystem-runtime.

WP-17.1 proposes a pure TypeScript domain package for Task, ExecutionPlan, Step, Attempt and TaskEvent, with immutable aggregates, canonical state machines, deterministic Plan graph validation, event contracts, typed domain errors and a required-postcondition success gate.

**Status:** technical implementation plan prepared; awaiting explicit approval before code changes.

**Scope limits:** no database schema/migration, persistence, API, queue/worker, provider, Policy/Approval service, Tool Gateway, Account/Workspace implementation, Finance, legacy orchestrator changes, Local Agent or Computer Use. Existing ecosystem-v1 remains protected.

**Next:** after approval, implement only the pure domain package, dedicated tests, architecture-boundary validation, workspace lockfile and CI integration. Durable Task Runtime is WP-17.2 and requires separate design/acceptance.
