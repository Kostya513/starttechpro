# WP-17.1 Approval, Attempt and Plan Activation Event Contract Proposal

Status: **design proposal — not yet an accepted canonical contract**  
Branch: `connector/architecture-foundation`  
Scope: pure domain Task Runtime event contract only  
Baseline: WP-17.1 Task Event Reconciliation Decisions and WP-17.2 Durable Task Runtime Design

## 1. Purpose and decision boundary

The canonical Task Event envelope and the approved Task event vocabulary remain authoritative. This document isolates the remaining contract decisions needed before implementation of Approval and Attempt facts and before any Plan Activation event can be considered.

This proposal does not change the canonical event vocabulary, does not authorize new event builders, and does not authorize persistence, SQL/DDL, migrations, outbox, workers, queues, API routes, provider connections, live database access or production activation.

The following invariants are binding and are not reopened here:

- One canonical TaskEvent envelope; no separate StepEvent or AttemptEvent envelopes.
- One contiguous event sequence per Task.
- Task/account/workspace scope is derived from a validated Task aggregate, never caller-supplied independently.
- Event payloads are bounded, immutable, strictly validated and schema-versioned.
- Approval, execution, policy, verification and side-effect facts must not be inferred from a state transition or a caller-provided boolean.
- Retry creates a new Attempt with a new ordinal; prior Attempt history is preserved.
- `task.plan.created` means creation of an immutable Plan snapshot. It is not Plan activation.
- No new canonical event name may be introduced without an explicit vocabulary decision.

## 2. Current implementation facts

At the inspected baseline:

- `canonical-task-event.ts` declares 23 canonical Task event names.
- It exports 21 event builders.
- The approved names `task.approval.required` and `task.approval.decided` have no dedicated payload validators/builders yet.
- Attempt lifecycle facts currently appear through Step event builders where applicable; there are no dedicated Attempt event builders.
- `AttemptStatus` is currently: `created`, `leased`, `running`, `succeeded`, `failed`, `timed_out`, `cancelled`, `abandoned`.
- Attempt transitions are constrained by `transitionAttempt`; terminal Attempt states have no outgoing transitions.
- `recordAttempt` creates a new Attempt in `created`, binds it to the exact active Plan version and a queued Step, and enforces contiguous per-Step ordinals.
- `task.step.started`, `task.step.completed` and `task.step.failed` already bind Step facts to validated Attempt context. They must not be duplicated or weakened by a parallel Attempt event model.

These are source observations, not a claim that the full durable runtime exists.

## 3. Approval event contract — decisions required

The canonical names already approved are:

- `task.approval.required`
- `task.approval.decided`

The missing work is their typed payload contract, evidence boundary, builders and regression tests.

### 3.1 Required fact semantics

**Approval required** must mean that a validated action/policy evaluation has determined that a specific action in a specific Task execution scope cannot proceed until an Action Approval is recorded. Merely entering `awaiting_approval` is not proof that the requirement was correctly established.

**Approval decided** must mean that an authoritative Action Approval record has been created or changed by an authenticated actor under the applicable approval authority. A UI click, free-form worker message or Task state transition is not sufficient evidence.

### 3.2 Payload fields not yet approved

Do not implement or freeze field names until the authoritative Action Approval domain model and its identity/scope rules are reviewed.

The contract must, at minimum, resolve how to reference without copying sensitive content:

- the Action Approval identity;
- the exact action and immutable action-scope/version fingerprint to which it applies;
- the policy decision or policy evaluation that required the approval;
- the decision outcome and any canonical reason code;
- the approval authority/decision provenance where it is not fully represented by the envelope actor;
- expiry, revocation or supersession semantics, if those are represented by the authoritative Approval aggregate.

The payload must not contain credentials, secrets, raw prompts, unrestricted user content, full policy documents or unredacted sensitive evidence. Prefer opaque references and bounded fingerprints.

### 3.3 Evidence and builder preconditions

Before a builder may emit either event, the design must define a trusted adapter evidence object that is distinct from untrusted payload input. The builder must validate all facts available in the pure domain and must not claim that it independently authenticated a database record or external identity.

The trusted adapter remains responsible for resolving the authoritative Action Approval, the current policy decision, actor authority, action scope, expiry/revocation and segregation-of-duties constraints. A boolean such as `approvalVerified: true` is not acceptable evidence.

Approval events must not themselves imply execution. A positive approval does not grant execution capability, override a negative policy decision, or make a revoked/expired approval current again.

## 4. Attempt event contract — vocabulary decision required

The existing canonical vocabulary contains no dedicated Attempt event names. The implementation decision record explicitly prohibits inventing names in code.

The Attempt state model has eight states:

