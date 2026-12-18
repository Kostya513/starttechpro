# StartTechPro — Data Classification and Retention Matrix (Repository Baseline)

**Date:** 18 December 2026  
**Status:** schema-derived classification; retention decisions deliberately unresolved  
**Branch:** `connector/architecture-foundation`  
**Baseline HEAD:** `70e25b1a8a02e0cc3b94033388a3dbf522e88999`  
**Source:** Supabase migrations `001–018`  
**Scope:** direct identifiers, account-linked data, financial evidence, operational/user content, pseudonymous identifiers and retention dependencies

## 1. Purpose and limitations

This document converts the repository schema audit into a table/column-level preliminary data classification. It is an engineering inventory to support the shared StartTechPro Identity, Account, Projects, Finance, Support, Analytics and Trust domains.

It is **not** a legal opinion, approved retention schedule, live-database inventory, processor inventory or statement that every listed column currently contains real personal data. JSONB/text payloads may contain additional personal or confidential data depending on application behavior.

No retention period, legal basis, jurisdictional conclusion or deletion SLA is invented here. Those decisions require the responsible operator/data controller and qualified counsel. Until then, account deletion and automated purge must remain disabled.

## 2. Classification vocabulary

| Class | Meaning | Examples |
|---|---|---|
| **D1 — Direct identity/contact** | Directly identifies or contacts a person | email, name, phone, raw IP address |
| **D2 — Linkable identity** | Stable or pseudonymous identifier that can be linked to a person/account | Auth UUID, principal UUID, session ID, keyed IP hash, referral code |
| **F1 — Financial/contractual evidence** | Monetary, settlement, ownership, contractual or tax/accounting-relevant record | wallet ledger, payment/refund, subscription, investment, license, commission |
| **C1 — User/customer content** | User-authored or customer-owned content that may contain personal/confidential data | support message, project description, source files, prompts, AI output |
| **O1 — Operational/security evidence** | Logs, security events, diagnostics and service delivery metadata | audit event, execution record, error, delivery status |
| **A1 — Analytics/behavior** | Behavioral or usage data, potentially linkable | event, session, visitor aggregates, traffic source |
| **L1 — Legal/consent evidence** | Evidence of legal document revision and a purpose-specific decision | consent intent, consent event, document hash |
| **T1 — Transient control data** | Abuse prevention, rate limiting and short-lived operational state | request counter, pending token state |

Classes can overlap. For example, a payment row is F1 and D2; a support ticket is C1, D2 and O1.

## 3. Table/column classification

### 3.1 Identity and profile

| Table / columns | Class | Data and linkage | Engineering treatment |
|---|---|---|---|
| `auth.users` — `id`, `email`, provider identity fields, `raw_user_meta_data`, `created_at`, `last_sign_in_at` | D1, D2, O1 | Authentication principal, contact address, provider identifiers and untrusted signup metadata | Treat as the authentication Principal source only. Do not equate it with the future canonical Account. Inventory provider-managed fields and auth logs separately. |
| `profiles.id`, `email`, `full_name`, `phone` | D1, D2 | Profile/contact attributes directly linked to Auth principal | Separate access disablement from erasure. Ordinary authenticated update is restricted to `full_name` and `phone`; consent projections are server-controlled. |
| `profiles.accepted_*_at`, `accepted_*_version` | L1, D2 | Legacy compatibility projections of offer/privacy/newsletter decisions | Treat as projections, not the canonical evidence ledger. Do not overwrite or infer acceptance from client metadata. Reconcile with immutable `consent_events`. |

### 3.2 Wallet, payments, refunds and subscriptions

