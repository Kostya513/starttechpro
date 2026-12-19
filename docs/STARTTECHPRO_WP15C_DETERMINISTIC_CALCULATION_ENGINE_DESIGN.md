# StartTechPro WP-15C — Deterministic Financial Calculation Engine
## Audit findings, architecture contract and implementation plan

**Work package:** WP-15C  
**Status:** IMPLEMENTED — CI ACCEPTED; see implementation acceptance record  
**Repository:** `Kostya513/starttechpro`  
**Target branch:** `connector/architecture-foundation`  
**Audited branch HEAD:** `886efeaf644c1399ef6e054e3706e9982dac264d`  
**Protected branch HEAD at audit:** `d7bca75a154b37de539e799d5b9df7c3b164d2f4`  
**Previous accepted package:** WP-15B, migration 023, CI run [#50405758979](https://github.com/Kostya513/starttechpro/actions/runs/50405758979)  
**Implementation acceptance:** `docs/STARTTECHPRO_WP15C_IMPLEMENTATION_AND_CI_ACCEPTANCE.md`  
**Tested implementation HEAD:** `f27780fed68407fde08ac12182a7b72b1f86db39`  
**Successful CI:** [#50470942670](https://github.com/Kostya513/starttechpro/actions/runs/50470942670)

---

## 1. Purpose and decision boundary

WP-15C introduces a deterministic, versioned calculation and evidence-validation core for the ecosystem-wide Financial Obligation Ledger (FOL).

The engine converts validated normalized source evidence plus exactly one approved effective pricing policy into a reproducible calculation result. The result is a command payload suitable for the existing `create_financial_obligation` RPC, but WP-15C itself does not persist obligations or execute settlement.

The engine is an internal library inside StartTechPro Billing & Finance. It is not a separate application, payment service, wallet, pricing storefront or AI runtime.

### Non-negotiable invariants

1. Existing Finance remains the only source of truth for actual money movement.
2. The engine is deterministic: same validated inputs, policy revision and engine version produce byte-identical canonical output and digest.
3. All monetary arithmetic is exact integer/rational arithmetic. JavaScript floating-point values are never accepted as financial inputs.
4. No implicit default rate, model, metric, currency, unit, rounding mode or effective policy.
5. Policy and calculator versions are explicit and immutable in every result.
6. Evidence is validated against an allowlisted source/event/schema contract; arbitrary JSON is not accepted as billable evidence.
7. The engine has no database, network, provider, wallet, clock, filesystem or logging dependency.
8. No AI Usage or White Label source adapter is activated in WP-15C.
9. No wallet debit/credit, payment, refund, settlement, worker, cron or production configuration is touched.
10. Legacy billing functions are not silently redirected to the new engine in this work package.

## 2. Repository audit findings

Audit performed against `connector/architecture-foundation` at HEAD `26eb5674269525011b4146c4af728d773d138aef`.

### 2.1 Existing orchestrator billing

File: `packages/orchestrator/src/billing.ts`

- `AI_TOKEN_RATES` is a mutable source-code map of floating-point values. Its business units, effective period and approval status are not represented as an immutable pricing policy.
- `calculateAITokenCost(model, tokens)` uses a floating-point markup multiplier (1.75), `Math.round`, and falls back to a default rate for unknown models.
- `processDailyAICosts` accepts caller-supplied model/token aggregates, calculates the amount and immediately calls `deductFromWallet`.
- This function is not a verified provider usage adapter. It must not become an FOL source adapter merely by wrapping its output.
- `processWhiteLabelRoyalty(licenseeId, clientRevenue)` accepts caller-supplied revenue, reads mutable `white_label_licenses.royalty_rate`, calculates using floating point and immediately debits the licensee wallet.
- No source evidence or immutable commercial terms are established by those functions.

### 2.2 Existing storefront pricing

File: `apps/portal/src/lib/pricing-calculator.ts`

- `calculatePriceBreakdown` uses floating-point percentages and `Math.round`.
- `getAITokenPrice` falls back to the GPT-4o price when a model key is unknown.
- This module is a legacy presentation/pricing helper, not an authoritative FOL policy registry or calculation engine.

### 2.3 WP-15B database foundation

File: `supabase/migrations/023_financial_obligation_ledger_foundation.sql`

- The schema already stores approved policy identity, effective interval, engine version, parameters and policy digest.
- Obligation creation checks for an approved matching policy, validates source-event association/effective interval, verifies item totals and binds idempotency to the full request digest.
- The SQL RPC does not execute the TypeScript formula or independently prove that the supplied calculation snapshot was produced by the declared engine. This is an intentional trust boundary for a trusted server-side writer; WP-15C must make that writer boundary explicit and ensure only the engine's typed result is passed to it.
- Policy parameter JSON has no general-purpose schema evaluator. WP-15C must use a closed, versioned calculator registry, not dynamic formula evaluation.
- `financial_obligation_items.quantity` is `numeric(24,8)`; `unit_rate_minor` and `amount_minor` are PostgreSQL `bigint`. The engine must preserve this precision exactly and serialize integers safely.
- The database supports currency codes in the policy schema, while the current wallet settlement contract remains RUB-only and 32-bit integer bounded. Calculation support must not imply settlement support.

### 2.4 Consequence

The new engine must be independent from `billing.ts` and `pricing-calculator.ts`. The old helpers may remain for existing UI/legacy flows, but they are not trusted inputs to FOL. Any later replacement or disabling of legacy billing is a separate reviewed work package.

## 3. Proposed package boundary

Create a reusable internal workspace package:

`packages/financial-engine/`

Suggested package identity: `@starttechpro/financial-engine`.

Properties:
- TypeScript, strict mode, Node 22 / ES2022.
- No Supabase SDK, database client, network client, provider SDK, UI dependency or wallet imports.
- No external runtime dependency in v1; validation is implemented with strict typed parsers and closed schemas.
- Pure deterministic functions only. No reads of `Date.now()`, `Math.random()`, environment variables or mutable global pricing maps.
- The package exposes typed validation, policy resolution, calculation, canonical serialization and digest functions.
- It is called only from trusted server-side domain code. It must never be imported into browser bundles.

Suggested source layout:

- `src/index.ts` — public exports.
- `src/contracts.ts` — versioned input/output contracts and error codes.
- `src/decimal.ts` — exact decimal-string parser and rational helpers.
- `src/canonical-json.ts` — canonical JSON serialization.
- `src/digest.ts` — SHA-256 digest over canonical UTF-8 representation.
- `src/evidence/registry.ts` — allowlisted evidence schema registry.
- `src/evidence/validate.ts` — normalized evidence validation.
- `src/policy/resolve.ts` — exact-one effective policy resolver.
- `src/policy/validate.ts` — policy schema, digest and engine compatibility checks.
- `src/calculators/registry.ts` — closed calculator registry.
- `src/calculators/unit-rate.v1.ts`
- `src/calculators/percentage-of-basis.v1.ts`
- `src/calculators/fixed-amount.v1.ts`
- `src/engine.ts` — orchestration of validation, policy resolution and calculation.
- `src/__tests__/` — golden vectors, adversarial inputs, deterministic replay and boundaries.

The exact package shape may be refined during implementation without changing the contracts below.

## 4. Calculation contract

### 4.1 Explicit input envelope

A calculation request must include:
- `requestSchemaVersion`;
- `calculationEngineVersion`;
- `sourceDomain` and `obligationType`;
- `businessOccurredAt` as a canonical UTC timestamp;
- `currency`;
- one or more normalized source event references, each with ID, source key, source type, schema version and evidence digest;
- validated billable metrics as canonical decimal/integer strings;
- a complete candidate policy set from the trusted repository reader;
- an explicit calculation correlation ID supplied by the caller (not generated by the pure engine).

The engine must not infer the business timestamp, Principal, amount, unit or currency from free text.

### 4.2 Source evidence validation

Use a closed registry keyed by `sourceDomain + sourceEventType + payloadSchemaVersion`.

Each registered validator defines:
- required and optional keys;
- exact primitive types;
- canonical identifier and timestamp formats;
- supported metric codes and units;
- integer/decimal precision limits;
- relationships between event metadata and evidence payload;
- whether a metric is billable or informational only.

Unknown source, event type, schema version, metric or unit returns a typed validation failure. Extra unrecognized billable fields are rejected rather than silently ignored.

The engine validates the normalized evidence contract; it does not independently authenticate a provider webhook, verify a provider signature or call a provider API. Those duties belong to a future trusted source adapter. No AI provider adapter is included in WP-15C.

### 4.3 Policy resolution

The resolver filters only policies satisfying all of the following:
- `status = approved`;
- exact source domain;
- exact obligation type;
- exact currency;
- supported calculation engine version;
- supported calculator ID and parameter schema;
- `effective_from <= businessOccurredAt`;
- `effective_until IS NULL OR businessOccurredAt < effective_until`.

Result:
- zero matches → `POLICY_NOT_FOUND`;
- more than one match → `POLICY_AMBIGUOUS`;
- exactly one match → validate digest and parameters, then calculate.

Effective intervals are half-open: `[effective_from, effective_until)`.

A future/unknown engine version or calculator ID is a hard failure. No latest-policy fallback, nearest-policy fallback or default rate is permitted.

### 4.4 Closed calculator registry v1

Only these generic deterministic calculators are proposed for v1:

| Calculator ID | Input | Formula |
|---|---|---|
| `unit_rate.v1` | quantity + integer rate in minor units per unit | quantity × rate |
| `percentage_of_basis.v1` | integer monetary basis + rational numerator/denominator | basis × numerator ÷ denominator |
| `fixed_amount.v1` | explicit integer amount in minor units | fixed amount |

The calculator is selected by a strict `calculator_id` in the approved policy parameters. No JavaScript expression, SQL fragment, formula string, dynamic import or `eval` is accepted.

Tiered pricing, progressive brackets, minimum charges, caps, discounts, taxes/VAT, FX conversion and compound formulas are out of scope until separately specified and tested. They must fail closed if encountered.

### 4.5 Exact numeric representation

- Monetary values are integer minor-unit strings at the TypeScript/JSON boundary, converted internally to `bigint`.
- Decimal quantities are canonical base-10 strings, never JavaScript `number`.
- Quantity precision is limited to 8 fractional digits to match the current SQL `numeric(24,8)` column.
- Rational rates use positive integer numerator and denominator strings; floating-point rates are forbidden.
- Intermediate multiplication and addition use `bigint`; no intermediate rounding occurs.
- Amounts must be positive for an obligation and must not exceed PostgreSQL signed `bigint` maximum.
- If a calculated line rounds to zero, the engine returns a typed `NO_CHARGE` result for that line; it must not create a zero-amount FOL item because WP-15B requires positive item amounts.
- Aggregation is performed over already rounded line amounts. V1 supports explicit per-line rounding only; no implicit aggregate rounding or remainder allocation.

### 4.6 Rounding

Rounding is mandatory policy data; no default is supplied.

V1 allowlist:
- `HALF_UP` — exact half rounds away from zero;
- `HALF_EVEN` — exact half rounds to the nearest even integer;
- `DOWN` — toward zero;
- `UP` — away from zero.

All v1 billable obligation amounts are non-negative. Negative corrections are not calculated by this engine; they require a separately typed compensating obligation/adjustment contract.

Rounding unit is exactly one minor currency unit. Rounding mode and scope are included in the policy and every calculation snapshot.

### 4.7 Currency

V1 calculation currency allowlist is intentionally restricted to RUB with two decimal places, matching the existing wallet and WP-15B settlement-intent boundary.

A currency code outside the explicit registry returns `CURRENCY_UNSUPPORTED`. No currency exponent is inferred from locale, browser settings or an unversioned external package. Adding another currency requires an approved currency metadata revision and separate settlement compatibility review.

Calculation support for RUB does not enable wallet settlement; settlement remains WP-15F and the current wallet contract remains separately bounded.

## 5. Canonical output and reproducibility

The engine returns a discriminated result:

- `calculated` — positive total and one or more positive line items;
- `no_charge` — valid evidence/policy but every calculated line rounds to zero;
- `rejected` — typed validation, policy, numeric or compatibility error.

A calculated result contains:
- engine version and calculator ID/version;
- selected policy ID, code, version and verified policy digest;
- source event IDs, keys, schema versions and evidence digests;
- canonical input metric strings;
- per-line formula inputs and exact rational intermediate values;
- rounding mode and rounded line amount;
- currency and minor-unit exponent;
- line item descriptions/keys/units;
- total amount as an integer string;
- canonical calculation snapshot and SHA-256 digest.

Canonical JSON rules:
- object keys sorted lexicographically at every depth;
- arrays retain semantic order; where the contract defines a set, IDs are sorted before serialization;
- no undefined, NaN, Infinity, negative zero, floating-point monetary values or implementation-dependent dates;
- timestamps normalized to UTC ISO-8601 with a fixed precision;
- decimal and integer values represented as canonical strings;
- UTF-8 serialization with no insignificant whitespace.

The same canonical serialization implementation is used for policy digest verification and calculation snapshot digest. Any digest mismatch rejects the request.

The result is designed to map to WP-15B fields:
- `p_amount_minor` receives the canonical integer string;
- each item's `quantity` and `unit_rate_minor` use exact canonical strings;
- `calculation_snapshot` contains the engine, policy, source and rounding snapshots;
- `p_items` contains the engine-produced line list.

No generic caller may construct or edit a calculated result. The future trusted writer must accept the engine result type, not a caller-provided amount DTO.

## 6. Typed error contract

At minimum:
- `INVALID_REQUEST`
- `INVALID_SOURCE_EVIDENCE`
- `UNKNOWN_SOURCE_SCHEMA`
- `UNKNOWN_METRIC`
- `UNKNOWN_UNIT`
- `POLICY_NOT_FOUND`
- `POLICY_AMBIGUOUS`
- `POLICY_DIGEST_MISMATCH`
- `POLICY_NOT_APPROVED`
- `POLICY_NOT_EFFECTIVE`
- `ENGINE_VERSION_UNSUPPORTED`
- `CALCULATOR_UNSUPPORTED`
- `INVALID_POLICY_PARAMETERS`
- `INVALID_DECIMAL`
- `NUMERIC_OVERFLOW`
- `CURRENCY_UNSUPPORTED`
- `NO_CHARGE` (valid non-obligation outcome, not an exception)
- `SOURCE_DIGEST_MISMATCH`

Errors must not contain raw provider payloads, prompts, secrets or unnecessary personal data.

## 7. Test and acceptance matrix

### Numeric correctness
- exact integer and decimal parsing;
- all rounding modes including exact ties;
- very small fractional quantities;
- values at numeric(24,8) precision boundaries;
- maximum PostgreSQL bigint and overflow rejection;
- no floating-point inputs;
- zero result behavior and no zero-value item;
- per-line rounding and exact total aggregation;
- rational percentage calculation without float drift.

### Evidence validation
- accepted schema/version fixtures;
- missing required key;
- unknown extra billable metric;
- unsupported source/event/schema/unit;
- wrong Principal/project association;
- malformed/noncanonical timestamp;
- altered evidence digest;
- caller-supplied amount field rejected unless explicitly part of a source schema as a non-authoritative informational fact.

### Policy resolution
- exact one matching approved policy;
- draft/retired policy rejection;
- effective_from inclusive;
- effective_until exclusive;
- no matching policy;
- overlapping/ambiguous approved policies;
- unsupported engine/calculator version;
- malformed parameters;
- digest mismatch;
- policy/evidence currency or source mismatch.

### Determinism and security
- golden test vectors with fixed expected snapshots and digests;
- repeated calculation produces byte-identical canonical JSON and digest;
- input object key order does not change digest;
- mutation of any billable input changes digest;
- mutation of policy revision changes digest;
- no wall clock, random, environment, database, network or wallet calls;
- fuzz/property tests for decimal parser and rational rounding;
- ensure package cannot be imported from client entry points.

### Integration compatibility
- generated item payload satisfies WP-15B `financial_obligation_items` precision and positive-amount constraints;
- total equals sum of line amounts;
- currency and amount fit the FOL storage boundary;
- no tests invoke `deduct_wallet_atomic`, `credit_wallet_atomic`, payment/refund RPCs or live providers.

## 8. Implementation sequence after approval

1. Create `packages/financial-engine` with strict package/TypeScript configuration.
2. Implement canonical decimal and rational arithmetic.
3. Implement canonical JSON and SHA-256 digest functions.
4. Implement source evidence contracts and allowlisted validators.
5. Implement policy contract, digest verification and exact-one effective policy resolver.
6. Implement the three closed v1 calculators.
7. Implement orchestration and typed result/error contracts.
8. Add golden, boundary, adversarial, deterministic replay and property tests.
9. Integrate package build/test tasks into existing CI.
10. Audit package dependency graph to prove no UI/runtime/provider/Finance side effects.
11. Review WP-15B RPC payload compatibility and record acceptance.

No database migration is planned for the pure engine itself. If implementation proves a database-level constraint or policy approval RPC is necessary, stop and submit a separately scoped additive migration proposal before changing SQL.

## 9. Explicit exclusions

WP-15C does not:
- seed or approve any pricing policy;
- activate AI token rates, AI markups or provider billing;
- connect to real LLM providers or treat simulated usage as evidence;
- activate White Label revenue/royalty calculation;
- change `processDailyAICosts`, `processWhiteLabelRoyalty` or legacy storefront pricing behavior;
- create source adapters, obligations, settlement records or wallet transactions;
- run a worker, cron, queue or reconciliation process;
- deploy migration 023 or any new migration to live Supabase;
- change payment/refund/partner commission behavior;
- invent tax, VAT, FX, jurisdiction, contract, retention or write-off policies.

## 10. Acceptance gate

WP-15C is accepted only when:
- all calculation and evidence contracts are implemented and documented;
- no floating-point arithmetic is used for financial amounts;
- unknown policy/model/metric/unit/currency fails closed;
- deterministic golden vectors and adversarial tests pass;
- all package and repository CI checks pass;
- no financial side effect or production service was contacted;
- code and test results are recorded in an acceptance document.

**Final disposition:** WP-15C.2 is implemented and accepted by CI. The acceptance is limited to the pure deterministic calculation/evidence-validation library. No approved tariff, provider adapter, obligation writer, settlement, live migration or production activation was introduced. See `docs/STARTTECHPRO_WP15C_IMPLEMENTATION_AND_CI_ACCEPTANCE.md`.
