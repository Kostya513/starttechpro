# WP-15D.2 — Trusted FOL Integration Foundation: Implementation and CI Acceptance

**Project:** StartTechPro  
**Work package:** WP-15D.2  
**Status:** IMPLEMENTED AND ACCEPTED for the trusted integration-foundation scope  
**Working branch:** `connector/architecture-foundation`  
**Accepted code HEAD:** `586d3e65f6716b1d036718aa73a7017ebb0b8053`  
**CI:** [Run #50480112044 — successful](https://github.com/Kostya513/starttechpro/actions/runs/50480112044)

## 1. Delivered implementation

### Shared orchestration package

Added `packages/financial-ledger` as `@starttechpro/financial-ledger`. It is a domain/orchestration package independent of Next.js, Supabase SDK and external providers.

It defines repository ports, source-event and obligation contracts, trusted adapter contracts, the immutable allowlist registry, strict row mappers and one `calculateAndCreateFinancialObligation` orchestration path.

### Trusted adapter registry and authority boundary

- `StaticTrustedSourceAdapterRegistry` resolves only adapters registered by trusted server composition code, keyed by exact `sourceDomain:eventType:schemaVersion`.
- Unknown adapter keys fail closed.
- Adapter-owned metadata defines source domain, event type, schema version, obligation type, obligation direction and verification method.
- The command context contains only server-resolved Principal, Project and correlation scope; it cannot choose the commercial obligation type, debtor/creditor direction, verification method or policy.
- The current registry has only deterministic test adapters. No production source adapter is registered.

The registry is an application trust boundary, not cryptographic proof of source authenticity. Every future adapter must independently authenticate/verify its source before returning normalized evidence.

### Source-event persistence and dual digest handling

- A trusted adapter produces normalized source evidence.
- The repository writes through the existing `record_financial_source_event` service-role RPC.
- The orchestration path reads the persisted row back before calculation.
- It checks source identity, event type, schema version, Principal/Project scope, timestamp, verification method and non-null verification state.
- The database `ledgerEvidenceDigest` and WP-15C `engineEvidenceDigest` remain distinct typed values; no claim is made that their projections are interchangeable.
- The engine digest is recomputed from the adapter's trusted draft plus the persisted event ID and compared with the read-back row. Tampered persisted evidence fails before obligation creation.
- The database digest returned by the write RPC must match the digest read back from the persisted row.

### Approved policy reader

- Added strict mapping from the database row into the WP-15C `FinancialPricingPolicy` projection.
- Only `status = approved` rows are accepted.
- The exact `policy_digest` is recomputed using the WP-15C policy projection and must match.
- Unknown fields and malformed parameter envelopes fail closed.
- The storage envelope for `financial_pricing_policies.parameters` is explicitly defined as `{ calculatorId, roundingMode, values }`.
- Timestamp normalization rejects sub-millisecond precision loss.
- The existing exact-one/effective-period policy selection remains in the deterministic engine.

No policy authoring, approval endpoint, approved tariff or commercial policy was added.

### Engine-to-ledger writer

- Added explicit `sourceEventId` to every WP-15C `CalculationLine`; no parsing from `lineKey`.
- The orchestration parses the exact engine snapshot JSON and verifies its digest before mapping it to the existing `create_financial_obligation` RPC.
- Each financial obligation item references the exact persisted source-event ID.
- Amount, quantity, unit, unit rate, policy and calculation snapshot values come from the deterministic engine result, not caller-supplied DTOs.
- Obligation idempotency key includes source-event ID, both evidence digests, policy ID, calculation digest, Principal/Project scope, obligation type and direction.
- A `no_charge` engine result creates no obligation.

### Server-side Supabase adapter

Added `apps/portal/src/lib/financial-ledger/supabase-repository.ts`:
- marked `server-only`;
- uses the existing service-role Supabase client;
- reads persisted source events and approved policies;
- writes only through the existing narrow source-event and obligation RPCs;
- does not expose a public API route or a browser-callable writer.

### Build and CI integration

- Added the financial-ledger workspace package and lockfile entries.
- Added package type validation and regression tests to CI.
- Updated Turbo dependency ordering so workspace dependencies are built before dependent typecheck/test/dev tasks.

## 2. Verification

CI run #50480112044 passed on accepted HEAD `586d3e65f6716b1d036718aa73a7017ebb0b8053`:
- financial-engine type validation and regression tests;
- financial-ledger type validation and regression tests;
- repository-wide TypeScript validation;
- unit tests;
- lint;
- production build;
- migrations 001–023 on disposable PostgreSQL;
- audit RPC, consent, account closure, payment/refund, wallet concurrency, FOL security/idempotency/concurrency and project-version atomicity regression suites.

The financial-ledger package tests cover approved policy mapping and digest mismatch, strict parameter envelope and timestamp precision, persisted source-event mapping and verification method allowlist, engine-derived obligation creation, zero-charge behavior, Principal/Project mismatch, absent verification state, tampered persisted evidence, unapproved policies and unknown adapter keys.

## 3. Explicit limitations and exclusions

WP-15D.2 is an integration foundation, not production financial activation.

Not implemented or activated:
- production AI Usage, White Label or YooKassa source adapters;
- approved commercial policies, tariff seeding or policy authoring/approval workflow;
- legacy billing redirection or historical backfill;
- Finance settlement, wallet debit/credit, payment/refund or external money movement;
- workers, cron, queue or reconciliation runtime;
- public API endpoints;
- live Supabase deployment or production configuration changes.

Migration 023's source-event RPC still sets `verified_at` when it records the event and does not itself authenticate a provider. Therefore only code inside the trusted server adapter boundary may call it, and no current production adapter is enabled. The current test adapter is not evidence of production source authenticity.

No SQL migration was added in WP-15D.2. No live database, production Principal, wallet, payment, refund, external provider or production setting was modified.

## 4. Acceptance decision

**WP-15D.2 is accepted** for the delivered shared orchestration, trusted adapter registry, policy mapping, dual-digest verification, source-event read-back and engine-result-only obligation writer foundation.

This acceptance does not approve any commercial tariff, source domain, billing activation, settlement or production deployment.

**Next engineering stage:** WP-16.1 — read-only CONNECTOR Core & Runtime implementation audit and integration gap analysis. Reconcile the current CONNECTOR architecture documents with current code, identify reusable components, map shared StartTechPro domain contracts and define the exact implementation sequence before building the runtime.
