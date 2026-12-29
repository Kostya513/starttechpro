# WP-17.2A.15 — Task Runtime Failure, Recovery and Terminal-State Gap Audit

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-17.2A.15  
**Status:** READ-ONLY SOURCE AUDIT — findings recorded; no lifecycle decisions or implementation changes accepted  
**Branch:** `connector/architecture-foundation`  
**Verified baseline HEAD:** `27ff518585a1d7c346dd7e0d31bf7f6cfc0da09b`  
**Baseline commit:** `docs(connector): prepare policy security owner decisions`  
**Baseline CI:** run #970 (`52174990946`) — completed SUCCESS on the verified baseline HEAD  
**Purpose:** compare the checked-in WP-17.1 pure-domain Runtime primitives with the accepted WP-17.2 durable recovery design and the still-proposed Policy & Security / Task Runtime integration contracts.

## 1. Executive disposition

The accepted WP-17.2 design already requires crash-safe recovery, new Attempt identities for retries, reconciliation of unknown external outcomes, durable cancellation, event/state atomicity, and independent postcondition verification.

The checked-in `packages/ecosystem-runtime` package is a pure-domain foundation. It implements useful Task, Step, Plan, Attempt, event-envelope, idempotency and outcome primitives, but it does not by itself enforce the complete cross-aggregate and external-side-effect guarantees described by the accepted WP-17.2 design.

This audit identifies the boundary between those two facts. The findings are not authorization to modify the pure-domain package, introduce new event types, choose a retry representation, implement a coordinator, or begin persistence work.

**Disposition:** WP-17.2A.15 source audit is sufficiently evidenced to proceed to explicit owner/contract reconciliation. WP-17.2B remains blocked by the WP-17.2A.8 deployed-catalog prerequisite and separate implementation authorization.

## 2. Scope, evidence and limitations

### 2.1 Verified repository baseline

The target branch was resolved through GitHub's branch reference and commit history:

- Branch: `connector/architecture-foundation`
- HEAD: `27ff518585a1d7c346dd7e0d31bf7f6cfc0da09b`
- Parent: `395db637209f491017dbba2853bc38dc4c0f7d9b`
- Tree: `679dfdabcbbd56f69386c59ee7b39d83e7919509`

CI run #970 (`52174990946`) completed successfully on this HEAD. Both jobs passed:
- Typecheck, lint and production build, including Ecosystem Runtime type validation and unit tests.
- PostgreSQL migrations and refund integrity, executed in the repository's CI test environment.

This CI result confirms the checked-in baseline passes its configured pipeline. It does not prove the uncovered recovery semantics are implemented, nor does it establish production readiness or deployed database state.

### 2.2 Source files inspected

| Source | Blob SHA |
|---|---|
| `packages/ecosystem-runtime/src/attempt.ts` | `fe5c8ad8c436fd3e1a63082ad00e1a6916076759` |
| `packages/ecosystem-runtime/src/task-state-machine.ts` | `2c2321793fbb0e0b3eb640a841c642fca5e9ab37` |
| `packages/ecosystem-runtime/src/step-state-machine.ts` | `c8799ff7a921cd2061c7fece4bd9238478a69090` |
| `packages/ecosystem-runtime/src/outcome.ts` | `189320fc4ae1fc2d7dc7599cc964743c3c992f3d` |
| `packages/ecosystem-runtime/src/canonical-task-event.ts` | `418a088836b38ab1e51f4e8b650ab245693e52fe` |
| `packages/ecosystem-runtime/src/__tests__/runtime.test.ts` | `3f20d0753f3d6b2ea3d685fd462910a74402abd3` |
| `packages/ecosystem-runtime/src/__tests__/canonical-task-event.test.ts` | `08b7bf50171ef09e8708a0d27e3db967fc74525a` |
| `docs/CONNECTOR_WP17_2_DURABLE_TASK_RUNTIME_DESIGN_AND_TECHNICAL_PLAN.md` | `c0dd451826ca27c1efea7d85ef96e507d55e65dd` |
| `docs/STARTTECHPRO_WP17_2A_13_POLICY_SECURITY_AUTHORITATIVE_RECORDS_AND_LIFECYCLE_CONTRACT.md` | `32093809db5fb632b01d6bf591b08549a2c63bc3` |
| `docs/STARTTECHPRO_WP17_2A_14_POLICY_SECURITY_RECORD_AND_LIFECYCLE_OWNER_DECISION_BRIEF.md` | `69380ef70b02ee933e8dc84dd22c1f523915d995` |

