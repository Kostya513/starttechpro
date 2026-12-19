# StartTechPro WP-15C — Implementation and CI Acceptance

**Work package:** WP-15C.2  
**Status:** IMPLEMENTED — CI ACCEPTED  
**Repository:** `Kostya513/starttechpro`  
**Target branch:** `connector/architecture-foundation`  
**Tested implementation HEAD:** `f27780fed68407fde08ac12182a7b72b1f86db39`  
**CI run:** [#50470942670](https://github.com/Kostya513/starttechpro/actions/runs/50470942670) — successful  
**Architecture:** `docs/STARTTECHPRO_WP15C_DETERMINISTIC_CALCULATION_ENGINE_DESIGN.md`

## 1. Accepted implementation

Created the isolated internal workspace package:

`packages/financial-engine` — `@starttechpro/financial-engine`

The package contains:

- `contracts.ts` — versioned request/result contracts, typed error codes and numeric boundaries.
- `decimal.ts` — strict decimal-string parsing, 8-place quantity scaling, exact rational rounding and PostgreSQL overflow checks.
- `canonical-json.ts` — deterministic recursive key ordering and SHA-256 canonical digests.
- `evidence.ts` — closed normalized source-event schema registry and evidence-digest validation.
- `policy.ts` — exact-one approved policy selection and effective-period/digest validation.
- `calculators.ts` — closed v1 calculator implementations.
- `engine.ts` — pure orchestration and deterministic calculation snapshot.
- `__tests__/financial-engine.test.ts` — numeric, policy, evidence, tampering, deterministic replay and fail-closed regression tests.

Workspace package scripts, TypeScript configuration, npm lock metadata and explicit CI steps were added. The package is included in the existing npm/Turbo workspace.

## 2. Calculation contract delivered

### Arithmetic and storage compatibility

- Financial inputs are canonical strings; monetary calculations use `BigInt` and rational numerator/denominator pairs.
- JavaScript floating-point values are not accepted for financial amounts or quantities.
- Quantity precision is capped at eight fractional digits and at PostgreSQL `numeric(24,8)` maximum.
- Monetary amounts are positive integer minor-unit values and checked against PostgreSQL signed `bigint`.
- Rounding must be explicitly declared: `HALF_UP`, `HALF_EVEN`, `DOWN`, or `UP`.
- V1 currency is RUB with two minor-unit decimal places.
- Only per-line rounding is implemented; no implicit aggregate rounding or remainder allocation exists.

### Policy and evidence validation

- Only one approved policy matching source domain, obligation type, currency, engine version and effective period may be selected.
- Effective periods are half-open: `[effective_from, effective_until)`.
- Missing, overlapping, malformed, altered or incompatible policies fail closed.
- Normalized evidence is checked against a closed source/event/schema registry, ownership fields, canonical timestamps and a recomputed SHA-256 digest.
- Unknown event schemas, unexpected payload fields, unsupported units and caller-supplied amount fields are rejected.

The initial generic normalized schemas are `platform.metered_usage.v1` and `platform.monetary_basis.v1`. They are calculation contracts only; they do not authenticate an external provider or activate a source adapter.

### Closed calculator registry

1. `unit_rate.v1` — exact quantity × integer minor-unit rate.
2. `percentage_of_basis.v1` — exact integer monetary basis × rational numerator / denominator.
3. `fixed_amount.v1` — explicit fixed integer minor-unit amount, bound to one source event.

No dynamic formula evaluation, arbitrary JSON expression, unknown calculator fallback or unknown tariff fallback is permitted.

### Deterministic output

Calculated results include engine and calculator identity, policy revision and digest, source-event references and evidence digests, exact line intermediates, rounding mode, currency, total, canonical snapshot and SHA-256 digest.

Source events are sorted using locale-independent lexical ordering before line generation. Reordered equivalent event sets therefore produce byte-identical output and digest.

The engine returns either `calculated`, `no_charge` or a typed fail-closed error. Zero-rounded lines are omitted; an all-zero result returns `no_charge` and cannot create a zero-value FOL item.

## 3. Tests and CI evidence

### Financial engine regression suite

15 tests cover:

- canonical decimal parsing and invalid numeric representations;
- numeric(24,8) boundary and overflow;
- all four rounding modes and tie behavior;
- canonical JSON and stable SHA-256;
- source evidence digest verification and tampering;
- unknown schemas and Principal ownership mismatch;
- draft, missing, overlapping, altered and incompatible policies;
- half-open effective intervals;
- exact unit-rate calculation and rational intermediates;
- deterministic output under source-event reordering;
- duplicate source-event IDs and unrecognized caller amount fields;
- no-charge behavior;
- percentage-of-basis calculation;
- fixed-amount calculation;
- unsupported units and policy parameter keys.

### Successful CI run #616

[GitHub Actions run #50470942670](https://github.com/Kostya513/starttechpro/actions/runs/50470942670) passed on the exact tested implementation HEAD `f27780fed68407fde08ac12182a7b72b1f86db39`.

Successful checks:

- npm workspace installation using `npm ci`;
- dedicated financial-engine TypeScript validation;
- dedicated financial-engine regression tests;
- repository-wide TypeScript validation;
- repository-wide unit tests;
- lint;
- production build across all five workspace tasks;
- PostgreSQL 16 bootstrap and migrations 001–023;
- audit RPC, RPC trust-boundary, consent, account-closure, payment/refund, FOL security/idempotency and concurrency tests;
- wallet/refund concurrency and project-version atomicity/concurrency regression tests.

The CI run exposed a pre-existing time-dependent fixture in `supabase/tests/financial_obligation_ledger_concurrency.sh`: its policy began at `now() - 1 day`, while its source event used a fixed timestamp at midnight. The policy start was changed to the deterministic `2026-01-01T00:00:00Z`. The subsequent full CI run passed, including the FOL concurrency test.

## 4. Security and scope boundaries

The following were deliberately not implemented or activated:

- No approved pricing policy or tariff was seeded.
- No AI Usage or White Label adapter was connected.
- No legacy `processDailyAICosts`, `processWhiteLabelRoyalty` or storefront pricing behavior was redirected.
- No source event, obligation, adjustment or settlement was written by the engine.
- No Finance RPC, wallet debit/credit, payment, refund or provider API was called.
- No worker, cron, queue, reconciliation process or production configuration was activated.
- No database migration was added or deployed.
- No live Supabase/Auth data, production account or financial record was accessed or modified.

The SHA-256 policy/evidence/snapshot digests establish deterministic content integrity; they are not digital signatures and do not independently prove policy approval or external-provider authenticity. A trusted server-side policy repository and authenticated source adapters remain required before any production obligation writer can use these contracts.

## 5. Remaining work and acceptance boundary

WP-15C accepts the pure deterministic calculation and normalized evidence-validation library only.

Before production obligation creation, a separate work package must implement and test the trusted server-side boundary that:
1. reads immutable approved policies from the FOL repository;
2. accepts source evidence only from authenticated, allowlisted adapters;
3. passes the engine-produced typed result to the WP-15B `create_financial_obligation` RPC;
4. binds the idempotency key to the full engine result and source evidence;
5. prevents callers from substituting amount, line items, policy or snapshot fields.

That integration must not infer or activate unapproved AI Usage or White Label commercial terms. Settlement execution remains a later, separately accepted work package and must continue to use the existing Finance source of truth.

**Acceptance decision:** WP-15C.2 implementation and CI scope accepted. This acceptance does not authorize production deployment, policy approval, source-adapter activation or financial settlement.