| Table / columns | Class | Data and linkage | Engineering treatment |
|---|---|---|---|
| `user_wallets.user_id`, `balance`, `subscription_tier`, `subscription_next_billing_date`, `is_blocked`, `blocked_at`, `block_reason`, `read_only_since`, timestamps | D2, F1, O1 | Principal-linked balance, service entitlement and restriction state | Preserve balance and restriction state through closure. Define an approved retained owner/scope and tenant access rule before changing identity FKs. |
| `wallet_transactions.id`, `user_id`, `type`, `amount`, `currency`, `balance_after`, `description`, `metadata`, `invoice_id`, `created_at` | D2, F1, O1 | Ledger entries, idempotency keys, payment/refund/partner references and potentially arbitrary metadata | Financial source-of-truth evidence. Preserve arithmetic, ordering, idempotency and reconciliation. Review `description` and JSON metadata for embedded personal data. |
| `payments.id`, `user_id`, `yookassa_id`, `amount`, `currency`, `status`, `payment_method`, `plan_id`, `description`, `metadata`, `idempotency_key`, `provider_idempotence_key`, `confirmation_url`, `provider_status`, `failure_reason`, timestamps | D2, F1, O1; some D1 risk in metadata | Provider transaction reference, monetary amount, payment purpose, redirect URL, failure and settlement evidence | Preserve provider reconciliation identifiers and status history. Do not expose confirmation URLs or provider identifiers broadly. Review metadata and failure text for personal data/secrets. |
| `payment_refunds.id`, `payment_id`, `yookassa_refund_id`, idempotency/provider keys, `amount`, `currency`, `status`, `provider_status`, `reason`, `failure_reason`, `metadata`, timestamps, `receipt_registration_status` | D2, F1, O1; C1/D1 possible in reason/metadata | Refund reservation, provider receipt, status and reason | Preserve the refund-to-payment relationship and operation receipt. `ON DELETE RESTRICT` is an integrity constraint, not a retention policy. |
| `subscriptions.id`, `user_id`, `plan_id`, `status`, period dates, `cancel_at_period_end`, `trial_end`, `metadata`, `last_payment_id`, timestamps | D2, F1 | Entitlement and paid-period state | Preserve historical entitlement and exact payment linkage. Closure must settle/cancel according to an approved policy. |
| `subscription_history.id`, `user_id`, `tier`, `amount`, period dates, `status`, `transaction_id`, `created_at` | D2, F1 | Historical subscription and wallet-ledger linkage | Preserve as financial history; review the current FK's default NO ACTION behavior. |
| `user_wallets.refund_debt` | D2, F1 | Outstanding refund debt that future credits repay | Must be explicitly settled or transferred under approved policy; do not erase with account closure. |

### 3.3 Projects, versions and customer content

| Table / columns | Class | Data and linkage | Engineering treatment |
|---|---|---|---|
| `projects.id`, `user_id`, `name`, `type`, `description`, `status`, `subdomain`, `custom_domain`, `vercel_project_id`, `deployment_url`, `branch_name`, `tenant_id`, timestamps | D2, C1, O1 | Customer-owned project identity, configuration, infrastructure and ownership | Define export, transfer, suspension and closure states. Provider resource deletion requires confirmed provider receipts; project row deletion must not be used as a substitute. |
| `project_versions.id`, `project_id`, `parent_version_id`, `branch`, `title`, `description`, `author`, `agent_name`, `status`, `files`, `rag_context`, `ab_test`, `performance`, timestamps | C1, D2, O1, A1 | Source/diff/content, prompts/rationale/history, agent names, experiments and performance | Treat JSONB as potentially sensitive customer content. Inventory embedded credentials, secrets and third-party personal data. Export/retention/purge must follow project ownership lifecycle. |
| `tasks.id`, `project_id`, `user_id`, `assignee_id`, `title`, `description`, `status`, `priority`, `due_date`, `metadata`, timestamps | D2, C1, O1 | Internal work and user/project attribution | Preserve operational history where required; minimize or pseudonymize attribution only after tenant access and audit implications are designed. |
| `agent_executions.id`, `project_id`, `user_id`, `agent_name`, `status`, `input`, `output`, `error_message`, execution timestamps, `duration_seconds`, `tokens_used`, `cost` | D2, C1, O1, F1 | Prompt/output payloads, diagnostics and cost usage | Potentially contains full user prompts, source material, secrets and third-party data. Requires payload minimization, access controls and retention separate from short operational metrics. |

### 3.4 Partner, investment and licensing domains

