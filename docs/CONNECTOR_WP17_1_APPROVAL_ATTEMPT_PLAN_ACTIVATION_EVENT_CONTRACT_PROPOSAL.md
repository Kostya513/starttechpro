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
- `task.step.started` validates the Step transition but currently accepts no Attempt argument and emits no `attemptId`.
- `task.step.completed` and `task.step.failed` validate a matching Attempt and emit both `stepId` and `attemptId`.
- Therefore, the three Step events do not currently provide uniform Attempt binding. The Step-start binding gap is recorded for an explicit owner decision; this proposal does not authorize changing the builder or adding a parallel Attempt event model.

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

## 10. Application Policy & Security boundary audit — outcome

Audit baseline: `connector/architecture-foundation` HEAD `bc3cac54652912dd5cefde6ae0614205901977d0`. This pass reviewed the accepted WP-17.2A.7 authorization baseline, the existing API/security inventory, the legacy orchestrator's human-review path, selected API handlers and the existing financial policy modules. It did not query a database or inspect deployed state.

### 10.1 Normative authorization model is accepted, but not implemented

The accepted WP-17.2A.7 document is explicit that it is an architecture specification, not an authorization implementation or grant of production permissions. It defines the decision order: trusted Principal and lifecycle; authoritative resource/domain; Account/Workspace lifecycle and explicit membership; centrally resolved capability; resource-specific grants; policy and required approval; execution-time revalidation and audit.

It also defines distinct capability identifiers:
- `connector.action.approve`;
- `connector.action.execute`;
- separate task create/read/cancel/reconcile capabilities;
- separate device, integration and secret capabilities.

The specification requires approval authority and execution authority to remain separate. A positive capability alone is insufficient; current policy, required approvals, scope and runtime safety checks must all pass. This accepted baseline governs future design, but its own exclusions prohibit treating it as application enforcement.

### 10.2 Legacy human review is not an Action Approval

The inspected `packages/orchestrator/src/orchestrator.ts` implements a legacy in-memory production chain. Its `needsHumanReview` method pauses after the Architect and Designer roles. Its `resumeAfterReview` method merely changes the in-memory orchestrator status from `paused` to `running`.

That path does not record or validate:
- an authenticated reviewing Principal;
- a distinct approval grant or Policy Decision;
- an Approval identity or lifecycle;
- the exact Task/Step/action/resource binding;
- canonical action-parameter digest;
- expiry, revocation or policy version;
- separation-of-duties constraints;
- an immutable audit/event record.

It is therefore a user-interface/workflow pause, **not evidence of an authorization decision** and must not be adapted into `task.approval.decided`. The same legacy orchestrator currently uses simulated agent output in non-production and throws in production when a provider is not configured; it is not the canonical CONNECTOR Task Runtime.

### 10.3 Existing application authorization is legacy and domain-specific

- `apps/internal/src/lib/admin-auth.ts` authenticates the user and checks an `ADMIN_EMAILS` allowlist. This is a legacy administrative gate, not the accepted Account/Workspace capability and Policy Decision service.
- `apps/internal/src/app/api/admin/tasks/route.ts` operates the legacy `tasks` table through a service client after that admin check. These are AdminTask records, not CONNECTOR ExecutionTasks or Action Approvals.
- `apps/portal/src/app/api/orchestrator/provision/route.ts` authenticates the user but deliberately returns `503 PROVISIONING_UNAVAILABLE`; it does not create a policy decision or execute provisioning.
- The existing API inventory classifies 24 route handlers and explicitly records that there is no unified lifecycle for Task/Plan/Step/Attempt/Approval/Artifact. Its Policy & Approvals bounded context is a proposed canonical boundary, not an existing route or implementation.

### 10.4 Do not reuse Financial Policy as CONNECTOR Policy

`packages/financial-engine/src/policy.ts` resolves immutable, versioned pricing policies for financial calculations. `packages/financial-ledger/src/policy-row.ts` maps and validates persisted financial pricing-policy rows and source-event evidence. These are part of the existing Financial Core and must remain authoritative for their financial purpose. They are not a general authorization engine, Action Approval aggregate or CONNECTOR Policy Decision service and must not be repurposed.

### 10.5 Updated ownership conclusion and next design gate

**Conclusion:** the repository contains an accepted normative Policy & Security authorization model and several separate legacy/domain-specific controls, but no authoritative executable CONNECTOR Policy Decision / Action Approval implementation was identified in the reviewed application and package surfaces.

The owning boundary is already defined at the architecture level as **Policy & Approvals / Policy & Security**, separate from Task Runtime. Therefore the next work is not to create Approval inside `ecosystem-runtime`; it is to produce a focused owner-boundary contract that specifies the interface between:
1. the Policy & Security owner (identity, capabilities, grants, policy decision and Action Approval evidence);
2. Task Runtime (immutable action intent/scope and event recording);
3. trusted execution adapters (revalidation immediately before side effects, with no self-granted authority).

That contract must resolve policy-decision freshness, approval consumption/reuse, parameter digest canonicalization, expiry/revocation races, separation of duties, actor identity provenance, audit correlation and failure-closed behavior before any event payload or builder is implemented.

This is a documentation/design next step only. It does not authorize a new runtime package, application enforcement, API, schema, migration, persistence, provider connection, live database access or production activation. WP-17.2A.8 remains independently blocked by its authorized operator-export gate.

## 11. Policy & Security ↔ Task Runtime boundary contract — design proposal

**Status:** PROPOSED BOUNDARY CONTRACT; not an accepted executable API or event payload schema. This section records the responsibility split and mandatory interaction invariants without inventing Approval identifiers, lifecycle states, storage fields or transport details.

### 11.1 Ownership split

| Concern | Authoritative owner | Task Runtime responsibility |
|---|---|---|
| Principal identity and lifecycle | Shared Identity | Supply authenticated actor context from a trusted boundary; never assert identity from task payload |
| Account / Workspace membership and capability grants | Shared Identity & Access / Policy & Security | Supply immutable task scope as context; do not infer membership from task ownership |
| Action intent and execution target | Task/Plan/Step plus trusted action adapter | Bind intent to the exact active Task, Step, Plan version and target |
| Policy evaluation and decision freshness | Policy & Security | Request a decision and require a current positive result at execution time |
| Approval grant, decision, expiry and revocation | Policy & Security | Consume only verifiable approval evidence bound to the exact action intent |
| Side effect and its receipt | Trusted execution adapter / owning external domain | Coordinate Attempt lifecycle; never treat a worker assertion as independent proof |
| Task progress and canonical TaskEvent sequence | Task Runtime | Record task-scoped facts using validated Task scope and trusted evidence references |
| Audit/security trail | Shared Audit & Observability, with domain facts from owners | Preserve correlation/causation and references; do not manufacture policy or approval facts |

No owner may duplicate another owner's source of truth. Task Runtime must not become a second Policy & Security database, and Policy & Security must not own Task/Step/Attempt execution state.

### 11.2 Required interaction before a consequential side effect

The trusted executor boundary must perform the following logical protocol. Exact port names, transport, persistence and transaction mechanics remain open design decisions.

1. **Resolve intent:** obtain the canonical action/tool, resource identity, action parameters and immutable Task/Step/Plan binding from trusted runtime state. Reject caller-supplied scope or approval flags as proof.
2. **Resolve actor and scope:** establish authenticated Principal provenance and current lifecycle; resolve authoritative resource owner/domain, Account/Workspace scope and active memberships from their owning authorities.
3. **Resolve capability and policy:** ask Policy & Security to evaluate the exact requested action against current capabilities, resource-specific grants, risk and policy. Missing, ambiguous, stale or unavailable evidence means deny.
4. **Obtain required approval:** if policy requires approval, require a recorded Action Approval from an actor with separate approval authority. Enforce configured segregation-of-duties rules. The approval must be bound to the exact canonical action intent, not merely to a Task or a human-review pause.
5. **Revalidate immediately before execution:** re-check Principal and membership lifecycle, grant/revocation, policy freshness, approval validity and expiry, action-parameter digest, resource scope and device/session posture. A prior planning-time decision is not sufficient.
6. **Execute through a narrow adapter:** only the trusted adapter with the required execution grant may invoke the side effect. Agents, model output, user-supplied identifiers and Local Agent messages do not carry authority by themselves.
7. **Verify and record:** collect a domain-verifiable receipt/result; distinguish known success, known failure and unknown side-effect outcome. Record Task/Attempt facts and references to authoritative policy/approval evidence with shared correlation/causation. Never report success solely because a worker returned a success string.

### 11.3 Mandatory race and replay properties

The eventual implementation contract must define and test:
- approval revocation or expiry racing with execution;
- membership, capability or device-grant revocation while a Task is queued or running;
- policy version changes between planning, approval and execution;
- parameter mutation after approval, including canonicalization edge cases;
- duplicate approval submissions and duplicate executor delivery;
- concurrent attempts to consume the same approval;
- executor crash before side effect, after side effect but before receipt, and after receipt but before TaskEvent publication;
- cancellation racing with an external side effect;
- approver/executor identity equality and configured segregation-of-duties exceptions.

The implementation must choose and document a consistency boundary that prevents a stale approval or policy result from authorizing a later side effect. A simple read-then-act sequence without an enforceable freshness/consumption mechanism is insufficient. Do not assume a database transaction can atomically include an external provider side effect; use domain-specific idempotency and reconciliation evidence.

### 11.4 Event contract constraints

- `task.approval.required` and `task.approval.decided` remain reserved canonical vocabulary; this proposal does not finalize their payloads.
- A TaskEvent may record an approval fact only after the owning Policy & Security boundary has committed/verified that fact. A Task Runtime caller or worker cannot self-assert approval.
- The event should carry references and evidence metadata sufficient for traceability, not duplicate the authoritative Approval aggregate or leak secrets, credentials, raw prompts or unrestricted action parameters.
- Approval decision, approval revocation/expiry and execution authorization are distinct facts; they must not be collapsed into one generic status-change event.
- TaskEvent sequence remains per Task. The shared envelope and validated Task scope remain unchanged.
- No event name, Approval ID, Policy Decision ID, status vocabulary, payload field list or builder signature is approved by this proposal.

### 11.5 Decisions still required before executable contracts

1. What exact domain action creates an ActionRequest, and is it a durable aggregate or a decision input?
2. Is an Approval single-use, bounded-use or reusable, and what exact event consumes it?
3. How are policy-decision freshness and policy-version changes represented and invalidated?
4. What canonical JSON/action digest algorithm and version are authoritative, including resource identity and tool version?
5. What is the atomic/linearizable rule for approval revocation or expiry racing with side-effect start?
6. Which actor identity and authentication assurance are required for approval, and how are delegated/operator actions represented?
7. Which audit owner emits the authoritative approval and policy facts, and how are TaskEvent references correlated without dual-writing competing facts?
8. How are unknown external side-effect outcomes reconciled before retry or cancellation is finalized?

### 11.6 Gate and non-authorization

This proposal is ready for architecture review only. It does not approve implementation, create a new package, introduce a second identity/policy/approval model, or authorize SQL/DDL, migrations, persistence, APIs, workers, queues, external providers, live database access, Yandex resources or production activation. The next implementation package requires separate explicit scope approval and must preserve WP-17.2A.7 and the WP-17.2A.8 deployed-catalog gate.


## 12. Normative architecture reconciliation — Policy & Security / Task Runtime

**Status:** source-reconciled design addendum; no executable Approval or Policy contract is accepted by this section.  
**Reconciliation baseline:** current canonical domain model, ADR-002, WP-16.2, accepted WP-17.2A.3/2A.6/2A.7 decisions and the audits recorded above.  
**Purpose:** separate decisions already settled by accepted architecture from implementation semantics that remain genuinely open.

### 12.1 Reconciled ownership and authority matrix

| Concern | Normative owner / source of truth | Required rule | Task Runtime boundary |
|---|---|---|---|
| Human/system identity and Principal lifecycle | Shared Identity | Resolve authenticated Principal and lifecycle from trusted identity context; ineligible identities fail closed | Carry trusted actor provenance; never derive identity from request text, Task payload or worker claims |
| Account / Workspace membership | Shared Identity & Access; Workspace membership authority | Account governance and Workspace content access are distinct; Workspace membership is explicit and independently revocable | Preserve validated immutable Task scope; Task ownership or Account membership does not manufacture Workspace access |
| Capability grants | Shared Identity & Access / Policy & Security | Resolve role-to-capability centrally; a capability is necessary but may not be sufficient | Request authorization for the exact operation; do not store a competing grant authority |
| Resource ownership and classification | Authoritative resource domain | Project, Artifact, Device, Integration, Finance and Secret access follow their own owner/domain and explicit scope | Cross-domain references are references only; a Task relation does not transfer ownership or access |
| Policy decision | Policy & Security | Require a current positive decision for the exact action; evaluate and revalidate at execution time; missing, stale, ambiguous or unavailable evidence denies | Request and correlate the decision; do not author, cache as permanent authority, or reinterpret it |
| Action Approval | Shared Policy & Security | Separate approval authority from task creation and execution; bind approval to the exact consequential action; revalidate immediately before execution | Record only a verified fact/reference from the owning boundary; do not own Approval lifecycle or treat `awaiting_approval` as evidence |
| Side effect and domain receipt | Trusted narrow execution adapter and owning external domain | Execute only with current execution authority; distinguish known success, known failure and unknown outcome | Coordinate Attempt/Task progress; never treat a worker's success string as a verified receipt |
| Task/Plan/Step/Attempt lifecycle | CONNECTOR Task Runtime | Own execution progress, retries, cancellation/reconciliation and canonical per-Task event sequence | Remain the single runtime lifecycle owner; do not duplicate Policy/Approval state |
| Audit and security evidence | Shared Audit & Observability plus authoritative domain facts | Preserve actor, target, decision, trace and immutable security history | Carry correlation/causation and references; do not manufacture policy or approval facts |

