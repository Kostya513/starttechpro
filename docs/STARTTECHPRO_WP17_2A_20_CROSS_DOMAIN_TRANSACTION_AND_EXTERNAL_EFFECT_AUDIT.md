# WP-17.2A.20 — Cross-Domain Transaction and External-Effect Audit

**Status: READ-ONLY SOURCE AUDIT COMPLETE — ARCHITECTURE FINDINGS FOR OWNER REVIEW; NOT ACCEPTED**

**Scope:** checked-in source at commit `40e50d40005883cc99adb1ccfa3317e47b44954e` on `connector/architecture-foundation`. This document records source-level observations about the inspected Financial Ledger, YooKassa payment/refund, project provisioning and existing orchestrator boundaries. It is not a live-system audit, runtime certification, production-readiness claim, or authorization to implement WP-17.2B.

## 1. Executive conclusion

The repository contains several domain-specific transactional and idempotency mechanisms. They must remain authoritative within their domains and must not be copied into a generic CONNECTOR Task Runtime as if they were interchangeable.

The inspected source demonstrates:
- Financial source-event idempotency and immutable evidence records.
- Deterministic obligation keys and database-level replay/conflict handling.
- Payment/refund intent reservation under payment-row locks.
- Provider-side idempotency keys and canonical provider-object retrieval before accepting payment/refund outcomes.
- Atomic refund settlement inside a single database function, including wallet, debt, subscription and partner-commission effects.
- A deliberate fail-closed provisioning boundary: self-service project creation and live provisioning return unavailable; the package-level provisioner does not perform infrastructure or financial operations.

The audit also identifies boundaries that a future durable Task Runtime must respect:
1. A durable Task Attempt is not a financial source event, payment intent, refund intent, obligation, settlement, or provider idempotency key.
2. Task Runtime must record references and execution evidence, not become the source of truth for balances, refunds, subscriptions, commissions, obligations, or settlements.
3. An external provider call and its local persistence cannot be made atomic by a database transaction. Recovery must preserve the domain-specific provider key and reconcile the canonical provider object.
4. Unknown external outcomes must not be converted into ordinary retryable failures.
5. Provisioning must remain blocked until provider adapters, authorization, cost/charging rules, durable operation receipts and reconciliation are separately approved and implemented.

## 2. Source baseline and exact files

All files below were fetched from the same commit listed above. Blob SHA values are included to make the audit reproducible.

| Source | Blob SHA | What was inspected |
|---|---|---|
| `apps/portal/src/lib/financial-ledger/supabase-repository.ts` | `0cf0f82ed1b7b39a99cbea694f5dbebe02dbe674` | Financial Ledger repository RPC/read adapter |
| `packages/financial-ledger/src/service.ts` | `45b9dda6f1184a0dbde8713eb04018fe052dfcee` | Trusted source normalization, evidence verification, obligation calculation |
| `packages/financial-ledger/src/contracts.ts` | `15adf9feb32972b56cc18929fb4d19cfb0c088f3` | Domain repository and trusted adapter contracts |
| `supabase/migrations/023_financial_obligation_ledger_foundation.sql` | `81ce1d0a016d5871f9317dee5743034f2be71b74` | Source-event, obligation and settlement-intent SQL |
| `apps/portal/src/app/api/yookassa/create-payment/route.ts` | `3fc6d74c8fd9c0035487d73c257316e34806bd23` | Payment intent, provider idempotency and retry/recovery path |
| `apps/portal/src/app/api/yookassa/refund/route.ts` | `5c0e3ec2513e31c18d5706c20f46241f58e1c5a5` | Admin refund reservation, provider call and recovery |
| `apps/portal/src/app/api/yookassa/webhook/route.ts` | `21e56fbf60af67d6a31fb9506ecd147d18dcb5ba` | Canonical payment/refund verification and settlement dispatch |
| `supabase/migrations/013_yookassa_refund_lifecycle.sql` | `2fe3dc2e7a27c541ce451eb47939d1b14e922d10` | Atomic refund settlement function |
| `supabase/migrations/016_refund_operation_receipt_semantics.sql` | `8b59553b4b97dbf49c24c4938317963477640d49` | Locked refund-intent reservation |
| `apps/portal/src/app/api/projects/create/route.ts` | `94026b2c9470bfcc4098c0f7f5f9fdf514e9fbaa` | Self-service project creation gate |
| `apps/portal/src/app/api/orchestrator/provision/route.ts` | `db71406ed693b23b9638f45244098d7c097cb100` | Provision API fail-closed behavior |
| `packages/orchestrator/src/provisioner.ts` | `142d9a511b8562fa8200c233fcea7d60e91ac80c` | Simulation vs live provisioning guard |

