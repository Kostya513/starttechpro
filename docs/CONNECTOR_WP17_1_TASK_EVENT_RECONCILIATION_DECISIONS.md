# WP-17.1 Task Event Reconciliation Decisions

Status: implementation contract decision record  
Scope: pure domain package `@starttechpro/ecosystem-runtime`  
Branch: `connector/architecture-foundation`

## 1. Purpose

The package currently contains two event models:

- the established `TaskEvent` / `TaskEventIntent` in `src/task-event.ts`;
- the canonical envelope in `src/canonical-task-event.ts`.

They must converge on one Task Runtime event envelope. This record defines the compatibility boundary and semantic rules before replacing the legacy model. Exporting the canonical type alone does not constitute reconciliation.

## 2. Canonical envelope is authoritative

The canonical Task event is the Task Runtime specialization of the shared StartTechPro event contract. Its domain fields are:

- `eventId`, `eventType`, `schemaVersion`;
- `taskId`, `accountId`, optional nullable `workspaceId`;
- optional `stepId`, optional `attemptId`;
- `sequence`, `occurredAt`;
- flattened `actorType` and `actorId`;
- `correlationId`, optional `causationId`;
- `dataClassification`, `payload`.

The API transport representation nests actor fields as `actor: { type, id }`. This transport mapping does not create a second domain envelope.

The canonical actor vocabulary is exactly `principal`, `worker`, `device`, and `system`. The canonical classification vocabulary is `public`, `internal`, and `sensitive`.

Account scope must be derived from a validated Task aggregate. Workspace scope must likewise be derived from that aggregate; it may be absent or null according to the shared contract. Callers must not supply event scope independently of the aggregate.

## 3. Canonical event vocabulary

The approved Task event names are:

`task.requested`, `task.planning.started`, `task.plan.created`,
`task.approval.required`, `task.approval.decided`,
`task.queued`, `task.started`, `task.waiting`, `task.retrying`,
`task.cancelling`, `task.step.started`, `task.step.completed`,
`task.step.failed`, `task.replanned`,
`task.verification.started`, `task.verification.passed`,
`task.verification.failed`, `task.cancel.requested`,
`task.succeeded`, `task.partially_succeeded`, `task.cancelled`,
`task.failed`, and `task.expired`.

Legacy names `task.created`, `task.status_changed`, and
`task.plan_activated` are not canonical aliases and must not be emitted
or accepted as canonical event types.

## 4. Semantic rules

1. Task aggregate creation emits `task.requested`; it is not renamed to
   `task.created`.
2. State transitions emit semantic facts, not a generic
   `task.status_changed` envelope.
3. A state transition alone must not fabricate an approval decision,
   verification result, cancellation request, side-effect receipt, or
   completed Step fact. Those facts require their own validated evidence.
4. `task.plan.created` represents creation of an immutable plan version.
   Plan activation is a distinct domain action. No activation event name is
   approved in the canonical Task vocabulary; do not alias activation to
   `task.plan.created` or invent a new event name.
5. Step and Attempt lifecycle facts use the same TaskEvent envelope. They
   may carry `stepId` and/or `attemptId`; separate top-level
   StepEvent/AttemptEvent envelopes and independent sequences are not
   introduced.
6. Event sequence remains contiguous per Task.
7. Payloads remain bounded, immutable, strictly validated, and
   schema-versioned. Event-specific payload contracts must be typed and
   validated independently from the envelope.
8. Event scope and aggregate revision/state claims must be derived from
   validated domain aggregates, not trusted from caller-provided payloads.

## 5. Actor mapping boundary

The pure domain accepts only canonical actor types and an explicit actor ID.
Legacy `service` and `actorReference` are not carried forward.

Any mapping from legacy or infrastructure-specific identities to
`worker` or `system` belongs at a trusted adapter boundary, where the
identity and authority of the actual caller can be established. The pure
domain must not guess this mapping.

## 6. Approval and verification boundary

A boolean such as `approvalVerified: true` is not proof that a real
Action Approval exists, is valid, or remains applicable. A trusted
application adapter must resolve the authoritative approval and current
policy before issuing a domain command.

Likewise, a Task may enter `succeeded` only after mandatory postconditions
have been independently verified. A worker assertion alone is insufficient.
Cancellation reconciliation and unknown external side-effect outcomes must
remain explicit and must not be blindly retried.

## 7. Migration approach

Reconciliation is staged to preserve a reviewable, testable history:

1. Add canonical event-specific payload types/builders only where the
   corresponding evidence and semantics are defined.
2. Migrate Task creation and state-transition builders to canonical names
   and canonical actor/scope fields.
3. Model plan creation separately from plan activation; do not fabricate
   an activation event.
4. Add typed Step/Attempt fact contracts using the same envelope and
   Task sequence. Do not invent Attempt event names absent an approved
   vocabulary decision.
5. Replace legacy validation and remove legacy envelope fields and names.
6. Update regression tests and package exports; verify all internal usages.
7. Retain strict structural validation, immutable payloads, aggregate
   consistency, and contiguous per-Task sequence throughout.

Each implementation change is limited to one file per commit and is
followed by the complete required CI before the next change.

## 8. Explicit non-goals and gates

This decision record does not authorize persistence, SQL/DDL, migrations,
outbox implementation, workers, queues, API routes, provider connections,
production activation, or live database access.

WP-17.2B remains blocked until the WP-17.2A.8 deployed-catalog gate is
satisfied by an authorized, sanitized, read-only export and separate
implementation authorization.

No Supabase or live database connection is permitted. Yandex services are
not to be connected at this stage. The `ecosystem-v1` branch remains
untouched.
