import { DomainError } from "./errors.js";
import { freezeJsonValue, validateJsonValue, type JsonValue } from "./json-value.js";
import { validateTaskAggregate, type Task } from "./task.js";
import { activateTaskPlan, transitionTask, type TaskTransition } from "./task-state-machine.js";
import { transitionStep } from "./step-state-machine.js";
import { validateAttemptConsistency, type Attempt } from "./attempt.js";
import { evaluateTaskOutcome, type OutcomeEvidence } from "./outcome.js";
import { validateExecutionPlan, type ExecutionPlan } from "./execution-plan.js";
import {
  identifier, positiveInteger, timestamp,
  type AccountId, type AttemptId, type CausationId, type CorrelationId,
  type PlanId, type PlanVersion, type ProjectId, type Sequence, type StepId, type TaskEventId, type TaskId, type Timestamp, type WorkspaceId
} from "./primitives.js";

/** Task Runtime specialization of the shared StartTechPro event envelope. */
export const CANONICAL_TASK_EVENT_TYPES = Object.freeze([
  "task.requested", "task.planning.started", "task.plan.created",
  "task.approval.required", "task.approval.decided", "task.queued",
  "task.started", "task.waiting", "task.retrying", "task.cancelling",
  "task.step.started", "task.step.completed", "task.step.failed",
  "task.replanned", "task.verification.started", "task.verification.passed",
  "task.verification.failed", "task.cancel.requested", "task.succeeded",
  "task.partially_succeeded", "task.cancelled", "task.failed", "task.expired"
] as const);

export type CanonicalTaskEventType = typeof CANONICAL_TASK_EVENT_TYPES[number];
export type CanonicalEventActorType = "principal" | "worker" | "device" | "system";
export type EventDataClassification = "public" | "internal" | "sensitive";

/** Domain representation is flattened; API transport nests these fields under actor. */
export interface CanonicalTaskEvent {
  readonly eventId: TaskEventId;
  readonly eventType: CanonicalTaskEventType;
  readonly schemaVersion: number;
  readonly taskId: TaskId;
  readonly accountId: AccountId;
  readonly workspaceId?: WorkspaceId | null;
  readonly stepId?: StepId;
  readonly attemptId?: AttemptId;
  readonly sequence: Sequence;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly dataClassification: EventDataClassification;
  readonly payload: JsonValue;
}

function isDeepFrozenExecutionPlanSnapshot(plan: ExecutionPlan): boolean {
  return Object.isFrozen(plan) &&
    Object.isFrozen(plan.steps) &&
    Object.isFrozen(plan.topologicalOrder) &&
    plan.steps.every(step =>
      Object.isFrozen(step) &&
      Object.isFrozen(step.dependsOn) &&
      Object.isFrozen(step.postconditions)
    );
}

const EVENT_TYPES = new Set<string>(CANONICAL_TASK_EVENT_TYPES);
const EVENT_FIELDS = new Set([
  "eventId", "eventType", "schemaVersion", "taskId", "accountId", "workspaceId",
  "stepId", "attemptId", "sequence", "occurredAt", "actorType", "actorId",
  "correlationId", "causationId", "dataClassification", "payload"
]);

function assertPlainRecord(value: unknown, fields: ReadonlySet<string>, required: readonly string[], message: string): void {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new DomainError("INVALID_VALUE", message);
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) throw new DomainError("INVALID_VALUE", message);
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string" || !fields.has(key)) throw new DomainError("INVALID_VALUE", message);
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) throw new DomainError("INVALID_VALUE", message);
  }
  for (const key of required) if (!Object.prototype.hasOwnProperty.call(value, key)) throw new DomainError("INVALID_VALUE", message);
}

/**
 * Validates the canonical envelope and contiguous per-Task sequence.
 * Event-specific payload schemas are layered on this envelope separately.
 */
export function validateCanonicalTaskEvent(event: CanonicalTaskEvent, previousSequence: number): CanonicalTaskEvent {
  assertPlainRecord(event, EVENT_FIELDS, [
    "eventId", "eventType", "schemaVersion", "taskId", "accountId", "sequence",
    "occurredAt", "actorType", "actorId", "correlationId", "dataClassification", "payload"
  ], "Invalid canonical Task event envelope");

  if (!Number.isSafeInteger(previousSequence) || previousSequence < 0) {
    throw new DomainError("INVALID_EVENT_SEQUENCE", "Previous Task event sequence must be a non-negative integer");
  }
  if (!EVENT_TYPES.has(String(event.eventType))) throw new DomainError("INVALID_VALUE", "Unsupported canonical Task event type");
  if (!Number.isSafeInteger(event.schemaVersion) || event.schemaVersion < 1) {
    throw new DomainError("INVALID_VALUE", "Invalid canonical event schema version");
  }
  if (!Number.isSafeInteger(event.sequence) || event.sequence !== previousSequence + 1) {
    throw new DomainError("INVALID_EVENT_SEQUENCE", "Task event sequence must be contiguous and positive");
  }
  if (!["principal", "worker", "device", "system"].includes(String(event.actorType))) {
    throw new DomainError("INVALID_VALUE", "Unsupported canonical event actor type");
  }
  if (!["public", "internal", "sensitive"].includes(String(event.dataClassification))) {
    throw new DomainError("INVALID_VALUE", "Invalid canonical event data classification");
  }

  identifier(event.eventId, "TaskEventId");
  identifier(event.taskId, "TaskId");
  identifier(event.accountId, "AccountId");
  identifier(event.actorId, "EventActorId");
  identifier(event.correlationId, "CorrelationId");
  if (event.causationId !== undefined) identifier(event.causationId, "CausationId");
  if (event.workspaceId !== undefined && event.workspaceId !== null) identifier(event.workspaceId, "WorkspaceId");
  if (event.stepId !== undefined) identifier(event.stepId, "StepId");
  if (event.attemptId !== undefined) identifier(event.attemptId, "AttemptId");
  timestamp(event.occurredAt);
  validateJsonValue(event.payload);

  return Object.freeze({
    ...event,
    payload: freezeJsonValue(event.payload),
    sequence: positiveInteger(event.sequence, "EventSequence") as Sequence
  });
}


/** Version 1 payload for task.requested. Ownership scope is carried by the event envelope. */
export interface TaskRequestedEventPayload {
  readonly projectId: ProjectId | null;
  readonly requestDigest: string;
  readonly requestReference: string | null;
}

const TASK_REQUESTED_PAYLOAD_FIELDS = new Set(["projectId", "requestDigest", "requestReference"]);

/** Validates the bounded, versioned request facts without duplicating Account/Workspace scope. */
export function validateTaskRequestedEventPayload(payload: TaskRequestedEventPayload): TaskRequestedEventPayload {
  assertPlainRecord(
    payload,
    TASK_REQUESTED_PAYLOAD_FIELDS,
    ["projectId", "requestDigest", "requestReference"],
    "Invalid task.requested payload"
  );
  if (payload.projectId !== null) identifier(payload.projectId, "ProjectId");
  if (typeof payload.requestDigest !== "string" || !/^[a-f0-9]{32,128}$/i.test(payload.requestDigest)) {
    throw new DomainError("INVALID_VALUE", "Invalid task.requested request digest");
  }
  if (payload.requestReference !== null && (
    typeof payload.requestReference !== "string" ||
    !payload.requestReference.trim() ||
    payload.requestReference.length > 256 ||
    /[\u0000-\u001f]/.test(payload.requestReference)
  )) {
    throw new DomainError("INVALID_VALUE", "Invalid task.requested request reference");
  }
  return Object.freeze({ ...payload });
}


/** Trusted caller facts needed to construct the initial canonical Task event. */
export interface TaskRequestedEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
}

const TASK_REQUESTED_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId"
]);

/**
 * Builds the canonical task.requested fact from the validated initial Task aggregate.
 * Ownership scope is never accepted separately from the aggregate.
 */
