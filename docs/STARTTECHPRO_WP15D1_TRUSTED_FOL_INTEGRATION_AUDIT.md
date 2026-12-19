# StartTechPro WP-15D.1 — Trusted FOL Integration Audit and Technical Plan

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-15D.1  
**Status:** READ-ONLY AUDIT COMPLETE — TECHNICAL PLAN PROPOSED, AWAITING APPROVAL  
**Repository:** `Kostya513/starttechpro`  
**Branch:** `connector/architecture-foundation`  
**Audited HEAD:** `63e2e2e9fad68d795a569cb5501b2d3b223f9c2a`  
**Protected branch:** `ecosystem-v1` — not modified  
**Scope:** Repository source, migrations 001–023, WP-15B SQL contracts, WP-15C engine, current Finance and provider flows. No live database or external provider was accessed.

---

## 1. Executive conclusion

WP-15C delivered a pure deterministic calculation library. WP-15B delivered private FOL tables and server-role-only write RPCs. The repository does not yet contain a trusted runtime integration joining them.

The next implementation must be a server-only orchestration boundary that owns the complete chain:

1. load an approved policy from the private FOL repository;
2. load or accept source evidence only from a trusted, allowlisted adapter;
3. verify the persisted source-event identity and evidence;
4. map database records to the WP-15C contracts;
5. execute the calculation engine inside the trusted boundary;
6. map the engine-produced result to the exact WP-15B RPC arguments;
7. create the obligation idempotently;
8. return only a bounded result/correlation reference to the caller.

A public API must never accept amount, policy, line items, evidence digest, verification method, calculation snapshot or obligation parties as authoritative caller-controlled values.

**WP-15D must not activate AI Usage, White Label, YooKassa re-accounting, wallet settlement, or any commercial policy.**

## 2. Repository facts

### 2.1 Runtime integration does not exist yet

- `packages/financial-engine` is a pure calculation package.
- No production call site currently imports or invokes it.
- No repository implementation was found for a FOL policy repository, source adapter registry, source-event reader/writer service or obligation writer.
- No application call site was found for `record_financial_source_event` or `create_financial_obligation`.
- CI invokes engine typecheck/tests and the SQL tests, but that is not a runtime integration.
- The existing Supabase service clients are in Portal and Orchestrator. Portal's service client is marked server-only; the Orchestrator client is also server-side but dynamically requires the Supabase SDK.

### 2.2 FOL database privileges and policy lifecycle

Migration 023:
- enables RLS on all seven FOL tables;
- revokes direct table access from browser roles and service_role, then grants service_role SELECT only;
- exposes narrow SECURITY DEFINER write RPCs to service_role only;
- pins each RPC's search_path to `pg_catalog,pg_temp`;
- protects source evidence and obligation history from mutation;
- prevents approved/retired pricing policy revisions from later mutation/deletion.

No controlled application RPC or workflow for creating, approving, retiring or publishing pricing policies was found. Service_role has SELECT but no direct policy INSERT/UPDATE. Policy approval is therefore not an implemented application capability. WP-15D must read existing approved revisions only and must not invent an approval endpoint or seed a commercial tariff.

### 2.3 Source event RPC is a trusted-server boundary, not an authenticity verifier

`record_financial_source_event(...)`:
- is SECURITY DEFINER with pinned search_path;
- is executable only by service_role;
- computes a server-side SHA-256 digest over the request;
- is immutable and idempotent by (source_domain, source_event_key).

However:
- `verification_method` is supplied by the caller;
- `verified_at` is set to `now()` unconditionally;
- the function does not validate a provider signature, authenticate the adapter, fetch a provider object or independently establish source authenticity.

Therefore a caller with service_role can persist a record labelled `provider_webhook` or `signed_provider_api` without the RPC itself proving that verification happened. The trusted adapter must complete verification before invoking the RPC. The server-side API must never forward caller-supplied verification claims.

The existing test exercises the RPC as service_role and validates idempotency. It does not establish provider-authentication semantics.

### 2.4 Source-event digest formats are not currently interchangeable

WP-15B SQL computes `financial_source_events.evidence_digest` over a PostgreSQL JSONB object using snake_case database keys and PostgreSQL JSONB text serialization.

WP-15C `evidenceDigest()` computes a digest over a TypeScript canonical JSON object using camelCase contract keys and the package's own canonical serializer.

These are different canonical projections and serialization contracts. A database `evidence_digest` cannot be passed directly as the WP-15C `NormalizedSourceEvent.evidenceDigest` and expected to validate.

WP-15D must explicitly preserve both identities or establish one shared, versioned canonical projection with golden cross-runtime vectors. It must not silently compare unrelated digests or overwrite one with the other.

Recommended contract:
- `ledgerEvidenceDigest`: immutable digest returned by WP-15B and retained with the persisted source-event reference;
- `engineEvidenceDigest`: digest recomputed by WP-15C from the mapped normalized TypeScript contract;
- calculation snapshot binds the source event ID and the ledger digest, while the engine validates the normalized contract using its own digest.
A later additive migration may be proposed if a shared database digest version is preferable, but it is not required merely to build the initial server adapter.