## 3. Financial Ledger boundary

### 3.1 Trusted source event

The Financial Ledger service resolves a registered trusted source adapter, validates the command context and normalized draft, persists the source event, reads it back, and checks the persisted fields and evidence digest before calculating an obligation.

The SQL function `record_financial_source_event` uses the unique source-domain/source-event-key identity. A replay with the same digest returns the existing event; a different digest for the same key is rejected. Source evidence is append-only under the migration's mutation guard.

This is a domain-specific evidence receipt. It is not a generic task execution receipt:
- Its identity is scoped to a financial source domain and source event.
- Its payload is normalized financial evidence.
- Its lifecycle is append-only rather than an Attempt lifecycle.
- It does not record worker leases, dispatch claims, execution attempts, or arbitrary external side effects.

### 3.2 Obligation creation

The service derives an obligation key from source event identity and evidence digests, engine calculation digest, policy, ownership, direction, obligation type and currency. The SQL function checks approved policy, source-event relationship, effective period, item totals and request digest. A matching key and matching request replays the existing obligation; a conflicting request is rejected. Obligation, items and the created event are written within the function's database transaction.

The Supabase repository adapter calls the domain RPCs and maps their results. It does not expose a generic cross-domain transactional coordinator.

### 3.3 Settlement intent

`begin_financial_obligation_settlement` locks the obligation row, checks a settlement key and request shape, accounts for pending/unknown/succeeded reservations, inserts a pending settlement intent and appends `settlement_started` in the same function transaction.

The inspected function explicitly supports only internal wallet debit/credit settlement intents. It does not itself move money. Canonical monetary movement remains owned by the Finance/wallet transaction domain.

**Architecture consequence:** CONNECTOR may request or orchestrate an authorized Finance command, but must not mutate Ledger/Wallet state or infer settlement success from a Task status. The Finance domain must return authoritative settlement evidence.

## 4. YooKassa payment boundary

The payment route:
- Requires authenticated user, enabled self-service billing, valid stable idempotency key and valid plan/configuration.
- Persists a local pending payment intent before provider interaction.
- Derives a provider idempotency key separately from the caller key.
- On duplicate local intent, checks that user, amount, currency, plan and payment type still match.
- If a provider ID is already linked, retrieves the canonical provider payment instead of blindly POSTing again; the source comment explicitly accounts for provider idempotency-key expiry.
- The webhook treats notifications as hints, retrieves the canonical provider object using authenticated provider API access, and compares IDs, amount, currency and metadata before invoking the payment processing RPC.
- A recovery path can attach a provider-created payment to the matching durable local intent when the API process failed before persisting the provider ID.

The webhook calls `process_yookassa_payment` and then separately updates the provider status field. The payment-processing RPC is the domain settlement boundary; the later provider-status update is a separate persistence operation and can fail after processing succeeds. The route returns an error in that case, so a replay/reconciliation path must tolerate already-processed payment state.

**Architecture consequence:** the Task Runtime must not retry a payment creation as a fresh provider operation just because an HTTP call or worker timed out. It must preserve the payment domain's intent ID and provider idempotency key, then reconcile the canonical provider object.

## 5. YooKassa refund boundary

### 5.1 Reservation and provider side effect

The refund route validates an authenticated admin, request origin, amount and idempotency key. It checks the original payment and retrieves the canonical provider payment before reserving a refund intent.