This matrix reconciles the ownership described in the Canonical Domain Model, WP-16.2 shared-record proposal and WP-17.2A.7 capability/resource model. WP-16.2's Policy/Approval ports in `packages/ecosystem-runtime` are dependency interfaces only; they do not transfer aggregate ownership into Task Runtime.

### 12.2 Decisions closed by accepted architecture

The following are settled and must not be reopened by implementation convenience:

1. **One shared authorization/approval authority.** Policy & Security is the authority for grants, policy decisions, approvals, expiry and revocation. Do not create a CONNECTOR-specific parallel approval or permission system.
2. **Shared ecosystem records, not CONNECTOR duplicates.** WP-16.2 resolves the earlier naming conflict in favor of shared concepts/records `permission_grants`, `action_approvals` and `policy_decisions`. These names are architecture-level direction, not permission to create physical tables before the deployed-catalog gate.
3. **Separate capabilities.** `connector.task.create`, `connector.action.approve` and `connector.action.execute` are distinct authority checks. Task creation does not imply approval or execution; approval does not imply execution; execution grant does not manufacture a required Approval.
4. **Explicit scope and resource authority.** Resolve Principal, Account, Workspace, membership, resource owner/domain, classification and device/session authority from trusted sources. Account Owner/Admin, Workspace Admin, task assignment, ProjectScopeBinding or UI visibility do not implicitly grant content, secret, device, Finance or high-impact execution access.
5. **Fail closed and revalidate.** Missing, stale, contradictory, expired, suspended, revoked or unverifiable identity/scope/grant/policy/approval/device evidence denies the protected action. Critical conditions are rechecked immediately before mutation or external side effect.
6. **Finance remains authoritative.** Existing Finance authorization and Financial Core remain the only authority for money movement. CONNECTOR roles, approvals or task permissions cannot bypass or replace Finance policy.
7. **No untrusted self-authorization.** Models, agents, workers, Local Agents, clients and Task payloads cannot issue grants, approve their own actions by default, elevate authority or prove an external side effect.

### 12.3 Approval binding: constraints present versus semantics still open

The Canonical Domain Model already records the intended Approval binding dimensions: exact Task and Step, concrete action/tool, target resource, canonicalized action-parameter digest, approving actor, expiry, one-time nonce, decision vocabulary (`approved`, `denied`, `revoked`, `expired`) and policy version. A parameter change invalidates the approval.

These are binding design constraints for subsequent contract work; they are not evidence that an executable Approval aggregate, persistence model or lifecycle exists. The one-time nonce must remain an anti-replay constraint. The exact consumption/linearization rule (including whether a particular approval can authorize one execution only, and when it becomes consumed relative to side-effect start) remains to be specified explicitly; do not silently broaden it into reusable approval.

Still open before executable contracts:

- canonical action-intent serialization and digest algorithm/version, including resource identity, tool/version, parameter normalization and treatment of absent/null values;
- exact Approval identity and reference contract across Policy & Security and TaskEvent;
- precise decision transition rules and whether revocation/expiry are terminal facts or derived validity conditions;
- single-use consumption point, concurrency behavior and atomicity boundary against duplicate executors;
- policy decision freshness/version rules and invalidation when policy, membership, capability, resource ownership or device posture changes;
- approver authentication assurance, delegation and segregation-of-duties exceptions;
- how to linearize approval expiry/revocation against execution start without pretending a database transaction can include an external provider side effect;
- audit fact ownership and correlation so Policy & Security and Task Runtime do not emit competing claims.

### 12.4 Canonical event boundary

- The already accepted TaskEvent envelope, Task scope derivation and contiguous per-Task sequence remain unchanged.
- `task.approval.required` and `task.approval.decided` remain the approved event names. Their typed payloads/builders are not yet accepted.
- TaskEvent may record an Approval fact only after Policy & Security has authoritatively committed or verified that fact. A Task state, UI click, caller boolean or worker assertion is insufficient.
- TaskEvent should carry bounded references/evidence metadata, not a duplicate Approval aggregate, credentials, secrets, raw prompts or unrestricted action parameters.
- Approval decision, approval revocation/expiry, execution authorization, side-effect receipt and verification are distinct facts.
- No new Attempt event names and no Plan activation event name are approved by this reconciliation. Existing Step events must not be weakened or duplicated. `task.plan.created` remains Plan snapshot creation, not activation; `task.replanned` semantics remain as already implemented and tested.

### 12.5 Readiness decision and next design sequence

| Item | Reconciled disposition |
|---|---|
| Policy & Security ownership boundary | **Closed at architecture level** |
| Shared authorization/approval ownership; no duplicate CONNECTOR domain | **Closed at architecture level** |
| Capability separation and fail-closed execution order | **Closed at architecture level** |
| Exact Approval aggregate, lifecycle and consumption protocol | **Open — requires authoritative owner contract** |
| Action digest canonicalization and policy freshness protocol | **Open — requires explicit deterministic specification** |
| Approval TaskEvent payload/builders | **Blocked on the open Approval contract** |
| Attempt event vocabulary and payloads | **Open — separate vocabulary decision required** |
| Plan activation event | **Open — no event name approved** |
| WP-17.2A.8 deployed-catalog reconciliation | **Blocked — authorized sanitized operator export not supplied/verified** |
| WP-17.2B physical persistence | **Blocked — catalog gate and separate implementation authorization** |

Recommended next design artifact: a narrowly scoped **Action Approval Lifecycle & Execution Authorization Protocol** owned by Policy & Security, defining the action-intent digest, decision freshness, one-time consumption/linearization, revocation/expiry races, actor assurance, audit ownership and unknown side-effect reconciliation. It must consume the accepted WP-17.2A.7 model and this boundary matrix; it must not introduce new Identity, Account, Workspace, Finance or Task ownership.

This addendum is documentation-only. It does not authorize code, SQL/DDL, migrations, persistence, API routes, workers, queues, provider connections, live database access, Yandex resources, deployment or production activation.


## 13. Action Approval Lifecycle & Execution Authorization Protocol — review proposal

**Status:** PROPOSED protocol for Policy & Security owner review; not an accepted executable contract.  
**Inputs reconciled:** Canonical Domain Model §5.2/§7.3; WP-16.2 shared Policy/Approval/Tool Gateway contracts; WP-17.2A.7 authorization order; §12 of this document.  
**Scope:** exact-action approval and authorization at the trusted execution boundary. This section does not define a new Identity, Account, Workspace, Finance, Task or event aggregate.

### 13.1 Security invariants

1. Approval is evidence of a human/authorized actor's decision for one exact action intent. It is not a capability grant, Policy Decision, execution credential or proof that a side effect occurred.
2. Execution requires all of: authenticated executor identity; active Principal and scope; active resource ownership and membership; explicit `connector.action.execute` and applicable resource/device capabilities; current positive Policy Decision; required exact-action Approval; current device/session posture; schema and runtime safety validation.
3. Each check is scoped to the same Account, optional Workspace, Task, Step, action, tool, resource and execution attempt context. No caller-supplied field is authoritative until resolved against trusted domain state.
4. Approval cannot be transferred to another Task/Step, resource, tool/version, scope, parameter set, executor class or policy context unless a separately specified policy explicitly permits that exact binding. Default is exact binding and denial on mismatch.
5. An approval decision never bypasses Finance. Money movement remains subject to the existing Finance domain's own authorization, approval, idempotency and ledger invariants.
6. Models, agents, workers, clients and Local Agents cannot create, approve, consume or attest their own authority. Any explicitly permitted delegated or same-actor exception must be a named policy rule with independent evidence and audit; default is separation of duties.
7. The executor receives only a narrow, short-lived authorization to perform the one approved operation. It never receives a reusable general permission or the approver's credentials.

### 13.2 Canonical Action Intent and digest proposal

The digest input should be a versioned, typed envelope, not arbitrary JSON assembled by a caller. Proposed logical fields:

- `intent_schema` and `canonicalization_version`;
- Account ID and optional Workspace ID;
- Task ID and Step ID;
- action identifier and action schema/version;
- tool/adapter identifier and immutable tool contract version;
- target resource type, stable resource ID and authoritative resource-domain version where available;
- execution surface/audience (cloud, named managed device/session class, or other explicitly bound target);
- normalized, schema-validated action parameters;
- relevant bounded constraints that change the effect (for example destination, amount/currency, publication audience, deletion mode or scope).

Canonicalization requirements:

- Validate against the registered action schema before canonicalization; reject unknown fields, duplicate keys, accessors, non-finite numbers, unsupported values and ambiguous encodings.
- Define absent versus explicit null, numeric representation, Unicode normalization, string encoding, map-key ordering, array ordering, and treatment of defaulted fields. Defaults must be materialized deterministically before hashing.
- Include every input that can materially change the external effect. Exclude presentation-only metadata, timestamps unrelated to effect, model reasoning and untrusted descriptions.
- Never include plaintext credentials, access tokens, passwords, secret values or raw private key material. Bind a stable secret/connection reference plus a safe version/rotation generation where the selected credential affects authority; resolve the secret only inside the trusted adapter.
- Proposed digest construction: SHA-256 over a domain-separated, version-prefixed canonical byte representation of the complete typed envelope. The canonicalization standard/library and cross-language test vectors must be selected and frozen by the Policy & Security owner before implementation.
- Persist the digest version with the approval. A version mismatch or unavailable canonicalizer is a hard deny; never silently recompute an old approval under new rules.

**Review question:** choose and pin a canonical serialization standard and publish test vectors for equivalent inputs, null/absent distinctions, Unicode, numeric edge cases, nested collections and rejected ambiguous input. This proposal intentionally does not claim that an algorithm has already been approved.

### 13.3 Approval decision versus one-time execution claim

Keep two concepts distinct:

- **Decision validity:** whether the authoritative Approval decision remains eligible (approved, not expired/revoked, correct actor/binding/policy version).
- **Consumption/claim:** whether that exact approval has been atomically reserved for one execution identity.

Proposed single-use protocol:

1. The trusted Tool Execution Gateway resolves the immutable action intent and recomputes its digest from authoritative state.
2. It requests a fresh Policy Decision and Approval validation from Policy & Security. It also rechecks current Principal, membership, resource ownership, capability grants and device/session status.
3. If approval is required, Policy & Security atomically arbitrates the approval's one-time nonce/claim. At most one execution identity may win. A concurrent duplicate cannot receive a second independent authorization.
4. The successful claim returns a narrow, audience-bound, short-lived execution authorization reference/token bound to approval reference, digest/version, Task/Step, resource, action/tool version, executor identity/device session and a unique execution/idempotency reference.
5. Only the winning gateway execution may dispatch the action. Retries of the same delivery may resume/reconcile that same execution identity; they may not create a new claim or change the intent.
6. The gateway records dispatch and obtains an authoritative domain receipt. A worker string or client callback is not a receipt.
7. If the result is unknown, the claim remains unavailable to other executions while the owning domain/adapter reconciles the outcome. No blind second execution is permitted.

The atomic claim must be serialized in the authoritative Policy & Security boundary (or an explicitly approved strongly consistent equivalent). A Task Runtime row, in-memory mutex, client lock, queue visibility timeout or worker lease alone cannot enforce global single use.

**Open owner decision:** whether the durable model represents claim/consumption as Approval aggregate state, a separate execution-authorization record, or an idempotent Policy & Security command result. The design must preserve shared aggregate ownership and must not add a competing Approval store to Task Runtime.

### 13.4 Expiry, revocation and race semantics

The following are proposed safety rules requiring owner acceptance:

- **Before claim:** expiry, revocation, suspension, policy change, membership loss, capability revocation, resource ownership change or device/session revocation causes denial.
- **Concurrent claim and revoke:** the authoritative Policy & Security store defines one linearization order. If revoke wins before claim, claim is denied. If claim wins first, the claim result is recorded and the execution gateway must still apply the pre-dispatch revocation check below.
- **After claim, before dispatch:** gateway revalidates current emergency-stop, device/session, policy and revocation state immediately before the external side effect. A revoked or emergency-stopped authorization is not dispatched. The already claimed approval is not silently released for another executor; reconciliation/explicit re-approval is required.
- **After external dispatch begins:** revocation cannot be represented as proof that an external side effect was undone. The adapter must attempt supported cancellation/compensation, report a known or unknown outcome and reconcile. No automatic reuse of the same approval for a second side effect.
- **Expiry:** approval must be valid at the authoritative claim/authorization linearization point. The execution authorization has its own shorter TTL. If it expires before dispatch, deny dispatch and reconcile the claim; do not mint a fresh token from the same approval without a new authoritative decision.
- **Unknown outcome or crashed executor:** preserve the same execution identity and idempotency key for reconciliation. A new attempt may be created in Task Runtime, but it must not cause a second external effect unless the owning adapter/domain proves the prior effect did not occur or safely deduplicates it.
- **Policy or binding change:** a new policy version, action schema/tool version, digest, resource identity, scope or required security posture invalidates the prior authorization unless the owner defines a narrowly safe compatibility rule. Default is re-evaluate and re-approve.

### 13.5 Actor assurance and segregation of duties

Policy & Security must define assurance requirements per action risk class, not globally assume that an authenticated session is sufficient.

At minimum, the policy input should identify:
- approving Principal and authenticated session assurance/step-up result;
- executor Principal/service identity and device/session identity;
- whether approver and requester are the same actor;
- whether approver and executor are the same actor;
- delegation chain and its scope/expiry, if delegation is allowed;
- action risk class, resource classification and required approval quorum, if any.

Default high-impact rule: requester, approver and executor are distinct roles; same-actor approval/execution is denied unless a specific reviewed policy exception is explicitly enabled and audited. No role name (Account Owner, Workspace Owner/Admin or Billing Manager) by itself is sufficient authority to approve or execute CONNECTOR actions. Finance uses its existing domain rules.

### 13.6 Unknown side effects and reconciliation

The Tool Execution Gateway and owning adapter must classify outcomes as:

- `not_dispatched`: evidence proves the external operation was not sent;
- `accepted_or_in_progress`: provider/domain accepted the operation but final effect is pending;
- `succeeded`: authoritative receipt confirms the intended effect;
- `failed_no_effect`: authoritative evidence confirms no effect occurred;
- `unknown`: timeout, disconnect or crash prevents reliable determination.

Only authoritative evidence may move an outcome out of `unknown`. For `unknown`, the system queries/reconciles by stable external operation/idempotency reference where supported. If the external domain cannot prove absence of effect and cannot deduplicate, the system pauses for human/domain-specific reconciliation rather than retrying blindly.

Task Runtime records execution progress and references to evidence; Policy & Security owns approval/authorization facts; the resource-owning domain owns the side-effect receipt. No subsystem may claim another domain's fact.

### 13.7 Audit and event ownership

The audit trail should correlate, without duplicating authority:

- Policy & Security: approval requested/decided/expired/revoked and execution-claim/authorization decisions;
- Task Runtime: Task/Step/Attempt lifecycle and references to policy/approval/authorization evidence;
- Tool Gateway/adapter: dispatch intent, execution identity, idempotency reference and receipt/reconciliation reference;
- resource-owning domain: authoritative resource mutation or external side-effect receipt.

All records should share correlation/causation identifiers and reference the same action digest/version. Sensitive parameters should be classified and minimized; events carry bounded references and evidence metadata, not secrets or unrestricted payload copies.

Existing TaskEvent envelope and per-Task sequence remain unchanged. The existing names `task.approval.required` and `task.approval.decided` remain the only currently accepted Task approval event names; this proposal does not finalize their payloads. Policy & Security's own event vocabulary remains owned by that domain and must not be inferred from TaskEvent names.

### 13.8 Mandatory verification matrix before contract acceptance

| Scenario | Required result |
|---|---|
| Same approval claimed concurrently by two executors | Exactly one claim succeeds |
| Duplicate delivery by the winning executor | Same execution identity is resumed/deduplicated; no second effect |
| Changed parameter, resource, scope, tool version or schema | Digest mismatch; deny and require new decision/approval |
| Expired or revoked approval before claim | Deny |
| Revocation races with claim | Deterministic authoritative linearization; no dual winner |
| Revocation/emergency stop after claim but before dispatch | No dispatch; reconcile claim |
| Revocation after dispatch | Stop/cancel/compensate where possible; reconcile actual outcome |
| Policy, membership, capability or device grant revoked | Revalidation denies |
| Wrong, suspended or closed Principal / inactive Workspace | Deny |
| Requester/approver/executor conflict | Deny unless an explicit policy exception applies |
| Approval nonce replay or token audience substitution | Deny and audit |
| Tool/adapter contract version changes | Deny old binding unless reviewed compatibility rule exists |
| Crash before dispatch | Prove no dispatch or retain claim for reconciliation; no second claim |
| Crash after dispatch, before receipt | Unknown; reconcile same execution identity; never blind retry |
| Provider reports success without authoritative receipt | Remain unverified; do not mark Task succeeded |
| Finance action routed through CONNECTOR generic approval only | Deny; defer to existing Finance authority |

### 13.9 Acceptance gate and implementation boundary

Before this protocol can be treated as accepted, the Policy & Security owner must explicitly decide:

1. canonical serialization standard, digest version and test vectors;
2. Approval identity/reference and decision lifecycle;
3. one-time claim state/record, linearization point and idempotent command semantics;
4. expiry/revocation/policy-change race handling;
5. actor assurance, delegation and segregation-of-duties policy;
6. execution authorization token/reference format, audience, TTL and revocation behavior;
7. unknown-side-effect reconciliation contract and authoritative receipt sources;
8. audit ownership, retention/classification and event correlation.

Until those decisions are reviewed and accepted, this remains a design proposal only. It does **not** authorize Approval builders, TaskEvent payloads, TypeScript domain types, persistence, SQL/DDL, migrations, RLS, API routes, workers, queues, provider adapters, live database access, Yandex resources, deployment or production activation. WP-17.2A.8 and the separate WP-17.2B gate remain in force.


## 14. Attempt Lifecycle Event Vocabulary — review proposal

**Status:** PROPOSED vocabulary and semantic boundary; not an accepted canonical event contract.  
**Inputs reconciled:** WP-16.2 Attempt states and reliability invariants; WP-17.1 Task Event Reconciliation Decisions §§2–7; current `attempt.ts` and `canonical-task-event.ts`.  
**Scope:** Task Runtime facts about one Attempt, carried by the existing canonical TaskEvent envelope. This proposal does not create an AttemptEvent envelope, independent sequence, persistence model or lease subsystem.

### 14.1 Audit result and current gap

The current pure-domain package defines the Attempt lifecycle:

`created → leased → running → (succeeded | failed | timed_out | cancelled | abandoned)`

The implemented Attempt record binds Task, activated Plan/version, Step and per-Step ordinal. `recordAttempt` validates creation; `transitionAttempt` validates allowed state transitions. The canonical TaskEvent envelope already has optional `stepId` and `attemptId`, and Step completion/failure builders validate the matching Attempt.

However:

- The canonical Task event vocabulary currently contains no Attempt-specific event names.
- There are no dedicated Attempt lifecycle event payload validators/builders.
- `task.step.completed` and `task.step.failed` are Step facts that reference an Attempt; they are not a complete Attempt history.
- The current Attempt aggregate does not contain an authoritative lease identity, fencing generation/token, lease expiry, heartbeat history, dispatch receipt or external side-effect receipt.
- The current Attempt status alone cannot prove that a lease was authoritatively acquired, that a worker actually began execution, or that an external side effect occurred.

Therefore the gap is real, but filling it must not overstate evidence or silently introduce a second event system.

### 14.2 Proposed event names for owner review

The following names are candidates only. They must not be added to `CANONICAL_TASK_EVENT_TYPES`, emitted, or treated as accepted until the Runtime/Event Contract owner approves the vocabulary and payload semantics.

| Candidate event | Attempt fact | Important non-implication |
|---|---|---|
| `task.attempt.created` | A new immutable Attempt identity and ordinal were recorded for the exact active Plan Step. | Does not mean a worker has a lease or has started. |
| `task.attempt.leased` | An authoritative execution lease was acquired for this Attempt. | Cannot be emitted from Attempt.status alone; requires the accepted lease authority contract. |
| `task.attempt.started` | The trusted executor began this Attempt under the current valid lease/fencing generation. | Does not prove a tool side effect or successful result. |
| `task.attempt.succeeded` | The Attempt execution returned a trusted succeeded outcome. | Does not complete the Step and does not establish Task success or independent postcondition verification. |
| `task.attempt.failed` | The Attempt ended with a classified execution failure. | Does not necessarily fail the Step or Task; retry/reconciliation may follow. |
| `task.attempt.timed_out` | The Attempt reached its timeout terminal state under the authoritative timeout/recovery decision. | Does not prove that an external operation did not occur. |
| `task.attempt.cancelled` | The Attempt was authoritatively stopped/cancelled. | Does not prove that an already-dispatched external effect was reversed. |
| `task.attempt.abandoned` | The Attempt was abandoned after its executor/lease could no longer be trusted. | Does not prove absence of side effects; unknown outcomes require reconciliation. |

The `task.attempt.leased` name may be revised to a more explicit `task.attempt.lease.acquired` before acceptance. Select one spelling once; do not support aliases.

### 14.3 Envelope and scope rules

If approved, every candidate remains a specialization of the existing canonical TaskEvent envelope:

- `taskId`, `accountId`, optional `workspaceId`, sequence, actor, correlation and causation come from validated Task/runtime context.
- `stepId` and `attemptId` identify the exact Step and Attempt. They are envelope fields, not duplicated as caller-controlled payload authority.
- Plan identity/version and Step key are bounded payload context where needed to make the fact interpretable and auditable.
- The event uses the existing contiguous per-Task sequence. There is no per-Attempt sequence and no top-level AttemptEvent.
- Actor type/ID must be established by the trusted execution/lease adapter. A worker-supplied actor string or client assertion is not authoritative.
- Payloads remain strict, bounded, immutable and schema-versioned. No secrets, raw prompts, unrestricted tool parameters, raw logs, bearer tokens or lease secrets are copied into events.

### 14.4 Proposed payload shape

The common bounded identity context for Attempt lifecycle payloads is:

- `planId`;
- `planVersion`;
- `stepKey`;
- `attemptOrdinal`.

For transition facts, a typed `fromStatus` and `toStatus` may be included to make the transition explicit, but the builder must derive and validate them from the before/after Attempt records. A caller-supplied status pair is never authoritative.

Event-specific additions require separate approval:

- `task.attempt.created`: identity context only; the new Attempt must be in `created`, have the next contiguous ordinal, and belong to the active immutable Plan.
- `task.attempt.leased`: may include a non-secret lease reference, fencing generation and expiry timestamp only after the authoritative lease contract defines these fields and their trust source. Never include a raw fencing token or reusable lease credential.
- `task.attempt.started`: identity context plus the validated transition from `leased` to `running`; executor identity is represented by the canonical actor envelope.
- `task.attempt.succeeded`: identity context and bounded outcome classification/reference if the owning adapter defines one. No raw output or claim of independent verification.
- `task.attempt.failed`: identity context and bounded `failureCode`; diagnostic references/raw logs remain outside the event payload.
- `task.attempt.timed_out`, `task.attempt.cancelled`, `task.attempt.abandoned`: identity context and a bounded reason code only after a shared reason vocabulary and evidence source are defined.

The existing `diagnosticReference` field on Attempt is not automatically copied into TaskEvent. Any reference included in an event must be classified, access-controlled and explicitly allowed by the event schema.

### 14.5 Semantic boundaries with Task, Step, Lease and verification

1. **Attempt versus Step:** an Attempt is one execution try. A failed/timed-out/cancelled/abandoned Attempt may be followed by another Attempt while the Step remains eligible for retry or reconciliation. Only a separate Step decision emits `task.step.failed` or `task.step.completed`.
2. **Attempt versus Task retry:** `task.retrying` records the Task-level retry decision/state transition. `task.attempt.created` records the concrete new Attempt. Neither event substitutes for the other. The accepted ordering and transaction boundary must ensure the Task retry decision and new Attempt cannot diverge.
3. **Attempt versus lease:** lease acquisition, renewal, expiry and fencing are owned by the execution lease authority. A lease heartbeat is operational coordination telemetry, not a new TaskEvent for every renewal. Lease loss/expiry may produce an Attempt terminal fact only after an authoritative recovery decision.
4. **Attempt versus external effect:** Attempt success/failure is not a resource-domain receipt. Dispatch and external outcome remain owned by the Tool Gateway/adapter and resource-owning domain, with unknown outcomes explicitly reconciled.
5. **Attempt versus verification:** an Attempt may succeed while independent postcondition verification is pending or fails. Existing `task.verification.*` and `task.step.completed` semantics remain distinct and unchanged.
6. **Attempt versus cancellation:** `task.attempt.cancelled` is an Attempt fact; `task.cancel.requested` and Task cancellation/reconciliation remain separate. A cancellation request is not proof that active execution stopped.
7. **Attempt versus plan activation:** Attempt creation remains possible only against the exact activated Plan version. No Attempt event may imply or replace a Plan activation event.

