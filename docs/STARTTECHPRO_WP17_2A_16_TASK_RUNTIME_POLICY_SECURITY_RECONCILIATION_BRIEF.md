# WP-17.2A.16 — Task Runtime / Policy & Security Contract Reconciliation Brief

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-17.2A.16  
**Status:** DESIGN RECONCILIATION BRIEF — proposals and owner questions only; no decisions accepted  
**Branch:** `connector/architecture-foundation`  
**Verified pre-write HEAD:** `5e3b7b94d863150d365f422f6576175990e27c36`  
**Source audit:** WP-17.2A.15, blob `afd29832d7a015721fa37074c18aeda316b9f386`  
**Policy & Security contract:** WP-17.2A.13, blob `32093809db5fb632b01d6bf591b08549a2c63bc3`  
**Owner decision brief:** WP-17.2A.14, blob `69380ef70b02ee933e8dc84dd22c1f523915d995`  
**Durable Runtime design:** `docs/CONNECTOR_WP17_2_DURABLE_TASK_RUNTIME_DESIGN_AND_TECHNICAL_PLAN.md`, blob `c0dd451826ca27c1efea7d85ef96e507d55e65dd`

## 1. Purpose and disposition

WP-17.2A.15 compared the checked-in WP-17.1 pure-domain Runtime primitives with the accepted WP-17.2 durable recovery design and identified nine gaps (R-01—R-09). This brief maps those findings to the still-open Policy & Security decisions D-13.5—D-13.10 and identifies the remaining Task Runtime owner decisions.

The purpose is to prevent two opposite errors:

1. treating Task Runtime booleans, worker assertions or local state transitions as authoritative authorization or proof of external effects; and
2. incorrectly making Policy & Security the owner of Task/Attempt lifecycle, retries, cancellation, worker leases or TaskEvent sequence.

**Disposition:** the source audit and the accepted durable design can be reconciled at the contract level, but the executable cross-domain contract is not complete. D-13.5—D-13.10 remain OPEN. The Task Runtime retry/Step history model and resume-event semantics also remain undecided. This brief accepts none of them and authorizes no implementation.

## 2. Authority boundaries that must remain intact

| Authority | Owns | Must not take over |
|---|---|---|
| Identity | Principal authentication and lifecycle | Task execution or policy decision lifecycle |
| Account / Workspace | Membership, roles, ownership and scope facts | Generic action authorization or Finance authority |
| Project | Project lifecycle and resource facts | Task execution state |
| Policy & Security | Permission Grants, Policy Decisions, Action Approvals, execution claims and authorization evidence | Task/Plan/Step/Attempt state, leases, retries, cancellation or TaskEvent sequence |
| Task Runtime | Task/Plan/Step/Attempt, execution leases/fencing, retries, cancellation, recovery and TaskEvent sequence | Issuing its own authorization or treating booleans as trusted evidence |
| Trusted executor / domain adapter | Authenticated execution at the side-effect boundary and attributable result/reconciliation evidence | Self-approval, self-granted capabilities or unverified claims |
| Finance | Financial command allowlist, independent authorization, provider interaction, Ledger and financial reconciliation | Generic CONNECTOR authorization or Task Runtime mutation of money state |

The accepted WP-17.2 design's internal database transaction boundary does not automatically make a cross-context Policy & Security claim and an external side effect one atomic transaction. D-13.6 must define the claim's authoritative linearization and crash semantics; Task Runtime must separately preserve its own atomic Task/Step/Attempt/Event/outbox invariants.

## 3. Gap-to-decision reconciliation