| Table / columns | Class | Data and linkage | Engineering treatment |
|---|---|---|---|
| `partner_referrals.id`, `partner_id`, `referred_user_id`, `commission_rate`, `lifetime_earnings`, `status`, `referral_code`, `created_at` | D2, F1 | Relationship between two Principals and accrued partner economics | Preserve attribution/commission evidence and prevent identity deletion from silently changing entitlements or settlement history. |
| `partner_codes.id`, `partner_id`, `referral_code`, `commission_rate`, `is_active`, timestamps | D2, F1 | Stable attribution code and partner economics | Treat code as linkable and potentially abuse-sensitive. Deactivate separately from deleting historical referral edges. |
| `project_investments.id`, `project_id`, `investor_id`, `amount`, `equity_share`, `status`, `investment_agreement_url`, `expected_roi`, `paid_dividends`, timestamps | D2, F1, C1 | Investment, ownership/economic rights and agreement reference | Preserve contractual and monetary evidence. Agreement URL may reveal confidential documents; define transfer and closure rules. |
| `platform_investors.investor_id`, `investment_amount`, `revenue_share_rate`, multiplication fields, `total_paid`, `is_active`, payout timestamps | D2, F1 | Platform investment and revenue-share history | Retention and transfer must reflect actual contractual obligations; no blanket cascade. |
| `white_label_licenses.id`, `licensee_id`, `brand_name`, `custom_domain`, `license_fee`, `royalty_rate`, `sla_tier`, server/security flags, activation/expiry timestamps | D2, F1, C1 | Licensee, brand, domain, fee and royalty obligations | Preserve contractual terms and identify customer-owned domains/resources that require explicit transfer or release. |

### 3.5 Analytics and behavioral data

| Table / columns | Class | Data and linkage | Engineering treatment |
|---|---|---|---|
| `analytics_events.id`, `project_id`, `user_id`, `event_type`, `event_name`, `metadata`, `ip_address`, `user_agent`, `session_id`, `created_at` | A1, D2, D1, O1 | Direct IP/user-agent plus principal/session and arbitrary event metadata | High-priority minimization candidate. Determine whether raw IP/UA collection is necessary; define aggregation, access and retention. Do not assume setting `user_id` NULL anonymizes IP/session/metadata. |
| `analytics_snapshots.project_id`, `date`, counters, `avg_session_duration_seconds`, `bounce_rate`, `top_pages`, `traffic_sources`, `created_at` | A1, D2; C1/D1 possible in JSON | Project-level aggregates and traffic detail | Assess whether top pages/referrers contain identifiers or query parameters. Retain only the level of detail required for product analytics. |

### 3.6 Support, contact and notification data

| Table / columns | Class | Data and linkage | Engineering treatment |
|---|---|---|---|
| `support_tickets.id`, `user_id`, `subject`, `message`, `status`, `priority`, `category`, `metadata`, timestamps | D2, C1, O1 | Support correspondence may include contact details, attachments, account/payment details and sensitive free text | Apply content access controls and case-specific retention/hold rules. Detaching user_id does not remove identifiers in message/metadata. |
| `contact_requests.id`, `name`, `email`, `phone`, `message`, `source`, `status`, `metadata`, `created_at` | D1, C1, O1 | Public lead/contact form and free text | Separate prospect intake from registered-user account lifecycle. Define conversion, suppression, spam deletion and retention. |
| `contact_intake_limits.ip_hash`, `window_started_at`, `request_count`, `updated_at` | D2, T1, O1 | Keyed hash of source IP and rate-limit window | Hashing does not automatically anonymize. Document key management, rotation, window cleanup and short operational retention. |
| `welcome_notification_deliveries.user_id`, `status`, delivery timestamps, `last_error`, timestamps | D2, O1 | Idempotency and delivery state; errors may include recipient/provider detail | Keep only as long as needed to prove delivery/retry and prevent duplicate sends; inspect error text before logging/retaining. |

### 3.7 Audit and legal evidence