### 2.5 Policy digest needs an explicit cross-layer contract

WP-15C `policyDigest()` hashes the canonical TypeScript policy projection (camelCase fields). WP-15B stores `policy_digest` and `parameters`, but the SQL schema does not recompute the digest and no application policy writer/approval workflow exists.

The repository reader must:
- map database fields to one exact versioned TypeScript policy projection;
- verify the stored digest against that projection;
- reject unknown engine/calculator versions, malformed parameters and unsupported currencies;
- return only status=approved policies;
- fail closed on zero or multiple matching policies.

WP-15D must add golden vectors covering database row → mapped policy → canonical digest. It must not treat the presence of a 64-character digest as proof of approval; approval status and immutable database revision remain separately required.

### 2.6 Obligation RPC enforces storage invariants, not calculation correctness

`create_financial_obligation(...)` verifies:
- approved policy ID, source domain, currency and obligation type;
- existence and domain of each referenced source event;
- source Principal association with one of the obligation parties;
- source event effective-period match when `occurred_at` is non-null;
- exact equality between item amount sum and obligation amount;
- request-digest idempotency by obligation key.

It does not:
- run the WP-15C calculator or prove the snapshot was produced by that engine;
- verify a source-event provider signature or adapter identity;
- require `verified_at` to be non-null or inspect verification method;
- compare source-event project_id with the obligation's project context (the obligation table currently has no project_id);
- validate the full source payload against the WP-15C evidence schema;
- independently derive line quantities/rates/amounts from the stored policy.

This is consistent with the intended trusted-writer design only if no untrusted route can call the RPC and only the engine result can reach it.

### 2.7 Engine result-to-SQL mapping needs one contract refinement

The current `CalculationLine` contains lineKey, quantity, unit, rate and amount but no explicit `sourceEventId`. The engine prefixes the event ID into `lineKey`, which is not a safe persistence contract for populating WP-15B's required `source_event_id`.

WP-15D must add an explicit immutable `sourceEventId` field to each calculated line (or an equally explicit typed association). The writer must never parse event IDs out of a display/key string.

The engine's `snapshot` is a canonical JSON string, while the RPC accepts JSONB. The trusted writer must parse that exact string, validate the result shape/digest again at its boundary, and pass the parsed object without reconstructing or editing the financial values.

### 2.8 Existing source flows must not be double-counted

- `processDailyAICosts` accepts caller-supplied model/token aggregates, uses floating-point rates and immediately debits the wallet. It is not a trusted provider usage source.
- `processWhiteLabelRoyalty` accepts caller-supplied client revenue, reads mutable `white_label_licenses.royalty_rate`, and immediately debits the wallet. It is not canonical revenue evidence.
- YooKassa webhook notifications are treated as hints; the route fetches the canonical payment/refund object over authenticated TLS and validates it against stored payment/refund intents before invoking existing Finance RPCs.
- `process_yookassa_payment` already settles payment/subscription and partner commission in the existing Finance transaction path. Re-emitting those movements as new FOL obligations before a source-by-source double-accounting design would duplicate the financial lifecycle.
- No worker/cron/queue runtime was established by this audit.

Consequently WP-15D must not wire any of these existing flows into FOL in this package. A future adapter requires its own source-specific audit, idempotency mapping and double-accounting proof.

---

## 3. Proposed WP-15D.2 architecture

### 3.1 Separation of domain and infrastructure

Recommended workspace boundary:

- `packages/financial-ledger`: shared server-domain orchestration and typed ports. It depends on `@starttechpro/financial-engine`, but not on Supabase SDK, Next.js, provider SDKs, wallet code or UI.
- `apps/portal/src/lib/financial-ledger/`: initial server-only Supabase repository adapter, guarded by `import "server-only"`, using the existing service client.
- Future CONNECTOR execution surfaces may use the same domain package through their own trusted infrastructure adapter; no parallel Finance ledger is created.

The package should expose narrow operations, not a generic service-role database client:
- read approved policy candidates for an exact calculation scope;
- read immutable source-event rows by persisted IDs;
- persist normalized source events only from a trusted adapter command;
- calculate and create an obligation as one internal orchestration operation.

### 3.2 Trusted source adapter contract

A source adapter must be registered server-side by exact source domain, event type and schema version. It owns:
- authentication/verification of the original source (where applicable);
- validation of provider/internal identity and ownership;
- extraction of canonical occurred_at and Principal/project references;
- construction of the allowlisted normalized evidence payload;
- trusted verification method selection;
- stable source_event_key/idempotency key.

The API caller may provide a reference to a known operation, not a verification method, amount, policy, event digest or normalized billable payload.

WP-15D.2 should implement only the adapter interface and deterministic test adapter/fixtures. No production AI, White Label or YooKassa adapter is activated.