| WP-17.2A.15 finding | Related decision(s) | Required contract outcome | Accountable owners |
|---|---|---|---|
| R-01 — terminal outcome does not inspect complete Attempt history | D-13.6, D-13.7, D-13.8, D-13.10 | Define who supplies authenticated Attempt/executor/reconciliation evidence; Task Runtime must validate the complete authoritative history before terminalization. | Task Runtime, Policy & Security, executor |
| R-02 — cancellation builder does not prove stop/reconciliation | D-13.6, D-13.7, D-13.8, D-13.10 | Distinguish cancellation intent, stop request, authenticated receipt, side-effect reconciliation and final Task outcome. | Task Runtime, Policy & Security, executor |
| R-03 — failed Step is terminal while Task retry path exists | Task Runtime owner decision; D-13.5 and D-13.6 where a new dispatch is authorized | Select a history-preserving retry representation; every consequential new dispatch must bind a new Attempt and fresh claim/evaluation as policy requires. | Architecture owner, Task Runtime, Policy & Security |
| R-04 — missing dedicated Attempt terminal-transition tests | D-13.6—D-13.8 plus Task Runtime verification ownership | First agree outcome classifications and evidence authority; then test timeout, cancellation, abandonment, stale worker, retry and reconciliation cases. | Task Runtime, executor, Policy & Security |
| R-05 — pure transitions are separate; no atomic coordinator | D-13.6, D-13.8, D-13.10 | Keep Task aggregate atomicity inside Task Runtime's trusted transaction boundary; define claim serialization in Policy & Security; specify safe coordination without assuming a distributed transaction. | Task Runtime, Policy & Security |
| R-06 — Attempt status does not distinguish no-effect/effect/unknown | D-13.6, D-13.7, D-13.9 | Define evidence-backed dispatch outcome classes and domain-owned reconciliation; Finance retains its own independent evidence and idempotency. | Task Runtime, executor/domain owners, Finance |
| R-07 — no dedicated Attempt event builders in inspected module | D-13.10 | Decide which audit facts belong to Policy & Security and how they correlate with the single TaskEvent sequence; do not create a competing event stream by assumption. | Policy & Security, Task Runtime |
| R-08 — approval is represented by booleans in pure primitives | D-13.5, D-13.6, D-13.7, D-13.8 | Define canonical exact-action binding, authenticated service identity, claim and minimal verifiable evidence; booleans are not proof. | Policy & Security, Task Runtime, executor |
| R-09 — resume transitions and started-event semantics differ | D-13.10 and Task Runtime owner decision | Define the durable resume/requeue facts, event ordering and cursor behavior; preserve immutable event history. | Task Runtime, Policy & Security |

This mapping identifies dependencies, not accepted solutions. No D-13 decision is closed by the existence of this table.

## 4. D-13.5 — Canonical Action Intent and digest

### Contract question

What exact, versioned representation binds an authorization decision, approval, claim and executor dispatch to the same bounded action?

### Required properties for owner review

- Canonicalization must be deterministic across supported language/runtime implementations, with published cross-language test vectors.
- The binding must include the action and contract version, authoritative resource/scope, security-relevant parameters, applicable Task/Plan/Step/Attempt references, and executor/device constraints where relevant.
- Any security-relevant change to the bound intent must produce a different binding and require reevaluation; an approval must not silently follow a changed plan or target.
- Raw secrets, credentials, unrestricted prompts and sensitive payloads must not be copied into the digest input or audit record merely to obtain a hash. Use approved opaque references or safe bounded representations.
- Digest algorithm, canonical serialization, versioning, normalization, null/omission rules and test vectors remain owner decisions.

### Questions that must be answered

1. Which fields are mandatory for every action class, and which are domain-specific?
2. How are parameter schemas versioned and normalized?
3. How are secret-bearing or low-entropy values excluded or represented safely?
4. What is the compatibility policy when canonicalization or action contract versions change?

**No digest algorithm, serialization format or field list is selected by this brief.**

## 5. D-13.6 — Execution Claim linearization, concurrency and crash semantics

### Contract question

At what authoritative point does one execution identity acquire and consume the right to dispatch one exact action, and what happens if the process crashes around that point?

### Required properties for owner review

