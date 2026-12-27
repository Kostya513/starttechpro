# CONNECTOR WP-17.1 — Step Lifecycle, Retry and Event Ordering Review

**Status:** Read-only source audit and design proposal. No owner decisions are implied.  
**Branch:** `connector/architecture-foundation`  
**Inspected baseline HEAD:** `ab7e439951d406ac78aa9dd7267883dbcb054ef2`  
**Relevant CI:** run `52173534357`, success for the inspected baseline.

## 1. Purpose and scope

This review cross-checks the implemented Step state machine, Attempt lifecycle, canonical TaskEvent builders, approved Task event vocabulary, and existing reconciliation decisions. It is intended to prevent the future Durable Task Runtime from inheriting an incomplete or contradictory Step/Attempt event model.

It does not authorize runtime code changes, new event names, schema changes, persistence, or production execution.

## 2. Verified implementation baseline

### 2.1 Step state machine

The checked-in `step-state-machine.ts` defines:

| Current Step state | Allowed next states |
|---|---|
| `pending` | `ready`, `cancelled`, `skipped` |
| `ready` | `awaiting_approval`, `queued`, `cancelled`, `skipped` |
| `awaiting_approval` | `queued`, `cancelled` |
| `queued` | `running`, `cancelled` |
| `running` | `waiting`, `verifying`, `failed`, `cancelled` |
| `waiting` | `queued`, `running`, `cancelled`, `failed` |
| `verifying` | `succeeded`, `failed`, `cancelled` |
| `succeeded`, `failed`, `skipped`, `cancelled` | no further transitions |

The transition function requires an activated Plan, checks dependencies before `ready`, `queued` and `running`, and has a caller-supplied `approvalVerified` boolean for `awaiting_approval → queued`. That boolean remains an assertion, not authoritative Action Approval evidence; the trusted adapter boundary described in the Policy & Security decisions remains mandatory.

### 2.2 Attempt lifecycle

The checked-in Attempt model defines:

`created → leased → running → succeeded | failed | timed_out | cancelled | abandoned`

A new Attempt must start in `created`, bind to the exact active Task Plan ID/version and a Step in `queued`, use the next contiguous ordinal for that Step, and cannot be recorded while another Attempt for that Step remains active.

Attempt terminal states are immutable in the current transition graph. The pure model does not provide durable lease identity, fencing generation, dispatch identity, or external-effect receipts.

### 2.3 Canonical Task event vocabulary

The approved canonical vocabulary includes Task-level `task.waiting`, `task.queued`, and `task.retrying`, and the Step-level facts:
- `task.step.started`;
- `task.step.completed`;
- `task.step.failed`.

The approved reconciliation record prohibits adding Attempt event names in code without a separate explicit vocabulary decision. Candidate Attempt names in the separate proposal remain discussion-only.

## 3. Verified Step event-builder behavior

| Builder | Accepted Step transition | Attempt binding | Additional requirement |
|---|---|---|---|
| `createTaskStepStartedEvent` | `queued → running` | No Attempt argument; no `attemptId` emitted | Exact Task and Plan transition |
| `createTaskStepCompletedEvent` | `verifying → succeeded` | Requires matching succeeded Attempt and emits `attemptId` | Outcome evidence and verified postconditions |
| `createTaskStepFailedEvent` | `running` or `waiting` or `verifying → failed` | Requires matching failed Attempt and emits `attemptId` | Failure code is copied from Attempt when present |

The three Step facts do not have uniform Attempt identity binding.

The completion builder requires the Step to already be `verifying`: an Attempt reporting success does not itself complete a Step. The Step must pass the separate verification path.

The failure builder terminalizes the Step. Consequently, it is not an appropriate representation for every failed Attempt where policy permits another Attempt for the same Step.

## 4. Material coverage gaps

### GAP-01 — Step waiting has no canonical Step fact

The Step state machine supports `running → waiting`, but the canonical vocabulary/builders have no Step-specific waiting fact. Task-level `task.waiting` cannot identify which Step entered waiting because it is a Task fact and carries no Step identity.

### GAP-02 — Step re-queue has no canonical Step fact

The Step state machine supports `waiting → queued`, but the canonical vocabulary/builders have no Step-specific re-queue fact. Task-level `task.queued` does not prove which Step became eligible again.

### GAP-03 — Step start is not bound to an Attempt

The Step-start builder proves the Plan Step transition but does not accept or emit an Attempt identity. Completion and failure do bind an Attempt. This leaves a non-uniform execution trace and weakens correlation of the Step start with the exact Attempt that later reports an outcome.

### GAP-04 — Retryable Attempt failure is not represented independently of Step failure

The Attempt model permits terminal `failed`, while the Step failure builder turns the Step terminal. There is no approved Step-level event/builder path that records an Attempt failure while leaving the Step eligible for a retry. Attempt failure, Step failure, Task failure and retry policy must remain distinct facts.