### 3.3 Policy repository

The repository reader:
- queries only `status = approved`;
- filters by source domain, obligation type, currency and effective timestamp;
- maps DB rows through one strict schema;
- verifies policy digest using the versioned WP-15C projection;
- passes candidates to the engine, which enforces exact-one matching;
- rejects malformed rows and digest mismatch without fallback.

Policy authoring, approval authority, staff separation-of-duties and tariff content remain separate gates.

### 3.4 Source event repository and integrity

The adapter persists through `record_financial_source_event`, then the repository reads the canonical stored row back. The orchestration verifies:
- the returned event ID and source key;
- source domain/type/schema version;
- Principal and project association;
- occurred_at is present and canonical for billable evidence;
- stored ledger digest and normalized payload remain unchanged;
- verification method is consistent with the registered adapter.

The database digest and engine digest are kept as separate typed values unless a separately approved shared hash contract is implemented.

### 3.5 Engine invocation and obligation writer

One internal orchestration method performs:
1. adapter verification and normalized event creation;
2. persisted source-event retrieval;
3. approved policy retrieval;
4. database-to-engine mapping;
5. engine calculation;
6. no_charge handling without any FOL obligation write;
7. explicit sourceEventId mapping for every positive calculation line;
8. snapshot JSON parse and digest verification;
9. deterministic obligation key generation from namespace + stable source identities + calculation result digest;
10. `create_financial_obligation` RPC invocation with engine-derived amount/items/policy and fixed server service identity;
11. bounded result return.

Do not expose a public `createFromCalculatedResult(dto)` function. TypeScript types alone do not make caller-provided objects trusted. The orchestration must calculate and write within one server-only call path, with no API-controlled amount or snapshot substitution.

Idempotency must bind the full source-event set, policy revision/digest, engine result digest, debtor/creditor scope, amount, currency and item payload. A repeated identical command returns the existing obligation; changed evidence or calculation conflicts.

### 3.6 No movement of money

The writer calls only `create_financial_obligation`. It must not call:
- wallet debit/credit RPCs;
- payment/refund RPCs;
- `begin_financial_obligation_settlement`;
- YooKassa or any external provider;
- workers, queues or cron.

Finance remains the only source of truth for actual money movement.

---

## 4. WP-15D.2 implementation sequence

1. Add `packages/financial-ledger` with strict types and injected repository/adapter ports.
2. Add explicit source-event persistence DTOs separating ledger digest from engine digest.
3. Refine WP-15C line contract to carry `sourceEventId` explicitly and add regression/golden tests.
4. Implement server-only policy reader with strict DB row mapping and policy digest golden vectors.
5. Implement source-event reader/recorder adapter with no caller-controlled verification metadata.
6. Implement one internal calculate-and-create orchestration method; no general-purpose public writer DTO.
7. Map calculated results to WP-15B RPC payload with strict numeric/string/JSONB validation.
8. Add tests for forged caller input, unapproved/ambiguous policies, digest mismatch, missing/unverified source events, Principal/project mismatch, wrong policy period, tampered persisted evidence, changed idempotency payload and RPC error handling.
9. Add disposable PostgreSQL integration tests that exercise the actual server adapter contracts and existing RPCs.
10. Add package typecheck/tests and integration suite to CI.
11. Audit dependency graph and all exports to prove no browser import or Finance movement path.
12. Record acceptance and explicit exclusions.

No database migration is assumed in advance. If audit-to-implementation proves the database must distinguish verified from merely received evidence or needs a shared canonical digest, stop and prepare a narrowly scoped additive migration with its own tests before proceeding.

## 5. WP-15D.2 acceptance criteria

- Only registered trusted server adapters can create normalized FOL source events.
- Caller-controlled verification claims cannot reach the persistence RPC.
- Policy rows are read-only and only approved, digest-valid, effective policies reach the engine.
- Database and engine digests have explicit non-confusable types and documented projections.
- Every calculation line maps to exactly one persisted source_event_id without parsing string keys.
- Only the engine-produced result from the same orchestration call reaches the obligation RPC.
- The RPC's idempotency key and request digest cover the complete financial request.
- No browser bundle, public endpoint or untrusted role can invoke FOL write operations.
- No wallet/payment/refund/provider/settlement side effects occur.
- All disposable PostgreSQL, unit, type, lint and production-build CI checks pass.

## 6. Explicit exclusions and blockers

Not included:
- approval or authoring of commercial policies;
- AI Usage or White Label source adapters;
- YooKassa payment/refund migration or duplicate FOL representation;
- legacy billing redirection;
- historical backfill;
- wallet settlement and reconciliation;
- worker/cron/queue activation;
- production deployment or live Supabase changes;
- tax, VAT, FX, legal, due-date, collection, grace-period or write-off policy.

**Approval required:** this document is an audit and proposed technical plan only. No WP-15D.2 code or database migration has been implemented.