| Table / columns | Class | Data and linkage | Engineering treatment |
|---|---|---|---|
| `audit_logs.id`, `user_id`, `action`, `resource_type`, `resource_id`, `details`, `ip_address`, `user_agent`, `created_at` | O1, D2, D1; F1/C1 possible in details | Security/admin action evidence with direct network identifiers and arbitrary details | Restrict access; define tamper resistance and retention. Pseudonymizing user_id alone does not remove IP/UA or identifiers embedded in details. |
| `legal_documents.id`, document key/version/locale/title/source URI/hash/status/effective/approval fields | L1, O1 | Exact immutable legal-document revision registry and approval reference | Preserve revision integrity and approval trace. Public document content/URI may be separate storage and must be inventoried. |
| `consent_purpose_policies.flow_key`, `purpose`, `document_key`, `policy_version`, `required`, `required_decision`, timestamps | L1 | Trusted purpose policy and required decision semantics | Version and retain policy history. Changes require an explicit legal/operator approval process. |
| `consent_intents.id`, `token_hash`, `email_normalized`, `locale`, `flow_key`, `status`, expiry/creation/consumption timestamps, `consumed_by`, `request_id` | L1, D1, D2, T1 | Short-lived email-bound registration intent and one-time token hash | Pending/expired/revoked intents are candidates for controlled cleanup only after expiry and audit needs are defined. Never store or log the raw token. |
| `consent_intent_items.id`, `intent_id`, purpose/decision/policy snapshot, `legal_document_id`, document version/locale/hash snapshots | L1, D2 | Per-purpose decision and exact document revision snapshot | Immutable evidence input to consent event; retain according to approved legal evidence schedule. |
| `consent_events.id`, `principal_id`, `scope_type`, `scope_id`, `intent_id`, `legal_document_id`, purpose/policy/event type, document snapshots, `occurred_at`, `recorded_at`, `source`, `request_id` | L1, D2 | Append-only evidence linked to Principal/future scope and exact legal revision | No FK to Auth is intentional, but Principal UUID remains linkable/pseudonymous. Do not call it anonymous. Define lawful basis, access, expiry and withdrawal semantics. |

## 4. Cross-cutting data risks

1. **JSONB is an uncontrolled classification boundary.** `metadata`, `input`, `output`, `files`, `rag_context`, `details` and free-text fields may contain personal data, secrets, source code or third-party data. A schema-only list cannot enumerate their contents.
2. **NULL foreign keys are not erasure.** Setting `user_id` to NULL leaves direct identifiers in email, IP, user-agent, session, text, URL, JSON and provider fields.
3. **Hashing is not automatically anonymization.** `contact_intake_limits.ip_hash` and consent token hashes have different threat models; the former is deliberately keyed but remains linkable with key/context.
4. **Project ownership is a deletion multiplier.** Deleting a project can remove versions and analytics while project-linked tasks/executions may merely be detached. A user delete cascading into projects can therefore destroy both customer content and analytics.
5. **Financial data and identity are coupled.** Wallet, ledger, payment, refund, subscription, partner and investment rows use Principal FKs today. Any future Account mapping must preserve tenant isolation and a stable retained ownership reference.
6. **Consent evidence is not automatically non-personal.** `principal_id`, `scope_id`, timestamps and request correlation may identify or single out a person when combined with other data.
7. **Operational logs can duplicate personal data.** Application logs, provider dashboards, backups, email delivery systems and infrastructure telemetry are outside these SQL migrations and must be inventoried separately.

## 5. Preliminary retention matrix — decisions still required

The matrix below records the engineering disposition and the policy decision that must be supplied. It intentionally contains no invented durations.

