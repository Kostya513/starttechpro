# WP-17.2A.18 — Integrated Task Runtime Recovery and Terminalization Matrix

**Status: ARCHITECTURE RECONCILIATION PROPOSAL — NOT ACCEPTED**

**Branch:** `connector/architecture-foundation`

**Baseline HEAD reviewed:** `0821cc19ad9625432d7835bbeaf756f1f5da96a4`

## 1. Purpose and authority

This document consolidates the source-backed findings from WP-17.2A.15, the reconciliation in WP-17.2A.16, and the owner proposals in WP-17.2A.17. It focuses on the interaction between TR-01 retry/replanning, TR-02 external-effect evidence, TR-03 resume semantics, and TR-04 terminalization.

This is a documentation-only reconciliation proposal. It is not an owner acceptance record and does not approve any implementation. Every proposed contract below remains open until explicitly accepted, amended, or rejected by the accountable architecture owner.

No source code, package, API, schema, SQL/DDL, migration, RLS, database connection, provider connection, worker, queue, outbox, lease, or production behavior is authorized by this document.

## 2. Source baseline and verified observations

The following checked-in sources were inspected on the baseline HEAD above:

- `packages/ecosystem-runtime/src/task-state-machine.ts` — blob `2c2321793fbb0e0b3eb640a841c642fca5e9ab37`.
- `packages/ecosystem-runtime/src/canonical-task-event.ts` — blob `418a088836b38ab1e51f4e8b650ab245693e52fe`.
- `packages/ecosystem-runtime/src/attempt.ts` — blob `fe5c8ad8c436fd3e1a63082ad00e1a6916076759`.
- `packages/ecosystem-runtime/src/outcome.ts` — blob `189320fc4ae1fc2d7dc7599cc964743c3c992f3d`.
- `packages/ecosystem-runtime/src/execution-plan.ts` — blob `cde7708393ed0913a36a08999a1434c98363cf6c`.
- `packages/ecosystem-runtime/src/__tests__/runtime.test.ts` — blob `3f20d0753f3d6b2ea3d685fd462910a74402abd3`.
- `packages/ecosystem-runtime/src/__tests__/canonical-task-event.test.ts` — blob `08b7bf50171ef09e8708a0d27e3db967fc74525a`.

Verified facts:

1. Task transitions include `waiting -> queued`, `waiting -> running`, `retrying -> queued`, and `retrying -> running`.
2. `activateTaskPlan()` accepts a Task only in `planning` or `awaiting_approval`; it does not accept `retrying`.
3. `activateTaskPlan()` requires the next sequential Plan version and a distinct Plan ID when a Plan is already bound.
4. `PlanStep` currently has no explicit retry-lineage field. Its fields are `id`, `key`, `required`, `dependsOn`, `postconditions`, and `status`.
5. `createTaskQueuedEvent()` represents `planning|waiting|retrying -> queued`.
6. `createTaskStartedEvent()` represents only `queued -> running`.
7. There is no `task.resumed` event in the current canonical event vocabulary.
8. `Attempt` lifecycle status is separate from any authoritative external-effect classification; no effect evidence is represented in the current Attempt shape.
9. `validateAttemptConsistency()` requires the supplied Attempt history to belong to the current activated Plan. It does not validate cross-Plan lineage.
10. `evaluateTaskOutcome()` accepts Steps and `OutcomeEvidence`, not full Attempt history, lease/fencing evidence, dispatch/outbox state, or domain-owned external-effect receipts.
11. `createTaskStepCompletedEvent()` and `createTaskStepFailedEvent()` call Attempt consistency validation with the supplied Attempt argument as a one-element list, not the full persisted Attempt history.
12. The current pure evaluator checks terminal Step states and postcondition booleans. It is not an authenticated evidence verifier or a durable terminalization coordinator.

These are source observations, not a claim that a future trusted application coordinator cannot supply the missing guarantees.

## 3. Cross-contract invariants proposed for owner review

The following invariants should hold regardless of the eventual implementation shape:

- A terminal Step is never reopened or rewritten to erase its history.
- Every consequential dispatch is bound to one exact Task, Plan revision, Step identity, Attempt identity, canonical action intent, and current authorization evidence.
- Attempt lifecycle status must not be used as a proxy for external-effect truth.
- An unknown external outcome blocks another consequential dispatch unless an authoritative domain reconciliation proves the retry safe.
- Plan revisions are immutable. Replanning creates a new revision and preserves lineage to prior Steps and Attempts.
- A stale executor or lease holder must not be able to commit after its authority has expired or been fenced.
- Resume, retry, cancellation, reconciliation, and terminalization are separate durable facts with monotonic per-Task event sequencing.
- Task terminalization requires complete authoritative history across all relevant Plan revisions, not merely the active Plan snapshot.
- Finance remains independently authoritative for financial authorization, idempotency, execution and reconciliation. Task Runtime cannot infer financial truth.
- Missing, stale, contradictory, or unverifiable evidence fails closed.

