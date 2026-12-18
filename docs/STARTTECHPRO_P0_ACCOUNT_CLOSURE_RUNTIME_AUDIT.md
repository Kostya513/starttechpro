# StartTechPro — Account Closure Runtime and Data-Retention Audit

**Date:** 19 December 2026  
**Status:** read-only repository audit; no runtime, schema, provider or production changes  
**Branch:** `connector/architecture-foundation`  
**Audited HEAD:** `29e050da1323120aa6e1494d25ad6ba3b47eba96`  
**Scope:** migrations 001–020; current Portal profile/settings surfaces; Internal admin users API; existing WP-06 retention audit and data-classification matrix.

## 1. Executive conclusion

The existing schema-level finding remains open: a direct deletion of an Auth Principal is not a safe account-closure operation. The repository currently has no approved retention schedule or complete account-closure lifecycle implementation.

The inspected current UI/API surfaces do not implement a user/account deletion workflow:
- Portal profile updates Auth user metadata and offers sign-out.
- Portal settings updates password and offers sign-out.
- Internal admin users API is read-only (GET) and aggregates profile, wallet and project data.
- The inspected Internal users page is a listing surface.
- No delete-user endpoint or Auth Admin delete call was found in the inspected current branch paths.

This is a bounded source audit, not proof that no deletion can be initiated through Supabase dashboard, provider console, direct SQL, undocumented scripts or external operations. GitHub code search is not treated as authoritative for this non-default working branch. No live Supabase catalog was queried.

## 2. Current schema evidence

The repository migration sequence is 001–020. The earlier WP-06 FK audit covered migrations 001–018; WP-12 adds project-version idempotency/serialization and does not alter Principal-to-finance deletion semantics.

Confirmed high-risk direct Auth cascades include:
- `user_wallets.user_id` and `wallet_transactions.user_id` → `auth.users(id) ON DELETE CASCADE`;
- `projects.user_id` → `auth.users(id) ON DELETE CASCADE`;
- `payments.user_id`, `subscriptions.user_id`, `subscription_history.user_id` → Auth CASCADE;
- `partner_referrals.partner_id/referred_user_id`, `partner_codes.partner_id`, `project_investments.investor_id`, `platform_investors.investor_id`, `white_label_licenses.licensee_id` → Auth CASCADE;
- `profiles.id` and `welcome_notification_deliveries.user_id` → Auth CASCADE.

Indirect project deletion can remove:
- `project_versions` through `projects.id ON DELETE CASCADE`;
- project-linked `analytics_events` and `analytics_snapshots`;
- project investments through their project FK.

Records using `ON DELETE SET NULL` include selected audit, support, task, agent-execution and analytics attribution fields. SET NULL does not establish lawful retention, access isolation or a stable retained owner.

Refund dependency remains intentionally restrictive:
- `payment_refunds.payment_id` references `payments(id) ON DELETE RESTRICT`;
- `subscriptions.last_payment_id` uses SET NULL;
- `subscription_history.transaction_id` has no explicit delete action (default NO ACTION).

Refund debt is represented in `user_wallets.refund_debt` and mirrored by financial ledger events. Deleting a wallet would therefore destroy the current debt state and its wallet/ledger context. The refund restriction is not a complete closure control.

Consent events deliberately avoid an Auth FK, but `principal_id` remains a stable linkable identifier. The lack of an FK does not make the record anonymous or settle its retention basis.

## 3. Runtime findings

| Surface | Observed behavior | Closure implication |
|---|---|---|
| Portal profile | Profile metadata update and sign-out | No closure request, confirmation, export or deletion operation |
| Portal settings | Password update and sign-out | Credential management only; sign-out is not closure |
| Internal admin users API | GET-only aggregate of profiles, wallets and projects | No admin deletion action in this route |
| Internal users page | User listing | No closure lifecycle in the inspected page |
| Auth callback | Authentication callback route | Not a closure handler |

No runtime closure worker, retention-expiry worker, legal-hold workflow, customer export orchestration, project transfer workflow or deletion receipt lifecycle was identified in these inspected surfaces. Provider-side Auth deletion behavior and operational scripts remain outside this repository-source conclusion.