export function createTaskRequestedEvent(
  task: Task,
  context: TaskRequestedEventContext
): CanonicalTaskEvent {
  validateTaskAggregate(task);
  assertPlainRecord(
    context,
    TASK_REQUESTED_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId"],
    "Invalid task.requested event context"
  );

  if (task.status !== "requested" || task.revision !== 0 || task.lastEventSequence !== 0) {
    throw new DomainError("INVALID_VALUE", "task.requested requires the initial Task aggregate state");
  }
  if (context.occurredAt !== task.createdAt) {
    throw new DomainError("INVALID_TIMESTAMP", "task.requested must use the Task creation timestamp");
  }
  if (context.actorType === "principal" && context.actorId !== task.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  const payload = validateTaskRequestedEventPayload({
    projectId: task.projectId ?? null,
    requestDigest: task.requestDigest,
    requestReference: task.requestReference ?? null
  });

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.requested",
    schemaVersion: 1,
    taskId: task.id,
    accountId: task.accountId,
    workspaceId: task.workspaceId ?? null,
    sequence: positiveInteger(1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, 0);
}


/** Version 1 payload for task.planning.started. */
export interface TaskPlanningStartedEventPayload {
  readonly reason: string;
}

const TASK_PLANNING_STARTED_PAYLOAD_FIELDS = new Set(["reason"]);

/** Validates the bounded reason attached to the requested-to-planning transition. */
export function validateTaskPlanningStartedEventPayload(
  payload: TaskPlanningStartedEventPayload
): TaskPlanningStartedEventPayload {
  assertPlainRecord(
    payload,
    TASK_PLANNING_STARTED_PAYLOAD_FIELDS,
    ["reason"],
    "Invalid task.planning.started payload"
  );
  if (
    typeof payload.reason !== "string" ||
    !payload.reason.trim() ||
    payload.reason.length > 512 ||
    /[\u0000-\u001f]/.test(payload.reason)
  ) {
    throw new DomainError("INVALID_VALUE", "Invalid task.planning.started reason");
  }
  return Object.freeze({ reason: payload.reason });
}

/** Trusted event facts plus the previously persisted per-Task event cursor. */
export interface TaskPlanningStartedEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_PLANNING_STARTED_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Builds task.planning.started only for the exact validated requested -> planning
 * aggregate transition. The event cursor must match the Task's persisted cursor;
 * persistence must atomically append this event and advance lastEventSequence.
 */
export function createTaskPlanningStartedEvent(
  before: Task,
  after: Task,
  context: TaskPlanningStartedEventContext,
  reason: string
): CanonicalTaskEvent {
  validateTaskAggregate(before);
  validateTaskAggregate(after);
  assertPlainRecord(
    context,
    TASK_PLANNING_STARTED_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.planning.started event context"
  );

  if (
    before.status !== "requested" ||
    after.status !== "planning" ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== before.lastEventSequence ||
    after.lastEventSequence !== before.lastEventSequence
  ) {
    throw new DomainError("INVALID_VALUE", "task.planning.started requires the requested-to-planning transition and current event cursor");
  }

  const payload = validateTaskPlanningStartedEventPayload({ reason });
  const command: TaskTransition = {
    to: "planning",
    expectedRevision: before.revision,
    at: context.occurredAt,
    reason: payload.reason
  };
  const expected = transitionTask(before, command);
  const actualEntries = Object.entries(after).sort(([a], [b]) => a.localeCompare(b));
  const expectedEntries = Object.entries(expected).sort(([a], [b]) => a.localeCompare(b));
  if (
    actualEntries.length !== expectedEntries.length ||
    actualEntries.some(([key, value], index) =>
      key !== expectedEntries[index][0] || value !== expectedEntries[index][1]
    )
  ) {
    throw new DomainError("INVALID_VALUE", "task.planning.started must describe the exact validated Task transition");
  }

  if (context.previousSequence >= Number.MAX_SAFE_INTEGER) {
    throw new DomainError("INVALID_EVENT_SEQUENCE", "Task event sequence exhausted");
  }

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.planning.started",
    schemaVersion: 1,
    taskId: after.id,
    accountId: after.accountId,
    workspaceId: after.workspaceId ?? null,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}


/** Version 1 payload identifying an immutable, not-yet-activated Plan snapshot. */
export interface TaskPlanCreatedEventPayload {
  readonly planId: PlanId;
  readonly planVersion: PlanVersion;
  readonly planSchemaVersion: number;
  readonly stepCount: number;
  readonly provenanceDigest: string;
}

const TASK_PLAN_CREATED_PAYLOAD_FIELDS = new Set([
  "planId", "planVersion", "planSchemaVersion", "stepCount", "provenanceDigest"
]);

/** Validates the compact reference to the immutable plan snapshot. */
export function validateTaskPlanCreatedEventPayload(
  payload: TaskPlanCreatedEventPayload
): TaskPlanCreatedEventPayload {
  assertPlainRecord(
    payload,
    TASK_PLAN_CREATED_PAYLOAD_FIELDS,
    ["planId", "planVersion", "planSchemaVersion", "stepCount", "provenanceDigest"],
    "Invalid task.plan.created payload"
  );
  identifier(payload.planId, "PlanId");
  if (!Number.isSafeInteger(payload.planVersion) || payload.planVersion < 1 ||
      !Number.isSafeInteger(payload.planSchemaVersion) || payload.planSchemaVersion < 1 ||
      !Number.isSafeInteger(payload.stepCount) || payload.stepCount < 1 ||
      typeof payload.provenanceDigest !== "string" ||
      !/^[a-f0-9]{32,128}$/i.test(payload.provenanceDigest)) {
    throw new DomainError("INVALID_VALUE", "Invalid task.plan.created plan reference");
  }
  return Object.freeze({ ...payload });
}

/** Trusted event facts plus the previously persisted per-Task event cursor. */
export interface TaskPlanCreatedEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_PLAN_CREATED_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Builds task.plan.created from a validated planning Task and its immutable,
 * unactivated Plan snapshot. Activation is a separate lifecycle fact.
 * Persistence must atomically append the event and advance lastEventSequence.
 */
export function createTaskPlanCreatedEvent(
  task: Task,
  plan: ExecutionPlan,
  context: TaskPlanCreatedEventContext
): CanonicalTaskEvent {
  validateTaskAggregate(task);
  validateExecutionPlan(plan);
  assertPlainRecord(
    context,
    TASK_PLAN_CREATED_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.plan.created event context"
  );

  if (
    task.status !== "planning" ||
    task.activePlanId !== undefined ||
    plan.taskId !== task.id ||
    plan.version !== 1 ||
    plan.activatedAt !== undefined ||
    !isDeepFrozenExecutionPlanSnapshot(plan) ||
    plan.createdAt !== context.occurredAt ||
    plan.steps.some(step => step.status !== "pending") ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== task.lastEventSequence ||
    context.previousSequence >= Number.MAX_SAFE_INTEGER
  ) {
    throw new DomainError("INVALID_VALUE", "task.plan.created requires a new unactivated Plan for the current planning Task and event cursor");
  }
  if (context.actorType === "principal" && context.actorId !== task.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  const payload = validateTaskPlanCreatedEventPayload({
    planId: plan.id,
    planVersion: plan.version,
    planSchemaVersion: plan.schemaVersion,
    stepCount: plan.steps.length,
    provenanceDigest: plan.provenanceDigest
  });

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.plan.created",
    schemaVersion: 1,
    taskId: task.id,
    accountId: task.accountId,
    workspaceId: task.workspaceId ?? null,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}



/** Version 1 payload for replacing an already active immutable Plan. */
export interface TaskReplannedEventPayload {
  readonly previousPlanId: PlanId;
  readonly previousPlanVersion: PlanVersion;
  readonly planId: PlanId;
  readonly planVersion: PlanVersion;
  readonly provenanceDigest: string;
  readonly reason: string;
}

const TASK_REPLANNED_PAYLOAD_FIELDS = new Set([
  "previousPlanId", "previousPlanVersion", "planId", "planVersion", "provenanceDigest", "reason"
]);

/** Validates the immutable old/new Plan references and bounded replan reason. */
export function validateTaskReplannedEventPayload(
  payload: TaskReplannedEventPayload
): TaskReplannedEventPayload {
  assertPlainRecord(
    payload,
    TASK_REPLANNED_PAYLOAD_FIELDS,
    ["previousPlanId", "previousPlanVersion", "planId", "planVersion", "provenanceDigest", "reason"],
    "Invalid task.replanned payload"
  );
  identifier(payload.previousPlanId, "PlanId");
  identifier(payload.planId, "PlanId");
  if (
    !Number.isSafeInteger(payload.previousPlanVersion) || payload.previousPlanVersion < 1 ||
    !Number.isSafeInteger(payload.planVersion) || payload.planVersion < 2 ||
    payload.planVersion !== payload.previousPlanVersion + 1 ||
    payload.previousPlanId === payload.planId ||
    typeof payload.provenanceDigest !== "string" ||
    !/^[a-f0-9]{32,128}$/i.test(payload.provenanceDigest) ||
    typeof payload.reason !== "string" ||
    !payload.reason.trim() ||
    payload.reason.length > 512 ||
    Array.from(payload.reason).some(character => character.charCodeAt(0) <= 31)
  ) {
    throw new DomainError("INVALID_VALUE", "Invalid task.replanned Plan binding, digest, or reason");
  }
  return Object.freeze({ ...payload });
}

/** Trusted event facts plus the previously persisted per-Task event cursor. */
export interface TaskReplannedEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_REPLANNED_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Builds task.replanned only after a new immutable Plan version has been
 * activated and bound to the Task. The prior Plan remains an immutable
 * historical snapshot; this event does not invent a separate activation event.
 */
export function createTaskReplannedEvent(
  before: Task,
  after: Task,
  previousPlan: ExecutionPlan,
  nextPlan: ExecutionPlan,
  context: TaskReplannedEventContext,
  reason: string
): CanonicalTaskEvent {
  validateTaskAggregate(before);
  validateTaskAggregate(after);
  validateExecutionPlan(previousPlan);
  validateExecutionPlan(nextPlan);
  assertPlainRecord(
    context,
    TASK_REPLANNED_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.replanned event context"
  );

  if (
    !before.activePlanId ||
    !before.activePlanVersion ||
    before.activePlanId !== previousPlan.id ||
    before.activePlanVersion !== previousPlan.version ||
    previousPlan.taskId !== before.id ||
    previousPlan.activatedAt === undefined ||
    !isDeepFrozenExecutionPlanSnapshot(previousPlan) ||
    nextPlan.taskId !== before.id ||
    !isDeepFrozenExecutionPlanSnapshot(nextPlan) ||
    nextPlan.id === previousPlan.id ||
    nextPlan.version !== previousPlan.version + 1 ||
    nextPlan.activatedAt !== context.occurredAt ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== before.lastEventSequence ||
    after.lastEventSequence !== before.lastEventSequence ||
    context.previousSequence >= Number.MAX_SAFE_INTEGER
  ) {
    throw new DomainError("INVALID_VALUE", "task.replanned requires the current active Plan and its next activated immutable version");
  }

  const payload = validateTaskReplannedEventPayload({
    previousPlanId: previousPlan.id,
    previousPlanVersion: previousPlan.version,
    planId: nextPlan.id,
    planVersion: nextPlan.version,
    provenanceDigest: nextPlan.provenanceDigest,
    reason
  });
  const expected = activateTaskPlan(before, nextPlan, before.revision, context.occurredAt);
  const actualEntries = Object.entries(after).sort(([a], [b]) => a.localeCompare(b));
  const expectedEntries = Object.entries(expected).sort(([a], [b]) => a.localeCompare(b));
  if (
    actualEntries.length !== expectedEntries.length ||
    actualEntries.some(([key, value], index) =>
      key !== expectedEntries[index][0] || value !== expectedEntries[index][1]
    )
  ) {
    throw new DomainError("INVALID_VALUE", "task.replanned must describe the exact validated immutable Plan replacement");
  }
  if (context.actorType === "principal" && context.actorId !== before.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.replanned",
    schemaVersion: 1,
    taskId: after.id,
    accountId: after.accountId,
    workspaceId: after.workspaceId ?? null,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}


/** Version 1 payload for the queued-to-running Task transition. */
export interface TaskStartedEventPayload {
  readonly planId: PlanId;
  readonly planVersion: PlanVersion;
  readonly reason: string;
}

const TASK_STARTED_PAYLOAD_FIELDS = new Set(["planId", "planVersion", "reason"]);

export function validateTaskStartedEventPayload(payload: TaskStartedEventPayload): TaskStartedEventPayload {
  assertPlainRecord(payload, TASK_STARTED_PAYLOAD_FIELDS, ["planId", "planVersion", "reason"], "Invalid task.started payload");
  identifier(payload.planId, "PlanId");
  if (!Number.isSafeInteger(payload.planVersion) || payload.planVersion < 1 ||
      typeof payload.reason !== "string" || !payload.reason.trim() ||
      payload.reason.length > 512 || /[\u0000-\u001f]/.test(payload.reason)) {
    throw new DomainError("INVALID_VALUE", "Invalid task.started plan binding or reason");
  }
  return Object.freeze({ planId: payload.planId, planVersion: payload.planVersion, reason: payload.reason });
}

/** Trusted event facts plus the previously persisted per-Task event cursor. */
export interface TaskStartedEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_STARTED_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Builds task.started only for the exact validated queued -> running transition.
 * The active Plan binding is derived from the Task aggregate, never caller payload.
 * Persistence must atomically append this event and advance lastEventSequence.
 */
export function createTaskStartedEvent(
  before: Task,
  after: Task,
  context: TaskStartedEventContext,
  reason: string
): CanonicalTaskEvent {
  validateTaskAggregate(before);
  validateTaskAggregate(after);
  assertPlainRecord(
    context,
    TASK_STARTED_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.started event context"
  );

  if (
    before.status !== "queued" ||
    after.status !== "running" ||
    !before.activePlanId ||
    !before.activePlanVersion ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== before.lastEventSequence ||
    after.lastEventSequence !== before.lastEventSequence ||
    context.previousSequence >= Number.MAX_SAFE_INTEGER
  ) {
    throw new DomainError("INVALID_VALUE", "task.started requires a queued Task with an active Plan and current event cursor");
  }

  const payload = validateTaskStartedEventPayload({
    planId: before.activePlanId,
    planVersion: before.activePlanVersion,
    reason
  });
  const expected = transitionTask(before, {
    to: "running",
    expectedRevision: before.revision,
    at: context.occurredAt,
    reason: payload.reason
  });
  const actualEntries = Object.entries(after).sort(([a], [b]) => a.localeCompare(b));
  const expectedEntries = Object.entries(expected).sort(([a], [b]) => a.localeCompare(b));
  if (
    actualEntries.length !== expectedEntries.length ||
    actualEntries.some(([key, value], index) =>
      key !== expectedEntries[index][0] || value !== expectedEntries[index][1]
    )
  ) {
    throw new DomainError("INVALID_VALUE", "task.started must describe the exact validated Task transition");
  }
  if (context.actorType === "principal" && context.actorId !== before.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.started",
    schemaVersion: 1,
    taskId: after.id,
    accountId: after.accountId,
    workspaceId: after.workspaceId ?? null,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}


/** Version 1 payload for a Task entering independent verification. */
export interface TaskVerificationStartedEventPayload {
  readonly planId: PlanId;
  readonly planVersion: PlanVersion;
  readonly reason: string;
}

const TASK_VERIFICATION_STARTED_PAYLOAD_FIELDS = new Set(["planId", "planVersion", "reason"]);

/** Validates the active Plan binding and bounded verification-start reason. */
export function validateTaskVerificationStartedEventPayload(
  payload: TaskVerificationStartedEventPayload
): TaskVerificationStartedEventPayload {
  assertPlainRecord(
    payload,
    TASK_VERIFICATION_STARTED_PAYLOAD_FIELDS,
    ["planId", "planVersion", "reason"],
    "Invalid task.verification.started payload"
  );
  identifier(payload.planId, "PlanId");
  if (!Number.isSafeInteger(payload.planVersion) || payload.planVersion < 1) {
    throw new DomainError("INVALID_VALUE", "Invalid task.verification.started Plan version");
  }
  if (
    typeof payload.reason !== "string" ||
    !payload.reason.trim() ||
    payload.reason.length > 512 ||
    Array.from(payload.reason).some(character => character.charCodeAt(0) <= 31)
  ) {
    throw new DomainError("INVALID_VALUE", "Invalid task.verification.started reason");
  }
  return Object.freeze({
    planId: payload.planId,
    planVersion: payload.planVersion,
    reason: payload.reason
  });
}

/** Trusted event facts plus the Task's previously persisted event cursor. */
export interface TaskVerificationStartedEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_VERIFICATION_STARTED_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Builds task.verification.started only for the exact running -> verifying
 * transition of a Task bound to its current activated Plan. This records the
 * start of verification; it does not assert that any postcondition passed.
 */
export function createTaskVerificationStartedEvent(
  before: Task,
  after: Task,
  context: TaskVerificationStartedEventContext,
  reason: string
): CanonicalTaskEvent {
  validateTaskAggregate(before);
  validateTaskAggregate(after);
  assertPlainRecord(
    context,
    TASK_VERIFICATION_STARTED_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.verification.started event context"
  );

  if (
    before.status !== "running" ||
    after.status !== "verifying" ||
    !before.activePlanId ||
    !before.activePlanVersion ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== before.lastEventSequence ||
    after.lastEventSequence !== before.lastEventSequence ||
    context.previousSequence >= Number.MAX_SAFE_INTEGER
  ) {
    throw new DomainError("INVALID_VALUE", "task.verification.started requires a running Task with an active Plan and current event cursor");
  }

  const payload = validateTaskVerificationStartedEventPayload({
    planId: before.activePlanId,
    planVersion: before.activePlanVersion,
    reason
  });
  const expected = transitionTask(before, {
    to: "verifying",
    expectedRevision: before.revision,
    at: context.occurredAt,
    reason: payload.reason
  });
  const actualEntries = Object.entries(after).sort(([a], [b]) => a.localeCompare(b));
  const expectedEntries = Object.entries(expected).sort(([a], [b]) => a.localeCompare(b));
  if (
    actualEntries.length !== expectedEntries.length ||
    actualEntries.some(([key, value], index) =>
      key !== expectedEntries[index][0] || value !== expectedEntries[index][1]
    )
  ) {
    throw new DomainError("INVALID_VALUE", "task.verification.started must describe the exact validated Task transition");
  }
  if (context.actorType === "principal" && context.actorId !== before.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.verification.started",
    schemaVersion: 1,
    taskId: after.id,
    accountId: after.accountId,
    workspaceId: after.workspaceId ?? null,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}


/** Version 1 summary payload for a Task's independently verified successful completion. */
export interface TaskSucceededEventPayload {
  readonly planId: PlanId;
  readonly planVersion: PlanVersion;
  readonly totalStepCount: number;
  readonly requiredStepCount: number;
  readonly verifiedStepCount: number;
  readonly verifiedPostconditionCount: number;
}

const TASK_SUCCEEDED_PAYLOAD_FIELDS = new Set([
  "planId", "planVersion", "totalStepCount", "requiredStepCount",
  "verifiedStepCount", "verifiedPostconditionCount"
]);

/** Validates the bounded summary accompanying the terminal success fact. */
export function validateTaskSucceededEventPayload(
  payload: TaskSucceededEventPayload
): TaskSucceededEventPayload {
  assertPlainRecord(
    payload,
    TASK_SUCCEEDED_PAYLOAD_FIELDS,
    ["planId", "planVersion", "totalStepCount", "requiredStepCount", "verifiedStepCount", "verifiedPostconditionCount"],
    "Invalid task.succeeded payload"
  );
  identifier(payload.planId, "PlanId");
  if (
    !Number.isSafeInteger(payload.planVersion) || payload.planVersion < 1 ||
    !Number.isSafeInteger(payload.totalStepCount) || payload.totalStepCount < 1 ||
    !Number.isSafeInteger(payload.requiredStepCount) || payload.requiredStepCount < 0 ||
    payload.requiredStepCount > payload.totalStepCount ||
    !Number.isSafeInteger(payload.verifiedStepCount) || payload.verifiedStepCount < 1 ||
    payload.verifiedStepCount > payload.totalStepCount ||
    payload.verifiedStepCount < payload.requiredStepCount ||
    !Number.isSafeInteger(payload.verifiedPostconditionCount) || payload.verifiedPostconditionCount < 0
  ) {
    throw new DomainError("INVALID_VALUE", "Invalid task.succeeded outcome summary");
  }
  return Object.freeze({ ...payload });
}

/** Trusted event facts plus the Task's previously persisted event cursor. */
export interface TaskSucceededEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_SUCCEEDED_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Builds task.succeeded only for the exact verifying -> succeeded transition
 * after the active immutable Plan independently evaluates to succeeded.
 * task.verification.passed remains a separate preceding fact; persistence
 * must append this event and the terminal Task snapshot atomically.
 */
export function createTaskSucceededEvent(
  before: Task,
  after: Task,
  plan: ExecutionPlan,
  evidence: OutcomeEvidence,
  context: TaskSucceededEventContext
): CanonicalTaskEvent {
  validateTaskAggregate(before);
  validateTaskAggregate(after);
  validateExecutionPlan(plan);
  assertPlainRecord(
    context,
    TASK_SUCCEEDED_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.succeeded event context"
  );

  if (
    before.status !== "verifying" ||
    after.status !== "succeeded" ||
    !Object.isFrozen(after) ||
    !before.activePlanId ||
    !before.activePlanVersion ||
    before.activePlanId !== plan.id ||
    before.activePlanVersion !== plan.version ||
    plan.taskId !== before.id ||
    plan.activatedAt === undefined ||
    !Object.isFrozen(plan) ||
    !Object.isFrozen(plan.steps) ||
    !Object.isFrozen(plan.topologicalOrder) ||
    plan.steps.some(step =>
      !Object.isFrozen(step) ||
      !Object.isFrozen(step.dependsOn) ||
      !Object.isFrozen(step.postconditions)
    ) ||
    !plan.steps.every(step => ["succeeded", "failed", "skipped", "cancelled"].includes(step.status)) ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== before.lastEventSequence ||
    after.lastEventSequence !== before.lastEventSequence ||
    context.previousSequence >= Number.MAX_SAFE_INTEGER ||
    context.occurredAt < before.updatedAt ||
    context.occurredAt < plan.activatedAt ||
    after.terminalReason === undefined
  ) {
    throw new DomainError("INVALID_VALUE", "task.succeeded requires the current verifying Task, immutable active Plan, and current event cursor");
  }

  if (evaluateTaskOutcome(plan.steps, evidence) !== "succeeded") {
    throw new DomainError("PREMATURE_SUCCESS", "task.succeeded requires independently verified mandatory postconditions");
  }

  const expected = transitionTask(before, {
    to: "succeeded",
    expectedRevision: before.revision,
    at: context.occurredAt,
    reason: after.terminalReason
  });
  const actualEntries = Object.entries(after).sort(([a], [b]) => a.localeCompare(b));
  const expectedEntries = Object.entries(expected).sort(([a], [b]) => a.localeCompare(b));
  if (
    actualEntries.length !== expectedEntries.length ||
    actualEntries.some(([key, value], index) =>
      key !== expectedEntries[index][0] || value !== expectedEntries[index][1]
    )
  ) {
    throw new DomainError("INVALID_VALUE", "task.succeeded must describe the exact validated Task transition");
  }
  if (context.actorType === "principal" && context.actorId !== before.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  const payload = validateTaskSucceededEventPayload({
    planId: plan.id,
    planVersion: plan.version,
    totalStepCount: plan.steps.length,
    requiredStepCount: plan.steps.filter(step => step.required).length,
    verifiedStepCount: plan.steps.filter(step => step.status === "succeeded").length,
    verifiedPostconditionCount: plan.steps
      .filter(step => step.status === "succeeded")
      .reduce((count, step) => count + step.postconditions.length, 0)
  });

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.succeeded",
    schemaVersion: 1,
    taskId: after.id,
    accountId: after.accountId,
    workspaceId: after.workspaceId ?? null,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}


/** Version 1 summary payload for a reconciled partial Task outcome. */
export interface TaskPartiallySucceededEventPayload {
  readonly planId: PlanId;
  readonly planVersion: PlanVersion;
  readonly totalStepCount: number;
  readonly requiredStepCount: number;
  readonly succeededStepCount: number;
  readonly verifiedPostconditionCount: number;
  readonly reconciliationVerified: true;
}

const TASK_PARTIALLY_SUCCEEDED_PAYLOAD_FIELDS = new Set([
  "planId", "planVersion", "totalStepCount", "requiredStepCount",
  "succeededStepCount", "verifiedPostconditionCount", "reconciliationVerified"
]);

/** Validates the bounded summary accompanying a reconciled partial outcome. */
export function validateTaskPartiallySucceededEventPayload(
  payload: TaskPartiallySucceededEventPayload
): TaskPartiallySucceededEventPayload {
  assertPlainRecord(
    payload,
    TASK_PARTIALLY_SUCCEEDED_PAYLOAD_FIELDS,
    ["planId", "planVersion", "totalStepCount", "requiredStepCount", "succeededStepCount", "verifiedPostconditionCount", "reconciliationVerified"],
    "Invalid task.partially_succeeded payload"
  );
  identifier(payload.planId, "PlanId");
  if (
    !Number.isSafeInteger(payload.planVersion) || payload.planVersion < 1 ||
    !Number.isSafeInteger(payload.totalStepCount) || payload.totalStepCount < 1 ||
    !Number.isSafeInteger(payload.requiredStepCount) || payload.requiredStepCount < 0 ||
    payload.requiredStepCount > payload.totalStepCount ||
    !Number.isSafeInteger(payload.succeededStepCount) || payload.succeededStepCount < 1 ||
    payload.succeededStepCount >= payload.totalStepCount ||
    !Number.isSafeInteger(payload.verifiedPostconditionCount) || payload.verifiedPostconditionCount < 0 ||
    payload.reconciliationVerified !== true
  ) {
    throw new DomainError("INVALID_VALUE", "Invalid task.partially_succeeded outcome summary");
  }
  return Object.freeze({ ...payload });
}

/** Trusted event facts plus the Task's previously persisted event cursor. */
export interface TaskPartiallySucceededEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_PARTIALLY_SUCCEEDED_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Builds task.partially_succeeded only when the active immutable Plan has
 * verified successful work, incomplete work, and explicit reconciliation.
 * Persistence must append this event and the terminal Task snapshot atomically.
 */
export function createTaskPartiallySucceededEvent(
  before: Task,
  after: Task,
  plan: ExecutionPlan,
  evidence: OutcomeEvidence,
  context: TaskPartiallySucceededEventContext
): CanonicalTaskEvent {
  validateTaskAggregate(before);
  validateTaskAggregate(after);
  validateExecutionPlan(plan);
  assertPlainRecord(
    context,
    TASK_PARTIALLY_SUCCEEDED_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.partially_succeeded event context"
  );

  if (
    (before.status !== "verifying" && before.status !== "cancelling") ||
    after.status !== "partially_succeeded" ||
    !Object.isFrozen(after) ||
    !before.activePlanId ||
    !before.activePlanVersion ||
    before.activePlanId !== plan.id ||
    before.activePlanVersion !== plan.version ||
    plan.taskId !== before.id ||
    plan.activatedAt === undefined ||
    !Object.isFrozen(plan) ||
    !Object.isFrozen(plan.steps) ||
    !Object.isFrozen(plan.topologicalOrder) ||
    plan.steps.some(step =>
      !Object.isFrozen(step) ||
      !Object.isFrozen(step.dependsOn) ||
      !Object.isFrozen(step.postconditions)
    ) ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== before.lastEventSequence ||
    after.lastEventSequence !== before.lastEventSequence ||
    context.previousSequence >= Number.MAX_SAFE_INTEGER ||
    context.occurredAt < before.updatedAt ||
    context.occurredAt < plan.activatedAt ||
    after.terminalReason === undefined
  ) {
    throw new DomainError("INVALID_VALUE", "task.partially_succeeded requires the current verifying or cancelling Task, immutable active Plan, and current event cursor");
  }

  if (evaluateTaskOutcome(plan.steps, evidence) !== "partially_succeeded" || evidence.reconciliationVerified !== true) {
    throw new DomainError("INVALID_RECONCILIATION", "task.partially_succeeded requires verified successful work and explicit reconciliation evidence");
  }

  const expected = transitionTask(before, {
    to: "partially_succeeded",
    expectedRevision: before.revision,
    at: context.occurredAt,
    reason: after.terminalReason,
    reconciliationVerified: true
  });
  const actualEntries = Object.entries(after).sort(([a], [b]) => a.localeCompare(b));
  const expectedEntries = Object.entries(expected).sort(([a], [b]) => a.localeCompare(b));
  if (
    actualEntries.length !== expectedEntries.length ||
    actualEntries.some(([key, value], index) =>
      key !== expectedEntries[index][0] || value !== expectedEntries[index][1]
    )
  ) {
    throw new DomainError("INVALID_VALUE", "task.partially_succeeded must describe the exact validated Task transition");
  }
  if (context.actorType === "principal" && context.actorId !== before.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  const payload = validateTaskPartiallySucceededEventPayload({
    planId: plan.id,
    planVersion: plan.version,
    totalStepCount: plan.steps.length,
    requiredStepCount: plan.steps.filter(step => step.required).length,
    succeededStepCount: plan.steps.filter(step => step.status === "succeeded").length,
    verifiedPostconditionCount: plan.steps
      .filter(step => step.status === "succeeded")
      .reduce((count, step) => count + step.postconditions.length, 0),
    reconciliationVerified: true
  });

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.partially_succeeded",
    schemaVersion: 1,
    taskId: after.id,
    accountId: after.accountId,
    workspaceId: after.workspaceId ?? null,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}


/** Version 1 summary payload for an independently failed verification. */
export interface TaskVerificationFailedEventPayload {
  readonly planId: PlanId;
  readonly planVersion: PlanVersion;
  readonly totalPostconditionCount: number;
  readonly checkedPostconditionCount: number;
  readonly failedPostconditionCount: number;
}

const TASK_VERIFICATION_FAILED_PAYLOAD_FIELDS = new Set([
  "planId", "planVersion", "totalPostconditionCount",
  "checkedPostconditionCount", "failedPostconditionCount"
]);

/** Validates a bounded summary that includes at least one explicitly failed postcondition. */
export function validateTaskVerificationFailedEventPayload(
  payload: TaskVerificationFailedEventPayload
): TaskVerificationFailedEventPayload {
  assertPlainRecord(
    payload,
    TASK_VERIFICATION_FAILED_PAYLOAD_FIELDS,
    ["planId", "planVersion", "totalPostconditionCount", "checkedPostconditionCount", "failedPostconditionCount"],
    "Invalid task.verification.failed payload"
  );
  identifier(payload.planId, "PlanId");
  if (
    !Number.isSafeInteger(payload.planVersion) || payload.planVersion < 1 ||
    !Number.isSafeInteger(payload.totalPostconditionCount) || payload.totalPostconditionCount < 1 ||
    !Number.isSafeInteger(payload.checkedPostconditionCount) || payload.checkedPostconditionCount < 1 ||
    payload.checkedPostconditionCount > payload.totalPostconditionCount ||
    !Number.isSafeInteger(payload.failedPostconditionCount) || payload.failedPostconditionCount < 1 ||
    payload.failedPostconditionCount > payload.checkedPostconditionCount
  ) {
    throw new DomainError("INVALID_VALUE", "Invalid task.verification.failed outcome summary");
  }
  return Object.freeze({ ...payload });
}

/** Trusted verifier facts plus the Task's previously persisted event cursor. */
export interface TaskVerificationFailedEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_VERIFICATION_FAILED_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Records an independently established verification failure without deciding
 * whether the Orchestrator should retry, replan, cancel, or fail the Task.
 * The Task remains in verifying; a trusted adapter must establish verifier identity
 * and evidence before this pure-domain builder is called.
 */
export function createTaskVerificationFailedEvent(
  task: Task,
  plan: ExecutionPlan,
  evidence: OutcomeEvidence,
  context: TaskVerificationFailedEventContext
): CanonicalTaskEvent {
  validateTaskAggregate(task);
  validateExecutionPlan(plan);
  assertPlainRecord(
    context,
    TASK_VERIFICATION_FAILED_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.verification.failed event context"
  );

  if (
    task.status !== "verifying" ||
    !task.activePlanId ||
    !task.activePlanVersion ||
    task.activePlanId !== plan.id ||
    task.activePlanVersion !== plan.version ||
    plan.taskId !== task.id ||
    plan.activatedAt === undefined ||
    !Object.isFrozen(plan) ||
    !Object.isFrozen(plan.steps) ||
    !Object.isFrozen(plan.topologicalOrder) ||
    plan.steps.some(step =>
      !Object.isFrozen(step) ||
      !Object.isFrozen(step.dependsOn) ||
      !Object.isFrozen(step.postconditions)
    ) ||
    !plan.steps.every(step => ["succeeded", "failed", "skipped", "cancelled"].includes(step.status)) ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== task.lastEventSequence ||
    context.previousSequence >= Number.MAX_SAFE_INTEGER ||
    context.occurredAt < task.updatedAt ||
    context.occurredAt < plan.activatedAt
  ) {
    throw new DomainError("INVALID_VALUE", "task.verification.failed requires the current verifying Task, immutable active Plan, and current event cursor");
  }

  assertPlainRecord(
    evidence,
    new Set(["postconditionsVerified", "reconciliationVerified"]),
    ["postconditionsVerified"],
    "Invalid task.verification.failed evidence envelope"
  );
  if (evidence.reconciliationVerified !== undefined && typeof evidence.reconciliationVerified !== "boolean") {
    throw new DomainError("INVALID_VALUE", "Invalid task.verification.failed reconciliation evidence");
  }
  const expectedPostconditions = new Set(plan.steps.flatMap(step => step.postconditions));
  const postconditionEvidence = evidence.postconditionsVerified;
  assertPlainRecord(
    postconditionEvidence,
    expectedPostconditions,
    [],
    "Verification evidence contains an unknown postcondition"
  );
  let failedPostconditionCount = 0;
  for (const key of Reflect.ownKeys(postconditionEvidence)) {
    if (typeof key !== "string") {
      throw new DomainError("INVALID_VALUE", "Invalid task.verification.failed postcondition evidence");
    }
    const descriptor = Object.getOwnPropertyDescriptor(postconditionEvidence, key);
    if (!descriptor || typeof descriptor.value !== "boolean") {
      throw new DomainError("INVALID_VALUE", "Postcondition verification evidence must be boolean");
    }
    if (descriptor.value === false) failedPostconditionCount += 1;
  }
  const checkedPostconditionCount = Reflect.ownKeys(postconditionEvidence).length;
  const payload = validateTaskVerificationFailedEventPayload({
    planId: plan.id,
    planVersion: plan.version,
    totalPostconditionCount: expectedPostconditions.size,
    checkedPostconditionCount,
    failedPostconditionCount
  });

  if (context.actorType === "principal" && context.actorId !== task.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.verification.failed",
    schemaVersion: 1,
    taskId: task.id,
    accountId: task.accountId,
    workspaceId: task.workspaceId ?? null,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}

/** Version 1 summary payload for a successful whole-Task verification. */
export interface TaskVerificationPassedEventPayload {
  readonly planId: PlanId;
  readonly planVersion: PlanVersion;
  readonly totalStepCount: number;
  readonly requiredStepCount: number;
  readonly verifiedStepCount: number;
  readonly verifiedPostconditionCount: number;
}

const TASK_VERIFICATION_PASSED_PAYLOAD_FIELDS = new Set([
  "planId", "planVersion", "totalStepCount", "requiredStepCount",
  "verifiedStepCount", "verifiedPostconditionCount"
]);

/** Validates the bounded summary of an independently established successful Plan outcome. */
export function validateTaskVerificationPassedEventPayload(
  payload: TaskVerificationPassedEventPayload
): TaskVerificationPassedEventPayload {
  assertPlainRecord(
    payload,
    TASK_VERIFICATION_PASSED_PAYLOAD_FIELDS,
    ["planId", "planVersion", "totalStepCount", "requiredStepCount", "verifiedStepCount", "verifiedPostconditionCount"],
    "Invalid task.verification.passed payload"
  );
  identifier(payload.planId, "PlanId");
  if (
    !Number.isSafeInteger(payload.planVersion) || payload.planVersion < 1 ||
    !Number.isSafeInteger(payload.totalStepCount) || payload.totalStepCount < 1 ||
    !Number.isSafeInteger(payload.requiredStepCount) || payload.requiredStepCount < 0 ||
    payload.requiredStepCount > payload.totalStepCount ||
    !Number.isSafeInteger(payload.verifiedStepCount) || payload.verifiedStepCount < 1 ||
    payload.verifiedStepCount > payload.totalStepCount ||
    payload.verifiedStepCount < payload.requiredStepCount ||
    !Number.isSafeInteger(payload.verifiedPostconditionCount) || payload.verifiedPostconditionCount < 0
  ) {
    throw new DomainError("INVALID_VALUE", "Invalid task.verification.passed outcome summary");
  }
  return Object.freeze({ ...payload });
}

/** Trusted event facts plus the Task's previously persisted event cursor. */
export interface TaskVerificationPassedEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_VERIFICATION_PASSED_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Records a successful independent verification while the Task remains verifying.
 * The active immutable Plan must evaluate to succeeded using explicit postcondition
 * evidence. The separate task.succeeded event records the later terminal transition.
 * A trusted verifier must establish this evidence; an untrusted worker assertion
 * is not proof. Persistence must append this fact with the current Task event cursor.
 */
export function createTaskVerificationPassedEvent(
  task: Task,
  plan: ExecutionPlan,
  evidence: OutcomeEvidence,
  context: TaskVerificationPassedEventContext
): CanonicalTaskEvent {
  validateTaskAggregate(task);
  validateExecutionPlan(plan);
  assertPlainRecord(
    context,
    TASK_VERIFICATION_PASSED_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.verification.passed event context"
  );

  if (
    task.status !== "verifying" ||
    !task.activePlanId ||
    !task.activePlanVersion ||
    task.activePlanId !== plan.id ||
    task.activePlanVersion !== plan.version ||
    plan.taskId !== task.id ||
    plan.activatedAt === undefined ||
    !Object.isFrozen(plan) ||
    !Object.isFrozen(plan.steps) ||
    !Object.isFrozen(plan.topologicalOrder) ||
    plan.steps.some(step =>
      !Object.isFrozen(step) ||
      !Object.isFrozen(step.dependsOn) ||
      !Object.isFrozen(step.postconditions)
    ) ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== task.lastEventSequence ||
    context.previousSequence >= Number.MAX_SAFE_INTEGER ||
    context.occurredAt < task.updatedAt ||
    context.occurredAt < plan.activatedAt
  ) {
    throw new DomainError("INVALID_VALUE", "task.verification.passed requires the current verifying Task, immutable active Plan, and current event cursor");
  }

  if (evaluateTaskOutcome(plan.steps, evidence) !== "succeeded") {
    throw new DomainError("PREMATURE_SUCCESS", "task.verification.passed requires every mandatory postcondition to be independently verified");
  }
  if (context.actorType === "principal" && context.actorId !== task.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  const payload = validateTaskVerificationPassedEventPayload({
    planId: plan.id,
    planVersion: plan.version,
    totalStepCount: plan.steps.length,
    requiredStepCount: plan.steps.filter(step => step.required).length,
    verifiedStepCount: plan.steps.filter(step => step.status === "succeeded").length,
    verifiedPostconditionCount: plan.steps
      .filter(step => step.status === "succeeded")
      .reduce((count, step) => count + step.postconditions.length, 0)
  });

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.verification.passed",
    schemaVersion: 1,
    taskId: task.id,
    accountId: task.accountId,
    workspaceId: task.workspaceId ?? null,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}


/** Version 1 payload for a Task entering the waiting state. */
export interface TaskWaitingEventPayload {
  readonly reason: string;
  readonly waitingReason: string;
}

const TASK_WAITING_PAYLOAD_FIELDS = new Set(["reason", "waitingReason"]);

/** Validates the transition explanation and the durable reason the Task is waiting. */
export function validateTaskWaitingEventPayload(
  payload: TaskWaitingEventPayload
): TaskWaitingEventPayload {
  assertPlainRecord(
    payload,
    TASK_WAITING_PAYLOAD_FIELDS,
    ["reason", "waitingReason"],
    "Invalid task.waiting payload"
  );
  for (const [field, value] of [
    ["reason", payload.reason],
    ["waitingReason", payload.waitingReason]
  ] as const) {
    if (
      typeof value !== "string" ||
      !value.trim() ||
      value.length > 512 ||
      /[\u0000-\u001f]/.test(value)
    ) {
      throw new DomainError("INVALID_VALUE", "Invalid task.waiting " + field);
    }
  }
  return Object.freeze({
    reason: payload.reason,
    waitingReason: payload.waitingReason
  });
}

/** Trusted event facts plus the previously persisted per-Task event cursor. */
export interface TaskWaitingEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_WAITING_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Builds task.waiting only for an exact validated planning/running -> waiting
 * transition. The waiting reason is copied from the resulting Task aggregate;
 * persistence must atomically append this event and advance lastEventSequence.
 */
export function createTaskWaitingEvent(
  before: Task,
  after: Task,
  context: TaskWaitingEventContext,
  reason: string
): CanonicalTaskEvent {
  validateTaskAggregate(before);
  validateTaskAggregate(after);
  assertPlainRecord(
    context,
    TASK_WAITING_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.waiting event context"
  );

  if (
    (before.status !== "planning" && before.status !== "running") ||
    after.status !== "waiting" ||
    !Object.isFrozen(after) ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== before.lastEventSequence ||
    after.lastEventSequence !== before.lastEventSequence ||
    context.previousSequence >= Number.MAX_SAFE_INTEGER
  ) {
    throw new DomainError("INVALID_VALUE", "task.waiting requires a planning or running Task and the current event cursor");
  }

  const payload = validateTaskWaitingEventPayload({
    reason,
    waitingReason: after.waitingReason as string
  });
  const expected = transitionTask(before, {
    to: "waiting",
    expectedRevision: before.revision,
    at: context.occurredAt,
    reason: payload.reason,
    waitingReason: payload.waitingReason
  });
  const actualEntries = Object.entries(after).sort(([a], [b]) => a.localeCompare(b));
  const expectedEntries = Object.entries(expected).sort(([a], [b]) => a.localeCompare(b));
  if (
    actualEntries.length !== expectedEntries.length ||
    actualEntries.some(([key, value], index) =>
      key !== expectedEntries[index][0] || value !== expectedEntries[index][1]
    )
  ) {
    throw new DomainError("INVALID_VALUE", "task.waiting must describe the exact validated Task transition");
  }
  if (context.actorType === "principal" && context.actorId !== before.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.waiting",
    schemaVersion: 1,
    taskId: after.id,
    accountId: after.accountId,
    workspaceId: after.workspaceId ?? null,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}


/** Version 1 payload for a Task entering the execution queue. */
export interface TaskQueuedEventPayload {
  readonly planId: PlanId;
  readonly planVersion: PlanVersion;
  readonly reason: string;
}

const TASK_QUEUED_PAYLOAD_FIELDS = new Set(["planId", "planVersion", "reason"]);

export function validateTaskQueuedEventPayload(
  payload: TaskQueuedEventPayload
): TaskQueuedEventPayload {
  assertPlainRecord(
    payload,
    TASK_QUEUED_PAYLOAD_FIELDS,
    ["planId", "planVersion", "reason"],
    "Invalid task.queued payload"
  );
  identifier(payload.planId, "PlanId");
  if (
    !Number.isSafeInteger(payload.planVersion) ||
    payload.planVersion < 1 ||
    typeof payload.reason !== "string" ||
    !payload.reason.trim() ||
    payload.reason.length > 512 ||
    Array.from(payload.reason).some(character => character.charCodeAt(0) <= 31)
  ) {
    throw new DomainError("INVALID_VALUE", "Invalid task.queued Plan binding or reason");
  }
  return Object.freeze({
    planId: payload.planId,
    planVersion: payload.planVersion,
    reason: payload.reason
  });
}

/** Trusted event facts plus the previously persisted per-Task event cursor. */
export interface TaskQueuedEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_QUEUED_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Builds task.queued for a validated planning, waiting, or retrying -> queued
 * transition. Approval-gated awaiting_approval -> queued is intentionally
 * excluded until the trusted approval evidence boundary is represented.
 */
export function createTaskQueuedEvent(
  before: Task,
  after: Task,
  context: TaskQueuedEventContext,
  reason: string
): CanonicalTaskEvent {
  validateTaskAggregate(before);
  validateTaskAggregate(after);
  assertPlainRecord(
    context,
    TASK_QUEUED_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.queued event context"
  );

  if (
    !["planning", "waiting", "retrying"].includes(before.status) ||
    after.status !== "queued" ||
    !Object.isFrozen(after) ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== before.lastEventSequence ||
    after.lastEventSequence !== before.lastEventSequence ||
    context.previousSequence >= Number.MAX_SAFE_INTEGER
  ) {
    throw new DomainError("INVALID_VALUE", "task.queued requires an eligible source state and the current event cursor");
  }

  const payload = validateTaskQueuedEventPayload({
    planId: after.activePlanId as PlanId,
    planVersion: after.activePlanVersion as PlanVersion,
    reason
  });
  const expected = transitionTask(before, {
    to: "queued",
    expectedRevision: before.revision,
    at: context.occurredAt,
    reason: payload.reason
  });
  const actualEntries = Object.entries(after).sort(([a], [b]) => a.localeCompare(b));
  const expectedEntries = Object.entries(expected).sort(([a], [b]) => a.localeCompare(b));
  if (
    actualEntries.length !== expectedEntries.length ||
    actualEntries.some(([key, value], index) =>
      key !== expectedEntries[index][0] || value !== expectedEntries[index][1]
    )
  ) {
    throw new DomainError("INVALID_VALUE", "task.queued must describe the exact validated Task transition");
  }
  if (context.actorType === "principal" && context.actorId !== before.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.queued",
    schemaVersion: 1,
    taskId: after.id,
    accountId: after.accountId,
    workspaceId: after.workspaceId ?? null,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}


/** Version 1 payload for a Task entering the retrying state. */
export interface TaskRetryingEventPayload {
  readonly reason: string;
}

const TASK_RETRYING_PAYLOAD_FIELDS = new Set(["reason"]);

/** Validates the bounded reason for scheduling another execution attempt. */
export function validateTaskRetryingEventPayload(
  payload: TaskRetryingEventPayload
): TaskRetryingEventPayload {
  assertPlainRecord(
    payload,
    TASK_RETRYING_PAYLOAD_FIELDS,
    ["reason"],
    "Invalid task.retrying payload"
  );
  if (
    typeof payload.reason !== "string" ||
    !payload.reason.trim() ||
    payload.reason.length > 512 ||
    Array.from(payload.reason).some(character => character.charCodeAt(0) <= 31)
  ) {
    throw new DomainError("INVALID_VALUE", "Invalid task.retrying reason");
  }
  return Object.freeze({ reason: payload.reason });
}

/** Trusted event facts plus the previously persisted per-Task event cursor. */
export interface TaskRetryingEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_RETRYING_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Builds task.retrying only for an exact validated running/verifying -> retrying
 * transition. Creation of the next Attempt remains a separate lifecycle fact;
 * persistence must atomically append this event and advance lastEventSequence.
 */
export function createTaskRetryingEvent(
  before: Task,
  after: Task,
  context: TaskRetryingEventContext,
  reason: string
): CanonicalTaskEvent {
  validateTaskAggregate(before);
  validateTaskAggregate(after);
  assertPlainRecord(
    context,
    TASK_RETRYING_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.retrying event context"
  );

  if (
    (before.status !== "running" && before.status !== "verifying") ||
    after.status !== "retrying" ||
    !Object.isFrozen(after) ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== before.lastEventSequence ||
    after.lastEventSequence !== before.lastEventSequence ||
    context.previousSequence >= Number.MAX_SAFE_INTEGER
  ) {
    throw new DomainError("INVALID_VALUE", "task.retrying requires a running or verifying Task and the current event cursor");
  }

  const payload = validateTaskRetryingEventPayload({ reason });
  const expected = transitionTask(before, {
    to: "retrying",
    expectedRevision: before.revision,
    at: context.occurredAt,
    reason: payload.reason
  });
  const actualEntries = Object.entries(after).sort(([a], [b]) => a.localeCompare(b));
  const expectedEntries = Object.entries(expected).sort(([a], [b]) => a.localeCompare(b));
  if (
    actualEntries.length !== expectedEntries.length ||
    actualEntries.some(([key, value], index) =>
      key !== expectedEntries[index][0] || value !== expectedEntries[index][1]
    )
  ) {
    throw new DomainError("INVALID_VALUE", "task.retrying must describe the exact validated Task transition");
  }
  if (context.actorType === "principal" && context.actorId !== before.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.retrying",
    schemaVersion: 1,
    taskId: after.id,
    accountId: after.accountId,
    workspaceId: after.workspaceId ?? null,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}



/** Version 1 payload for a Task entering the cancelling state. */
export interface TaskCancellingEventPayload {
  readonly reason: string;
}

const TASK_CANCELLING_PAYLOAD_FIELDS = new Set(["reason"]);

/** Validates the bounded reason for beginning cancellation reconciliation. */
export function validateTaskCancellingEventPayload(
  payload: TaskCancellingEventPayload
): TaskCancellingEventPayload {
  assertPlainRecord(
    payload,
    TASK_CANCELLING_PAYLOAD_FIELDS,
    ["reason"],
    "Invalid task.cancelling payload"
  );
  if (
    typeof payload.reason !== "string" ||
    !payload.reason.trim() ||
    payload.reason.length > 512 ||
    Array.from(payload.reason).some(character => character.charCodeAt(0) <= 31)
  ) {
    throw new DomainError("INVALID_VALUE", "Invalid task.cancelling reason");
  }
  return Object.freeze({ reason: payload.reason });
}

/** Trusted event facts plus the previously persisted per-Task event cursor. */
export interface TaskCancellingEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_CANCELLING_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Builds task.cancelling only for an exact validated running/waiting/verifying
 * -> cancelling transition. This records the start of cancellation handling,
 * not successful cancellation or side-effect reconciliation; persistence must
 * atomically append this event and advance lastEventSequence.
 */
export function createTaskCancellingEvent(
  before: Task,
  after: Task,
  context: TaskCancellingEventContext,
  reason: string
): CanonicalTaskEvent {
  validateTaskAggregate(before);
  validateTaskAggregate(after);
  assertPlainRecord(
    context,
    TASK_CANCELLING_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.cancelling event context"
  );

  if (
    !["running", "waiting", "verifying"].includes(before.status) ||
    after.status !== "cancelling" ||
    !Object.isFrozen(after) ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== before.lastEventSequence ||
    after.lastEventSequence !== before.lastEventSequence ||
    context.previousSequence >= Number.MAX_SAFE_INTEGER
  ) {
    throw new DomainError("INVALID_VALUE", "task.cancelling requires an eligible source state and the current event cursor");
  }

  const payload = validateTaskCancellingEventPayload({ reason });
  const expected = transitionTask(before, {
    to: "cancelling",
    expectedRevision: before.revision,
    at: context.occurredAt,
    reason: payload.reason
  });
  const actualEntries = Object.entries(after).sort(([a], [b]) => a.localeCompare(b));
  const expectedEntries = Object.entries(expected).sort(([a], [b]) => a.localeCompare(b));
  if (
    actualEntries.length !== expectedEntries.length ||
    actualEntries.some(([key, value], index) =>
      key !== expectedEntries[index][0] || value !== expectedEntries[index][1]
    )
  ) {
    throw new DomainError("INVALID_VALUE", "task.cancelling must describe the exact validated Task transition");
  }
  if (context.actorType === "principal" && context.actorId !== before.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.cancelling",
    schemaVersion: 1,
    taskId: after.id,
    accountId: after.accountId,
    workspaceId: after.workspaceId ?? null,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}

/** Version 1 payload for an accepted request to cancel a non-terminal Task. */
export interface TaskCancelRequestedEventPayload {
  readonly reason: string;
}

const TASK_CANCEL_REQUESTED_PAYLOAD_FIELDS = new Set(["reason"]);

/** Validates the bounded reason accompanying a cancellation request. */
export function validateTaskCancelRequestedEventPayload(
  payload: TaskCancelRequestedEventPayload
): TaskCancelRequestedEventPayload {
  assertPlainRecord(
    payload,
    TASK_CANCEL_REQUESTED_PAYLOAD_FIELDS,
    ["reason"],
    "Invalid task.cancel.requested payload"
  );
  if (
    typeof payload.reason !== "string" ||
    !payload.reason.trim() ||
    payload.reason.length > 512 ||
    Array.from(payload.reason).some(character => character.charCodeAt(0) <= 31)
  ) {
    throw new DomainError("INVALID_VALUE", "Invalid task.cancel.requested reason");
  }
  return Object.freeze({ reason: payload.reason });
}

/** Trusted request facts plus the previously persisted per-Task event cursor. */
export interface TaskCancelRequestedEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_CANCEL_REQUESTED_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Builds task.cancel.requested for a non-terminal Task without changing its
 * lifecycle state. This records the request, not entry into cancelling or
 * successful cancellation. A trusted adapter must authorize the requesting
 * principal/device/worker before invoking this pure-domain builder.
 */
export function createTaskCancelRequestedEvent(
  task: Task,
  context: TaskCancelRequestedEventContext,
  reason: string
): CanonicalTaskEvent {
  validateTaskAggregate(task);
  assertPlainRecord(
    context,
    TASK_CANCEL_REQUESTED_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.cancel.requested event context"
  );

  if (
    ["succeeded", "partially_succeeded", "failed", "cancelled", "expired"].includes(task.status) ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== task.lastEventSequence ||
    context.previousSequence >= Number.MAX_SAFE_INTEGER
  ) {
    throw new DomainError("INVALID_VALUE", "task.cancel.requested requires a non-terminal Task and the current event cursor");
  }

  if (context.occurredAt < task.createdAt) {
    throw new DomainError("INVALID_TIMESTAMP", "task.cancel.requested cannot precede Task creation");
  }

  const payload = validateTaskCancelRequestedEventPayload({ reason });

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.cancel.requested",
    schemaVersion: 1,
    taskId: task.id,
    accountId: task.accountId,
    workspaceId: task.workspaceId ?? null,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}

/** Version 1 payload for a Task entering the terminal failed state. */
export interface TaskFailedEventPayload {
  readonly reason: string;
}

const TASK_FAILED_PAYLOAD_FIELDS = new Set(["reason"]);

/** Validates the bounded, explicit reason for terminal Task failure. */
export function validateTaskFailedEventPayload(
  payload: TaskFailedEventPayload
): TaskFailedEventPayload {
  assertPlainRecord(
    payload,
    TASK_FAILED_PAYLOAD_FIELDS,
    ["reason"],
    "Invalid task.failed payload"
  );
  if (
    typeof payload.reason !== "string" ||
    !payload.reason.trim() ||
    payload.reason.length > 512 ||
    Array.from(payload.reason).some(character => character.charCodeAt(0) <= 31)
  ) {
    throw new DomainError("INVALID_VALUE", "Invalid task.failed reason");
  }
  return Object.freeze({ reason: payload.reason });
}

/** Trusted event facts plus the previously persisted per-Task event cursor. */
export interface TaskFailedEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_FAILED_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Builds task.failed only for an exact validated transition into the terminal
 * failed state. The reason is copied from the transition's terminal reason;
 * this event does not claim successful verification or cancellation.
 */
export function createTaskFailedEvent(
  before: Task,
  after: Task,
  context: TaskFailedEventContext,
  reason: string
): CanonicalTaskEvent {
  validateTaskAggregate(before);
  validateTaskAggregate(after);
  assertPlainRecord(
    context,
    TASK_FAILED_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.failed event context"
  );

  if (
    after.status !== "failed" ||
    !Object.isFrozen(after) ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== before.lastEventSequence ||
    after.lastEventSequence !== before.lastEventSequence ||
    context.previousSequence >= Number.MAX_SAFE_INTEGER
  ) {
    throw new DomainError("INVALID_VALUE", "task.failed requires an exact terminal transition and the current event cursor");
  }

  const payload = validateTaskFailedEventPayload({ reason });
  const expected = transitionTask(before, {
    to: "failed",
    expectedRevision: before.revision,
    at: context.occurredAt,
    reason: payload.reason
  });
  const actualEntries = Object.entries(after).sort(([a], [b]) => a.localeCompare(b));
  const expectedEntries = Object.entries(expected).sort(([a], [b]) => a.localeCompare(b));
  if (
    actualEntries.length !== expectedEntries.length ||
    actualEntries.some(([key, value], index) =>
      key !== expectedEntries[index][0] || value !== expectedEntries[index][1]
    )
  ) {
    throw new DomainError("INVALID_VALUE", "task.failed must describe the exact validated Task transition");
  }
  if (context.actorType === "principal" && context.actorId !== before.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.failed",
    schemaVersion: 1,
    taskId: after.id,
    accountId: after.accountId,
    workspaceId: after.workspaceId ?? null,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}


/** Version 1 payload for a terminally reconciled Task cancellation. */
export interface TaskCancelledEventPayload {
  readonly reason: string;
}

const TASK_CANCELLED_PAYLOAD_FIELDS = new Set(["reason"]);

export function validateTaskCancelledEventPayload(
  payload: TaskCancelledEventPayload
): TaskCancelledEventPayload {
  assertPlainRecord(payload, TASK_CANCELLED_PAYLOAD_FIELDS, ["reason"], "Invalid task.cancelled payload");
  if (
    typeof payload.reason !== "string" ||
    !payload.reason.trim() ||
    payload.reason.length > 512 ||
    Array.from(payload.reason).some(character => character.charCodeAt(0) <= 31)
  ) {
    throw new DomainError("INVALID_VALUE", "Invalid task.cancelled reason");
  }
  return Object.freeze({ reason: payload.reason });
}

export interface TaskCancelledEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_CANCELLED_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Builds task.cancelled only for the exact validated terminal transition.
 * It records the reconciled terminal state; it does not claim who requested
 * cancellation or that an external side effect was reversed.
 */
export function createTaskCancelledEvent(
  before: Task,
  after: Task,
  context: TaskCancelledEventContext,
  reason: string
): CanonicalTaskEvent {
  validateTaskAggregate(before);
  validateTaskAggregate(after);
  assertPlainRecord(
    context,
    TASK_CANCELLED_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.cancelled event context"
  );

  if (
    after.status !== "cancelled" ||
    !Object.isFrozen(after) ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== before.lastEventSequence ||
    after.lastEventSequence !== before.lastEventSequence ||
    context.previousSequence >= Number.MAX_SAFE_INTEGER
  ) {
    throw new DomainError("INVALID_VALUE", "task.cancelled requires an exact terminal transition and the current event cursor");
  }

  const payload = validateTaskCancelledEventPayload({ reason });
  const expected = transitionTask(before, {
    to: "cancelled",
    expectedRevision: before.revision,
    at: context.occurredAt,
    reason: payload.reason
  });
  const actualEntries = Object.entries(after).sort(([a], [b]) => a.localeCompare(b));
  const expectedEntries = Object.entries(expected).sort(([a], [b]) => a.localeCompare(b));
  if (
    actualEntries.length !== expectedEntries.length ||
    actualEntries.some(([key, value], index) =>
      key !== expectedEntries[index][0] || value !== expectedEntries[index][1]
    )
  ) {
    throw new DomainError("INVALID_VALUE", "task.cancelled must describe the exact validated Task transition");
  }
  if (context.actorType === "principal" && context.actorId !== before.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.cancelled",
    schemaVersion: 1,
    taskId: after.id,
    accountId: after.accountId,
    workspaceId: after.workspaceId ?? null,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}

/** Version 1 payload for task.step.started. Step identity is carried by the event envelope. */
export interface TaskStepStartedEventPayload {
  readonly planId: PlanId;
  readonly planVersion: PlanVersion;
  readonly stepKey: string;
}

const TASK_STEP_STARTED_PAYLOAD_FIELDS = new Set(["planId", "planVersion", "stepKey"]);

/** Validates the immutable Plan version and stable Step key associated with the start fact. */
export function validateTaskStepStartedEventPayload(
  payload: TaskStepStartedEventPayload
): TaskStepStartedEventPayload {
  assertPlainRecord(
    payload,
    TASK_STEP_STARTED_PAYLOAD_FIELDS,
    ["planId", "planVersion", "stepKey"],
    "Invalid task.step.started payload"
  );
  identifier(payload.planId, "PlanId");
  if (!Number.isSafeInteger(payload.planVersion) || payload.planVersion < 1) {
    throw new DomainError("INVALID_VALUE", "Invalid task.step.started Plan version");
  }
  if (typeof payload.stepKey !== "string" || !/^[a-z][a-z0-9._-]{0,63}$/.test(payload.stepKey)) {
    throw new DomainError("INVALID_VALUE", "Invalid task.step.started Step key");
  }
  return Object.freeze({
    planId: payload.planId,
    planVersion: payload.planVersion,
    stepKey: payload.stepKey
  });
}

/** Trusted event facts plus the Task's previously persisted event cursor. */
export interface TaskStepStartedEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_STEP_STARTED_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Builds task.step.started only from the exact queued -> running transition of a
 * Step in the Task's current activated Plan. The TaskEvent envelope owns the
 * Task scope and per-Task sequence; persistence must append it atomically with
 * the corresponding Plan/Step snapshot update.
 */
export function createTaskStepStartedEvent(
  task: Task,
  beforePlan: ExecutionPlan,
  afterPlan: ExecutionPlan,
  stepId: StepId,
  context: TaskStepStartedEventContext
): CanonicalTaskEvent {
  validateTaskAggregate(task);
  validateExecutionPlan(beforePlan);
  validateExecutionPlan(afterPlan);
  assertPlainRecord(
    context,
    TASK_STEP_STARTED_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.step.started event context"
  );

  if (
    task.status !== "running" ||
    !task.activePlanId ||
    !task.activePlanVersion ||
    task.activePlanId !== beforePlan.id ||
    task.activePlanVersion !== beforePlan.version ||
    beforePlan.taskId !== task.id ||
    afterPlan.taskId !== task.id ||
    afterPlan.id !== beforePlan.id ||
    afterPlan.version !== beforePlan.version ||
    beforePlan.activatedAt === undefined ||
    afterPlan.activatedAt !== beforePlan.activatedAt ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== task.lastEventSequence ||
    context.occurredAt < task.updatedAt ||
    context.occurredAt < beforePlan.activatedAt ||
    afterPlan === beforePlan ||
    !Object.isFrozen(afterPlan) ||
    !Object.isFrozen(afterPlan.steps)
  ) {
    throw new DomainError("INVALID_VALUE", "task.step.started requires the current running Task, activated Plan, and current event cursor");
  }

  const beforeStep = beforePlan.steps.find(step => step.id === stepId);
  if (!beforeStep || beforeStep.status !== "queued") {
    throw new DomainError("INVALID_TRANSITION", "task.step.started requires a queued Step in the current Plan");
  }
  const expected = transitionStep(beforePlan, stepId, "running");
  if (JSON.stringify(afterPlan) !== JSON.stringify(expected)) {
    throw new DomainError("INVALID_VALUE", "task.step.started requires the exact queued-to-running Step transition");
  }

  if (context.actorType === "principal" && context.actorId !== task.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  const payload = validateTaskStepStartedEventPayload({
    planId: beforePlan.id,
    planVersion: beforePlan.version,
    stepKey: beforeStep.key
  });

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.step.started",
    schemaVersion: 1,
    taskId: task.id,
    accountId: task.accountId,
    workspaceId: task.workspaceId ?? null,
    stepId,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}


/** Version 1 payload for a verified Step completion. */
export interface TaskStepCompletedEventPayload {
  readonly planId: PlanId;
  readonly planVersion: PlanVersion;
  readonly stepKey: string;
  readonly attemptOrdinal: number;
  readonly verifiedPostconditions: readonly string[];
}

const TASK_STEP_COMPLETED_PAYLOAD_FIELDS = new Set([
  "planId", "planVersion", "stepKey", "attemptOrdinal", "verifiedPostconditions"
]);

/** Validates the exact Plan/Step/Attempt identity and completed postconditions. */
export function validateTaskStepCompletedEventPayload(
  payload: TaskStepCompletedEventPayload
): TaskStepCompletedEventPayload {
  assertPlainRecord(
    payload,
    TASK_STEP_COMPLETED_PAYLOAD_FIELDS,
    ["planId", "planVersion", "stepKey", "attemptOrdinal", "verifiedPostconditions"],
    "Invalid task.step.completed payload"
  );
  identifier(payload.planId, "PlanId");
  if (!Number.isSafeInteger(payload.planVersion) || payload.planVersion < 1) {
    throw new DomainError("INVALID_VALUE", "Invalid task.step.completed Plan version");
  }
  if (typeof payload.stepKey !== "string" || !/^[a-z][a-z0-9._-]{0,63}$/.test(payload.stepKey)) {
    throw new DomainError("INVALID_VALUE", "Invalid task.step.completed Step key");
  }
  if (!Number.isSafeInteger(payload.attemptOrdinal) || payload.attemptOrdinal < 1) {
    throw new DomainError("INVALID_VALUE", "Invalid task.step.completed Attempt ordinal");
  }
  const conditions = payload.verifiedPostconditions;
  if (!Array.isArray(conditions) || conditions.length === 0 || Object.getPrototypeOf(conditions) !== Array.prototype) {
    throw new DomainError("INVALID_VALUE", "Verified postconditions must be a plain array");
  }
  const keys = Reflect.ownKeys(conditions);
  if (keys.length !== conditions.length + 1 || !keys.includes("length")) {
    throw new DomainError("INVALID_VALUE", "Verified postconditions must be dense and undecorated");
  }
  const seen = new Set<string>();
  for (let index = 0; index < conditions.length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(conditions, String(index));
    const condition = descriptor && "value" in descriptor ? descriptor.value : undefined;
    if (!descriptor || !descriptor.enumerable || typeof condition !== "string" ||
        !condition.trim() || condition.length > 256 || /[\u0000-\u001f]/.test(condition) ||
        seen.has(condition)) {
      throw new DomainError("INVALID_VALUE", "Invalid or duplicate verified postcondition");
    }
    seen.add(condition);
  }
  return Object.freeze({
    planId: payload.planId,
    planVersion: payload.planVersion,
    stepKey: payload.stepKey,
    attemptOrdinal: payload.attemptOrdinal,
    verifiedPostconditions: Object.freeze([...conditions])
  });
}

/** Trusted event facts plus the Task's previously persisted event cursor. */
export interface TaskStepCompletedEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_STEP_COMPLETED_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

function validateStepCompletionEvidence(
  evidence: OutcomeEvidence,
  requiredPostconditions: readonly string[]
): readonly string[] {
  assertPlainRecord(
    evidence,
    new Set(["postconditionsVerified", "reconciliationVerified"]),
    ["postconditionsVerified"],
    "Invalid Step completion evidence"
  );
  if (evidence.reconciliationVerified !== undefined && typeof evidence.reconciliationVerified !== "boolean") {
    throw new DomainError("INVALID_VALUE", "Invalid Step reconciliation evidence");
  }
  const map = evidence.postconditionsVerified;
  if (map === null || typeof map !== "object" || Array.isArray(map)) {
    throw new DomainError("INVALID_VALUE", "Step postcondition evidence must be a plain record");
  }
  const prototype = Object.getPrototypeOf(map);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new DomainError("INVALID_VALUE", "Step postcondition evidence must be a plain record");
  }
  for (const key of Reflect.ownKeys(map)) {
    const descriptor = Object.getOwnPropertyDescriptor(map, key);
    if (typeof key !== "string" || !key.trim() || key.length > 256 ||
        /[\u0000-\u001f]/.test(key) || !descriptor || !descriptor.enumerable ||
        !("value" in descriptor) || typeof descriptor.value !== "boolean") {
      throw new DomainError("INVALID_VALUE", "Malformed Step postcondition evidence entry");
    }
  }
  if (requiredPostconditions.length === 0 ||
      !requiredPostconditions.every(condition =>
        Object.prototype.hasOwnProperty.call(map, condition) && map[condition] === true
      )) {
    throw new DomainError("PREMATURE_SUCCESS", "Every Step postcondition must have verified evidence before completion");
  }
  return Object.freeze([...requiredPostconditions]);
}

/**
 * Builds task.step.completed only when a succeeded Attempt and explicit
 * postcondition evidence support the exact verifying -> succeeded Step transition.
 * A trusted verifier must establish the evidence before invoking this pure-domain
 * builder; boolean claims supplied by an untrusted worker are not proof.
 */
export function createTaskStepCompletedEvent(
  task: Task,
  beforePlan: ExecutionPlan,
  afterPlan: ExecutionPlan,
  stepId: StepId,
  attempt: Attempt,
  evidence: OutcomeEvidence,
  context: TaskStepCompletedEventContext
): CanonicalTaskEvent {
  validateTaskAggregate(task);
  validateExecutionPlan(beforePlan);
  validateExecutionPlan(afterPlan);
  validateAttemptConsistency(task, beforePlan, [attempt]);
  assertPlainRecord(
    context,
    TASK_STEP_COMPLETED_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.step.completed event context"
  );

  if (
    task.status !== "running" ||
    !task.activePlanId ||
    !task.activePlanVersion ||
    task.activePlanId !== beforePlan.id ||
    task.activePlanVersion !== beforePlan.version ||
    beforePlan.taskId !== task.id ||
    afterPlan.taskId !== task.id ||
    afterPlan.id !== beforePlan.id ||
    afterPlan.version !== beforePlan.version ||
    beforePlan.activatedAt === undefined ||
    afterPlan.activatedAt !== beforePlan.activatedAt ||
    attempt.status !== "succeeded" ||
    attempt.stepId !== stepId ||
    attempt.updatedAt > context.occurredAt ||
    !Object.isFrozen(attempt) ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== task.lastEventSequence ||
    context.previousSequence >= Number.MAX_SAFE_INTEGER ||
    context.occurredAt < task.updatedAt ||
    context.occurredAt < beforePlan.activatedAt ||
    afterPlan === beforePlan ||
    !Object.isFrozen(afterPlan) ||
    !Object.isFrozen(afterPlan.steps)
  ) {
    throw new DomainError("INVALID_VALUE", "task.step.completed requires the current running Task, succeeded Attempt, activated Plan, and current event cursor");
  }

  const beforeStep = beforePlan.steps.find(step => step.id === stepId);
  if (!beforeStep || beforeStep.status !== "verifying") {
    throw new DomainError("INVALID_TRANSITION", "task.step.completed requires a Step in verifying state");
  }
  const verifiedPostconditions = validateStepCompletionEvidence(evidence, beforeStep.postconditions);
  const expected = transitionStep(beforePlan, stepId, "succeeded");
  if (JSON.stringify(afterPlan) !== JSON.stringify(expected)) {
    throw new DomainError("INVALID_VALUE", "task.step.completed requires the exact verifying-to-succeeded Step transition");
  }
  if (context.actorType === "principal" && context.actorId !== task.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  const payload = validateTaskStepCompletedEventPayload({
    planId: beforePlan.id,
    planVersion: beforePlan.version,
    stepKey: beforeStep.key,
    attemptOrdinal: attempt.ordinal,
    verifiedPostconditions
  });

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.step.completed",
    schemaVersion: 1,
    taskId: task.id,
    accountId: task.accountId,
    workspaceId: task.workspaceId ?? null,
    stepId,
    attemptId: attempt.id,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload, verifiedPostconditions: [...payload.verifiedPostconditions] }
  }, context.previousSequence);
}


/** Version 1 payload for a Step failure tied to a failed execution Attempt. */
export interface TaskStepFailedEventPayload {
  readonly planId: PlanId;
  readonly planVersion: PlanVersion;
  readonly stepKey: string;
  readonly attemptOrdinal: number;
  readonly failureCode: string | null;
}

const TASK_STEP_FAILED_PAYLOAD_FIELDS = new Set([
  "planId", "planVersion", "stepKey", "attemptOrdinal", "failureCode"
]);

/** Validates bounded failure facts without exposing diagnostic references or raw logs. */
export function validateTaskStepFailedEventPayload(
  payload: TaskStepFailedEventPayload
): TaskStepFailedEventPayload {
  assertPlainRecord(
    payload,
    TASK_STEP_FAILED_PAYLOAD_FIELDS,
    ["planId", "planVersion", "stepKey", "attemptOrdinal", "failureCode"],
    "Invalid task.step.failed payload"
  );
  identifier(payload.planId, "PlanId");
  if (!Number.isSafeInteger(payload.planVersion) || payload.planVersion < 1) {
    throw new DomainError("INVALID_VALUE", "Invalid task.step.failed Plan version");
  }
  if (typeof payload.stepKey !== "string" || !/^[a-z][a-z0-9._-]{0,63}$/.test(payload.stepKey)) {
    throw new DomainError("INVALID_VALUE", "Invalid task.step.failed Step key");
  }
  if (!Number.isSafeInteger(payload.attemptOrdinal) || payload.attemptOrdinal < 1) {
    throw new DomainError("INVALID_VALUE", "Invalid task.step.failed Attempt ordinal");
  }
  if (payload.failureCode !== null && (
    typeof payload.failureCode !== "string" ||
    !payload.failureCode.trim() ||
    payload.failureCode.length > 128 ||
    Array.from(payload.failureCode).some(character => character.charCodeAt(0) <= 31)
  )) {
    throw new DomainError("INVALID_VALUE", "Invalid task.step.failed failure code");
  }
  return Object.freeze({ ...payload });
}

/** Trusted event facts plus the Task's previously persisted event cursor. */
export interface TaskStepFailedEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_STEP_FAILED_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Builds task.step.failed only from an exact running/waiting/verifying -> failed
 * Step transition and its matching failed Attempt. A trusted execution adapter
 * must establish the failure outcome before invoking this pure-domain builder;
 * timeout, cancellation, and abandonment are deliberately not conflated with
 * Attempt failure. Diagnostic references and raw logs are not copied into events.
 */
export function createTaskStepFailedEvent(
  task: Task,
  beforePlan: ExecutionPlan,
  afterPlan: ExecutionPlan,
  stepId: StepId,
  attempt: Attempt,
  context: TaskStepFailedEventContext
): CanonicalTaskEvent {
  validateTaskAggregate(task);
  validateExecutionPlan(beforePlan);
  validateExecutionPlan(afterPlan);
  validateAttemptConsistency(task, beforePlan, [attempt]);
  assertPlainRecord(
    context,
    TASK_STEP_FAILED_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.step.failed event context"
  );

  if (
    task.status !== "running" ||
    !task.activePlanId ||
    !task.activePlanVersion ||
    task.activePlanId !== beforePlan.id ||
    task.activePlanVersion !== beforePlan.version ||
    beforePlan.taskId !== task.id ||
    afterPlan.taskId !== task.id ||
    afterPlan.id !== beforePlan.id ||
    afterPlan.version !== beforePlan.version ||
    beforePlan.activatedAt === undefined ||
    afterPlan.activatedAt !== beforePlan.activatedAt ||
    attempt.status !== "failed" ||
    attempt.stepId !== stepId ||
    attempt.updatedAt > context.occurredAt ||
    !Object.isFrozen(attempt) ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== task.lastEventSequence ||
    context.previousSequence >= Number.MAX_SAFE_INTEGER ||
    context.occurredAt < task.updatedAt ||
    context.occurredAt < beforePlan.activatedAt ||
    afterPlan === beforePlan ||
    !Object.isFrozen(afterPlan) ||
    !Object.isFrozen(afterPlan.steps)
  ) {
    throw new DomainError("INVALID_VALUE", "task.step.failed requires the current running Task, failed Attempt, activated Plan, and current event cursor");
  }

  const beforeStep = beforePlan.steps.find(step => step.id === stepId);
  if (!beforeStep || !["running", "waiting", "verifying"].includes(beforeStep.status)) {
    throw new DomainError("INVALID_TRANSITION", "task.step.failed requires an executing Step");
  }
  const expected = transitionStep(beforePlan, stepId, "failed");
  if (JSON.stringify(afterPlan) !== JSON.stringify(expected)) {
    throw new DomainError("INVALID_VALUE", "task.step.failed requires the exact transition to failed");
  }
  if (context.actorType === "principal" && context.actorId !== task.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  const payload = validateTaskStepFailedEventPayload({
    planId: beforePlan.id,
    planVersion: beforePlan.version,
    stepKey: beforeStep.key,
    attemptOrdinal: attempt.ordinal,
    failureCode: attempt.failureCode ?? null
  });

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.step.failed",
    schemaVersion: 1,
    taskId: task.id,
    accountId: task.accountId,
    workspaceId: task.workspaceId ?? null,
    stepId,
    attemptId: attempt.id,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}


/** Version 1 payload for a Task entering the terminal expired state. */
export interface TaskExpiredEventPayload {
  readonly reason: string;
}

const TASK_EXPIRED_PAYLOAD_FIELDS = new Set(["reason"]);

/** Validates the bounded reason for Task expiration. */
export function validateTaskExpiredEventPayload(
  payload: TaskExpiredEventPayload
): TaskExpiredEventPayload {
  assertPlainRecord(
    payload,
    TASK_EXPIRED_PAYLOAD_FIELDS,
    ["reason"],
    "Invalid task.expired payload"
  );
  if (
    typeof payload.reason !== "string" ||
    !payload.reason.trim() ||
    payload.reason.length > 512 ||
    Array.from(payload.reason).some(character => character.charCodeAt(0) <= 31)
  ) {
    throw new DomainError("INVALID_VALUE", "Invalid task.expired reason");
  }
  return Object.freeze({ reason: payload.reason });
}

/** Trusted event facts plus the previously persisted per-Task event cursor. */
export interface TaskExpiredEventContext {
  readonly eventId: TaskEventId;
  readonly occurredAt: Timestamp;
  readonly actorType: CanonicalEventActorType;
  readonly actorId: string;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly previousSequence: number;
}

const TASK_EXPIRED_CONTEXT_FIELDS = new Set([
  "eventId", "occurredAt", "actorType", "actorId", "correlationId", "causationId", "previousSequence"
]);

/**
 * Builds task.expired only for an exact validated transition into the terminal
 * expired state. The reason records why the Task expired; it does not invent
 * an expiry deadline or imply that an external side effect was reversed.
 * Persistence must atomically append this event and advance lastEventSequence.
 */
export function createTaskExpiredEvent(
  before: Task,
  after: Task,
  context: TaskExpiredEventContext,
  reason: string
): CanonicalTaskEvent {
  validateTaskAggregate(before);
  validateTaskAggregate(after);
  assertPlainRecord(
    context,
    TASK_EXPIRED_CONTEXT_FIELDS,
    ["eventId", "occurredAt", "actorType", "actorId", "correlationId", "previousSequence"],
    "Invalid task.expired event context"
  );

  if (
    after.status !== "expired" ||
    !Object.isFrozen(after) ||
    !Number.isSafeInteger(context.previousSequence) ||
    context.previousSequence < 0 ||
    context.previousSequence !== before.lastEventSequence ||
    after.lastEventSequence !== before.lastEventSequence ||
    context.previousSequence >= Number.MAX_SAFE_INTEGER
  ) {
    throw new DomainError("INVALID_VALUE", "task.expired requires an exact terminal transition and the current event cursor");
  }

  const payload = validateTaskExpiredEventPayload({ reason });
  const expected = transitionTask(before, {
    to: "expired",
    expectedRevision: before.revision,
    at: context.occurredAt,
    reason: payload.reason
  });
  const actualEntries = Object.entries(after).sort(([a], [b]) => a.localeCompare(b));
  const expectedEntries = Object.entries(expected).sort(([a], [b]) => a.localeCompare(b));
  if (
    actualEntries.length !== expectedEntries.length ||
    actualEntries.some(([key, value], index) =>
      key !== expectedEntries[index][0] || value !== expectedEntries[index][1]
    )
  ) {
    throw new DomainError("INVALID_VALUE", "task.expired must describe the exact validated Task transition");
  }
  if (context.actorType === "principal" && context.actorId !== before.principalId) {
    throw new DomainError("INVALID_VALUE", "Principal actor must match the Task creator");
  }

  return validateCanonicalTaskEvent({
    eventId: context.eventId,
    eventType: "task.expired",
    schemaVersion: 1,
    taskId: after.id,
    accountId: after.accountId,
    workspaceId: after.workspaceId ?? null,
    sequence: positiveInteger(context.previousSequence + 1, "EventSequence") as Sequence,
    occurredAt: context.occurredAt,
    actorType: context.actorType,
    actorId: context.actorId,
    correlationId: context.correlationId,
    ...(context.causationId !== undefined ? { causationId: context.causationId } : {}),
    dataClassification: "internal",
    payload: { ...payload }
  }, context.previousSequence);
}
