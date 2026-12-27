# CONNECTOR WP-17.1 — Event Coverage and Atomic Ordering Audit

**Status:** documentation-only source audit; proposals and gaps, not an accepted event contract.  
**Branch baseline:** `connector/architecture-foundation`  
**Branch HEAD at audit:** `54828a72d4e93355d8622c6ffd3838a863e4e827`  
**Scope:** checked-in pure-domain source and the current WP-17.1 Approval/Attempt/Plan Activation proposal. No deployed database or external service was inspected.

## 1. Decision boundary

This audit records source facts, contract gaps and candidate atomic operation bundles for owner review. It does not approve event names, payloads, ordering, serialization, persistence design or implementation.

It authorizes no runtime code, package, SQL/DDL, schema, migration, RLS, API, repository, outbox, queue, worker, lease service, provider connection, live database access or production activation.

The existing canonical TaskEvent envelope and one contiguous per-Task sequence remain the only established event foundation. No separate StepEvent or AttemptEvent envelope is proposed.

## 2. Verified source baseline

| Source | Blob SHA | Relevant fact |
|---|---|---|
| `packages/ecosystem-runtime/src/attempt.ts` | `fe5c8ad8c436fd3e1a63082ad00e1a6916076759` | Attempt states, transition graph, ordinal and active-attempt invariants |
| `packages/ecosystem-runtime/src/step-state-machine.ts` | `c8799ff7a921cd2061c7fece4bd9238478a69090` | Step transition graph and boolean approval precondition |
| `packages/ecosystem-runtime/src/task-state-machine.ts` | `2c2321793fbb0e0b3eb640a841c642fca5e9ab37` | Task transition graph, revision check and boolean approval precondition |
| `packages/ecosystem-runtime/src/canonical-task-event.ts` | `418a088836b38ab1e51f4e8b650ab245693e52fe` | Canonical event names, envelope and Step event builders |
| `docs/CONNECTOR_WP17_1_APPROVAL_ATTEMPT_PLAN_ACTIVATION_EVENT_CONTRACT_PROPOSAL.md` | `9fb8c7b3742863d4c4a3757bbc8834105c410697` | Current proposal and its implementation observations |

## 3. Confirmed documentation/source discrepancy

The proposal's §2 currently says that `task.step.started`, `task.step.completed` and `task.step.failed` all bind Step facts to validated Attempt context.

That statement is inaccurate for the current implementation:

- `createTaskStepStartedEvent(task, beforePlan, afterPlan, stepId, context)` accepts no Attempt argument.
- Its emitted envelope contains `stepId`, but does not set `attemptId`.
- `createTaskStepCompletedEvent(..., stepId, attempt, evidence, context)` validates the matching succeeded Attempt and emits both `stepId` and `attemptId`.
- `createTaskStepFailedEvent(..., stepId, attempt, context)` validates the matching failed Attempt and emits both `stepId` and `attemptId`.

This is a documentation correction and an event-contract decision point. It does not, by itself, authorize changing the builder or adding Attempt event types.

## 4. Other verified lifecycle gaps and constraints

### 4.1 Attempt diagnostic semantics

The Attempt envelope permits optional `failureCode` and `diagnosticReference` after bounded format validation. However:

- the generic envelope validator does not constrain those fields by Attempt status;
- `succeeded` is not currently prohibited from carrying `failureCode`;
- `failed` is not currently required to carry a safe failure code;
- `transitionAttempt(attempt, to, at)` has no diagnostic input, so the pure transition cannot attach terminal diagnostics;
- `recordAttempt` correctly requires a new Attempt to be `created` without diagnostics.

Required future decision: define which terminal Attempt outcomes may carry which bounded diagnostic references/codes, who is trusted to provide them, and whether absence is valid. Raw logs, secrets and sensitive action parameters must not be copied into Task events.

### 4.2 Approval booleans are not proof

Task and Step transitions accept `approvalVerified` booleans as caller-supplied preconditions. They do not resolve authoritative Action Approval, current Policy Decision, expiry/revocation, exact Action Intent or a trusted execution authorization claim.

A trusted Policy & Security adapter must establish authoritative evidence. No caller-supplied boolean may be treated as proof. This audit does not alter the existing pure-domain API.

### 4.3 Attempt and Step state machines are not a durable transaction

The current pure-domain functions can calculate individual aggregate transitions. They do not provide a transactional multi-aggregate coordinator, atomic event append, transactional outbox, durable lease/fencing validation or external-effect receipt protocol.

Consequently, a sequence of successful in-memory function calls is not evidence that Task, Plan, Step, Attempt, TaskEvent and outbox were atomically persisted.

## 5. Candidate event coverage matrix — for owner review only

The matrix distinguishes existing canonical Step facts from candidate Attempt facts. Candidate Attempt event names remain unapproved and must not be emitted or added to the canonical vocabulary before an explicit owner decision.