## 4. TR-01 — Retry and Plan lineage

### 4.1 Current mismatch

The proposal in WP-17.2A.17 recommends a new immutable Plan revision and replacement Step identity. The existing state machine, however, has no path from `retrying` to `planning`, while Plan activation is restricted to `planning` and `awaiting_approval`.

The existing tests exercise sequential Plan rebinding from a Task that remains in `planning`; they do not establish the intended retrying-to-replanning lifecycle. The existing PlanStep shape also has no explicit lineage field.

### 4.2 Candidate lifecycle to evaluate

A possible lifecycle is:

1. The current Attempt reaches a terminal Attempt status.
2. The external effect is independently classified under TR-02.
3. If retry is safe and still authorized, the Task enters an explicit replanning phase.
4. A new immutable Plan revision is created and activated.
5. Replacement Steps receive new identities and explicit lineage references to the superseded Steps.
6. Dependency references are rebound against the new Plan snapshot.
7. A new Attempt is created only for a queued Step in the newly activated Plan.
8. The prior Plan, Step, Attempt, events, and effect evidence remain immutable and queryable.

This sequence is illustrative, not an accepted state transition contract.

### 4.3 Owner decisions required

- Should `retrying -> planning` be an explicit transition, should Plan activation be allowed directly from `retrying`, or should a distinct replanning aggregate/phase be introduced?
- What event records entry into and exit from replanning?
- How are unchanged Steps carried forward: copied with new identities, referenced through immutable lineage, or represented by another explicit mapping?
- What is the exact lineage relation: `retryOf`, `supersedes`, or a versioned mapping object?
- How are downstream dependencies rebound without accidentally re-running already completed side effects?
- Are retry ordinals scoped to the Step identity, lineage family, or logical action?
- What retry limit, backoff, policy re-evaluation and idempotency requirements apply?

No option is selected in this document.

## 5. TR-02 — Dispatch and external-effect evidence

### 5.1 Proposed separation

Keep Attempt lifecycle independent from effect classification. Candidate effect classes remain:

- `not_dispatched`: trusted evidence proves no dispatch occurred;
- `effect_confirmed`: authoritative domain evidence confirms the effect;
- `no_effect_confirmed`: authoritative reconciliation proves no effect occurred;
- `outcome_unknown`: effect cannot yet be established.

The class must not be inferred solely from `failed`, `timed_out`, `cancelled`, or `abandoned`.

### 5.2 Evidence contract questions

For each effect assertion, define:

- authoritative domain owner and evidence issuer;
- exact action-intent digest and version;
- Task, Plan, Step, Attempt and dispatch correlation identifiers;
- external provider request/operation reference where applicable;
- observed result and observation time;
- evidence integrity/authenticity and freshness requirements;
- reconciliation status, provenance and next-check policy;
- privacy, retention, redaction and access rules.

A generic Task Runtime receipt cannot replace domain authority. Finance-owned operations must be reconciled by Finance.

### 5.3 Retry gate

A new consequential dispatch is prohibited while the prior effect is `outcome_unknown`. Retry can be considered only when authoritative evidence establishes that no effect occurred, or when the domain supplies a safe idempotent replay contract bound to the same exact action intent and request identity. This exception requires explicit owner definition and must not be assumed.

## 6. TR-03 — Resume and event semantics

### 6.1 Current mismatch

The Task state machine permits direct `waiting -> running` and `retrying -> running`, but the current started-event builder accepts only `queued -> running`. The queued-event builder accepts `waiting|retrying -> queued`, after which the started-event builder can represent the next transition.

Therefore, the current event contract fully represents the queued resume route but does not provide a corresponding started/resumed event for the direct route.

### 6.2 Candidate policy

Prefer one explicit, auditable resume path. Candidate A is to require `waiting|retrying -> queued -> running` and treat `task.queued` as requeue intent followed by `task.started` as actual dispatch start. Candidate B is to add a distinct resume event and define exactly which transition it represents. A hybrid must not create duplicate or contradictory event facts.

The owner must decide:

- whether direct `waiting|retrying -> running` is prohibited;
- whether a separate `task.resumed` event is required;
- whether requeue and resume are distinct events;
- what event is emitted if the Task is resumed but no Step is dispatchable;
- how event cursor, idempotency key, causation and correlation are handled;
- how policy freshness and unresolved external effects gate resume.

No event name or transition is approved here.

## 7. TR-04 — Complete-history terminalization

### 7.1 Required validation scope

A trusted Task Runtime terminalization boundary should evaluate, atomically at the Task persistence boundary:

- current Task revision and active Plan binding;
- every relevant immutable Plan revision and Step lineage;
- complete Attempt history across those revisions;
- active and stale leases, fencing tokens and late executor results;
- pending, claimed, dispatched, acknowledged and unresolved outbox/dispatch facts;
- cancellation intent, stop acknowledgement and compensation/reconciliation state;
- authoritative external-effect evidence and unresolved unknown outcomes;
- independent postcondition verification;
- event cursor, event sequence and idempotency receipts.