| State | Meaning to be preserved |
|---|---|
| `created` | Attempt record established for a queued Step on the active Plan |
| `leased` | Attempt claimed under a lease |
| `running` | Execution has actually started |
| `succeeded` | Attempt execution reported a successful result; this alone does not make the Task successful |
| `failed` | Attempt ended with a validated failure outcome |
| `timed_out` | Attempt ended due to a timeout fact |
| `cancelled` | Attempt was cancelled under a validated cancellation outcome |
| `abandoned` | Attempt was explicitly abandoned/reconciled after loss or invalidation of its execution owner |

The exact transition graph remains the one implemented in `attempt.ts`. An event vocabulary must cover only transitions/facts that are meaningful, observable and supported by trusted evidence; it need not mirror every state mechanically.

### 4.1 Candidate vocabulary for review only

The following is a discussion candidate, **not an approved canonical vocabulary**:

- `task.attempt.created`
- `task.attempt.leased`
- `task.attempt.started`
- `task.attempt.succeeded`
- `task.attempt.failed`
- `task.attempt.timed_out`
- `task.attempt.cancelled`
- `task.attempt.abandoned`

No candidate above may be emitted, added to `CANONICAL_TASK_EVENT_TYPES`, exported as a builder contract or treated as an accepted alias until the vocabulary decision is explicitly approved.

### 4.2 Required semantics

Any accepted Attempt event must:

- use the existing canonical TaskEvent envelope with `taskId`, `accountId`, optional `workspaceId`, `stepId` and `attemptId`;
- consume exactly the next Task sequence and reject a stale event cursor;
- bind to the exact Task, active Plan ID/version, Step and Attempt identity;
- prove the exact before/after Attempt transition, not merely accept a claimed status;
- preserve per-Step ordinal continuity and prohibit overlapping active Attempts;
- distinguish worker/device execution facts from system reconciliation facts;
- avoid exposing diagnostic content; bounded safe error codes/references only;
- reject stale lease owners/fencing tokens at the trusted persistence/adapter boundary. The pure domain must not pretend to verify a durable lease it cannot observe.

### 4.3 Relationship to existing Step events

Attempt events, if approved, supplement rather than replace Step lifecycle events:

- Step started/completed/failed remain the Step-level facts.
- Attempt lifecycle events record execution-attempt facts.
- A Step completion must continue to require the matching succeeded Attempt and the exact activated Plan.
- A failed Attempt does not automatically mean the Task is failed; retry/replan/cancel policy remains an Orchestrator decision.
- Timeout, cancellation and abandonment must not be collapsed into generic failure.

The design must decide whether a single transaction will append both Attempt and Step facts for a single result operation and in what deterministic order. This ordering must preserve one contiguous per-Task sequence and must be specified before persistence implementation.

## 5. Plan activation event — explicit vocabulary decision required

The existing decision record explicitly states that no Plan activation event name is approved. The legacy string `task.plan_activated` is not canonical and must not be reintroduced as an alias.

The durable runtime design requires Plan activation to be a distinct atomic action that validates and persists the immutable Plan/Steps/dependencies, binds the active Plan reference/revision on Task, appends an activation fact and creates any required outbox records in the same transaction.

Before adding a pure-domain activation event builder, the contract owner must explicitly decide:

1. whether activation is represented as a canonical Task event at all;
2. the exact event name and schema version, if it is;
3. the minimal payload needed to identify the activated Plan ID/version and relevant immutable digest;
4. how initial activation differs from replan activation;
5. whether replan emits `task.replanned` only, or both `task.replanned` and a separate activation fact, and the exact sequence/order;
6. which validated Task/Plan before-and-after invariants prove the activation.

Until those decisions are approved, keep Plan activation as a distinct domain operation in the design and do not fabricate an event name or overload `task.plan.created`.

## 6. Required test matrix before implementation acceptance

### Approval

- valid required fact tied to the exact Task/action scope and policy evidence;
- reject missing, mismatched, stale, expired, revoked or superseded approval references;
- reject actor without approval authority;
- reject self-approval where segregation-of-duties policy forbids it;
- reject payload claiming execution authority;
- reject mutable, unbounded, unknown-key, accessor, symbol or decorated payload structures;
- enforce Task scope derivation and exact next sequence.

### Attempt

- each approved transition/fact and its exact before/after state;
- wrong Task, Account, Workspace, Plan ID/version, Step or Attempt ID;
- duplicate Attempt ID or ordinal, skipped ordinal, overlapping active Attempts;
- stale event cursor and sequence overflow;
- invalid actor mapping and impossible actor/fact combinations;
- timeout/cancel/abandon distinctions;
- terminal Attempt immutability;
- Step and Attempt event consistency;
- safe diagnostic references only;
- strict immutable payload and envelope validation.

### Plan activation

- initial activation and subsequent replan activation as separately specified cases;
- wrong Task/Plan identity, version gap, stale Task revision and stale event cursor;
- mutable Plan/Step/dependency snapshot;
- duplicate activation and already-bound active Plan;
- exact relationship between `task.plan.created`, `task.replanned` and any approved activation fact;
- deterministic sequence/order where multiple facts are emitted.

