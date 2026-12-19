# StartTechPro — Account Closure and Financial Retention Audit

**Дата:** 18 декабря 2026 г.  
**Статус:** read-only schema audit; architecture/design findings recorded; no migration or runtime behavior changed  
**Рабочая ветка:** `connector/architecture-foundation`  
**Audited HEAD:** `9cd34c3e8f777713d05e33189a59b9fdaa3ddc21`  
**Scope:** repository migrations `001–018`; foreign-key deletion semantics, identity dependencies, financial evidence and project-owned history

## 1. Executive finding

The current schema does **not** support safe account deletion or account closure as a single `DELETE FROM auth.users` operation.

The current Principal identity is directly referenced by multiple domains. A blanket delete can cascade through wallet balances and transaction history, payments, subscriptions, partner attribution, investment records, projects, legal profile data and notification state. In addition, the refund lifecycle introduces a restrictive reference from `payment_refunds` to `payments`, so a user deletion can fail when refund records exist. The outcome is not a designed retention workflow: it is a mixture of destructive cascades and a restrictive integrity stop.

**No deletion or retention migration is proposed for immediate application.** The legal basis, retention periods, data-controller decisions, provider behavior and account lifecycle semantics remain unresolved. Preserve all existing financial and legal evidence until those decisions are approved.

## 2. Verified identity-to-domain foreign-key graph

The following relationships were read directly from migrations 001–018. This is the repository schema contract, not a claim about a live Supabase catalog.

### 2.1 Direct references to `auth.users`

| Table | Column | Delete behavior | Data/evidence at risk |
|---|---|---|---|
| `profiles` | `id` | CASCADE | Profile and legacy consent projection |
| `user_wallets` | `user_id` | CASCADE | Wallet balance, block state and refund debt |
| `wallet_transactions` | `user_id` | CASCADE | Wallet ledger and idempotency evidence |
| `projects` | `user_id` | CASCADE | Customer project ownership and lifecycle |
| `partner_referrals` | `partner_id`, `referred_user_id` | CASCADE | Referral attribution, commission rate and lifetime earnings |
| `project_investments` | `investor_id` | CASCADE | Investment principal, equity share, status and paid dividends |
| `platform_investors` | `investor_id` | CASCADE | Platform investment and revenue-share state |
| `white_label_licenses` | `licensee_id` | CASCADE | License, fee and royalty terms/state |
| `subscription_history` | `user_id` | CASCADE | Subscription-period history and amounts |
| `payments` | `user_id` | CASCADE | Provider payment records and settlement state |
| `subscriptions` | `user_id` | CASCADE | Current subscription state |
| `partner_codes` | `partner_id` | CASCADE | Partner identity/code and active attribution entry |
| `welcome_notification_deliveries` | `user_id` | CASCADE | Delivery/idempotency history |
| `analytics_events` | `user_id` | SET NULL | User attribution is detached; event remains unless project deletion removes it |
| `tasks` | `user_id`, `assignee_id` | SET NULL | Task remains but loses user/assignee attribution |
| `agent_executions` | `user_id` | SET NULL | Execution history remains but loses user attribution |
| `audit_logs` | `user_id` | SET NULL | Audit row remains but loses direct user attribution |
| `support_tickets` | `user_id` | SET NULL | Ticket remains but loses direct user attribution |

### 2.2 Indirect project-owned cascades

| Parent | Child | Delete behavior | Consequence |
|---|---|---|---|
| `projects` | `project_versions` | CASCADE | Version history and stored file/diff/RAG context are removed |
| `projects` | `project_investments` | CASCADE | Investment records for the project are removed |
| `projects` | `analytics_events` | CASCADE | Project-linked analytics events are removed, even if user_id was set null |
| `projects` | `analytics_snapshots` | CASCADE | Historical project metrics are removed |
| `projects` | `tasks` | SET NULL | Tasks remain without project attribution |
| `projects` | `agent_executions` | SET NULL | Execution history remains without project attribution |