`create_yookassa_refund_intent` locks the original payment row, checks payment eligibility, handles an existing same-key intent, reserves pending/succeeded amounts, prevents over-refund and inserts a pending intent. This protects concurrent refund reservations within the payment domain.

After reservation, the route calls the external YooKassa refund endpoint with a deterministic provider idempotency key. It then verifies the canonical refund response against the local intent and original payment before linking provider state locally. A linked provider refund is retrieved on retry rather than blindly recreated. The code also refuses automatic recreation after its conservative recovery window and requires manual reconciliation.

The provider call and subsequent local linkage are not one atomic transaction. A crash can occur after provider acceptance and before local linkage. The design mitigates this with the same provider idempotency key, provider metadata carrying the local intent ID, canonical provider retrieval, and webhook recovery. These controls do not make the cross-system operation atomic; they make its recovery explicit.

### 5.2 Canonical webhook verification

For refund notifications, the webhook retrieves the canonical refund and original payment from YooKassa, checks provider IDs, payment identity, amount, currency and intent metadata, and only then calls the local settlement RPC. Unknown provider-originated refunds are registered as local audit intents and routed through the same settlement path.

The notification itself is not treated as proof. Provider-originated refunds still require canonical API verification.

### 5.3 Atomic local settlement

`process_yookassa_refund` uses a consistent lock order: original payment first, refund intent second. It validates that the intent is pending and matches provider refund ID, payment ID, amount and currency. Within one database function transaction it performs the applicable wallet debit/refund debt, subscription state/history changes, partner commission reversals and referral earnings adjustments, then updates cumulative payment refund state and marks the refund intent succeeded.

A repeated call for an already-succeeded refund returns false without applying the effects again. The lock and terminal status protect the local settlement from duplicate application.

**Architecture consequence:** this atomicity belongs to the existing Finance/payment domain. It must not be reimplemented in CONNECTOR Task Runtime. Task Runtime should hold references to the payment/refund intent and authoritative result evidence only.

## 6. Provisioning and deployment boundary

The checked-in project creation route authenticates and returns `503 PROVISIONING_UNAVAILABLE`; it intentionally does not create a project row before a complete provisioning lifecycle exists.

The orchestrator provisioning API also returns unavailable. The package provisioner separates a descriptive simulation from live execution. Its live path is deliberately fail-closed and reports that no provider infrastructure or financial operation was performed. Deprovisioning returns false rather than claiming success without provider deletion and reconciliation.

The simulation's generated names/environment-variable descriptions are not evidence of created infrastructure. Status-check code reads project metadata, but such metadata alone is not proof that a provider resource is healthy or that an external deployment completed.

**Architecture consequence:** do not activate Task Runtime steps for real deployment, domain purchase, cloud/database provisioning or deprovisioning until each provider adapter, permission/approval boundary, charging policy, durable operation receipt, canonical provider verification and reconciliation path is separately designed, reviewed and authorized.

## 7. Cross-domain ownership matrix

| Domain action | Authoritative intent / identity | Atomic boundary | External effect / evidence | CONNECTOR relationship |
|---|---|---|---|---|
| Record financial source event | Financial source-domain + source-event key | Ledger source-event RPC | Persisted immutable evidence + digest | Store reference; do not replace |
| Create financial obligation | Deterministic obligation key + request digest | Ledger obligation RPC (obligation/items/event) | Authoritative obligation ID/status | Request via Finance adapter; do not own |
| Begin obligation settlement | Obligation ID + settlement key | Ledger settlement-intent RPC | Pending/unknown/succeeded settlement record | Treat as intent until Finance confirms |
| Create payment | Local payment intent + provider idempotency key | Local intent persistence, then provider API (separate systems) | Canonical provider payment retrieval | Reuse domain intent; reconcile before retry |
| Create refund | Refund intent + provider idempotency key | Locked local reservation; provider API separate | Canonical refund and payment API objects | Reuse intent; unknown outcome blocks blind retry |
| Settle refund | Refund intent/provider refund ID | `process_yookassa_refund` DB function | Wallet/payment/subscription/commission records | Finance-owned terminal evidence |
| Provision project | No enabled live intent contract found in inspected paths | Not implemented / fail-closed | No provider resource creation by inspected provisioner | Do not dispatch real provisioning |
| Deprovision project | No enabled live intent contract found in inspected paths | Not implemented / fail-closed | Provider deletion not implemented | Do not claim completion |