### 14.6 Required invariants and verification matrix

Before any candidate is accepted, its contract and tests must prove:

| Scenario | Required result |
|---|---|
| Attempt created against non-active Plan/version or non-queued Step | Reject event creation |
| Duplicate Attempt identity or ordinal | Reject |
| Non-contiguous Attempt ordinal | Reject |
| Attempt event carries another Task/Account/Workspace/Step scope | Reject; derive scope from validated aggregates |
| Attempt transition does not match allowed state machine | Reject |
| Attempt event sequence is not the next Task sequence | Reject |
| Caller forges actor, lease, worker or status facts | Reject at trusted adapter/builder boundary |
| Lease event has no authoritative lease receipt/fencing generation | Do not emit |
| Stale worker reports started/completed after losing lease | Reject |
| Attempt fails but Step is retryable | Record Attempt fact only; do not fabricate Step failure |
| Attempt succeeds but verification is pending/failed | Do not emit Step completion or Task success |
| Attempt is abandoned after uncertain dispatch | Mark outcome unknown and require reconciliation; no blind retry |
| Duplicate event delivery | Deduplicate by event identity; do not repeat execution |
| Terminal Attempt receives another transition | Reject |

### 14.7 Acceptance gates and implementation order

The Runtime/Event Contract owner must decide before implementation:

1. whether the eight candidate names above are the canonical Attempt vocabulary, and the final lease-acquired spelling;
2. whether every Attempt state transition is event-worthy, or whether `leased` is represented only by the authoritative Lease domain;
3. the lease authority contract: lease identity, fencing generation, expiry, renewal, loss and stale-worker rejection;
4. the exact transition payloads and bounded reason-code vocabulary;
5. the ordering/atomicity between `task.retrying`, Attempt creation and TaskEvent sequence allocation;
6. how Attempt terminal facts correlate with Tool Gateway dispatch/receipt and independent verification without duplicating their authority.

After acceptance, implementation must remain staged: add typed payload validators/builders and tests in the existing canonical TaskEvent module; update the canonical event list only with approved names; update package exports/tests as needed. Each file change is a separate commit followed by full CI before the next change.

This proposal is documentation-only. It does not authorize Attempt persistence, lease/outbox implementation, SQL/DDL, migrations, API routes, workers, queues, provider/device integrations, live database access, Yandex resources or production activation. WP-17.2A.8 and the separate WP-17.2B gate remain in force.


## 15. Attempt State-Transition Crosswalk — review proposal

This section maps the implemented pure-domain Attempt state machine to the candidate events in §14. It is a contract crosswalk, not authorization to emit or persist events.

### 15.1 Exact transition mapping

| Domain operation | Before | After | Candidate TaskEvent | Required fact |
|---|---|---|---|---|
| Record a new Attempt | absent | `created` | `task.attempt.created` | `recordAttempt` accepted the next ordinal for the exact active Plan Step |
| Acquire execution lease | `created` | `leased` | `task.attempt.leased` (or owner-approved `task.attempt.lease.acquired`) | Lease authority confirms current lease and fencing generation |
| Start execution | `leased` | `running` | `task.attempt.started` | Trusted executor confirms start under the current lease |
| Complete successfully | `running` | `succeeded` | `task.attempt.succeeded` | Trusted execution outcome; not Step or Task success |
| Fail execution | `running` | `failed` | `task.attempt.failed` | Trusted failure classification |
| Reach timeout | `running` | `timed_out` | `task.attempt.timed_out` | Authoritative timeout/recovery decision |
| Cancel before or during execution | `created` / `leased` / `running` | `cancelled` | `task.attempt.cancelled` | Authoritative stop/cancel fact for the Attempt |
| Abandon before or during execution | `created` / `leased` / `running` | `abandoned` | `task.attempt.abandoned` | Authoritative abandonment/recovery decision |

The crosswalk follows the current `AttemptStatus` and `transitionAttempt` contract. In particular, the current pure-domain state machine does not allow `created → running`, `leased → succeeded`, or any transition out of a terminal state. The event builder must reject any event whose before/after records do not match one of the allowed transitions.

### 15.2 Important distinction: creation is not a transition

`task.attempt.created` represents successful creation/recording of a new Attempt, not a `transitionAttempt` call. Its builder must validate the new Attempt together with the prior Attempt history, Task, active immutable Plan and target Step. It must prove the next contiguous per-Step ordinal and reject a second active Attempt for the same Step.

The five terminal event names represent terminal destination states, not a generic `task.attempt.finished` event with a caller-supplied status. Distinct names preserve queryability and prevent untrusted payloads from selecting a terminal outcome.

### 15.3 Current evidence boundary

The existing `Attempt` type contains identity, Task/Plan/Step binding, ordinal, status, timestamps, optional failure code and optional diagnostic reference. It does not contain lease proof, fencing generation, executor dispatch identity, external receipt or verified postcondition evidence.

Consequently, the pure-domain Attempt transition is necessary but not sufficient evidence for every proposed event:

- `created` can be grounded in validated `recordAttempt` output and immutable aggregate linkage.
- `leased` requires a separately defined authoritative lease result; a transition to status `leased` by itself is not proof of a valid distributed lease.
- `started` requires trusted executor/lease context; the status mutation alone cannot establish that a worker really began.
- `succeeded` / `failed` / `timed_out` / `cancelled` / `abandoned` require a trusted outcome or recovery decision. The domain status is the validated result, not the external evidence source.
- None of these facts substitutes for a resource-domain receipt, Step completion, independent verification or Task terminal event.

### 15.4 Test coverage gap confirmed

The current canonical Task event test suite covers the envelope, Task lifecycle, Plan lifecycle, Step lifecycle, verification, cancellation, expiry and replan builders. It has dedicated tests proving that Step completion/failure references a matching immutable Attempt. It does not currently contain Attempt-specific event payload or builder suites, matching the absence of Attempt names from `CANONICAL_TASK_EVENT_TYPES`.

This is an intentional implementation gap at the current stage, not a reason to add speculative event names to the production type union. After the owner accepts the vocabulary and evidence boundaries, the new tests must cover every row in §15.1 plus malformed contexts, scope forgery, stale event cursor, mutable Attempt snapshots, duplicate identity/ordinal, prior active Attempt, terminal re-transition, and untrusted lease/outcome claims.

### 15.5 Recommended owner decision

Recommended for review:

1. Adopt the eight candidate event names in §14, choosing exactly one lease spelling. Prefer `task.attempt.leased` because it matches the existing domain state `leased`; document that it is emitted only when the lease authority supplies verifiable evidence.
2. Emit one TaskEvent for Attempt creation and one for each accepted Attempt state transition. Do not emit heartbeat/renewal events into the Task lifecycle stream.
3. Keep the Task-level retry decision, Step-level lifecycle and Attempt-level facts distinct. Their ordering and atomic append requirements must be decided as part of the durable runtime transaction design; this document does not invent that transaction.
4. Do not implement Attempt builders until the owner accepts this crosswalk and the lease/outcome evidence contracts are defined sufficiently to prevent a status-only assertion from being treated as proof.

The recommendation is not an approval record. All implementation and infrastructure restrictions in §§13–14 remain in force.


## 16. Lease, fencing and retry-transaction cross-audit — review proposal

**Status:** cross-document audit and recommendations; not an accepted persistence or lease contract.  
**Inputs reconciled:** this document §§14–15; WP-17.2 Durable Task Runtime Design §§4.2, 4.4, 5.1–5.4 and 7.2; current pure-domain `task.ts`, `attempt.ts` and `canonical-task-event.ts`.  
**Scope:** identify the remaining contract decisions needed to make Attempt event facts consistent with durable concurrency and recovery. No persistence implementation is authorized.

### 16.1 Verified current facts

1. The accepted WP-17.2 design requires Task aggregate serialization, expected-revision checks, contiguous per-Task event sequencing, atomic aggregate/event/outbox commits, worker leases and monotonically increasing fencing.
2. WP-17.2 §5.1 explicitly leaves the global lock order to be fixed later. Its example is Task → Step → Attempt.
3. WP-17.2 §4.4 requires an Attempt result operation to lock and validate the Attempt/Task, verify lease owner/expiry/fencing, persist Attempt and Step outcomes, append TaskEvent(s), and commit atomically. It does not explicitly define the lock order, so it must be reconciled with §5.1 before implementation.
4. The current pure-domain Attempt record has no lease owner, lease ID, expiry, heartbeat, fencing generation, dispatch identity or receipt. Its `leased` status is therefore not proof of a durable lease.
5. `recordAttempt` validates the exact Task/active Plan/queued Step binding, rejects duplicate identity or ordinal, requires contiguous per-Step ordinals, and rejects creation while a prior Attempt for that Step remains active.
6. The current `task.retrying` builder accepts only Task `running | verifying → retrying`. The current `task.queued` builder accepts `retrying → queued`. The current `recordAttempt` requires a queued Step, but does not itself establish a durable Task retry transaction or lease.
7. The existing event vocabulary and crosswalk do not yet specify the total ordering of `task.retrying`, `task.queued`, `task.attempt.created`, Attempt lease acquisition and Step lifecycle facts.

These observations describe checked-in source and approved design documents only. They do not prove a deployed lease implementation or database behavior.

### 16.2 Concurrency and fencing gaps that must be closed

| Concern | Current design/source state | Required decision before implementation |
|---|---|---|
| Global row-lock order | Task → Step → Attempt is an example, not a binding rule; Attempt-result wording is underspecified. | Define one global order for claim, result, retry, cancellation and recovery; prohibit reverse-order acquisition. |
| Multiple Step locks | No deterministic order for operations touching more than one Step is stated. | If multiple Steps must be locked, sort by stable Step ID and apply the same order in every code path. |
| Attempt ordinal allocation | Pure domain checks contiguous ordinals; concurrency serialization is not implemented there. | Serialize allocation under the Step lock and retain a database uniqueness constraint as a final guard. |
| Fencing generation scope | WP-17.2 says monotonically increasing for the execution scope, but does not define that scope precisely. | Choose and document whether generation is monotonic per Step execution slot or another rigorously defined scope; it must supersede prior owners and never be reused. |
| Lease identity and renewal | Owner, expiry, heartbeat and token are logical fields only. | Define authoritative lease identity, claim/renew/expire/reclaim semantics, maximum duration and the exact linearization point. |
| Stale external execution | Fencing can reject stale writes only where the receiving boundary checks the token. It cannot by itself stop an already-dispatched external side effect. | Require downstream fencing where supported; otherwise use stable command idempotency, authoritative receipts and reconciliation before retry. |
| Attempt event evidence | Attempt status alone cannot prove lease acquisition, worker start or external outcome. | Bind each event to trusted lease/executor/recovery evidence; never accept a worker's self-asserted status as proof. |

### 16.3 Recommended global transaction discipline — owner review

The recommended lock order for any transaction mutating a Task execution aggregate is:

1. lock the Task row and validate its immutable scope, lifecycle, expected revision and current event cursor;
2. lock every affected Step row in stable ascending Step ID order;
3. lock every affected Attempt row in a deterministic order (Step ID, then Attempt ordinal, then Attempt ID);
4. validate the current lease owner, expiry and fencing generation while the relevant rows remain locked;
5. apply the validated Task/Step/Attempt changes and allocate the next contiguous Task event sequence(s);
6. append all corresponding immutable TaskEvents and required outbox intents;
7. commit before any network, model, provider, device or tool operation is attempted.

This is a proposed global order, not an approved implementation contract. No transaction may hold an Attempt lock and then acquire its parent Task lock. Outbox delivery and external execution must happen outside the aggregate transaction; acknowledgement/reconciliation returns through a new transaction using the same lock order.

The same discipline must be used by worker claim, result commit, retry scheduling, cancellation and lease recovery. A single documented order is required; separate per-operation lock orders are not acceptable.

### 16.4 Retry and event ordering remain an explicit owner decision

The current domain contracts establish these separate facts:

- `task.retrying`: Task moves from `running` or `verifying` to `retrying`;
- `task.queued`: Task moves from `retrying` to `queued`;
- `task.attempt.created` (candidate only): a new Attempt is recorded for a queued Step on the exact active Plan;
- `task.attempt.leased` (candidate only): the authoritative lease is acquired;
- `task.step.started`: the Step moves from `queued` to `running` under its existing validated contract.

The following must not be conflated: deciding to retry, making the Task eligible for scheduling, recording the next Attempt, acquiring a lease, and actually starting a Step.

**Recommended atomicity invariant:** a committed retry decision must never leave the runtime in a state where the Task says retrying but the required retry/reconciliation work has been lost; likewise, a new Attempt must never be committed without the exact active Plan, eligible queued Step, contiguous ordinal and corresponding event/outbox intent. Whether the retry decision and Attempt creation belong to one transaction or to two explicitly recoverable transactions must be decided against the final scheduler/lease protocol.