### GAP-05 — Multi-fact ordering is not implemented

The pure runtime has single-transition functions and single-event builders. It does not implement an atomic multi-aggregate coordinator that commits Task, Step, Attempt, event sequence and outbox facts as one operation. A deterministic design order is required, but current code must not be described as providing transaction atomicity.

## 5. Required semantic distinctions

The future contract must not collapse these distinct facts:

1. **Attempt ended:** one execution try reached a terminal outcome.
2. **Step is waiting:** the Step cannot currently progress and records what it awaits.
3. **Step is eligible again:** dependencies and policy permit another execution attempt.
4. **Step succeeded:** required Step postconditions have been independently verified.
5. **Step failed:** the Step is terminal under an accepted policy/result, not merely because one Attempt failed.
6. **Task retrying/queued:** Task-level orchestration and scheduling facts.
7. **Task succeeded:** all required Task postconditions have passed independent verification.

A failed Attempt may lead to retry, replan, waiting, cancellation, or terminal Step failure depending on policy and evidence. The Attempt result alone must not choose among these orchestration outcomes.

## 6. Candidate fact ordering — design only

The following is a logical dependency sequence, not a mandate that every item be a separate event or transaction:

1. Trusted executor result is authenticated and normalized by its adapter.
2. Current lease/fencing authority and exact Attempt identity are checked.
3. Attempt terminal outcome is accepted.
4. Orchestrator policy determines whether the Step is retryable, waiting, terminal, or requires replan/cancellation.
5. If retry is selected, Step eligibility is restored through an explicitly defined transition; terminal Step failure is not emitted.
6. A new Attempt is created only after the Step is queued and the exact active Plan is still valid.
7. Lease claim and executor start are separately evidenced.
8. Step completion occurs only after independent postcondition verification.
9. Task completion occurs only after all required Task postconditions pass.

Before durable implementation, owners must specify which adjacent facts commit atomically, which may be separate transactions, and how crashes between them are recovered. The Task event sequence must remain contiguous across any multi-fact operation.

## 7. Owner decisions required

| ID | Decision | Status |
|---|---|---|
| SRO-01 | Should Step start require the exact active Attempt ID, or should an independently named Attempt-start fact establish that binding? | Open |
| SRO-02 | How is Step entering `waiting` represented in the canonical TaskEvent envelope? | Open |
| SRO-03 | How is Step becoming `queued` again represented without conflating it with Task-level `task.queued`? | Open |
| SRO-04 | Which Attempt terminal outcomes permit retry, and which policy authority makes that decision? | Open |
| SRO-05 | How is a retryable failed Attempt recorded while preserving a non-terminal Step? | Open |
| SRO-06 | What exact fact/order links Attempt outcome, Step transition and Task orchestration transition? | Open |
| SRO-07 | Which facts must be in one atomic transaction, with what event-sequence and idempotency rules? | Open |
| SRO-08 | How are crash recovery and unknown external side effects reconciled without blind redispatch? | Open |
| SRO-09 | What evidence is required to bind lease/fencing authority to Attempt start and terminal result? | Open |

No event name is proposed as accepted in this review. The existing canonical TaskEvent envelope and approved vocabulary remain authoritative until an explicit decision changes them.

## 8. Required verification matrix

Any later implementation contract must include tests for:
- every allowed and forbidden Step transition;
- Step waiting and re-queue with exact Task/Plan/Step scope;
- Attempt identity binding at Step start and result;
- failed Attempt with retry versus terminal Step failure;
- timeout, cancellation and abandonment as distinct Attempt outcomes;
- dependency revalidation before Step re-queue;
- approval revalidation before consequential re-dispatch;
- stale Plan version and Task revision rejection;
- duplicate Attempt identity/ordinal and overlapping active Attempt rejection;
- idempotent processing of duplicate executor result delivery;
- stale lease/fencing token rejection;
- deterministic Task event ordering and contiguous per-Task sequence;
- atomic rollback of any future multi-fact transaction;
- crash at each boundary between result receipt, Attempt transition, Step transition, requeue and new Attempt creation;
- unknown side-effect outcome reconciliation without blind retry;
- independent Step and Task postcondition verification.

## 9. Acceptance boundary

This review is an audit/proposal only. It does not authorize new canonical event names or aliases, modifications to `packages/ecosystem-runtime`, new event payloads/builders/validators, SQL, DDL, migrations, RLS, repositories, live database access, queues, outbox, workers, leases, durable persistence, provider/device integrations or production activation.

WP-17.2A.8 remains gated on the authorized sanitized read-only deployed-catalog export supplied by the operator. WP-17.2B remains blocked until that prerequisite and all required design decisions are satisfied, followed by separate implementation authorization.

No Supabase connection, credentials, live database query, Yandex resource creation, or change to `ecosystem-v1` is part of this work.