This is a checked-in source audit. It is not a live database/catalog inspection, production trace review, or external executor/provider verification.

## 3. Confirmed implementation facts

### 3.1 Attempt lifecycle

The pure Attempt model has these statuses:

- `created`
- `leased`
- `running`
- `succeeded`
- `failed`
- `timed_out`
- `cancelled`
- `abandoned`

The implemented transitions allow:
- `created → leased | cancelled | abandoned`
- `leased → running | cancelled | abandoned`
- `running → succeeded | failed | timed_out | cancelled | abandoned`

All terminal Attempt statuses are immutable in the pure state machine.

`recordAttempt()` requires a new Attempt in `created`, an activated current Plan, and a target Step in `queued`. It rejects a second active Attempt for the same Step and enforces sequential ordinals. `validateAttemptConsistency()` can validate a supplied full Attempt history for duplicate IDs, contiguous ordinals, at most one active Attempt per Step, Plan/Task binding, and compatibility with Step/Task state.

These are meaningful domain checks. They do not provide persistence, transaction serialization, lease/fencing enforcement, external side-effect certainty, or a recovery coordinator.

### 3.2 Attempt test coverage

The checked-in runtime tests exercise the basic `created → leased → running → failed` lifecycle and verify that a new Attempt can be recorded after the previous Attempt becomes failed **while the Step remains queued**.

The inspected runtime test file has no dedicated Attempt transition test cases for `timed_out`, `cancelled` or `abandoned`. This is a test-coverage gap in the inspected suite; it does not prove those transitions fail at runtime.

The retry test does not demonstrate a complete retry after the Step itself has transitioned to `failed`.

### 3.3 Step and Task transitions

The Step state machine makes `succeeded`, `failed`, `skipped` and `cancelled` terminal. In particular, there is no `failed → queued` transition.

The Task state machine allows `running → retrying`, `verifying → retrying`, and `retrying → queued | running`. It also allows `waiting → queued | running`.

This creates a model-level mismatch that must be resolved before a durable retry coordinator can be specified: Task can enter a retry path, and Attempt can receive a new ordinal, but a Step already recorded as failed cannot return to a runnable state within the same current Plan snapshot using the present Step transition map.

The existing WP-17.2 design says every retry creates a new Attempt and preserves prior history. It does not authorize silently reopening a terminal Step. A design decision is still needed on whether a retry creates a new immutable Plan version and replacement Step identity, or uses another explicitly governed representation that preserves the failed Step and all prior Attempts.

### 3.4 Cross-aggregate ordering

The pure primitives expose separate operations:
- `recordAttempt()`;
- `transitionAttempt()`;
- `transitionStep()`;
- `transitionTask()`;
- `validateAttemptConsistency()`.

The valid tested sequence records an Attempt while the Step is queued, advances the Attempt through lease/start, then transitions Step and Task to running.

The Step can also be transitioned from queued to running independently. Once it is running, `recordAttempt()` will reject a new Attempt because it requires the Step to be queued. No single pure-domain operation atomically coordinates Attempt creation, lease/start, Step transition, Task transition and their events.

This is not automatically a defect in a pure-domain package: the accepted WP-17.2 design assigns cross-aggregate atomicity to the future trusted transaction/application boundary. That boundary must be explicitly designed and tested; the individual pure functions do not supply it.

### 3.5 Outcome and terminal Task checks

`evaluateTaskOutcome()` accepts Step records and `OutcomeEvidence`. It requires all Steps to be terminal and validates postcondition evidence for succeeded Steps. It does not accept Attempt history.

The implementation comment refers to unresolved “Step or Attempt-equivalent work”, but the function's inputs cannot establish whether all Attempts are resolved. The pure evaluator therefore cannot prove the absence of active, abandoned-but-unreconciled, or otherwise unresolved Attempts.

`createTaskStepCompletedEvent()` and the corresponding Step failure builder call `validateAttemptConsistency()` with the single Attempt passed to the builder. That validates the supplied Attempt against the Step/Task context, but a singleton list cannot prove that no second active Attempt exists in the authoritative persisted history.

The future transaction/coordinator must validate the complete authoritative Attempt history before terminalizing a Step or Task.