This means that deleting a Principal can indirectly delete project history and analytics through the `projects.user_id ON DELETE CASCADE` edge, even where a child table's direct `user_id` reference uses SET NULL.

### 2.3 Financial/refund dependency

- `payments.user_id` references `auth.users(id)` with `ON DELETE CASCADE`.
- `payment_refunds.payment_id` references `payments(id)` with `ON DELETE RESTRICT`.
- `subscriptions.last_payment_id` references `payments(id)` with `ON DELETE SET NULL`.
- `subscription_history.transaction_id` references `wallet_transactions(id)` without an explicit delete action (default NO ACTION).

A Principal deletion therefore has two incompatible outcomes depending on history:
1. Payments without refund rows may be deleted by the user cascade, removing provider/settlement evidence.
2. A payment referenced by a refund row cannot be deleted while that refund row exists; the restrictive FK can reject the parent deletion and roll back the statement.

The restrictive FK protects referential integrity, but it is **not** a retention policy, closure workflow or user-friendly account lifecycle. It does not make the other cascades safe.

### 2.4 Consent evidence introduced in migration 018

- `consent_intents` and `consent_intent_items` are linked to each other and to legal-document revisions, not directly to `auth.users`.
- `consent_events.principal_id` is intentionally a UUID without an FK to `auth.users`; this avoids automatic deletion of the evidence row with the Auth principal.
- Consent evidence still contains a stable principal identifier and therefore must be assessed as potentially personal/pseudonymous data under the eventual retention policy. Absence of an FK does not by itself make the record anonymous or establish a legal retention basis.

## 3. Classification and risk assessment

| Data class | Current tables/examples | Current deletion behavior | Required design treatment |
|---|---|---|---|
| Identity/profile | `profiles`, Auth principal | Profile cascades | Separate access disablement, identity closure and selective erasure |
| Wallet/ledger | `user_wallets`, `wallet_transactions` | Both cascade | Preserve balanced ledger and reconciliation evidence; do not cascade-delete |
| Payment/refund | `payments`, `payment_refunds` | Payment cascades; refund RESTRICT | Retain provider IDs, amounts, states and refund receipts under approved basis |
| Subscription | `subscriptions`, `subscription_history` | Both user-linked rows cascade | Preserve historical periods and settlement linkage |
| Partner economics | `partner_referrals`, `partner_codes` | Cascade | Preserve attribution and commission/reversal evidence or use a reviewed pseudonymization model |
| Investment/licensing | `project_investments`, `platform_investors`, `white_label_licenses` | Cascade directly or through project | Preserve contractual, payment and ownership evidence |
| Project/customer content | `projects`, `project_versions` | Cascade | Define customer export, closure, retention and purge lifecycle |
| Operational evidence | `audit_logs`, `agent_executions`, `tasks`, `support_tickets` | Mostly SET NULL | Preserve event integrity while applying a deliberate attribution/pseudonymization policy |
| Analytics | `analytics_events`, `analytics_snapshots` | User SET NULL; project cascade | Define aggregation, minimization and retention independently of account deletion |
| Legal evidence | `consent_events`, legal document registry | No Auth FK for principal | Preserve exact document/version evidence only for an approved retention basis and period |
| Transient notifications | `welcome_notification_deliveries` | Cascade | May be purged under a short operational retention policy once documented |

The table classification is preliminary and does not replace a column-level personal-data inventory, processor inventory or legal review.

## 4. Required lifecycle model

Account closure must be a staged domain workflow, not a direct Auth deletion.

Recommended conceptual states and operations:

1. **Active** — normal authenticated use.
2. **Closure requested** — request is authenticated, confirmed and assigned a correlation/audit ID.
3. **Access disabled** — sessions and credentials are revoked/disabled; no destructive data action is implied.
4. **Operations settled** — open payments, refunds, refund debt, subscriptions, partner commissions, investment obligations, support cases and active projects are reconciled or explicitly transferred/closed.
5. **Export/retention decision** — customer-accessible export and table-class retention rules are applied where required.
6. **Personal-data minimization** — direct identifiers are removed or pseudonymized only where approved and where referential/financial evidence remains valid.
7. **Eligible data purge** — only data whose retention period expired and whose deletion is permitted is removed through an auditable, idempotent job.
8. **Closed** — final state is recorded; retained evidence has a documented legal basis, owner, access policy and expiry/review date.

This model must work for the current Personal Account and future Organization/Workspace scopes without making CONNECTOR a separate identity/account system.

## 5. Architecture and migration constraints

- Treat `auth.users.id` as the current authentication Principal key/legacy owner reference, not as the future canonical Account itself.
- Introduce a shared Account-to-Principal mapping additively when the Account domain is designed; do not mass-replace legacy `user_id` columns.
- Do not add blanket `ON DELETE SET NULL` to all financial tables: preserving a row while losing ownership, legal context or tenant boundary may be unsafe.
- Do not replace every cascade with RESTRICT mechanically: some transient or user-content rows may legitimately be purged after a retention decision.
- Financial rows need an explicit retained owner/scope and access-control policy; a retained row must not become visible to another user.
- Preserve ledger arithmetic, refund idempotency, provider reconciliation and historical payment identifiers.
- Ensure account closure cannot proceed while unresolved monetary obligations or provider operations remain, unless an approved exception policy exists.
- Separate operational deletion from legal retention: disable access first; purge eligible data later.
- Any new closure/retention tables and workers must be idempotent, auditable, retryable and observable; uncertain outcomes must move to reconciliation/manual review rather than report success.

## 6. Required decisions before implementation

The following are blockers, not assumptions to fill in through code:

1. Legal entity/data controller, jurisdictions, applicable law and contractual obligations.
2. Retention period and legal basis per data class (payments, refunds, ledger, tax/accounting, consent, audit, support, analytics, customer content).
3. Whether the product promises account deletion, account closure, anonymization, or a staged combination.
4. Rules for open refund debt, pending provider refunds, active subscriptions, partner commissions, investments, licenses and projects.
5. Whether project ownership can be transferred to another Principal/Account/Organization and under which authorization.
6. Export requirements, deletion request verification, appeal/hold process and legal-hold behavior.
7. Exact data processors and backup/log retention behavior.
8. Whether pseudonymized identifiers remain linkable and how re-identification keys are governed.

No retention period, legal basis or deletion SLA is invented in this audit.

## 7. Verification plan

Before a migration is proposed:

- Generate the authoritative FK graph from an authorized live PostgreSQL catalog and compare it with migrations 001–018.
- Inventory all tables/columns containing direct or indirect personal identifiers, provider identifiers, wallet balances, money amounts and contractual evidence.
- Test Auth deletion against disposable fixtures for: no refund, pending refund, succeeded refund, refund debt, active subscription, referral commission, investment, white-label license and project history.
- Verify that each retained row remains tenant-isolated and cannot be read by another Principal.
- Verify that anonymization does not break payment/refund reconciliation, ledger balance, commission reversal, audit correlation or consent evidence integrity.
- Test closure worker idempotency, retry after partial failure, concurrent requests and manual-review transitions.
- Have the responsible operator and qualified counsel approve the retention matrix before any production behavior or destructive migration is enabled.

## 8. Disposition

**WP-06 audit outcome:** a material schema-level risk is confirmed. Current Auth deletion cascades can remove financial, contractual and project evidence; refund RESTRICT can block some deletions but does not provide a coherent lifecycle.

**Immediate action:** keep account deletion/closure automation disabled. Preserve the current schema and data. Continue with a formal retention matrix and lifecycle design only after the legal/data-owner decisions are available.

**Scope boundary:** this is a repository migration audit. No live Supabase catalog was queried, no production data was read or changed, no FK was altered and no account was deleted.