Before persistence work, the owner must approve a deterministic event order for each supported path, including at minimum:
- retry decision followed by scheduling and Attempt creation;
- first claim of a newly created Attempt;
- successful/failed Attempt result with its corresponding Step transition;
- lease expiry, abandonment and creation of a replacement Attempt;
- cancellation racing with claim, result or recovery.

All facts committed in one transaction must use one contiguous per-Task sequence and a documented order. No event may be emitted before its authoritative fact is committed. Do not infer the ordering from source-code call order or event names.

### 16.5 Required race and crash tests before durable-runtime acceptance

- Two workers concurrently claim the same eligible Attempt: at most one current lease/fencing generation.
- Old worker reports after reclaim: stale internal write rejected; no stale Task/Step/Attempt event appended.
- Old worker completes an external side effect after lease loss: outcome remains subject to receipt lookup/reconciliation; no blind duplicate dispatch.
- Two concurrent retry requests: at most one next Attempt ordinal and one committed retry decision for the same expected Task revision.
- Crash before transaction commit: no partial Task, Step, Attempt, event or outbox state.
- Crash after commit but before dispatch: outbox recovery dispatches the same stable command identity.
- Crash after dispatch but before receipt: same execution identity is reconciled; no second effect is assumed safe.
- Cancellation races with claim/result/recovery: one serialized outcome, with uncertain side effects explicitly reconciled.
- Deadlock pressure across different Steps in the same Task: all code paths obey the same deterministic lock order.
- Event sequence allocation under concurrent Task mutations: no gaps, duplicates or unlocked MAX(sequence)+1 allocation.

### 16.6 Acceptance boundary

This audit closes no owner decision by itself. Before Attempt event builders or durable persistence are implemented, the Runtime/Event and Policy/Security owners must explicitly accept:
1. the final Attempt event vocabulary and evidence contracts from §§14–15;
2. the global lock order and deterministic multi-Step/Attempt ordering;
3. the fencing-generation scope and lease claim/renew/reclaim linearization rules;
4. the retry/Attempt/Step event ordering and transaction boundary;
5. the downstream stale-command, receipt and unknown-side-effect reconciliation contract.

Until then, this remains a review proposal. It does not authorize TypeScript event builders, lease fields in the pure-domain aggregate, repositories, SQL/DDL, migrations, RLS, outbox, workers, queues, API routes, provider/device connections, live database access, Yandex resources, deployment or production activation. WP-17.2A.8 and the separate WP-17.2B gate remain unchanged.


## 17. Lease identity and fencing-generation scope — review proposal

**Status:** recommended contract for owner review; not an accepted lease implementation specification.  
**Inputs reconciled:** WP-17.2 §§3.4, 4.4, 5.1–5.4, 7.1–7.2 and 10; this document §16; the current pure-domain Attempt state machine.  
**Purpose:** make the phrase “monotonically increasing fencing token for the execution scope” precise enough to review without introducing persistence fields or implementation.

### 17.1 Separate identities that must not be conflated

The runtime should distinguish four identifiers:

1. **Attempt ID / ordinal** — identifies one logical execution try for one Step. A retry creates a new Attempt and a new ordinal.
2. **Lease ID** — identifies one successful lease claim/ownership period. A reclaim creates a new Lease ID; renewal does not.
3. **Fencing generation** — monotonically orders lease ownership periods for one execution slot. It is not a secret and must not be reused.
4. **Command / effect idempotency identity** — identifies the intended external operation across transport retries and recovery. It must not be treated as the lease identity or as proof that an external effect occurred.

A random lease bearer secret, if ever needed, is separate again: it is secret material, stored only as a hash where appropriate, never placed in TaskEvents or worker-visible logs, and never substitutes for fencing.

### 17.2 Recommended fencing scope

**Recommendation for review:** allocate fencing generations monotonically within the immutable execution slot identified by:

`(TaskId, PlanId, StepId)`

The scope is deliberately narrower than Account or Task and broader than an individual Attempt:

- all Attempts for the same Step in the same immutable Plan share one generation sequence;
- a new claim/reclaim that supersedes the prior owner increments the generation;
- a lease renewal by the same current owner retains its generation;
- a retry creates a new Attempt ordinal but does not reset the slot's generation;
- a replan uses its new immutable Plan/Step identity; the active-Plan check and Task revision prevent an old-Plan Attempt from committing against the new active Plan;
- generation allocation must be serialized by the authoritative lease operation, not calculated from an unlocked read.

This recommendation assumes Step IDs are immutable and bound to exactly one Task and Plan. If repository-wide identity constraints do not guarantee that, the lease scope must include every parent key required to make the tuple unambiguous.

### 17.3 Claim, renewal, reclaim and result acceptance

| Operation | Lease identity | Fencing generation | Required acceptance rule |
|---|---|---|---|
| First claim | Create new Lease ID | Allocate next generation for the slot | Atomically prove eligible Attempt/Step, active Plan, non-terminal Task and current policy/device eligibility |
| Renewal | Preserve current Lease ID | Preserve current generation | Only current owner with unexpired lease and matching generation may renew; bounded by maximum lease duration |
| Reclaim after expiry | Create a new Lease ID | Increment generation before new owner may act | Recheck expiry, cancellation, terminal state, policy and device revocation under the same serialization boundary |
| Worker result | Must match current Lease ID | Must match current generation | Reject stale owner/generation, expired lease, wrong Attempt/Plan/Step or stale Task revision |
| Late result after reclaim | Old Lease ID | Old generation | Reject as a runtime state mutation; route any external-effect evidence to reconciliation without allowing it to overwrite current state |

A claim is not authorization. Policy and approval must be revalidated independently at the appropriate execution boundary. A lease is coordination state only.

### 17.4 Why generation must not be per Attempt

If each new Attempt starts its own fencing counter at an initial value, a delayed worker from a previous Attempt may present a numerically equal token to a later Attempt. A per-slot monotonic sequence avoids this ABA-style ambiguity within the same Step execution slot.

Attempt identity and fencing generation therefore answer different questions:

- Attempt ID: “which try is reporting?”
- Lease ID: “which ownership period is reporting?”
- Fencing generation: “is this ownership period newer than every superseded owner for this slot?”

The receiving persistence boundary must compare the full slot identity, current Lease ID/owner and current generation. Comparing a token number without its scope is insufficient.

### 17.5 Internal fencing does not fence external side effects

A database check can reject stale internal writes. It cannot retroactively stop an already-dispatched browser action, device command, payment request or other external side effect.

Therefore every external command needs a separate stable command identity and the receiving adapter/resource owner must provide one of:

- downstream fencing support that validates the current generation;
- durable idempotency keyed by the stable command identity;
- an authoritative receipt lookup that determines whether the effect already occurred;
- explicit reconciliation/manual intervention when the outcome remains unknown.

A replacement Attempt must not blindly repeat an uncertain external effect merely because its predecessor's lease expired. The lease generation must never be represented as proof that the external system observed or enforced fencing.

### 17.6 Required concurrency and recovery tests

Before acceptance, tests must prove:

- two simultaneous claims for one execution slot cannot both become current;
- every successful reclaim strictly increases the slot generation;
- renewal preserves Lease ID and generation and cannot resurrect an expired lease;
- a stale owner cannot renew, start, complete, fail, cancel or otherwise mutate the current Attempt after reclaim;
- a result from an old Plan is rejected after replan, even if its worker still holds a previously valid lease;
- two concurrent retry/reclaim operations cannot allocate duplicate Attempt ordinals or duplicate current generations;
- generation allocation survives transaction rollback without publishing a partially committed owner;
- external dispatch retry reuses the same command idempotency identity where it represents the same intended effect;
- an unknown external outcome enters reconciliation rather than causing an automatic duplicate side effect;
- cancellation and device/policy revocation are rechecked before a replacement dispatch.

These tests require independent database sessions/transactions when persistence is eventually authorized; pure-domain unit tests alone cannot prove the lease race properties.

### 17.7 Owner decisions still open

The recommendation does not settle:
1. whether the authoritative lease service is implemented inside the future Task Runtime repository boundary or as a separately owned execution-coordination adapter;
2. the exact maximum lease duration, renewal cadence, clock-skew tolerance and recovery grace period;
3. whether every downstream adapter can enforce fencing or must rely on idempotency/receipt reconciliation;
4. the canonical stable command identity and its retention window;
5. whether an expired Attempt becomes `abandoned` or `timed_out` in each observed-evidence case;
6. how policy/approval freshness and device revocation are serialized against claim and dispatch.

These are required owner decisions, not implementation details to guess during coding.

### 17.8 Acceptance boundary

This section is a recommendation for review only. It does not approve the proposed scope, add fields to the pure-domain Attempt, add Attempt event names, or authorize lease repositories, SQL/DDL, migrations, RLS, outbox, workers, queues, APIs, provider/device integrations, live database access, Yandex resources, deployment or production activation. The WP-17.2A.8 deployed-catalog gate and separate WP-17.2B authorization remain unchanged.


## 18. Retry, Step lifecycle and multi-event transaction ordering — review proposal

**Status:** source/design cross-audit; recommendations require explicit owner acceptance.  
**Baseline checked:** WP-17.2 §§3.4–3.5, 4.2–4.4, 5.1–5.4, 6, 7.1–7.3; current `task-state-machine.ts`, `step-state-machine.ts`, `attempt.ts` and `canonical-task-event.ts`.  
**Purpose:** identify the missing event and transaction contracts between retry decisions, Step re-eligibility, Attempt creation/claim/start and TaskEvent sequencing. This section does not authorize implementation.

### 18.1 Verified source facts

1. `transitionTask` permits Task transitions `running | verifying → retrying → queued → running`. The current Task event builders separately represent `task.retrying`, `task.queued` and `task.started`; each builder validates one Task transition and one previous Task event cursor.
2. `transitionStep` permits `running → waiting` and `waiting → queued`. A Step in `failed`, `succeeded`, `skipped` or `cancelled` is terminal and cannot be re-queued. Therefore a retryable Attempt failure must not be represented as a terminal Step failure if the same Step is to be retried.
3. `recordAttempt` creates only a `created` Attempt, requires the exact current activated Plan and a Step already in `queued`, and enforces contiguous per-Step ordinals plus no overlapping active Attempt.
4. `transitionAttempt` permits `created → leased → running`, with terminal outcomes from `running`; it does not itself persist a lease, owner, expiry, fencing generation, dispatch identity or receipt.
5. The current canonical Task event vocabulary contains Task-level retry/queue/start events and Step-level `task.step.started`, `task.step.completed`, `task.step.failed`. It contains no Step waiting/re-queued event and no accepted Attempt lifecycle event.
6. `createTaskStepStartedEvent` validates the exact queued-to-running Step transition and current Task/Plan/event cursor, but does not accept or validate an Attempt. By contrast, Step completion/failure builders receive a matching Attempt. Thus the current Step-start fact cannot, by itself, prove which Attempt started that Step.
7. The existing `task.retrying` builder explicitly treats creation of the next Attempt as a separate lifecycle fact. The `task.queued` builder separately validates retrying-to-queued. Neither builder coordinates a multi-event batch or a Task/Step/Attempt transaction.
8. WP-17.2 requires state changes, TaskEvents and required outbox intents to commit atomically; §5.1 requires lease claim to transition Attempt/Task as required and append event(s) in the same transaction. §7.2 requires each retry to create a new Attempt and event.

These are checked-in source/design observations. They do not establish a durable repository, lease service or database implementation.

### 18.2 Concrete contract gaps

| Gap | Why it matters | Required closure |
|---|---|---|
| Retryable Attempt failure vs terminal Step failure | A failed Step cannot be re-queued by the current state machine. | Define a retryable path that preserves the Step as non-terminal (for example, through its approved waiting/requeue lifecycle) and reserves `task.step.failed` for terminal Step failure. |
| Step waiting/re-queued facts | WP-17.2 says Step state changes are evented, but the current vocabulary has no Step waiting or Step queued event. | Approve explicit event names/payloads or another canonical representation for each persisted Step transition; do not silently reuse Task-level events. |
| Attempt lifecycle facts | `created/leased/running/terminal` Attempt transitions have no accepted dedicated TaskEvent contract. | Owner must accept the vocabulary/evidence crosswalk in §§14–15 before any Attempt event builder is added. |
| Step start ↔ Attempt binding | The current Step-start builder does not accept an Attempt identity, unlike completion/failure. | Decide whether to extend the Step-start contract to bind the exact running Attempt, or require a separately accepted Attempt-start event and a transaction-level invariant that binds both facts. |
| Task start ↔ first claim | `task.started` represents Task queued-to-running but does not identify the claimed Attempt. | Define whether Task start and first Attempt claim are one atomic operation and how their facts are linked without treating Task start as proof of lease acquisition. |
| Multi-event cursor progression | Builders validate a single `previousSequence` against the supplied Task cursor. There is no pure-domain batch contract that reserves and validates a deterministic sequence for several facts in one transaction. | Specify a transaction-level event batch contract: deterministic event order, one contiguous sequence, one revision/cursor progression, rollback of all facts together. |
| Retry transaction split | `task.retrying`, `task.queued`, Step re-eligibility, new Attempt creation and lease claim are distinct facts, but their recoverable transaction boundaries are unspecified. | Decide which facts commit together and define idempotent recovery between transactions; never leave a Task/Step stranded or create duplicate Attempt ordinals. |