- Policy & Security owns the one-time authorization claim; Task Runtime owns Attempt identity and lease/fencing.
- A claim must be bound to the authenticated execution identity, exact Action Intent, and applicable Task/Plan/Step/Attempt and executor context.
- Concurrent claim attempts under the governing one-time policy must yield at most one winner.
- Replays and duplicate idempotency requests must resolve to the same logical claim outcome and must not mint parallel dispatch authority.
- Claim acquisition, final pre-dispatch revalidation and consumption need explicit linearization semantics.
- A crash after claim consumption but before a trustworthy dispatch receipt is an unknown-outcome case unless the contract proves dispatch did not occur. It must enter reconciliation, not blind retry.
- A new consequential dispatch retry uses a new Task Runtime Attempt and a new authorization evaluation/claim under policy. Whether one human approval can cover a bounded retry series remains a separate explicit D-13.4 policy choice.
- Lease expiry alone does not prove that an executor stopped or that an external effect did not occur.

### Questions that must be answered

1. Is the claim one-time per Attempt/dispatch, and what is the exact uniqueness scope?
2. What is the linearization point for acquisition and for consumption?
3. What durable fact distinguishes eligible, claimed, consumed/dispatch-authorized, invalidated and outcome-unknown?
4. What recovery action is permitted after a crash before dispatch, during dispatch, or after provider acceptance but before receipt persistence?
5. How are duplicate requests, stale leases, late executor responses and fencing-token changes handled?
6. Which side owns reconciliation when the external action is domain-specific?

**No table, RPC, transaction, locking strategy, state enum or claim storage is approved here.**

## 6. D-13.7 — Authenticated service identity and trusted executor

### Contract question

How does Policy & Security know which trusted service is requesting authority, and how is the exact action enforced at the actual side-effect boundary?

### Required properties for owner review

- A caller-supplied service name, worker ID, Agent assertion or Task ownership field is not authentication.
- Service identity must be authenticated, attributable, scoped and revocable.
- Executor identity must be bound to the action, resource, adapter/tool, device/session and current execution context where applicable.
- The executor must validate the scoped command at the side-effect boundary and return attributable evidence.
- Stale worker/lease/fencing context must not be able to commit a result or use an obsolete claim.
- Service credentials and secrets must not be persisted in TaskEvents, policy evidence or general metadata.

### Questions that must be answered

1. Which platform trust mechanism authenticates service-to-service callers?
2. How are service identity, execution identity, human requester and approver represented without conflating them?
3. What evidence format is returned by each executor class?
4. How are revocation, key rotation, device loss and compromised executor identities handled?
5. Which executor/domain adapters are trusted to attest no-effect, completed-effect or unknown-effect outcomes?

**No identity provider, credential format, agent protocol or provider integration is selected.**

## 7. D-13.8 — Minimal Task Runtime evidence and revalidation

### Contract question

What minimum immutable references and verified evidence may Task Runtime consume without becoming a second Policy & Security authority?

### Required properties for owner review

- Task Runtime consumes references to authoritative Policy & Security records; it does not copy or recreate grants, approvals or policy decisions as its own source of truth.
- A positive Policy Decision alone is not perpetual dispatch permission.
- Claim acquisition and immediately-before-dispatch checks must revalidate the relevant policy revision, grant/membership/resource facts, approval status, exact intent, executor identity, device/session, cancellation and Task lease/fencing context.
- Missing, stale, revoked, mismatched, unavailable or contradictory evidence fails closed.
- Task Runtime stores only the minimum references and attributable outcome facts needed for its lifecycle and audit.
- The Task Runtime terminal gate must validate complete authoritative Attempt history and domain-owned external-effect reconciliation, not a single supplied Attempt or caller-provided boolean.
- A completed external effect cannot be represented as undone merely because a cancellation request or revocation occurred later.

### Questions that must be answered

1. What stable references and version/revision fields does Task Runtime retain?
2. Which service verifies evidence authenticity and freshness at each boundary?
3. What is the required pre-dispatch revalidation sequence?
4. What evidence is required to mark an Attempt resolved, a Step terminal and a Task terminal?
5. How are policy-service unavailability and evidence-retention expiry represented?
6. How are cancellation and revocation races reflected in Task state and audit history?

**No evidence DTO, adapter, event payload, API or schema is approved here.**