### 7.2 Terminal outcome constraints

- `succeeded` requires all required work and postconditions to be independently verified and no unresolved consequential effect.
- `partially_succeeded` requires explicit domain reconciliation and a clear record of incomplete work; a boolean supplied by an untrusted caller is insufficient.
- `failed` must not imply that an external effect did not occur.
- `cancelled` must not imply that already-dispatched external work was reversed.
- Any unresolved effect or stale executor authority blocks terminalization until reconciled or safely fenced according to an accepted policy.

The pure `evaluateTaskOutcome()` helper may remain a deterministic domain calculation. It must not be represented as the full trusted terminalization gate.

## 8. Integrated scenario matrix

| Scenario | Required evidence / guard | Unsafe behavior to reject |
|---|---|---|
| Failure before dispatch | Trusted proof that dispatch was never issued | Treating a generic Attempt failure as proof |
| Provider accepted request, response lost | Provider receipt or authoritative reconciliation | Blind retry |
| Dispatch outcome unknown after timeout | Effect remains unknown; reconciliation required | Mapping timeout to no effect |
| Retry after confirmed no effect | New Plan/Step lineage, fresh authorization and claim | Reopening failed Step |
| Retry after effect confirmed | Domain-specific continuation/compensation decision | Repeating the same consequential action |
| Resume from waiting | Explicit resume/requeue event path and fresh gates | Direct state mutation without matching event |
| Resume from retrying | Confirmed safe retry and valid Plan lifecycle | Activating Plan from unsupported Task state |
| Old worker returns after lease expiry | Fencing check rejects stale write | Late result overwrites current state |
| Cancellation races with dispatch | Atomic claim/dispatch facts plus reconciliation | Marking cancelled while effect is unknown |
| Terminalization races with active Attempt | Complete history and no valid active/stale authority | Succeeding with unresolved Attempt |
| New Plan activated after prior Plan | Cross-version lineage and complete historical reconciliation | Checking only current Plan Attempts |
| Finance command times out | Finance-owned reconciliation and idempotency | Task Runtime independently declares payment result |

## 9. Verification plan after owner acceptance

After the owner records accepted decisions, the implementation plan should include deterministic tests for:

1. Every allowed and forbidden Task transition, including all retry/replanning/resume paths.
2. Event builder parity with every allowed transition.
3. Monotonic event cursor and idempotent replay.
4. Plan version monotonicity and immutable lineage across multiple revisions.
5. Attempt identity, ordinals and history validation across Plan revisions.
6. Dispatch claim uniqueness and crash points before/after claim and dispatch.
7. Unknown outcome blocks retry; authoritative reconciliation unlocks only permitted actions.
8. Stale lease/fencing rejection and late-result handling.
9. Cancellation/dispatch/reconciliation races.
10. Terminalization rejects active Attempts, unresolved effects, pending dispatches and stale executors.
11. Finance boundary tests proving Task Runtime cannot override Finance authorization or ledger truth.
12. Property-based and concurrency tests for revision compare-and-swap, duplicate delivery and competing terminalization.

These are verification requirements, not a claim that the tests currently exist.

## 10. Owner decision register required

The following remain open and require explicit ACCEPT / AMEND / REJECT / DEFER dispositions with accountable owner and rationale:

- TR-01 retry/replanning entry state, Plan lineage and dependency semantics;
- TR-02 effect evidence issuer, classification lifecycle, replay safety and reconciliation;
- TR-03 requeue/resume event vocabulary and allowed transitions;
- TR-04 cross-Plan history, fencing and terminalization transaction boundary;
- D-13.5 canonical Action Intent and digest;
- D-13.6 one-time claim and crash linearization;
- D-13.7 trusted workload identity;
- D-13.8 Task Runtime evidence interface;
- D-13.9 Finance boundary;
- D-13.10 audit ownership and correlation.

This document does not record acceptance for any of these decisions.

## 11. Gates and exclusions

- WP-17.2A.8 remains blocked pending a sanitized read-only deployed-catalog export collected by an authorized operator through the approved administrative process and supplied as a file.
- WP-17.2B remains blocked pending catalog reconciliation and separate implementation authorization.
- No live database access, Supabase credentials, provider connections, or infrastructure provisioning are permitted.
- No Yandex resources are provisioned.
- Financial Core/Ledger remains unchanged and authoritative.
- Existing Identity, Account, Workspace, Project, Policy & Security, Finance and Task domains are not duplicated.
- `ecosystem-v1` remains untouched.
- Continue only on `connector/architecture-foundation`, one file/commit at a time, and wait for complete CI before any subsequent repository write.

## 12. Exit criteria for this reconciliation proposal

This proposal can be considered ready for owner review only when the owner can answer every open decision above without relying on implicit behavior. WP-17.2A.18 itself is complete as a documentation artifact only after its commit and required CI are verified; it does not close WP-17.2A or unblock WP-17.2B.