## 4. Critical design decisions — still blockers

The following cannot be safely invented in code:
1. Controller/legal entity, jurisdiction and applicable obligations.
2. Approved retention basis and period for each financial, tax/accounting, consent, audit, support, analytics and customer-content class.
3. Whether the customer promise is account closure, access disablement, erasure, anonymization or a staged combination.
4. Treatment of outstanding refund debt, pending refunds/payments, subscriptions, partner commissions, investments, licenses and support cases.
5. Project export, transfer, archive and purge rights, including future Organization/Workspace ownership.
6. Legal holds, disputes, chargebacks, appeals and recovery windows.
7. Processor, object-storage, log and backup deletion/retention behavior.
8. Whether and how pseudonymous Principal references may be retained and who can re-identify them.

Until these are approved, do not add a destructive Auth deletion path or change existing FK actions.

## 5. Proposed safe lifecycle contract

A future workflow should be a shared StartTechPro Identity/Account capability, not a CONNECTOR-specific account system:

1. **Request** — authenticated and confirmed closure request with correlation ID and idempotency key.
2. **Risk/obligation assessment** — check pending payment/refund operations, refund debt, subscriptions, commissions, investments, licenses, support and active projects.
3. **Access restriction** — revoke sessions/credentials and block new operations using a server-controlled state; this step must not imply data deletion.
4. **Resolution** — settle, transfer or place unresolved obligations into a reviewed/manual-hold state.
5. **Export and ownership decision** — provide required export and decide project/content transfer or retention.
6. **Retention plan** — calculate per-class retention/hold decisions from an approved policy version.
7. **Minimization** — pseudonymize or remove direct identifiers only where legally approved and where ledger, refund, consent, audit and tenant isolation remain valid.
8. **Eligible purge** — separate idempotent job deletes only expired, approved data; every action gets a durable receipt.
9. **Closed** — record final lifecycle state and retained evidence, owner, policy version, next review/expiry and audit correlation.

Unknown provider/database outcomes must stop in reconciliation/manual review; they must never be reported as successful deletion.

## 6. Proposed WP-13 scope

**WP-13A — Closure boundary and non-destructive foundation (candidate):**
- Define the canonical closure state machine and domain contract.
- Introduce a server-owned closure request/assessment record only after data ownership and legal review.
- Add fail-closed gates for new operations once closure is approved and requested.
- Keep Auth Principal, legacy user_id ownership, finance tables and project history intact.
- Add tests proving closure requests cannot delete or mutate ledger/payment/refund/project/consent evidence.
- Do not implement erasure, FK changes, automatic purge or external Auth deletion in this package.

**WP-13B — Retention and purge (blocked):**
- Requires approved legal retention matrix, controller/jurisdiction, processor/backup behavior and verified live catalog.
- Any later migration must be additive, rehearsed on a production-like copy, reversible where possible, and independently approved.

## 7. Verification requirements before implementation

- Obtain an authorized live PostgreSQL catalog snapshot and compare all FKs, policies, grants, triggers and default privileges against migrations 001–020.
- Exercise disposable fixtures for every cascade/restrict/set-null path, including refund debt, partial/full refunds, partner reversal, investment, license and project history.
- Verify retained records remain inaccessible to unrelated Principals and are addressable only through a canonical retained owner/scope.
- Test request idempotency, concurrent closure requests, partial failure/retry, legal hold and manual reconciliation.
- Prove ledger balance, refund arithmetic, payment-provider reconciliation, commission reversal and consent evidence remain intact.
- Obtain documented approval from the responsible controller/operator and qualified counsel before destructive retention behavior is implemented.

## 8. Disposition

**Repository audit:** complete for the inspected source paths and migrations.  
**Schema risk:** remains confirmed and unresolved.  
**Runtime closure workflow:** not implemented in the inspected surfaces.  
**Production/live state:** not inspected; no live Supabase, Auth provider, external processor or production data was accessed.  
**Action:** keep account deletion, automated closure and destructive purge disabled. WP-13A is ready for architectural review; WP-13B remains blocked by legal and live-catalog prerequisites.