## 8. D-13.9 — Finance command allowlist and independent authorization

### Contract question

Which narrowly scoped financial commands, if any, may be initiated through CONNECTOR, and how does Finance independently authorize and reconcile them?

### Non-negotiable boundary

- Financial Core / Ledger remains the single source of truth for money movement.
- Policy & Security evidence may be an input to Finance, but it does not replace Finance authentication, command allowlist, business rules, amount/limit checks, idempotency or provider reconciliation.
- Task Runtime cannot mutate Ledger state, infer settlement, or declare a financial operation complete from a worker assertion.
- Billing Manager and Workspace roles do not gain wallet, refund, payout, transfer, investment or other financial authority merely by role name.
- Generic CONNECTOR cancellation or claim state cannot settle, reverse or compensate a financial transaction.

### Questions for Finance owner

1. Which command types are allowed, denied or explicitly out of scope?
2. Which subject, account, resource, amount, currency, limit and business-rule checks are mandatory?
3. How are service authentication and idempotency enforced independently by Finance?
4. What are the authoritative provider receipt and reconciliation mechanisms?
5. What financial outcome reference may Task Runtime receive, and what must remain private to Finance?
6. What cancellation/compensation semantics exist per command, without claiming that completed money movement was undone?

**No Finance code, Ledger change, payment provider connection or financial command is authorized.**

## 9. D-13.10 — Audit facts and TaskEvent correlation

### Contract question

Which facts are owned by Policy & Security, which are owned by Task Runtime, and how are they correlated without two competing event histories?

### Required properties for owner review

- Task Runtime remains authoritative for TaskEvent sequence and Task/Plan/Step/Attempt lifecycle.
- Policy & Security remains authoritative for Grant, Decision, Approval, claim and authorization audit facts.
- Correlation must use stable references/identifiers and preserve provenance, ordering context and actor/service identity without copying sensitive payloads.
- A Policy & Security fact must not be represented as if it were a Task Runtime state transition.
- A TaskEvent must not be treated as proof that a policy claim or external side effect occurred unless it references verifiable authoritative evidence.
- Event ordering across bounded contexts must state what is causally guaranteed and what is merely correlated; do not assume a shared global sequence.
- Append-only audit requirements, retention, privacy, redaction and access boundaries must be explicit.

### Questions that must be answered

1. Which authorization lifecycle facts are persisted by Policy & Security?
2. Which Task lifecycle facts are appended to TaskEvent?
3. Which correlation IDs and authoritative references are required in both contexts?
4. How is causal order represented when the two authorities commit independently?
5. Which events are emitted for Attempt lifecycle, approval/claim changes and reconciliation, and which are only internal audit facts?
6. How are duplicate delivery, delayed correlation, retention and privacy handled?

**No event names, payload schemas, second event stream or global sequence are approved here.**

## 10. Remaining Task Runtime owner decisions outside D-13

D-13.5—D-13.10 do not resolve all WP-17.2A.15 findings. The architecture / Task Runtime owner must separately decide:

### TR-01 — Retry after a failed Step

The current pure Step state machine treats `failed` as terminal, while Task has a retrying/requeue path. The accepted design requires a new Attempt for every retry and preservation of prior history.

Owner must choose a representation that does not reopen or erase a terminal Step. Candidate directions for evaluation (not selected):
- create a new immutable Plan version with a replacement Step identity and explicit lineage to the prior failed Step; or
- adopt another explicitly specified history-preserving retry model with equivalent audit and dependency semantics.

The decision must cover dependency references, Plan activation, event ordering, Attempt ordinals, maximum retry counts and how prior failure remains visible.

### TR-02 — Attempt outcome classification

The current Attempt statuses alone do not establish whether external dispatch occurred. Define evidence-backed distinctions for:
- proven failure before dispatch / proven no effect;
- dispatch accepted and effect confirmed;
- effect confirmed absent after authoritative reconciliation;
- effect outcome unknown / reconciliation required.

