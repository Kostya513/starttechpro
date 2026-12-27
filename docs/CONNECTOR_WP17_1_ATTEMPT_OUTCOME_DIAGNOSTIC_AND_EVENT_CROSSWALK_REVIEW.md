# CONNECTOR WP-17.1 — Attempt Outcome, Diagnostics and Event Crosswalk Review

**Status:** Architecture review proposal only. No owner decision is implied by this document.  
**Branch:** `connector/architecture-foundation`  
**Baseline HEAD inspected before creation:** `f4b769e41d5f71c097a4226c8f84898fefc51bd9`

## 1. Purpose

Consolidate the checked-in Attempt lifecycle proposal (§14), Attempt state-transition crosswalk (§15), retry/Step ordering proposal (§18), and the Event Coverage Audit into one reviewable decision surface.

This document does not replace those source documents, approve candidate event names, or authorize implementation. Its purpose is to expose conflicts and define the decisions that must be made before builders, payload validators, persistence, or runtime adapters change.

## 2. Verified baseline

The following are observations of the checked-in source/design baseline, not new design approvals:

1. Attempt lifecycle is `created → leased → running → succeeded | failed | timed_out | cancelled | abandoned`.
2. `recordAttempt` creates a `created` Attempt against the exact active Plan and a queued Step, enforcing contiguous per-Step ordinals and preventing overlapping active Attempts.
3. `transitionAttempt(attempt, to, at)` validates status transitions but accepts no terminal outcome/diagnostic input.
4. Attempt records may carry bounded `failureCode` and `diagnosticReference`; generic validation does not currently make their presence/status combination coherent.
5. The current model does not establish authoritative lease identity, fencing generation, dispatch identity, or external side-effect receipt.
6. The canonical TaskEvent envelope has optional `stepId` and `attemptId`, but no accepted Attempt lifecycle event vocabulary or dedicated Attempt event builders.
7. `task.step.started` does not bind a matching Attempt; Step completion/failure builders do.
8. A failed Step is terminal in the current Step state machine. A retryable Attempt failure therefore must not automatically become terminal Step failure.
9. Existing single-event builders do not provide a multi-event batch/cursor transaction contract.

## 3. Outcome and diagnostic fields are different concepts

The review must distinguish:

- **Attempt status:** lifecycle state of one execution try.
- **Outcome classification:** bounded machine-readable description of what the executor reported.
- **Failure code:** normalized code for a classified execution failure, not a generic reason for every terminal status.
- **Diagnostic reference:** pointer to separately protected diagnostic material; not the material itself.
- **Evidence provenance:** trusted adapter/executor identity and evidence validation, established outside caller-controlled payload fields.

A status transition alone does not prove the executor's claim or an external side effect. The trusted adapter must authenticate/validate the result before the domain accepts it. Task Runtime must not become the authority for external resource state or Finance settlement.

## 4. Candidate status/diagnostic matrix — unresolved owner decision

The following is a compatibility-oriented candidate for review, not an accepted rule:

| Attempt status | failureCode | diagnosticReference | Review rationale |
|---|---|---|---|
| created | forbidden | forbidden | No execution result exists. |
| leased | forbidden | forbidden | Lease acquisition is not an execution outcome. |
| running | forbidden | forbidden | Terminal outcome has not been accepted. |
| succeeded | forbidden | optional | A successful execution may have protected diagnostics, but cannot carry a failure code. |
| failed | optional pending decision | optional | Preserve current compatibility unless owners choose a stricter classified-failure requirement. |
| timed_out | forbidden | optional | Timeout is its own lifecycle outcome; use a bounded timeout reason vocabulary if needed. |
| cancelled | forbidden | optional | Cancellation is not an execution failure. |
| abandoned | forbidden | optional | Abandonment denotes loss of trusted execution/lease certainty, not a proven failure. |

### 4.1 Conflict requiring explicit resolution

The candidate Attempt event payload proposal in §14.4 currently describes `task.attempt.failed` as carrying a bounded `failureCode`, while the compatibility-oriented matrix above leaves the Attempt aggregate's `failureCode` optional for `failed`.

These are not automatically equivalent. Owners must decide whether:

A. the failed Attempt aggregate requires a failure code and the event mirrors it;  
B. the aggregate may omit it, while the event carries a separate required normalized outcome classification; or  
C. both may omit it, with an explicit unknown/unclassified failure representation.

Do not silently implement one interpretation. If a code is required, define the closed vocabulary, versioning, normalization owner, and compatibility/migration treatment first.

### 4.2 Diagnostic reference constraints

If accepted, a diagnostic reference must be:
- bounded in length and syntax;
- opaque and non-secret;
- access-controlled by the owning diagnostics/artifact domain;
- scoped to the correct tenant/resource;
- non-fetchable as an implicit bearer capability;
- absent from event payloads unless a separate event-schema decision explicitly permits a safe reference.

Raw logs, prompts, credentials, tokens, unrestricted tool parameters, personal data, and sensitive action payloads must not be copied into TaskEvent.

## 5. Result-ingress and transition boundary

Candidate responsibility split:

1. Trusted executor/adapter authenticates the reporting identity and validates the response/receipt source.
2. Adapter maps the observed result to a bounded typed outcome and safe diagnostic metadata.
3. Attempt domain transition validates the allowed state transition and status/field invariants. It must not trust caller-supplied provenance strings.
4. Canonical TaskEvent builder derives Task/Account/Workspace/Plan/Step/Attempt scope from validated domain records and emits only approved bounded facts.
5. A future durable transaction coordinator, if separately authorized, commits aggregate revisions, contiguous TaskEvent sequence and required outbox intents atomically.

Open owner decisions:
- What constitutes a trusted result for each executor class (browser, terminal, local agent, API/service adapter)?
- Is a receipt required, optional, or unavailable for each outcome?
- Who normalizes failure codes and owns the closed vocabulary?
- What evidence is sufficient to classify timeout, cancellation, or abandonment?
- How are unknown external side effects reconciled without blind redispatch?

## 6. Attempt ↔ Step ↔ Task fact crosswalk

Keep the following facts distinct:

| Fact | Owning meaning | Must not imply |
|---|---|---|
| Attempt created | One immutable try/ordinal exists for the active Plan Step. | Lease or execution start. |
| Lease acquired | Authoritative execution claim exists. | Executor has started or side effect occurred. |
| Attempt started | Trusted executor began under the current lease/fencing authority. | External effect succeeded. |
| Attempt terminal outcome | One execution try ended with a classified outcome. | Step or Task is terminal. |
| Step completed/failed | Step-level result accepted by Task Runtime. | Task postconditions independently verified. |
| Task succeeded | Required Task postconditions independently verified. | Any claim beyond those verified postconditions. |

The exact Step-start binding remains open: either extend the Step-start fact to bind the exact running Attempt, or define a separate Attempt-start fact and require a transaction-level invariant linking both. The system must not accept a Step start without a provable current Attempt identity.

## 7. Retry and transaction-ordering requirements

A retryable Attempt failure must not emit terminal `task.step.failed`. The Step must remain in an explicitly accepted non-terminal retry path.

Before implementation, owners must define:
1. Step waiting and re-queued event representation;
2. exact ordering of Task retry, Step re-eligibility, Task queue, Attempt creation, lease claim, Attempt start and Step start;
3. which adjacent facts commit atomically;
4. per-Task event sequence/cursor progression for a multi-event operation;
5. idempotency keys and linearization points;
6. crash recovery between each separately committed operation;
7. concurrency behavior preventing duplicate Attempt ordinals or competing active Attempts;
8. stale lease/fencing rejection and unknown external outcome reconciliation.

Attempt success does not itself complete a Step; Step completion does not itself prove Task success. Independent verification remains a separate gate.

## 8. Required verification matrix

Any eventual implementation must test at least:

- every Attempt status against every diagnostic-field combination;
- rejection of diagnostics on non-terminal states;
- rejection of `failureCode` on success and non-failure terminal statuses;
- safe bounded diagnostic-reference validation and tenant-scope enforcement;
- trusted versus untrusted result ingress;
- invalid, stale, duplicate and mismatched Attempt transitions;
- exact Attempt binding at Step start;
- retryable Attempt failure without terminal Step failure;
- no requeue from terminal Step states;
- exactly one next Attempt under concurrent retry;
- no duplicate ordinal after crash/recovery;
- deterministic contiguous TaskEvent sequence for multi-fact operations;
- full rollback when any member of an atomic batch fails;
- stale lease/fencing rejection;
- timeout/cancellation/abandonment with unknown external effects;
- no blind redispatch where an external side effect may already have occurred.

## 9. Owner decision register

| ID | Decision | Current status |
|---|---|---|
| AO-01 | Select failure-code requirement for `failed` and reconcile with §14.4 event payload proposal. | Open |
| AO-02 | Approve status/diagnostic field matrix and compatibility policy. | Open |
| AO-03 | Define trusted result ingress and evidence provenance by executor class. | Open |
| AO-04 | Define safe diagnostic-reference ownership, access and event exposure. | Open |
| AO-05 | Accept/revise Attempt event names and payload schemas. | Open |
| AO-06 | Decide exact Attempt binding on Step start. | Open |
| AO-07 | Accept Step waiting/requeue facts and retry event ordering. | Open |
| AO-08 | Define multi-event atomicity, sequence progression, idempotency and recovery. | Open |
| AO-09 | Define lease/fencing and external-effect receipt/reconciliation boundaries. | Open |

## 10. Acceptance and implementation boundary

This document is a review proposal only. It does not approve any decision above and does not authorize:
- changes to `packages/ecosystem-runtime` or other runtime code;
- new canonical event names, payload types, builders or validators;
- schema, SQL, DDL, migrations, RLS, repositories or live database access;
- queues, outbox, workers, lease services or production activation;
- provider/device integrations or Yandex resource creation.

WP-17.2A.8 still requires a sanitized read-only deployed-catalog export supplied through the approved operator process. WP-17.2B remains blocked until that gate and the required design prerequisites are closed, followed by separate implementation authorization.

No Supabase connection, credentials, live database query, or infrastructure provisioning is requested or performed by this review.