### 3.6 Cancellation and reconciliation

The Task event vocabulary includes cancellation-requested, cancelling and cancelled facts. The Task transition model separates a cancellation request/in-progress state from a terminal `cancelled` state.

However:
- `createTaskCancelledEvent()` validates the Task transition and event cursor; it does not receive Attempt history or external-effect reconciliation evidence.
- `createTaskPartiallySucceededEvent()` relies on Step outcome evaluation and an `OutcomeEvidence.reconciliationVerified` boolean; the pure builder does not authenticate the provenance of that evidence or independently inspect all Attempts.
- Task transition commands accept boolean flags such as `reconciliationVerified`; the pure model validates their type/value, not the authority or source that produced the evidence.

Accordingly, the current pure builders cannot by themselves prove that active executors stopped, that external side effects were reconciled, or that an irreversible action was undone. The accepted WP-17.2 design correctly requires durable cancellation intent, stopping new dispatch, authenticated executor receipts, reconciliation, and only then a terminal outcome.

### 3.7 Event vocabulary and lifecycle audit

The canonical Task event vocabulary contains 23 event types, including `task.approval.required` and `task.approval.decided`. The inspected canonical event tests validate the envelope vocabulary and event sequencing; they do not exercise dedicated approval-event builders or payload builders. No dedicated Attempt-created/leased/running/timed-out/cancelled/abandoned event family was found in the inspected canonical Task event module.

This must be reconciled with the accepted rule that TaskEvents are the authoritative Task lifecycle history and with D-13.10, which remains open on Policy & Security audit facts and correlation to TaskEvent without creating a competing event stream. This audit does not select new event names or payloads.

## 4. Gap register and severity

| ID | Finding | Severity | Required disposition |
|---|---|---|---|
| R-01 | Outcome evaluation does not receive or validate complete Attempt history. | **Critical contract gap** | Define a terminal-state gate that checks complete Attempts and unresolved external effects in the trusted coordinator/transaction boundary. |
| R-02 | Cancellation terminal event does not itself prove active Attempts stopped or side effects reconciled. | **Critical contract gap** | Define cancellation receipts, reconciliation authority, unknown-outcome handling and terminalization conditions. |
| R-03 | Failed Step is terminal while Task retry path permits re-queue/restart. | **High lifecycle gap** | Decide immutable Plan/new Step retry semantics or another explicit history-preserving model. |
| R-04 | Attempt timeout/cancelled/abandoned transitions lack dedicated tests in the inspected runtime suite. | **High verification gap** | Add scenario and invariant coverage only after outcome semantics are accepted. |
| R-05 | Attempt/Step/Task transitions are independent pure operations; no atomic coordinator exists here. | **Expected implementation boundary; high integration risk** | Enforce one serialized transaction boundary in a separately authorized future persistence/application layer. |
| R-06 | Attempt outcome status does not distinguish pre-dispatch failure, confirmed no-effect, confirmed effect, and unknown external outcome. | **High semantic gap** | Define evidence-based outcome classification before mapping timeout/abandonment to retry eligibility. |
| R-07 | Attempt lifecycle facts are not represented by dedicated builders in the inspected Task event module. | **Owner/event-contract decision** | Reconcile lifecycle audit requirements with D-13.10; do not add event types by assumption. |
| R-08 | Task/Step approval gates accept booleans rather than authentic Policy & Security evidence. | **Known trust-boundary limitation** | Resolve D-13.5–D-13.8 and use a trusted evidence interface; no caller-supplied boolean may become authoritative proof. |
| R-09 | Task/Step resume transitions and the Task-started event builder do not yet express one complete resume-event contract. | **Event semantics gap** | Define resume/requeue event semantics and cursor rules before adding builders or changing transitions. |

## 5. Required recovery semantics to reconcile

The following scenarios must be resolved in the owner-approved contract before implementation planning is considered complete.