### 18.3 Proposed semantic separation

The following facts must remain distinct:

- **Retry decision:** Orchestrator decides that a failed/timed-out Attempt is retryable and that the Step is not terminally failed.
- **Task retry state:** Task enters `retrying`; `task.retrying` records that Task transition.
- **Step retry eligibility:** Step enters an approved waiting/requeue path and becomes `queued`; these Step facts need an accepted event representation.
- **Task scheduling eligibility:** Task enters `queued`; `task.queued` records the Task transition.
- **Attempt creation:** a new Attempt with the next per-Step ordinal is recorded against the exact active Plan and queued Step.
- **Lease claim:** an authoritative lease claim creates a new Lease ID and fencing generation; Attempt becomes `leased`.
- **Execution start:** the current lease holder starts the Attempt; Attempt becomes `running`, and the Step becomes `running`. These facts must be linked to the same Task/Plan/Step/Attempt and committed consistently.
- **Attempt outcome:** the Attempt reaches a terminal state. A retryable outcome does not automatically make the Step terminally failed or the Task terminally failed.
- **Step outcome and Task outcome:** Step completion/failure and Task verification/success remain separate evidence-backed decisions.

No event name or state transition should be inferred from another layer's status.

### 18.4 Candidate ordering to validate, not yet approve

A possible retry path, subject to the final Orchestrator and transaction design, is:

1. Record the prior Attempt's authenticated outcome; if retryable, do not emit terminal `task.step.failed`.
2. In a serialized operation, record the Task retry decision (`task.retrying`) and the Step's approved non-terminal waiting state, with the exact event order and atomicity to be decided.
3. Schedule the Step and Task back to their eligible queued states, recording the Step re-queue fact and `task.queued` under the approved ordering.
4. Create exactly one next Attempt (`task.attempt.created`, candidate only) for that queued Step and exact active Plan.
5. Claim the Attempt with authoritative lease evidence (`task.attempt.leased`, candidate only); allocate a new Lease ID and fencing generation.
6. Start execution only after claim and pre-dispatch policy/approval/device checks; bind the Attempt-running and Step-running facts to the same identities. The exact relation to `task.started` and `task.step.started` remains an owner decision.
7. On result, atomically validate current lease/fencing and persist Attempt outcome, Step outcome, event batch and outbox intents. Independent verification remains a separate gate before Task success.

This is not a required seven-transaction sequence. Several adjacent facts may belong to one transaction, while other boundaries may be separate and recoverable. The owner decision must specify the linearization point and idempotency key for each operation.

### 18.5 Minimum acceptance decisions and tests

Before Attempt builders or durable persistence are implemented, owners must approve:

1. the canonical Step waiting/requeue event representation and its payloads;
2. the Attempt event vocabulary and trusted evidence for create, lease, start and each terminal outcome;
3. the exact Attempt identity binding on Step start;
4. whether `task.started`, Attempt claim and Step start are separate facts or an atomic event batch, with deterministic order;
5. retry transaction boundaries, including crash recovery between Task retry, Step requeue, Task queue, Attempt creation and lease claim;
6. per-Task event sequence/cursor progression for a multi-event transaction;
7. idempotency and concurrency rules for simultaneous retry, claim and recovery.

Required tests include: retryable Attempt failure without terminal Step failure; no requeue from terminal Step states; exactly one next Attempt under concurrent retry; no duplicate ordinal after crash/recovery; no Step start without the exact current running Attempt; no Task start treated as lease proof; deterministic contiguous event order under concurrent Task mutations; full rollback when any member of a multi-fact transaction fails; stale lease/fencing rejection; and unknown external outcome reconciliation without blind redispatch.

### 18.6 Acceptance boundary

This section is a review proposal only. It does not approve new canonical event names, payload schemas, Attempt or Step fields, batch builders, repositories, SQL/DDL, migrations, RLS, outbox, workers, queues, API routes, integrations, live database access, Yandex resources, deployment or production activation. It does not alter the approved WP-17.2 design baseline, WP-17.2A.8 catalog gate or separate WP-17.2B authorization requirement.


## 19. Approval gate booleans and awaiting-approval event-path cross-audit — review proposal

**Status:** verified pure-domain source audit; findings require owner disposition before any contract or code change.  
**Baseline checked:** `task-state-machine.ts`, `step-state-machine.ts`, `canonical-task-event.ts`, WP-17.2 design and §§12–18 of this document.  
**Purpose:** verify that approval-gated state transitions cannot be mistaken for proof of authorization and that every permitted Task/Step transition has a coherent canonical event path.

### 19.1 Verified source facts

1. `TaskTransition` accepts an optional `approvalVerified: boolean`. `transitionTask` permits `awaiting_approval → queued` only when this value is exactly `true`.
2. `transitionStep` likewise accepts an optional `approvalVerified: boolean` and permits `awaiting_approval → queued` only when it is exactly `true`.
3. Neither pure-domain function receives an Approval record, approval ID, canonical Action Intent digest, approver identity, current Policy Decision, expiry/revocation state, or trusted verification receipt. The boolean is therefore a caller-supplied gate assertion; it is not cryptographic or authoritative evidence that approval exists, is current, or is bound to the exact action.
4. `transitionTask` allows `awaiting_approval → queued`, but `createTaskQueuedEvent` currently accepts only source Task states `planning`, `waiting` and `retrying`. Its guard excludes `awaiting_approval`. Thus the direct state transition allowed by the Task state machine has no matching `task.queued` builder path in the current canonical event implementation.
5. The Step state machine allows `awaiting_approval → queued`, but the current canonical event vocabulary/builders have no dedicated Step queued/approval-resolved event path. This overlaps the missing Step waiting/requeue facts identified in §18.
6. The event builder for `task.queued` independently reconstructs the expected Task transition without passing `approvalVerified`; this is consistent for its currently allowed source states, but it does not resolve the missing direct approval-release path.
7. The approved Policy & Security boundary in §12 and the proposed protocol in §13 require exact-action approval, current policy, authenticated actor/executor, and revalidation at the execution boundary. A bare boolean cannot satisfy those requirements.

### 19.2 Security interpretation

The booleans are acceptable only as narrow pure-domain preconditions when a trusted adapter has already verified authoritative evidence. They must never be treated as the evidence itself.

Before any transition is admitted to a durable execution path, the trusted boundary must independently establish, at minimum:

- the authoritative Approval identity and lifecycle state;
- authenticated approver and separation-of-duties requirements;
- exact binding to the current Task, Step, resource, action, tool/version, parameters and execution scope;
- a current positive Policy Decision and active capability/resource authorization;
- expiry, revocation and one-time-consumption/race semantics;
- revalidation immediately before dispatch, with denial on missing, stale, ambiguous or unavailable evidence.

The adapter may pass a positive precondition to a pure-domain function only after these checks. Persisted Task/Step status, event payloads, model output, worker claims or a client-supplied boolean must not be accepted as a substitute.

### 19.3 Contract gaps and owner decisions

| Gap | Required disposition |
|---|---|
| Boolean precondition vs authoritative approval | Confirm the trusted adapter contract and evidence reference; document that the boolean itself is not auditable proof. |
| Task `awaiting_approval → queued` event mismatch | Decide whether this transition is intentionally disallowed, must be represented by an explicit approval-resolution event followed by another state transition, or requires an approved `task.queued` builder path. Do not silently widen the builder guard. |
| Step `awaiting_approval → queued` event gap | Define the canonical Step approval-resolution/queue event fact and payload, or explicitly define an alternative canonical representation. |
| Approval consumption and race handling | Resolve the one-time claim, revocation/expiry race and exact-action binding decisions in §13 before executable approval events or dispatch authorization. |
| Step and Task approval relationship | Specify whether Task approval and Step approval are separate approvals, one aggregate decision with scoped bindings, or an explicit dependency; never infer one from the other. |

### 19.4 Required verification cases

- `approvalVerified: true` without a trusted adapter verification is rejected at the execution boundary.
- Missing, stale, expired, revoked, mismatched or already-consumed Approval fails closed.
- A valid Approval for another Task, Step, resource, tool/version or parameter digest cannot release this gate.
- Concurrent approval consumption permits at most one authorized execution claim.
- Revocation/expiry racing with dispatch has a deterministic linearization point.
- The Task state machine and canonical TaskEvent builder agree on every permitted approval-release transition.
- Every persisted Step approval/queue transition has exactly one accepted canonical event representation and participates in the Task sequence atomically.
- No model, worker, Local Agent or caller can self-assert approval authority.

### 19.5 Acceptance boundary

This section records verified source gaps and review recommendations only. It does not approve a new event name or payload, change the Task/Step state machines, change builder guards, create Approval types/builders, introduce persistence or authorization adapters, or authorize SQL/DDL, migrations, RLS, outbox, workers, queues, API routes, integrations, live database access, Yandex resources, deployment or production activation. Sections 12–19 remain subject to their stated acceptance boundaries; the WP-17.2A.8 and WP-17.2B gates remain unchanged.

 
## 20. Consolidated owner decision register — cross-section closure plan

**Status:** consolidated review register; no owner decision is presumed accepted.  
**Baseline:** §§12–19 of this document, the accepted WP-17.2 design and the current pure-domain source observations.  
**Purpose:** turn the distributed open questions into a traceable sequence of decisions, prerequisites and acceptance evidence. This register is a coordination aid; it does not change any canonical contract or implementation gate.

### 20.1 Decision package A — authoritative Approval and execution authorization

**Owning boundary:** Policy & Security, with Task Runtime and Orchestrator integration owners.

Decisions required:

1. Identify the authoritative Approval aggregate and its stable identity, lifecycle, revision and ownership boundary. Confirm whether an implementation already exists outside the inspected package surface before proposing a new implementation.
2. Define the canonical Action Intent representation and deterministic serialization rules, including normalization, versioning, domain separation and test vectors for its digest.
3. Define exact Approval binding to Task, Step, resource, action, tool and version, parameters, execution scope and policy version. Specify which fields are immutable and which changes invalidate the decision.
4. Define decision lifecycle and terminality, including approved, denied, expired, revoked and superseded outcomes; specify whether revocation is a new record, a state transition or a separate authoritative fact.
5. Define approver authentication, authority, separation of duties, actor assurance and any prohibition on self-approval.
6. Define one-time consumption and its linearization point, including concurrent claims and expiry/revocation races.
7. Define the trusted adapter evidence contract and the exact pre-dispatch revalidation obligations. The pure-domain approvalVerified boolean must remain a narrow precondition, never the evidence or authorization record.
8. Define the boundary between approval, policy permission, execution capability and the actual execution claim. A positive Approval must not override a denied/currently stale Policy Decision.

**Closure evidence:** an owner-approved, versioned Approval/Action Intent/Policy integration contract; deterministic digest test vectors; lifecycle and race-condition test matrix; explicit adapter trust boundary. Until then, Approval payloads/builders and executable authorization remain blocked.

### 20.2 Decision package B — canonical event vocabulary and fact semantics

**Owning boundary:** canonical domain/event contract owner, with Task Runtime and Policy & Security owners.

Decisions required:

1. Specify typed payloads and trusted evidence for the already-approved task.approval.required and task.approval.decided names, without inventing an Approval model in Task Runtime.
2. Accept, revise or reject each candidate Attempt event name in §14, including the single lease spelling, and define which facts are observable and authoritative.
3. Decide whether Plan activation is a canonical TaskEvent. If yes, approve its exact name, schema version, minimal payload and distinction between initial activation and replan. Do not overload task.plan.created.
4. Define Step waiting and re-queued facts required by §18, including exact event names or an explicitly approved alternative representation.
5. Define the Task/Step approval-release event path identified in §19. State-machine transitions and canonical event builders must agree; do not widen a builder guard without a corresponding approved fact contract.
6. Define the relationship between Task-level approval and Step-level approval, including whether they are separate decisions or one decision with explicitly scoped bindings.
7. Preserve one TaskEvent envelope, one contiguous per-Task sequence, scope derived from validated aggregates and strict bounded immutable payloads.

**Closure evidence:** an accepted vocabulary table with schema versions, actor/fact semantics, payload schemas, trusted evidence requirements and positive/negative test vectors. Candidate names in §§14–15 remain proposals until this evidence is approved.

### 20.3 Decision package C — Attempt, lease, fencing and external-effect identity

**Owning boundary:** Task Runtime / execution-coordination owner, with Local Agent, Computer Use and service-adapter owners.

Decisions required:

1. Confirm the ownership boundary of the authoritative lease service and whether it is part of Task Runtime or a separately governed adapter.
2. Approve the lease identity, fencing-generation scope and monotonicity rules proposed in §17, including replan behavior and stale-owner rejection.
3. Define maximum lease duration, renewal cadence, clock-skew tolerance, expiry semantics and recovery grace period.
4. Define how an expired or lost Attempt is classified (abandoned, timed_out or another already-approved outcome) based on observed evidence, not assumption.
5. Define the stable external command/effect idempotency identity, retention window and relationship to Task/Plan/Step/Attempt identities.
6. For each external adapter class, specify downstream fencing, durable idempotency, authoritative receipt lookup or mandatory reconciliation/manual-intervention behavior.
7. Define how policy/approval freshness, device revocation and cancellation are serialized against claim and dispatch.

**Closure evidence:** owner-approved lease/fencing/command identity contract; adapter capability matrix; concurrency, stale-owner, crash-recovery and unknown-outcome test plan. A lease generation must never be described as proof that an external system enforced fencing.

### 20.4 Decision package D — deterministic Task/Step/Attempt event and transaction ordering

**Owning boundary:** Task Runtime and Orchestrator, with persistence/transaction owner when that scope is separately authorized.

Decisions required:

1. Define retryable Attempt failure separately from terminal Step failure and specify the approved Step waiting/requeue path.
2. Define whether Task start, Attempt claim/start and Step start are distinct facts or one atomic operation; bind every fact to the exact Task, active Plan, Step and Attempt.
3. Specify deterministic event ordering and cursor progression for operations that append multiple TaskEvents in one transaction.
4. Define which facts commit together across retry decision, Step re-eligibility, Task queueing, next Attempt creation, lease claim, Attempt outcome and Step outcome.
5. Define idempotency keys and crash recovery at every boundary so concurrent retry/recovery cannot duplicate Attempt ordinals or leave inconsistent lifecycle state.
6. Require independent verification before Task success; Attempt success and Step completion alone are not proof that Task postconditions hold.

**Closure evidence:** accepted operation/transaction matrix, event ordering examples, idempotency and recovery contract, plus tests for concurrency, rollback, duplicate delivery, crash points and sequence continuity.

### 20.5 Decision package E — prerequisite and authorization gates

The following gates are independent and must not be conflated:

| Gate | Required evidence | Current disposition |
|---|---|---|
| WP-17.2A.8 deployed-catalog reconciliation | Sanitized read-only catalog export supplied by an authorized operator using the approved procedure | **Blocked** |
| Approval/event contract acceptance | Explicit owner decisions closing packages A and B | **Open** |
| Attempt/lease/retry contract acceptance | Explicit owner decisions closing packages C and D | **Open** |
| WP-17.2B physical persistence | WP-17.2A.8 and all required design prerequisites closed, followed by separate implementation authorization | **Not authorized** |
| WP-17.2C/D runtime and adapters | Accepted persistence/runtime contracts and separate scope authorization | **Not authorized** |

CI success verifies the checked-in code and configured checks for the tested commit. It does not close any owner decision, prove deployed-catalog parity, establish live authorization behavior or waive a prerequisite gate.

### 20.6 Recommended decision sequence

1. Close package A first, because event payloads and trusted Approval evidence cannot be safely designed without the authoritative Approval and Policy boundary.
2. Close package B using the now-defined domain identities and evidence references.
3. Close package C, including the execution adapter capability matrix and external-effect identity.
4. Close package D using the accepted event facts and lease semantics.
5. Independently obtain and reconcile the WP-17.2A.8 operator-supplied deployed-catalog export.
6. Reassess WP-17.2B readiness only after all applicable prerequisites are satisfied and a separate implementation authorization is granted.

This sequence is a dependency recommendation, not an approval to implement any package.

### 20.7 Non-negotiable boundaries

Until the relevant owner decisions and gates are closed, do not add Approval or Attempt aggregates to Task Runtime, invent canonical event names, change state machines or event builders, add persistence fields, or introduce a parallel Policy & Security domain. This register does not authorize SQL/DDL, migrations, RLS, outbox, repositories, workers, queues, APIs, live database access, provider connections, Yandex resources, deployment or production activation. ecosystem-v1 remains untouched; Financial Core remains the sole source of truth for money movement.


## 21. Policy & Security owner-surface inventory — focused source audit

**Status:** checked-in source/package inventory; architecture finding only.  
**Baseline:** branch HEAD `cebfcb304956e5f0377ea8b99738450ec30eb3c2`; repository tree and the exact source files listed below.  
**Purpose:** establish whether the authoritative Approval and Policy Decision owner required by §20.1 already has an identifiable implementation boundary, without creating a parallel domain or connecting to external infrastructure.

### 21.1 Package inventory result

The checked-in `packages/` tree at this baseline contains the following relevant package families:

- `@starttechpro/ecosystem-runtime`: pure Task, Plan, Step, Attempt and TaskEvent domain primitives. No Approval aggregate, Policy Decision aggregate, Permission Grant resolver or trusted authorization adapter is present in this package.
- `@starttechpro/orchestrator`: legacy orchestration, provisioning, billing and Principal lifecycle modules. The package does not expose an authoritative Action Approval lifecycle or a general CONNECTOR action-policy service.
- `@starttechpro/financial-engine`: `src/policy.ts` resolves immutable, effective-dated **financial pricing policies** for financial calculations. It is not a user/action authorization policy engine and must not be repurposed as one.
- `@starttechpro/financial-ledger`: `src/policy-row.ts` validates financial source/policy evidence rows. It is part of financial evidence handling, not CONNECTOR Permission Grants or Action Approval.
- No dedicated Policy & Security package or checked-in Approval/authorization implementation file was identified in the package inventory.

This is a repository-tree/source-surface finding. It does not prove that no related behavior exists in every application route, migration, deployed service or external system. It does establish that the inspected package boundary does not currently provide a canonical Approval implementation for Task Runtime to consume.

### 21.2 Existing mechanisms and their actual scope

| Existing source | Verified responsibility | Why it is not the authoritative CONNECTOR Approval owner |
|---|---|---|
| `packages/orchestrator/src/principal-lifecycle.ts` | Checks Principal lifecycle state and resolves a Project owner before allowing selected legacy operations | Does not resolve Account/Workspace membership, capabilities, resource grants, action policy or Approval lifecycle |
| `packages/orchestrator/src/orchestrator.ts` | In-memory legacy agent chain; pauses after selected roles and resumes when `resumeAfterReview()` is called | No authenticated approver, Approval identity, action digest, policy decision, expiry/revocation, one-time consumption or immutable approval audit |
| `apps/internal/src/lib/admin-auth.ts` | Authenticates a user and checks an `ADMIN_EMAILS` allowlist | Legacy administrative admission guard, not action-level authorization or an approval workflow |
| `apps/internal/src/middleware.ts` | Protects the internal UI using authenticated user and admin-email allowlist | Route/UI access gate; it does not authorize a specific Task action or external effect |
| `packages/financial-engine/src/policy.ts` | Selects exactly one approved effective financial pricing policy and validates its digest/version | Financial calculation policy only; unrelated to Principal capabilities and action approvals |
| `packages/financial-ledger/src/policy-row.ts` | Validates financial policy/source evidence rows | Financial ledger evidence only; not a generic policy decision or Approval aggregate |

The legacy orchestrator's human-review pause must therefore remain a workflow checkpoint, not be adapted into `task.approval.decided`. Likewise, an authenticated admin or an active Principal is not, by itself, proof that the actor may approve or execute a particular CONNECTOR action.

### 21.3 Ownership conclusion

**Focused audit conclusion:** the accepted architecture assigns Approval and PolicyDecision to the Policy & Security bounded context, but the inspected checked-in package surface does not yet contain that authoritative implementation. The existing mechanisms are narrower legacy controls or financial-domain policies.

Consequences:

1. Do not add an Approval aggregate, approval repository or policy resolver inside `packages/ecosystem-runtime`; that would make Task Runtime the owner of a domain assigned elsewhere.
2. Do not reuse the financial pricing policy engine or financial-ledger policy evidence for CONNECTOR action authorization.
3. Do not treat the legacy human-review pause, admin email allowlist or Principal-active check as approval evidence.
4. Do not infer that a new `packages/policy-security` package is already approved. Its ownership, scope, dependencies and integration contract require explicit architecture authorization.
5. Before defining Approval event payloads/builders, the owner decision must identify the intended Policy & Security implementation boundary (existing application service, a separately owned package, or another explicitly governed boundary), its authoritative records and its trusted adapter interface.
6. Until that owner decision exists, §20.1 package A remains open and Approval event payloads/builders remain blocked.

### 21.4 Required owner response and acceptance evidence

The Policy & Security owner must explicitly decide:

- which bounded context/service owns Approval, PermissionGrant and PolicyDecision records;
- where that owner is or will be implemented, and which existing code is only a legacy adapter;
- the authoritative identifiers, lifecycle/revision semantics and source-of-truth guarantees;
- how authenticated actor assurance, approval authority and separation of duties are established;
- how exact Action Intent binding, canonical digest, expiry, revocation and one-time consumption are verified;
- how Task Runtime receives a minimal trusted evidence reference without owning or duplicating the Approval aggregate;
- which application and concurrency tests prove denial on missing, stale, mismatched, expired, revoked or already-consumed evidence.

**Acceptance evidence:** an owner-approved boundary/contract decision and testable integration specification. A document-only architecture proposal is not evidence that application enforcement exists.

### 21.5 Scope and safety boundary

This was a static read-only repository audit. No database was queried, no Supabase client was invoked, no credentials were requested, and no provider or external service was connected. No source code, schema, migration, API, worker or runtime behavior was changed by this audit section.

This section does not authorize a new package, Approval or PolicyDecision implementation, SQL/DDL, migrations, RLS, persistence, API routes, queues, workers, external integrations, Yandex resources, deployment or production activation. WP-17.2A.8 and the separate WP-17.2B authorization gate remain unchanged. `ecosystem-v1` remains untouched; Financial Core remains unchanged.


## 22. Application authorization surface — cross-application source audit

**Status:** static read-only inspection of the checked-in application/API boundary; architecture finding only.  
**Baseline:** branch HEAD `1719b7695e14a41b7988ccb9aa041ccce31120f6`; file blob SHA `2d876a2dbe3aa0036b248f4bb3a9682d5b4d7661`; repository tree was complete (296 blob entries, not truncated).  
**Purpose:** extend §21 beyond `packages/` and determine whether existing Portal/Internal application guards provide the authoritative CONNECTOR action authorization required by §20.1.

### 22.1 Inspected source surfaces

The focused inspection covered:

- Portal middleware and the server-side Supabase client factory;
- project read/list/create API routes;
- legacy orchestrator provisioning API route;
- Principal account-closure API route;
- Internal middleware, `requireAdmin()`, service-role client factory and AdminTask API route;
- the existing `docs/CONNECTOR_DOMAIN_API_SECURITY_AUDIT.md` inventory, used as a cross-check rather than as a substitute for source inspection.

Relevant current source blob SHAs:

| Source | Blob SHA |
|---|---|
| `apps/portal/src/middleware.ts` | `ba856c442c2ca29fe3fb5e161d180d01c6f9ad0f` |
| `apps/portal/src/app/api/projects/[id]/route.ts` | `9ce04629b63db162c06eb08814544a2824b14982` |
| `apps/portal/src/app/api/projects/create/route.ts` | `94026b2c9470bfcc4098c0f7f5f9fdf514e9fbaa` |
| `apps/portal/src/app/api/projects/list/route.ts` | `c5f77fae118071bb94e384f136801e6c540ce27d` |
| `apps/portal/src/app/api/orchestrator/provision/route.ts` | `db71406ed693b23b9638f45244098d7c097cb100` |
| `apps/portal/src/app/api/account/closure/route.ts` | `ddfe70aa140c98084be3aca9bd55c4fb4d517382` |
| `apps/internal/src/lib/admin-auth.ts` | `27af0fb039ff83e9d859dca44aca0c426a94ebae` |
| `apps/internal/src/middleware.ts` | `c235614b5f6b6ba1cafdc65c16666bc25348f98a` |
| `apps/internal/src/app/api/admin/tasks/route.ts` | `eff017ece73ed4e4f18b44fed75a72ced7f8e1fa` |

### 22.2 Verified application authorization behavior