## 7. Decisions still required

| Decision | Current disposition |
|---|---|
| Canonical TaskEvent envelope and per-Task sequence | Accepted; unchanged |
| `task.approval.required` and `task.approval.decided` names | Accepted; payload/evidence contract open |
| Approval payload field names and decision outcomes | Open; authoritative Action Approval model must be inspected |
| Attempt-specific event vocabulary | Open; candidates above are discussion only |
| Attempt event payloads and actor/fact mapping | Open |
| Plan activation event existence/name/payload | Open; no event name approved |
| Event ordering for replan + activation + Attempt/Step result | Open; must be fixed before persistence |
| Pure-domain builder implementation | Not authorized by this proposal alone |
| WP-17.2B persistence and physical schema | Blocked by WP-17.2A.8 and separate authorization |

## 8. Acceptance and safety gates

This proposal may be converted into an accepted implementation contract only after the open vocabulary and payload decisions are explicitly reviewed and approved.

WP-17.2A.8 remains blocked until an authorized operator supplies the sanitized read-only deployed-catalog export through the approved process. ChatGPT must not connect to Supabase or any live database, request credentials, or run database queries.

No SQL/DDL, migrations, persistence, workers, queues, API routes, provider connections, Yandex resources, production activation or changes to `ecosystem-v1` are authorized here.

All implementation remains one file per commit, after checking branch HEAD and target blob SHA, with complete CI required before the next change.

## 9. Action Approval model audit — outcome

Audit baseline: branch HEAD `7a9fcd83f4cb8615a70ac2822a89529cc63e775c`. Reviewed the pure-domain runtime source, the existing orchestrator package surface and the canonical domain/security design documents. This is a checked-in source/design audit only; it is not a deployed-catalog or live-database inspection.

### 9.1 What exists as normative design

`docs/CONNECTOR_CANONICAL_DOMAIN_MODEL.md` places Approval in the **Policy & Security** bounded context and lists the following target entities: `ActionRequest`, `PermissionGrant`, `Approval`, `PolicyDecision` and `Revocation`.

Its approval-binding section specifies that an approval is tied to:
- the exact Task and Step;
- the concrete action/tool;
- the target resource;
- a digest of canonicalized action parameters;
- the approving actor;
- expiry;
- decision (`approved`, `denied`, `revoked`, `expired`);
- policy version.

The same design states that a change to approved parameters invalidates the approval. It also says that client-supplied approval state or tool permission must never be trusted without server-side membership and policy resolution.

These are valuable domain constraints, but the document describes a target canonical model and proposed logical tables; it does not establish an implemented Approval aggregate or an executable contract.

### 9.2 What exists in inspected code

- `packages/ecosystem-runtime/src/attempt.ts` implements Attempt identity, Plan/Step binding, lifecycle states, transition validation and per-Step ordinal rules.
- `packages/ecosystem-runtime/src/canonical-task-event.ts` contains the shared TaskEvent envelope and the already-approved approval event names, but no typed Approval payload contract or Approval builders.
- The inspected `packages/orchestrator/src` package exposes existing orchestration/billing/agent/provisioning modules; no authoritative Action Approval aggregate, repository, policy decision contract or approval lifecycle module was identified in that package.
- The inspected pure-domain runtime has no separate Approval aggregate/module. Its existing Task state `awaiting_approval` is not itself proof of an Approval record or authorization decision.

### 9.3 Consequence for the event proposal

**Audit conclusion: the authoritative Action Approval implementation model is not present in the inspected code surface.** The canonical domain document supplies normative design constraints, not a concrete implementation whose IDs, lifecycle transitions, revision semantics and trusted evidence can safely be consumed by event builders.

Therefore:
1. Do not invent an Approval ID type, status transition graph, policy-decision reference shape, expiry/revocation revision rules or builder evidence object.
2. Do not treat the design's decision labels as a fully specified lifecycle; in particular, the relationship between a decision record and later revocation/expiry must be defined by the owning aggregate.
3. Keep `task.approval.required` and `task.approval.decided` names reserved as already-approved vocabulary, while their payloads/builders remain blocked.
4. The next prerequisite is a focused design/implementation audit of the owning Policy & Security boundary and its intended integration point with Task Runtime. That work must first establish whether the owner is already represented elsewhere in the application or must be introduced as a new bounded-context implementation under separate scope approval.
5. This finding does not authorize a new parallel Approval model inside Task Runtime, nor any schema, migration, API, persistence, provider or live-database work.

Audit limitation: this pass did not inspect a deployed catalog, query a database, or claim exhaustive review of every legacy application route. WP-17.2A.8 remains independently blocked by its operator-export gate.