Do not map `timed_out` or `abandoned` directly to retryable without evidence. Domain adapters own the truth about their side effects; Finance owns financial reconciliation.

### TR-03 — Resume and requeue event semantics

Task transitions allow some waiting/retrying paths back to queued/running, while the inspected started-event builder only represents queued-to-running. Define durable event facts, allowed transition pairs, cursor behavior and whether a resumed Task uses a distinct event from initial start.

### TR-04 — Complete-history terminal gate

Specify one trusted Task Runtime boundary that checks the complete current Plan, all Steps, complete Attempt history, active leases/fencing, cancellation state, unresolved outbox/dispatch work and verified external outcomes before terminalizing a Task. The pure evaluator may remain a pure helper; it cannot claim to authenticate evidence it does not receive.

These decisions must be resolved before implementation planning is treated as complete. They do not authorize changes to the current pure-domain package.

## 11. Scenario verification matrix to be completed after owner decisions

| Scenario | Required proof before a new dispatch or terminal outcome | Unsafe behavior to reject |
|---|---|---|
| Crash before dispatch | Authenticated evidence dispatch did not occur | Assume every crash means no effect |
| Crash after dispatch acceptance | Domain-owned receipt or reconciliation | Blind retry |
| Provider effect completed; response lost | Authoritative idempotency/status lookup | Interpret missing response as failure |
| Lease expired; stale worker returns | Current fencing and Attempt identity | Accept late stale success |
| Timeout | Dispatch phase and evidence-backed outcome class | Treat timeout as no-effect proof |
| Attempt abandoned | Authorized classification and reconciliation result | Default abandoned to retryable |
| Cancellation during active work | Durable intent, stop receipt and effect reconciliation | Mark cancelled on request alone |
| Policy/approval revoked before dispatch | Fresh authoritative revalidation | Trust stale boolean or cached allow |
| Claim acquired; process crashes | Defined linearization and unknown-outcome recovery | Mint parallel claim |
| Retry after failed Step | Accepted immutable history representation, new Attempt and required new claim | Reopen terminal Step implicitly |
| Finance operation uncertain | Finance-owned idempotency/provider reconciliation | Let generic Task/claim state settle money |
| Concurrent terminalization | Complete-history serialized gate | Two conflicting terminal outcomes |
| Resume from waiting/retrying | Accepted transition and event cursor contract | Emit an initial-start event for an undefined resume |

The final matrix must add owner, evidence source, transaction boundary, failure response and test method for every scenario. It is not yet an implementation test plan.

## 12. Ordered next steps and gates

1. Review this reconciliation brief with the WP-17.2A.13 contract and WP-17.2A.15 source audit.
2. Obtain explicit owner decisions for D-13.5—D-13.10. Each decision must state accepted wording, amendments, accountable owner and unresolved dependencies.
3. Obtain explicit Task Runtime / architecture-owner decisions for TR-01—TR-04.
4. Record accepted decisions in a separate acceptance artifact; do not treat this brief as acceptance.
5. Build the final scenario verification matrix from accepted contracts.
6. Keep WP-17.2A.8 blocked until the authorized operator supplies the sanitized read-only deployed-catalog export through the approved administrative process.
7. Keep WP-17.2B blocked until the catalog prerequisite is reconciled and separate implementation authorization is granted.

## 13. Explicit exclusions and safety boundary

This document is a documentation-only reconciliation brief. It authorizes no:
- Runtime code, state-machine, Attempt, event builder or event vocabulary changes;
- package, API, RPC, adapter, worker, queue, dispatcher, outbox, lease or persistence implementation;
- SQL/DDL, schema, migration, RLS or live database access;
- Supabase connection or credential request;
- Yandex provisioning or other infrastructure/provider connection;
- Financial Core, Ledger, payment, refund, payout, settlement or transfer changes;
- duplicate Identity, Account, Workspace, Project, Policy & Security, Finance or Task authority;
- production activation or change to `ecosystem-v1`.

Continue only on `connector/architecture-foundation`. Preserve one file/commit at a time and wait for complete CI before another repository write.