## 8. Required CONNECTOR invariants

1. **Separate identities:** Task ID, Plan/Step/Attempt ID, domain intent ID, provider idempotency key and provider object ID are distinct identifiers.
2. **No authority substitution:** Task success does not imply payment, refund, settlement, deployment or domain purchase success.
3. **No blind replay:** If an external effect may have occurred, classify outcome as unknown and reconcile with the authoritative domain/provider before another dispatch.
4. **Preserve domain keys:** A retry/recovery must reuse the original domain intent and provider idempotency key where the domain contract requires it. Never manufacture a new key merely because a worker attempt changed.
5. **Evidence references:** Runtime stores immutable references, versions/digests and evidence provenance; it does not copy or reinterpret sensitive financial records as its own state.
6. **Independent authorization:** Policy & Security approval does not replace Finance authorization; Finance authorization does not replace exact-action approval where required.
7. **No generic money movement:** Runtime must not write wallet balances, payment/refund rows, financial obligations or settlements directly.
8. **Fail closed:** Missing, stale, mismatched or ambiguous domain/provider evidence prevents consequential completion.
9. **Compensation is not rollback:** A refund, deprovision or reversal is a new domain operation with its own authority and evidence, not a rewind of a Task.
10. **Audit correlation:** Carry stable correlation identifiers across Task and domain boundaries without assuming a single global event sequence.

## 9. Gaps and open questions for owner review

- The payment webhook's successful domain processing and later provider-status update are separate operations. Confirm that existing replay behavior and operational reconciliation are sufficient for this split.
- External provider side effects and local linkage necessarily have a crash window. Confirm the required operator workflow and maximum automated reconciliation policy for ambiguous outcomes.
- Provider-originated manual refunds are discovered and registered through the webhook recovery path. Confirm ownership and monitoring for cases where a notification is never delivered or canonical provider lookup remains unavailable.
- The current Financial Ledger settlement foundation creates intents only and supports internal wallet settlement methods in the inspected function. Do not infer provider settlement support from the generic enum values.
- No live deployment catalog or production state was inspected. No statement is made about deployed resources, live queues, provider account settings or actual production operation.
- This audit does not establish that all payment, wallet, subscription, webhook, provisioning or deployment paths in the repository have been exhaustively audited. Findings are limited to the exact source set above.

## 10. Decision and implementation gates

This document is an architecture audit, not an owner acceptance record.

- D-13.1—D-13.10 and TR-01—TR-04 remain subject to explicit owner decisions in the existing WP-17.2A.19 register.
- WP-17.2A.8 remains blocked pending the authorized operator-supplied sanitized read-only deployed catalog export.
- WP-17.2B remains blocked pending deployed-catalog reconciliation and separate explicit implementation authorization.
- No SQL, DDL, migration, schema, RLS, API, worker, queue, outbox, lease, provider adapter or production activation is authorized by this audit.
- No live Supabase connection or credentials were used or requested.
- No Yandex, Firebase or other new infrastructure provider was connected or provisioned.
- Financial Core remains the sole authority for money movement.
- `ecosystem-v1` was not modified.

## 11. Recommended next sequence

1. Obtain owner decisions for D-13.1—D-13.10 and TR-01—TR-04, including the corrected retry/Plan activation lifecycle and external-effect reconciliation contract.
2. Keep the approved operator-only WP-17.2A.8 deployed-catalog evidence gate unchanged; wait for its sanitized export.
3. Reconcile deployed catalog evidence against checked-in migrations without ChatGPT connecting to the database.
4. Only after the prerequisite gates and separate authorization, prepare a physical implementation plan for WP-17.2B.
5. Preserve Finance/payment/provisioning ownership boundaries when defining any trusted Task Runtime adapters.

**End status:** source-level cross-domain audit recorded; no implementation or production-readiness claim.