| Data group | Default engineering posture pending policy | Required decision |
|---|---|---|
| Auth principal and direct profile identifiers | Disable access first; preserve mapping during closure workflow; do not cascade-delete | Controller-approved erasure/closure criteria, verification and legal holds |
| Wallet and ledger | Preserve ledger integrity and balances; no cascade purge | Applicable financial/accounting basis, required period, retained owner/scope |
| Payments and refunds | Preserve provider references, status, receipts, idempotency and reconciliation | Provider/financial/tax obligations, refund dispute window and deletion exceptions |
| Subscriptions and history | Preserve paid periods and payment linkage | Contractual/accounting schedule and cancellation rules |
| Partner commissions/referrals | Preserve settled/accrued amounts and attribution evidence | Commission dispute/settlement period and post-closure partner rights |
| Investments and white-label licenses | Preserve ownership, agreements, fee and royalty evidence | Contract term, claims period, transfer/termination and legal hold |
| Projects and versions | Suspend access/export before purge; no automatic project deletion | Customer export, transfer, content retention, provider resource cleanup |
| Prompts, agent input/output and files | Minimize payloads; isolate secrets; avoid unnecessary logs | Customer content terms, model/provider processing, retention and deletion propagation |
| Analytics events | Minimize raw IP/UA/session and free-text metadata; aggregate where valid | Analytics purpose, consent/legal basis, aggregation threshold and expiry |
| Analytics snapshots | Prefer non-identifying aggregates after review | Re-identification risk and project/customer retention needs |
| Support tickets | Preserve open cases and necessary dispute evidence; restrict access | Case closure, claim/complaint period and special-category content handling |
| Contact requests | Separate lead lifecycle; apply spam controls and cleanup after purpose ends | Lead follow-up period, conversion/suppression and marketing basis |
| Audit/security logs | Restrict and protect integrity; do not delete ad hoc | Security/compliance retention, incident hold and access review |
| Consent intents/items/events | Expire one-time intents; preserve actual decisions only under approved basis | Legal evidence period, withdrawal handling and policy versioning |
| Notification/rate-limit transient state | Candidate for short-lived cleanup after operational purpose expires | Retry/idempotency window, abuse-prevention need and cleanup schedule |
| Backups, app logs, provider logs, email/SMS vendors | No deletion claim until processors and backup lifecycle are known | Processor contracts, backup rotation, propagation SLA and deletion attestations |

## 6. Required data ownership and access model

Before any closure or retention migration:

- Introduce the shared Principal-to-Account mapping additively; preserve the existing Auth principal key as a legacy identity reference.
- Define which rows are owned by Principal, Personal Account, Organization, Workspace, Project, or a contractual/financial record.
- For every retained financial row, define a stable owner/scope and enforce tenant isolation after the originating Principal is disabled.
- Separate **access revocation**, **ownership transfer**, **pseudonymization**, **content purge**, **provider resource deletion** and **legal evidence retention** into distinct operations.
- Ensure an account cannot access another account's retained records after transfer or pseudonymization.
- Keep CONNECTOR as the orchestration/control plane over shared domains; do not introduce a parallel CONNECTOR identity or retention store.

## 7. Open decisions and blockers

| Decision | Required owner | Status |
|---|---|---|
| Legal entity/data controller and jurisdictions | Responsible operator + qualified counsel | Open |
| Retention basis and period per class | Responsible operator + qualified counsel | Open |
| Account closure vs deletion vs anonymization promise | Product owner + counsel | Open |
| Financial obligations, refund debt and provider disputes | Finance owner + counsel | Open |
| Investment, licensing and partner post-closure rights | Business/legal owner | Open |
| Project transfer/export and infrastructure cleanup | Product/engineering owner + customer terms | Open |
| Analytics IP/session collection and aggregation | Privacy/security owner | Open |
| Support/contact free-text and attachments | Support/privacy owner | Open |
| Backup/log/processor deletion propagation | Infrastructure/security owner + vendors | Open |
| Live schema and RLS comparison | Database owner, authorized environment | Not performed |

## 8. Verification work required before implementation

1. Compare migrations 001–018 with the authorized live database catalog, including all FK actions, RLS policies, grants, triggers and extensions.
2. Inventory application-level writes into all JSONB/free-text/URL columns and classify actual payload shapes.
3. Inventory Auth provider records, application logs, hosting/provider metadata, object storage, email/SMS systems, backups and observability tools.
4. Build a per-domain ownership graph for Principal, Account, Organization, Workspace and Project.
5. Define a retention/erasure decision for each class, including legal hold and exception handling.
6. Prototype closure only against disposable fixtures; test refunds, debt, partner/investment obligations, projects, consent evidence, tenant isolation and retry behavior.
7. Obtain explicit operator/legal approval before destructive DDL, scheduled purge, external provider deletion or production rollout.

## 9. Disposition

**WP-08 repository classification: complete.** The migration baseline exposes direct identifiers, linkable identifiers, financial/contractual evidence, customer content, operational/security logs, analytics and immutable consent evidence across the listed tables.

**Retention policy: not approved.** This document is a technical inventory and decision register, not a schedule. No destructive migration or account closure automation is authorized.

**Scope boundary:** only repository migrations 001–018 were inspected. No live Supabase catalog, production data, Auth provider, external processor, application log store, backup or customer record was queried or changed.
