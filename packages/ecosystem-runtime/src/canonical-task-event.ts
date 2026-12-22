import { DomainError } from "./errors.js";
import { freezeJsonValue, validateJsonValue, type JsonValue } from "./json-value.js";
import {
  identifier, positiveInteger, timestamp,
  type AccountId, type AttemptId, type CausationId, type CorrelationId,
  type Sequence, type StepId, type TaskEventId, type TaskId, type Timestamp, type WorkspaceId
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

export interface CanonicalEventActor {
  readonly type: CanonicalEventActorType;
  readonly id: string;
}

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
  readonly actor: CanonicalEventActor;
  readonly correlationId: CorrelationId;
  readonly causationId?: CausationId;
  readonly dataClassification: EventDataClassification;
  readonly payload: JsonValue;
}

const EVENT_TYPES = new Set<string>(CANONICAL_TASK_EVENT_TYPES);
const EVENT_FIELDS = new Set([
  "eventId", "eventType", "schemaVersion", "taskId", "accountId", "workspaceId",
  "stepId", "attemptId", "sequence", "occurredAt", "actor", "correlationId",
  "causationId", "dataClassification", "payload"
]);
const ACTOR_FIELDS = new Set(["type", "id"]);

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

function validateActor(actor: CanonicalEventActor): CanonicalEventActor {
  assertPlainRecord(actor, ACTOR_FIELDS, ["type", "id"], "Invalid canonical event actor");
  if (!["principal", "worker", "device", "system"].includes(String(actor.type))) {
    throw new DomainError("INVALID_VALUE", "Unsupported canonical event actor type");
  }
  identifier(actor.id, "EventActorId");
  return Object.freeze({ type: actor.type, id: actor.id });
}

/**
 * Validates the canonical envelope and contiguous per-Task sequence.
 * Event-specific payload schemas are layered on this envelope separately.
 */
export function validateCanonicalTaskEvent(event: CanonicalTaskEvent, previousSequence: number): CanonicalTaskEvent {
  assertPlainRecord(event, EVENT_FIELDS, [
    "eventId", "eventType", "schemaVersion", "taskId", "accountId", "sequence",
    "occurredAt", "actor", "correlationId", "dataClassification", "payload"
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
  if (!["public", "internal", "sensitive"].includes(String(event.dataClassification))) {
    throw new DomainError("INVALID_VALUE", "Invalid canonical event data classification");
  }

  identifier(event.eventId, "TaskEventId");
  identifier(event.taskId, "TaskId");
  identifier(event.accountId, "AccountId");
  identifier(event.correlationId, "CorrelationId");
  if (event.causationId !== undefined) identifier(event.causationId, "CausationId");
  if (event.workspaceId !== undefined && event.workspaceId !== null) identifier(event.workspaceId, "WorkspaceId");
  if (event.stepId !== undefined) identifier(event.stepId, "StepId");
  if (event.attemptId !== undefined) identifier(event.attemptId, "AttemptId");
  timestamp(event.occurredAt);
  const actor = validateActor(event.actor);
  validateJsonValue(event.payload);

  return Object.freeze({
    ...event,
    actor,
    payload: freezeJsonValue(event.payload),
    sequence: positiveInteger(event.sequence, "EventSequence") as Sequence
  });
}