| Surface | Observed behavior | Architectural classification |
|---|---|---|
| Portal middleware | Resolves the authenticated user for page navigation; explicitly passes `/api/*` through so API handlers must enforce their own authentication/authorization | Session and UI-navigation guard, not a universal API policy engine |
| Project detail API | Authenticates the Principal and filters the Project by both requested ID and `user_id = user.id` | Existing Principal-owned Project authorization |
| Project list API | Authenticates the Principal and filters the collection by `user_id = user.id`; paginates results | Existing Principal-owned Project authorization |
| Project creation API | Authenticates the Principal but returns `503 PROVISIONING_UNAVAILABLE`; does not create a Project row or start provisioning | Explicit fail-closed legacy product boundary |
| Orchestrator provisioning API | Authenticates the Principal but returns `503 PROVISIONING_UNAVAILABLE`; documents that no project or financial data is mutated | Explicit fail-closed provisioning boundary |
| Account closure API | Authenticates the Principal and invokes dedicated lifecycle RPCs for request/withdrawal; validates confirmation/idempotency or request identity | Principal lifecycle workflow; not AccountMembership or generic action authorization |
| Internal `requireAdmin()` | Authenticates the user and checks the configured `ADMIN_EMAILS` allowlist | Legacy administrative admission guard |
| Internal middleware | Protects non-API UI routes using authentication and the same email allowlist; API handlers must call their own guard | UI admission guard, not action-level authorization |
| Internal AdminTask API | Calls `requireAdmin()` before using a service-role client; exposes legacy `tasks` records | Internal AdminTask administration; not CONNECTOR ExecutionTask Runtime |

### 22.3 Service-role and trust-boundary observations

The inspected server-side client factories expose a service-role client factory to server code. In the inspected AdminTask route, `requireAdmin()` runs before the service-role client is created and used. This is a narrow legacy administrative pattern, not evidence of a reusable CONNECTOR authorization boundary.

The following distinctions are mandatory:

1. Authentication proves which Principal is making a request; it does not establish every capability for every resource.
2. Project ownership through `user_id` is a legacy resource rule; it is not an Account/Workspace membership decision and must not be silently reinterpreted as one.
3. An `ADMIN_EMAILS` allowlist is not an Approval record, Policy Decision, Permission Grant or action-specific execution authorization.
4. A service-role client bypasses ordinary row-level access controls at the database client boundary; it must remain behind narrow trusted server operations and must never become an agent/user capability.
5. A middleware pass-through for API routes means each route must own and test its own server-side authorization. Middleware presence is not a substitute for route-level checks.
6. Account-closure RPCs are a specialized lifecycle boundary and must not be generalized into a generic authorization service.
7. The current `503` provisioning gates must remain closed until the durable execution, provider adapter, authorization, approval, idempotency, verification and separate activation prerequisites are satisfied.

### 22.4 Cross-application ownership conclusion

The inspected Portal and Internal application surfaces contain authentication, legacy Project ownership checks, administrative allowlisting and specialized lifecycle workflows. They do **not** provide the authoritative general-purpose CONNECTOR Policy & Security owner required to resolve:

- Account and Workspace membership plus role-to-capability resolution;
- resource-specific authorization and classification;
- current Policy Decision evaluation;
- Action Approval lifecycle, exact Action Intent binding and one-time consumption;
- execution-time revalidation and trusted evidence references;
- device/session grants and privileged integration/secret access;
- action-level authorization shared consistently by Portal, Internal, Orchestrator, Task Runtime and local execution adapters.

This conclusion is bounded to the checked-in tree and the exact source surfaces inspected. It is not a claim about every possible external service or deployed environment. No external database or service was queried.

### 22.5 Integration-boundary recommendation for owner decision

The architecture should retain one logical Policy & Security bounded context as the authority for capability resolution, policy decisions, approval and execution authorization. Its physical implementation location remains an explicit owner decision:

- **Option A — existing application service boundary:** extend a clearly identified server-side application service only if its ownership, shared-consumer model, testability and dependency direction can serve Portal, Internal and CONNECTOR without duplicating policy logic.
- **Option B — separately owned shared package/service:** establish a shared Policy & Security implementation boundary only after explicit approval of its ownership, public contracts, persistence authority and dependency rules. A package name or service deployment is not pre-approved by this audit.
- **Option C — another governed boundary:** document the actual existing owner if the repository/application architecture has a canonical location not identified in this focused inspection, then prove its authoritative records and adapter contract.

Whichever option is selected, preserve these dependency rules:

- Task Runtime consumes a minimal trusted authorization/approval evidence interface; it does not own Approval or PolicyDecision records.
- Orchestrator coordinates work but cannot manufacture approval or policy authority.
- Portal and Internal are consumers/adapters, not independent sources of policy truth.
- Local Agent, Computer Use and service adapters revalidate authorization at the actual execution boundary; a UI/API admission check alone is insufficient.
- Identity/Account/Workspace remain shared platform foundations; do not create duplicate identity, tenant, membership or project domains.
- Financial Core/Ledger remains the sole authority for money movement; generic Account/Workspace or CONNECTOR capabilities cannot bypass Finance authorization.
- Existing Principal-owned Project access remains authoritative until a separately approved, additive migration and parity verification.

### 22.6 Owner decisions required before contract or implementation work

The architecture owner must explicitly record:

1. The selected Policy & Security implementation owner and why it is the canonical authority.
2. The authoritative sources and identifiers for PermissionGrant, PolicyDecision and ActionApproval, including lifecycle and revision semantics.
3. The shared application interface and its trust model for authenticated Principal, resource resolution, action intent, policy result and approval evidence.
4. Which checks occur at request admission, planning, approval, execution claim and immediately before external dispatch.
5. How Portal, Internal, Orchestrator, Task Runtime, Local Agent and Computer Use consume the same authority without copying policy logic.
6. How service identities and service-role operations are constrained, audited and prevented from becoming end-user or agent privilege escalation.
7. The migration/compatibility strategy from current `user_id` Project ownership and `ADMIN_EMAILS` admission without prematurely granting Account/Workspace access.
8. The test ownership and cross-application matrix proving deny-by-default, revocation freshness, resource isolation, approval separation, stale evidence rejection and service-boundary enforcement.

**Recommended disposition:** keep §20.1 package A open. First accept the implementation owner and cross-application trust contract; only then refine Action Approval payloads and Task Runtime's minimal evidence interface. Do not add a new package, schema or API merely to make the architecture appear complete.

### 22.7 Scope and safety boundary

This section records a static read-only source audit and a proposed owner-decision boundary. No source runtime code, schema, migration, RLS policy, API behavior, worker, queue or provider adapter was changed. No database was queried, no Supabase client was invoked, no credentials were requested and no external provider was connected.

This section does not authorize SQL/DDL, migrations, RLS, persistence, a new package, API routes, repositories, workers, queues, service connections, Yandex resources, deployment or production activation. WP-17.2A.8 remains blocked pending the authorized sanitized deployed-catalog export. WP-17.2B remains gated and separately unauthorized. `ecosystem-v1` remains untouched; Financial Core remains unchanged.


## 23. Privileged API and Financial boundary — focused cross-domain authorization audit

**Status:** static read-only source cross-audit; architecture constraints only.  
**Baseline:** branch HEAD `5b25089d8d18f3cdbad35f4995ee4d88db3ce603`; proposal document blob SHA `39489db89843fdd5f5e8a523a46cc2b54d05c759`; current route source SHAs are recorded below.  
**Purpose:** verify that the Policy & Security integration proposal preserves existing privileged application boundaries, especially service-role access and Financial Core ownership.

### 23.1 Exact routes inspected

| Route | Source blob SHA | Verified behavior |
|---|---|---|
| `apps/portal/src/app/api/wallet/balance/route.ts` | `5e8b749092fae1b7e72a9f79197dea1c46b79f1f` | Authenticates Principal, then reads the wallet through service-role client filtered by `user_id = user.id`; read failure returns 503 and does not create financial state |
| `apps/portal/src/app/api/wallet/transactions/route.ts` | `911660cc51766022da21aeef51dc7d471cb1ec97` | Authenticates Principal, validates pagination and transaction type, then reads only rows filtered by the authenticated `user.id` |
| `apps/portal/src/app/api/wallet/topup/route.ts` | `aa5fdf090ede19b87443ca2dcc14d8517abb4e3d` | Feature-gated; authenticates Principal, checks lifecycle, bounds amount, requires idempotency key, persists payment intent and verifies/reconciles canonical provider payment |
| `apps/portal/src/app/api/yookassa/refund/route.ts` | `5c0e3ec2513e31c18d5706c20f46241f58e1c5a5` | Authenticates Principal, requires confirmed email and legacy `ADMIN_EMAILS` allowlist, validates Origin/idempotency, checks stored payment and canonical provider state before refund processing |
| `apps/portal/src/app/api/yookassa/webhook/route.ts` | `21e56fbf60af67d6a31fb9506ecd147d18dcb5ba` | Public provider ingress; retrieves canonical payment/refund objects from YooKassa over authenticated HTTPS, reconciles intents and delegates financial state changes to dedicated RPC paths |
| `apps/portal/src/app/api/notifications/welcome/route.ts` | `5b051e07651fa1a12b6e2d33a04e8794f1e77470` | Authenticates Principal, checks lifecycle, claims a unique delivery record before sending email/admin notification; not a general automation permission model |

### 23.2 Security interpretation

1. A service-role client is a privileged server credential boundary, not a user or agent capability. Every use must remain behind authenticated, narrowly scoped server operations and explicit resource predicates or domain-owned RPCs.
2. The wallet read routes demonstrate why "uses service role" alone is not enough to classify a route as unsafe: the inspected handlers authenticate first and constrain the requested wallet/transactions to the authenticated Principal. The service-role bypass still makes the handler itself a critical authorization boundary requiring tests.
3. Top-up is not a generic wallet mutation API. It is feature-gated and uses a payment-intent/idempotency/provider-reconciliation path. CONNECTOR must never be given direct wallet/payment table access or the provider secret.
4. Refund is a high-impact financial operation. Its current email allowlist is a legacy administrative guard, not a canonical CONNECTOR Approval or general Policy Decision. Any future refund workflow must call the Finance-owned application boundary and satisfy Finance's own authorization/approval policy; generic CONNECTOR approval cannot directly mutate ledger state.
5. The webhook is an external event ingress, not proof supplied by the caller. The handler retrieves canonical provider objects and reconciles them with local intent before financial settlement. This pattern and the existing atomic Finance RPC boundary must remain Finance-owned.
6. Notification delivery has its own uniqueness claim and partial-delivery status. It is an application operation with a bounded idempotency pattern, not evidence that a general Automation/Task Runtime already exists.
7. Principal lifecycle checks, Project ownership predicates, admin allowlists, provider verification and Finance RPCs solve different problems. A shared Policy & Security context may provide common decisions, but must not collapse these domain-owned checks into a generic boolean or permit policy code to bypass the domain service.

### 23.3 Required cross-domain contract

The future Policy & Security authority may answer whether an actor is permitted to request an operation and whether a CONNECTOR action is approved for execution. It must not itself become the owner of the underlying business mutation.

- Finance owns payment intent, wallet/ledger mutations, refund eligibility, settlement and financial reconciliation.
- Project domain owns Project lifecycle and resource ownership until an explicitly approved migration changes that boundary.
- Identity owns Principal identity/lifecycle; Account and Workspace membership remain governed by the accepted shared foundation.
- Policy & Security owns common grants, policy decisions, action approvals and execution authorization evidence.
- Task Runtime owns Task/Plan/Step/Attempt lifecycle and consumes trusted authorization evidence; it does not settle money or own approval records.
- Orchestrator coordinates work and invokes narrow domain-owned ports; it cannot use service-role credentials as an execution privilege.
- External provider adapters own provider protocol, canonical fetch/verification and provider-specific idempotency; they do not become a second Finance ledger.

For any consequential Finance action initiated through CONNECTOR, the required flow is therefore: authenticated actor and scoped Task → Policy & Security decision/required Approval → Finance-owned application command with its own authorization and idempotency checks → canonical provider verification/reconciliation where applicable → Finance-owned result/evidence returned to Task Runtime. The exact API and event contract remains subject to owner acceptance.

### 23.4 Decisions and tests still required

Before implementation, owners must specify:

- whether Finance exposes a narrow command port for approved CONNECTOR-initiated operations, and which operations are explicitly excluded;
- how Finance independently authenticates the calling service and verifies its scoped authority without trusting a caller-supplied approval boolean;
- how the Finance domain records Policy/Approval evidence references without transferring ledger ownership;
- how the system handles policy revocation or Task cancellation after a Finance command has been accepted;
- how unknown provider outcomes are reconciled without blind retry or duplicate financial effect;
- how cross-domain tests prove that generic Account/Workspace roles, Task ownership, Agent identity or Local Agent device grants cannot authorize wallet, refund, payout, transfer or investment mutations.

Required negative tests include direct service-role exposure to agents/tools, cross-Principal wallet reads, refund with missing/stale/mismatched approval, Finance mutation without Finance authorization, replayed provider notifications, duplicate idempotency keys with different payloads and unknown provider outcomes.

### 23.5 Scope and safety boundary

This section is a source-level audit only. No database was queried, no Supabase client was invoked, no credentials were requested, and no provider was contacted. No runtime code, SQL, schema, migration, RLS, API behavior or Financial Core implementation was changed.

This section does not authorize new Finance endpoints, a Policy & Security package, approval records, persistence, SQL/DDL, migrations, RLS, workers, queues, integrations, provider connections, Yandex resources, deployment or production activation. The deployed-catalog gate WP-17.2A.8 remains blocked; WP-17.2B remains separately gated and unauthorized. `ecosystem-v1` remains untouched.
