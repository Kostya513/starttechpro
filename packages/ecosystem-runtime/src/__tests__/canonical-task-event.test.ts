import { describe, expect, it } from "vitest";
import { DomainError } from "../errors.js";
import { identifier, positiveInteger, timestamp, type Sequence } from "../primitives.js";
import {
  CANONICAL_TASK_EVENT_TYPES,
  validateCanonicalTaskEvent,
  type CanonicalTaskEvent
} from "../canonical-task-event.js";

const occurredAt = timestamp("2026-12-22T10:00:00.000Z");
const id = <T extends string>(value: string, kind: T) => identifier(value, kind);
const validEvent = (overrides: Record<string, unknown> = {}) => ({
  eventId: id("event-1", "TaskEventId"),
  eventType: "task.requested",
  schemaVersion: 1,
  taskId: id("task-1", "TaskId"),
  accountId: id("account-1", "AccountId"),
  workspaceId: id("workspace-1", "WorkspaceId"),
  sequence: positiveInteger(1, "EventSequence") as Sequence,
  occurredAt,
  actorType: "principal",
  actorId: "principal-1",
  correlationId: id("correlation-1", "CorrelationId"),
  dataClassification: "internal",
  payload: { request: { title: "Create a website" }, labels: ["website", "production"] },
  ...overrides
}) as CanonicalTaskEvent;

describe("Canonical Task event envelope", () => {
  it("accepts the complete canonical event vocabulary", () => {
    expect(CANONICAL_TASK_EVENT_TYPES).toHaveLength(23);
    for (const eventType of CANONICAL_TASK_EVENT_TYPES) {
      expect(validateCanonicalTaskEvent(validEvent({ eventType }), 0).eventType).toBe(eventType);
    }
  });

  it("validates contiguous per-Task sequence and rejects gaps or invalid cursors", () => {
    expect(validateCanonicalTaskEvent(validEvent(), 0).sequence).toBe(1);
    expect(validateCanonicalTaskEvent(validEvent({ sequence: 8 }), 7).sequence).toBe(8);
    expect(() => validateCanonicalTaskEvent(validEvent({ sequence: 3 }), 1)).toThrow(DomainError);
    expect(() => validateCanonicalTaskEvent(validEvent(), -1)).toThrow(DomainError);
    expect(() => validateCanonicalTaskEvent(validEvent(), 1.5)).toThrow(DomainError);
  });

  it("supports optional Workspace, Step, Attempt and Causation scope fields", () => {
    const withoutOptionalScope = validEvent();
    delete (withoutOptionalScope as unknown as Record<string, unknown>).workspaceId;
    expect(validateCanonicalTaskEvent(withoutOptionalScope, 0).workspaceId).toBeUndefined();

    const event = validEvent({
      workspaceId: null,
      stepId: id("step-1", "StepId"),
      attemptId: id("attempt-1", "AttemptId"),
      causationId: id("cause-1", "CausationId")
    });
    const validated = validateCanonicalTaskEvent(event, 0);
    expect(validated.workspaceId).toBeNull();
    expect(validated.stepId).toBe("step-1");
    expect(validated.attemptId).toBe("attempt-1");
    expect(validated.causationId).toBe("cause-1");
  });

  it("preserves the domain actor mapping and validates actor and classification vocabularies", () => {
    for (const actorType of ["principal", "worker", "device", "system"] as const) {
      expect(validateCanonicalTaskEvent(validEvent({ actorType }), 0).actorType).toBe(actorType);
    }
    for (const dataClassification of ["public", "internal", "sensitive"] as const) {
      expect(validateCanonicalTaskEvent(validEvent({ dataClassification }), 0).dataClassification).toBe(dataClassification);
    }
    expect(() => validateCanonicalTaskEvent(validEvent({ actorType: "service" }), 0)).toThrow(DomainError);
    expect(() => validateCanonicalTaskEvent(validEvent({ dataClassification: "secret" }), 0)).toThrow(DomainError);
    expect(() => validateCanonicalTaskEvent(validEvent({ actorId: "" }), 0)).toThrow(DomainError);
  });

  it("rejects unsupported event names, invalid versions and malformed identifiers", () => {
    expect(() => validateCanonicalTaskEvent(validEvent({ eventType: "task.created" }), 0)).toThrow(DomainError);
    expect(() => validateCanonicalTaskEvent(validEvent({ schemaVersion: 0 }), 0)).toThrow(DomainError);
    expect(() => validateCanonicalTaskEvent(validEvent({ schemaVersion: 1.5 }), 0)).toThrow(DomainError);
    expect(() => validateCanonicalTaskEvent(validEvent({ taskId: "bad id" }), 0)).toThrow(DomainError);
    expect(() => validateCanonicalTaskEvent(validEvent({ occurredAt: "not-a-timestamp" }), 0)).toThrow(DomainError);
  });

  it("rejects unknown keys, symbols, accessors, hidden fields and non-plain records", () => {
    expect(() => validateCanonicalTaskEvent(validEvent({ unexpected: true }), 0)).toThrow(DomainError);

    const withSymbol = validEvent() as CanonicalTaskEvent & Record<symbol, unknown>;
    withSymbol[Symbol("unexpected")] = true;
    expect(() => validateCanonicalTaskEvent(withSymbol, 0)).toThrow(DomainError);

    const withGetter = validEvent() as unknown as Record<string, unknown>;
    Object.defineProperty(withGetter, "actorId", { enumerable: true, get: () => "principal-1" });
    expect(() => validateCanonicalTaskEvent(withGetter as unknown as CanonicalTaskEvent, 0)).toThrow(DomainError);

    const withHiddenField = validEvent() as unknown as Record<string, unknown>;
    Object.defineProperty(withHiddenField, "actorId", { enumerable: false, value: "principal-1" });
    expect(() => validateCanonicalTaskEvent(withHiddenField as unknown as CanonicalTaskEvent, 0)).toThrow(DomainError);

    const nonPlain = Object.assign(Object.create({ inherited: true }), validEvent());
    expect(() => validateCanonicalTaskEvent(nonPlain as CanonicalTaskEvent, 0)).toThrow(DomainError);
  });

  it("validates JSON payloads and returns a deeply frozen envelope", () => {
    const validated = validateCanonicalTaskEvent(validEvent(), 0);
    expect(Object.isFrozen(validated)).toBe(true);
    expect(Object.isFrozen(validated.payload)).toBe(true);
    expect(Object.isFrozen((validated.payload as { request: object }).request)).toBe(true);
    expect(Object.isFrozen((validated.payload as { labels: unknown[] }).labels)).toBe(true);

    expect(() => validateCanonicalTaskEvent(validEvent({ payload: undefined }), 0)).toThrow(DomainError);
    expect(() => validateCanonicalTaskEvent(validEvent({ payload: { nested: Number.NaN } }), 0)).toThrow(DomainError);
  });
});
