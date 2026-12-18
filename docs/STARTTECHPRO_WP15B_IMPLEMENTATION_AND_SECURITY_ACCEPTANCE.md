# StartTechPro WP-15B — Financial Obligation Ledger Foundation
## Implementation and security acceptance record

**Work package:** WP-15B  
**Repository:** `Kostya513/starttechpro`  
**Implementation branch:** `connector/architecture-foundation`  
**Status:** ACCEPTED — repository implementation and disposable PostgreSQL CI verification  
**Tested code HEAD:** `d4480ce9bbf03ecf1033c1ec1f01a7417799b4a7`  
**CI:** [Run #50405758979 — successful](https://github.com/Kostya513/starttechpro/actions/runs/50405758979)

## 1. Scope delivered

WP-15B adds the persistence and security foundation for one ecosystem-wide Financial Obligation Ledger inside the existing Billing & Finance bounded context.

The implementation records normalized financial evidence, approved pricing-policy snapshots, obligations, line items, append-only adjustments/events and settlement intents. It does not create or move money. Existing Finance remains the sole source of truth for wallet balances, wallet transactions, payments, refunds and provider settlement.

## 2. Files

- `supabase/migrations/023_financial_obligation_ledger_foundation.sql`
- `supabase/tests/financial_obligation_ledger_security.sql`
- `supabase/tests/financial_obligation_ledger_concurrency.sh`
- `.github/workflows/ci.yml`

No application runtime adapter, frontend surface, worker, cron or provider integration was added.

## 3. Schema delivered

Seven tables:

1. `financial_source_events` — normalized, immutable, idempotent source evidence; request digest binds event identity, Principal/project association, provider identity, occurrence time, verification method, schema version and normalized evidence.
2. `financial_pricing_policies` — versioned policies with effective periods and draft/approved/retired states; approved/retired revisions are immutable.
3. `financial_obligations` — ecosystem-wide debtor/creditor, amount, currency, policy snapshot, calculation snapshot and lifecycle state.
4. `financial_obligation_items` — immutable line items linked to source events; item totals must equal the obligation amount at creation.
5. `financial_obligation_adjustments` — append-only correction records.
6. `financial_obligation_settlements` — idempotent settlement attempts, including pending/failed/unknown states and references to authoritative Finance records.
7. `financial_obligation_events` — append-only lifecycle history.

### Ownership and deletion protection

- Principal references point to canonical `principal_lifecycle` records with `ON DELETE RESTRICT`.
- Project references use `ON DELETE RESTRICT`.
- Wallet transaction and payment references use `ON DELETE RESTRICT`.
- No cascading deletion is used for FOL evidence or financial history.
- No parallel Identity, Account, Workspace, wallet or money ledger is introduced.

## 4. Security and write boundaries

- RLS is enabled on all seven tables.
- `anon` and `authenticated` receive no direct table access or privileged write RPC execution.
- `service_role` receives documented SELECT access and narrowly scoped RPC EXECUTE permissions; it receives no direct table INSERT/UPDATE/DELETE privileges.
- Definer RPCs pin `search_path = pg_catalog, pg_temp`, qualify database objects and have explicit grants.
- Source events, obligation items, adjustments and obligation events are append-only.
- Approved and retired pricing policies cannot be changed or deleted.
- Source event and obligation creation use conflict-safe idempotency. Reuse of a key with a different request digest fails.
- Settlement intents reserve pending/unknown/succeeded amounts against over-allocation.
- A new wallet-debit settlement intent checks the canonical Principal lifecycle and is denied unless the debtor Principal is active.

## 5. RPC contracts

### `record_financial_source_event(...)`

- Computes a server-side SHA-256 request digest.
- Creates the normalized source event and sets server verification/receipt timestamps.
- Equivalent replay returns the original ID and digest.
- Reuse of the same source key with different evidence or context fails.

### `create_financial_obligation(...)`

- Requires an approved matching policy revision.
- Requires a non-empty array of normalized line items.
- Validates source event existence, source domain, party relationship and policy effective period where the source occurrence timestamp is known.
- Validates that item amounts sum exactly to the obligation amount.
- Snapshots policy identity, version, digest, engine version and parameters.
- Binds the idempotency key to the full normalized request digest.
- Creates the obligation, line items and initial event atomically.

### `begin_financial_obligation_settlement(...)`

- Creates a pending settlement intent only.
- Restricts the first settlement path to RUB wallet debit/credit intents and Principal↔platform obligations.
- Validates party direction, Principal lifecycle for new debits and outstanding amount reservations.
- Does not call wallet/payment RPCs and does not move money.
- Final monetary execution and reconciliation remain WP-15F.

## 6. Explicit compatibility decisions

- Existing `user_wallets`, `wallet_transactions`, `payments`, `payment_refunds`, subscription settlement and partner commission/reversal logic remain unchanged.
- FOL does not write wallet balances or `wallet_transactions` directly.
- Wallet settlement intents are constrained to RUB and the current wallet integer amount range. No multi-currency support is claimed.
- No AI Usage or White Label policy rows are seeded or activated.
- No partner commission migration or historical backfill is performed.
- No direct debit bypass is added to WP-14A lifecycle enforcement.

## 7. Tests and CI

The successful CI run applied migrations 001–023 on disposable PostgreSQL 16 and passed:

- existing audit RPC privilege isolation;
- analytics/version RPC trust-boundary tests;
- consent evidence/registration security;
- non-destructive account closure lifecycle;
- existing payment/refund/RLS invariants;
- FOL schema, grants, RLS, immutability, policy immutability and FK retention tests;
- source-event idempotency and conflicting-digest rejection;
- obligation idempotency and full-request conflict rejection;
- line-item total validation;
- settlement intent idempotency and pending-reservation over-allocation prevention;
- concurrent first-write source-event idempotency;
- concurrent obligation creation with exactly one obligation, one item and one creation event;
- existing wallet/refund concurrency;
- atomic project-version creation and concurrency;
- TypeScript validation, unit tests, lint and production build.

**CI run:** [#50405758979](https://github.com/Kostya513/starttechpro/actions/runs/50405758979)  
**Tested code HEAD:** `d4480ce9bbf03ecf1033c1ec1f01a7417799b4a7`

## 8. Non-deployment and exclusions

Acceptance is limited to repository source and disposable PostgreSQL CI.

- Migration 023 has **not** been deployed to live Supabase.
- No live database, production user, wallet, payment, refund or financial record was modified.
- No provider, external service, production configuration, cron or worker was contacted or activated.
- No AI Usage billing, White Label royalty collection, automatic settlement, historical backfill, account deletion or anonymization was activated.
- Business-policy gates documented in WP-15A remain open.

## 9. Next work package

Proceed to **WP-15C — deterministic, versioned calculation engine and evidence validation**.

WP-15C must remain a pure calculation/evidence-validation layer. It must not activate an unapproved tariff, write wallet transactions, perform settlement, or infer missing commercial policy. AI Usage and White Label adapters remain separately gated by their approved source evidence and commercial terms.

**Final disposition:** WP-15B is accepted as the additive SQL/security foundation for the StartTechPro Financial Obligation Ledger.