| Operation | Attempt fact | Step/Task fact | Required trust/evidence | Candidate transaction bundle |
|---|---|---|---|---|
| Record new attempt | `created` | Step remains `queued` | Active immutable Plan version; exact Step; next contiguous ordinal; no overlapping active Attempt | Persist Attempt + approved event fact + outbox intent, if the owner approves an Attempt-created event |
| Acquire lease | `created → leased` | Step unchanged | Authenticated worker/device identity; lease identity; expiry; monotonically increasing fencing generation | Persist lease claim + Attempt update + approved event fact + outbox intent |
| Start execution | `leased → running` | Step `queued → running`; Task must already be in an execution-compatible state | Current lease and fencing generation; exact Attempt/Step/Plan binding; pre-dispatch authorization | Persist Attempt + Step + event(s) + outbox intent atomically |
| Successful execution result | `running → succeeded` | Step may enter `verifying`; it must not become `succeeded` from worker assertion alone | Trusted executor result, current lease/fencing, idempotency/effect receipt where applicable | Persist Attempt result + Step verification state + event(s) + outbox intent atomically |
| Independent verification succeeds | Attempt remains terminal `succeeded` | Step `verifying → succeeded`; Task outcome evaluated separately | Independent verifier evidence covering required postconditions and exact Plan version | Persist Step result + TaskEvent + outbox intent atomically; Task terminal outcome is a distinct decision |
| Retryable Attempt failure | `running → failed` | Step may remain/re-enter `waiting` or become `queued` only through an explicit orchestration decision | Trusted failure result; effect outcome known or reconciled; retry policy; new ordinal for next Attempt | Persist failed Attempt + any explicitly accepted Step/Task transition + ordered event(s) + outbox intent |
| Terminal Step failure | `running → failed` | Step `running/waiting/verifying → failed` | Trusted failure; policy says no retry/replan; matching Attempt | Persist Attempt + Step + event(s) + outbox intent atomically |
| Timeout | `running → timed_out` | No automatic Step failure or retry implied | Authoritative timeout fact; reconcile whether external effect occurred | Persist timeout fact + reconciliation state/event as separately defined |
| Cancellation | active Attempt → `cancelled` where transition is valid | Task/Step cancellation is separately reconciled | Durable cancellation request; executor acknowledgement or evidence of stopped execution; no assumption that request equals completion | Persist cancellation facts and aggregate transitions atomically at each defined boundary |
| Abandonment | active Attempt → `abandoned` | Step/Task disposition determined by reconciliation | Lease invalidation/loss; fencing prevents stale worker; external effect reconciled or explicitly remains unknown | Persist abandonment + reconciliation facts; do not dispatch a duplicate effect while outcome is unknown |

The “candidate transaction bundle” column is a design requirement, not a claim that such transactions currently exist. Exact event count, event names, ordering and outbox payload are unresolved owner decisions.

## 6. Ordering constraints that must survive any accepted design

1. One TaskEvent envelope and one contiguous per-Task sequence; no parallel Step/Attempt sequence.
2. All facts in a multi-event operation must be validated against the same Task revision, active Plan ID/version, Step and Attempt identities.
3. Event sequence allocation must be serialized with the aggregate update; stale event cursors must fail.
4. The state snapshot, all events in the operation and outbox intent must commit or roll back together.
5. Event ordering must be deterministic and documented. Consumers must not infer an unrecorded intermediate state.
6. Attempt success is not Step verification; Step success is not Task success.
7. Attempt failure is not automatically terminal Step/Task failure.
8. Timeout, cancellation and abandonment remain distinct facts.
9. Retry creates a new Attempt with the next ordinal; history is preserved.
10. Unknown external-effect outcome must be reconciled before a consequential retry. Idempotency identity and fencing are required at the actual side-effect boundary.
11. Lease/fencing checks belong to the trusted persistence/adapter execution boundary; the pure domain cannot validate a durable lease it cannot observe.
12. Authorization is revalidated at claim and immediately before consequential dispatch; Finance independently authorizes financial commands.

## 7. Crash and retry cases requiring explicit tests

| Failure boundary | Required invariant |
|---|---|
| Before transaction begins | No aggregate/event/outbox mutation |
| After validation but before commit | No partial persisted transition |
| Commit succeeds, response is lost | Idempotent command receipt returns the committed result; no duplicate event/effect |
| Outbox publication fails after commit | Durable outbox permits safe redelivery; consumer deduplicates |
| Worker loses lease before dispatch | Stale fencing generation is rejected |
| Worker loses lease during/after external dispatch | Do not blindly retry; reconcile effect using domain receipt/idempotency |
| Attempt result arrives after a newer fencing generation | Reject stale result or route to reconciliation; do not overwrite current state |
| Verifier fails after Attempt success | Attempt history remains succeeded; Step/Task verification records failure or retry/reconciliation under explicit policy |
| Cancellation races with dispatch | Defined linearization point and domain-specific outcome reconciliation |
| Two retry claims race | At most one active Attempt for the Step; ordinal and claim are serialized |

## 8. Required owner decisions before implementation

The following remain open; this audit does not close them:

- Whether dedicated Attempt facts are added to the canonical Task event vocabulary, and exactly which transitions are observable.
- Whether `task.step.started` is extended to require a matching Attempt and emit `attemptId`, or a different explicitly accepted fact model is selected.
- Whether start is represented by one Step event, an Attempt event plus Step event, or another owner-approved representation.
- Deterministic event order for operations that update both Attempt and Step.
- Which Attempt terminal outcomes permit `failureCode` and `diagnosticReference`, and how trusted diagnostics enter the domain.
- Exact atomic transaction boundaries for aggregate snapshots, TaskEvent sequence and outbox.
- Lease/fencing and external-effect idempotency/receipt contract.
- Cancellation, timeout, abandonment and unknown-outcome reconciliation semantics.
- Approval claim linearization, exact Action Intent digest and pre-dispatch authorization contract.
- Finance-owned command boundary for consequential financial operations.
- WP-17.2A.8 deployed-catalog reconciliation evidence.

## 9. Verification and scope

This document records a static source audit only. It does not modify runtime code or claim that a durable execution system exists. No database was queried, no Supabase client or provider was invoked, no credentials were requested, no Yandex resources were created, and no production system was activated.

`ecosystem-v1` remains untouched. Financial Core/Ledger ownership is unchanged. WP-17.2A.8 remains blocked pending the authorized sanitized deployed-catalog export. WP-17.2B remains gated and unauthorized.