| Scenario | Minimum fact that must be established | Unsafe shortcut to prohibit |
|---|---|---|
| Failure before external dispatch | Evidence that dispatch did not occur | Treat every worker crash as no effect |
| Failure after dispatch acceptance | Domain-owned receipt or reconciliation result | Blindly create a new dispatch |
| External effect completed but response lost | Authoritative lookup/idempotency result | Interpret missing response as failed action |
| Lease expiry / stale worker returns | Current lease/fencing identity and authoritative Attempt state | Accept a late stale-worker success |
| Timeout | Whether timeout happened before or after dispatch, and whether outcome is known | Treat `timed_out` as proof of no effect |
| Abandoned Attempt | Who classified it, on what evidence, and whether reconciliation is required | Treat abandoned as safely retryable by default |
| Cancellation during active execution | Stop request, authenticated executor receipt and side-effect reconciliation | Mark Task cancelled merely because cancellation was requested |
| Retry after Step failure | New Attempt identity plus an accepted Step/Plan history model | Reopen a terminal Step without an explicit contract |
| Approval/policy revoked during execution | Claim and pre-dispatch freshness result under D-13.6–D-13.8 | Rely on an old `approvalVerified` boolean |
| Task terminalization | All Steps terminal, all Attempts resolved, external effects known/reconciled, evidence provenance validated | Infer completion from Step status or worker self-report |

## 6. Reconciliation with the accepted WP-17.2 design

The existing WP-17.2 design already requires:
- new Attempt identity for every retry; never reset an Attempt;
- lease recheck and fencing before accepting worker results;
- unknown external outcomes to enter idempotent lookup/reconciliation before retry;
- at-least-once outbox delivery with consumer deduplication;
- cancellation as a durable request followed by stop signals, authenticated receipts and reconciliation;
- Task/Attempt/Step state, TaskEvent and outbox changes to commit atomically;
- independent postcondition verification before Task success;
- crash, race, cancellation, lease and recovery tests using independent database sessions.

WP-17.2A.15 does not reopen or replace those accepted design principles. It records that the current pure-domain functions do not yet enforce them as one complete runtime. The next design step is to map each invariant to its future authoritative owner, transaction boundary, evidence source and verification test.

## 7. Owner decisions and dependencies

This audit does not close or implicitly accept any Policy & Security decision.

The following open decisions remain directly relevant:
- **D-13.5:** canonical Action Intent serialization, digest scheme and cross-language test vectors.
- **D-13.6:** Execution Claim linearization, concurrency, crash and unknown-outcome semantics.
- **D-13.7:** authenticated service identity and trusted executor interface.
- **D-13.8:** minimal Task Runtime authorization evidence and claim/pre-dispatch revalidation.
- **D-13.9:** Finance command allowlist and independent Finance authorization.
- **D-13.10:** Policy & Security audit facts and correlation with TaskEvent without a competing event stream.
- **D-13.11 / WP-17.2A.8:** sanitized deployed-catalog reconciliation from an authorized operator.

The retry representation and Attempt outcome classification also require explicit Task Runtime / architecture-owner decisions. They must not be inferred from the existing enum or tests.

## 8. Ordered next steps

1. Record the above source gaps as the WP-17.2A.15 audit baseline; preserve all current pure-domain behavior until a decision is accepted.
2. Reconcile R-01, R-02, R-05 and R-06 with the existing WP-17.2 atomic transaction, recovery, retry and cancellation design.
3. Obtain explicit Task Runtime / architecture-owner direction for R-03 and R-09: immutable Plan/new Step retry semantics and resume-event semantics.
4. Resolve D-13.5–D-13.8 before treating approval or execution claims as executable authority.
5. Resolve D-13.10 before adding or changing canonical audit/event vocabulary.
6. Prepare a scenario-based verification matrix covering pre/post-dispatch crash, lost response, timeout, abandoned Attempt, cancellation, retry, revoked approval, stale worker and concurrent claim.
7. Keep WP-17.2B blocked until WP-17.2A.8 is reconciled and a separate implementation authorization is granted.

## 9. Safety and repository boundary

This artifact is documentation-only. It authorizes no:
- Runtime code changes, state-machine changes, event builders or event vocabulary changes;
- package, API, worker, queue, outbox, lease, dispatcher or persistence implementation;
- SQL/DDL, schema, migrations, RLS or live database access;
- Supabase connection or credential request;
- Yandex provisioning or other provider/infrastructure connection;
- Financial Core, Ledger, payment, refund or settlement changes;
- duplicate Identity, Account, Workspace, Project, Policy & Security, Finance or Task authority;
- production activation or change to `ecosystem-v1`.

Continue only on `connector/architecture-foundation`. Keep one file/commit at a time and wait for the complete CI result before another repository write.
