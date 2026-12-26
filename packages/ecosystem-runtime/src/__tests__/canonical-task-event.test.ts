import { describe, expect, it } from "vitest";
import { DomainError } from "../errors.js";
import { createTask, type Task } from "../task.js";
import { identifier, positiveInteger, timestamp, type Sequence, type PlanVersion } from "../primitives.js";
import { transitionTask } from "../task-state-machine.js";
import { createExecutionPlan, activateExecutionPlan, type ExecutionPlan } from "../execution-plan.js";
import { transitionStep } from "../step-state-machine.js";
import { recordAttempt, transitionAttempt, type Attempt } from "../attempt.js";
import { validateTaskStepCompletedEventPayload, createTaskStepCompletedEvent } from "../canonical-task-event.js";
import { createTaskVerificationPassedEvent, validateTaskVerificationPassedEventPayload } from "../canonical-task-event.js";
import { createTaskVerificationFailedEvent, validateTaskVerificationFailedEventPayload } from "../canonical-task-event.js";
import { createTaskSucceededEvent, validateTaskSucceededEventPayload } from "../canonical-task-event.js";
import { createTaskPartiallySucceededEvent, validateTaskPartiallySucceededEventPayload } from "../canonical-task-event.js";
import { createTaskExpiredEvent, validateTaskExpiredEventPayload } from "../canonical-task-event.js";
import type { OutcomeEvidence } from "../outcome.js";
import { activateTaskPlan } from "../task-state-machine.js";
import {
  CANONICAL_TASK_EVENT_TYPES,
  validateCanonicalTaskEvent,
  validateTaskRequestedEventPayload,
  createTaskRequestedEvent,
  createTaskPlanningStartedEvent,
  createTaskPlanCreatedEvent,
  createTaskReplannedEvent,
  validateTaskPlanCreatedEventPayload,
  createTaskStartedEvent,
  createTaskVerificationStartedEvent,
  validateTaskVerificationStartedEventPayload,
  createTaskWaitingEvent,
  validateTaskWaitingEventPayload,
  createTaskQueuedEvent,
  validateTaskQueuedEventPayload,
  createTaskRetryingEvent,
  validateTaskRetryingEventPayload,
  createTaskCancellingEvent,
  validateTaskCancellingEventPayload,
  createTaskFailedEvent,
  validateTaskFailedEventPayload,
  createTaskCancelledEvent,
  validateTaskCancelledEventPayload,
  createTaskCancelRequestedEvent,
  validateTaskCancelRequestedEventPayload,
  createTaskStepStartedEvent,
  validateTaskStepStartedEventPayload,
  createTaskStepFailedEvent,
  validateTaskStepFailedEventPayload,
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
    expect(() => validateCanonicalTaskEvent(validEvent({ actorId: "" }), 0)).toThrow(TypeError);
  });

  it("rejects unsupported event names, invalid versions and malformed identifiers", () => {
    expect(() => validateCanonicalTaskEvent(validEvent({ eventType: "task.created" }), 0)).toThrow(DomainError);
    expect(() => validateCanonicalTaskEvent(validEvent({ schemaVersion: 0 }), 0)).toThrow(DomainError);
    expect(() => validateCanonicalTaskEvent(validEvent({ schemaVersion: 1.5 }), 0)).toThrow(DomainError);
    expect(() => validateCanonicalTaskEvent(validEvent({ taskId: "bad id" }), 0)).toThrow(TypeError);
    expect(() => validateCanonicalTaskEvent(validEvent({ occurredAt: "not-a-timestamp" }), 0)).toThrow(TypeError);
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


describe("task.requested event payload", () => {
  const validPayload = (overrides: Record<string, unknown> = {}) => ({
    projectId: id("project-1", "ProjectId"),
    requestDigest: "a".repeat(64),
    requestReference: "request:website-001",
    ...overrides
  });

  it("accepts a valid project scope and a null project scope", () => {
    expect(validateTaskRequestedEventPayload(validPayload()).projectId).toBe("project-1");
    expect(validateTaskRequestedEventPayload(validPayload({ projectId: null })).projectId).toBeNull();
  });

  it("accepts hexadecimal request digests from 32 through 128 characters", () => {
    for (const length of [32, 64, 128]) {
      const digest = "a".repeat(length);
      expect(validateTaskRequestedEventPayload(validPayload({ requestDigest: digest })).requestDigest).toBe(digest);
    }
    expect(validateTaskRequestedEventPayload(validPayload({ requestDigest: "A".repeat(32) })).requestDigest).toBe("A".repeat(32));
  });

  it("rejects malformed request digests and invalid project identifiers", () => {
    for (const requestDigest of ["", "a".repeat(31), "a".repeat(129), "g".repeat(32), "a".repeat(31) + "!"]) {
      expect(() => validateTaskRequestedEventPayload(validPayload({ requestDigest }))).toThrow(DomainError);
    }
    expect(() => validateTaskRequestedEventPayload(validPayload({ projectId: "bad project" }))).toThrow(TypeError);
  });

  it("accepts null or bounded non-empty request references", () => {
    expect(validateTaskRequestedEventPayload(validPayload({ requestReference: null })).requestReference).toBeNull();
    expect(validateTaskRequestedEventPayload(validPayload({ requestReference: "  ref-1  " })).requestReference).toBe("  ref-1  ");
    expect(validateTaskRequestedEventPayload(validPayload({ requestReference: "r".repeat(256) })).requestReference).toHaveLength(256);
  });

  it("rejects empty, whitespace-only, oversized and control-character references", () => {
    for (const requestReference of ["", "   ", "r".repeat(257), "ref\u0000x", "ref\u001fx"]) {
      expect(() => validateTaskRequestedEventPayload(validPayload({ requestReference }))).toThrow(DomainError);
    }
  });

  it("rejects unknown keys, symbols, accessors, hidden fields and non-plain records", () => {
    expect(() => validateTaskRequestedEventPayload(validPayload({ unexpected: true }) as never)).toThrow(DomainError);

    const withSymbol = validPayload() as Record<string | symbol, unknown>;
    withSymbol[Symbol("unexpected")] = true;
    expect(() => validateTaskRequestedEventPayload(withSymbol as never)).toThrow(DomainError);

    const withGetter = validPayload() as Record<string, unknown>;
    Object.defineProperty(withGetter, "requestReference", { enumerable: true, get: () => "request:website-001" });
    expect(() => validateTaskRequestedEventPayload(withGetter as never)).toThrow(DomainError);

    const withHiddenField = validPayload() as Record<string, unknown>;
    Object.defineProperty(withHiddenField, "requestReference", { enumerable: false, value: "request:website-001" });
    expect(() => validateTaskRequestedEventPayload(withHiddenField as never)).toThrow(DomainError);

    const nonPlain = Object.assign(Object.create({ inherited: true }), validPayload());
    expect(() => validateTaskRequestedEventPayload(nonPlain as never)).toThrow(DomainError);
  });

  it("returns an immutable validated payload", () => {
    const validated = validateTaskRequestedEventPayload(validPayload());
    expect(Object.isFrozen(validated)).toBe(true);
    expect(() => { (validated as { requestDigest: string }).requestDigest = "b".repeat(64); }).toThrow(TypeError);
  });
});


describe("createTaskRequestedEvent", () => {
  const makeTask = (overrides: Record<string, unknown> = {}) => createTask({
    id: id("task-builder-1", "TaskId"),
    principalId: id("principal-1", "PrincipalId"),
    accountId: id("account-1", "AccountId"),
    workspaceId: id("workspace-1", "WorkspaceId"),
    projectId: id("project-1", "ProjectId"),
    createdAt: occurredAt,
    requestDigest: "b".repeat(64),
    requestReference: "request:builder-001",
    ...overrides
  } as Parameters<typeof createTask>[0]);

  const context = (overrides: Record<string, unknown> = {}) => ({
    eventId: id("event-builder-1", "TaskEventId"),
    occurredAt,
    actorType: "principal" as const,
    actorId: "principal-1",
    correlationId: id("correlation-builder-1", "CorrelationId"),
    ...overrides
  });

  it("builds the initial event from immutable Task ownership and request scope", () => {
    const task = makeTask();
    const event = createTaskRequestedEvent(task, context());

    expect(event.eventType).toBe("task.requested");
    expect(event.schemaVersion).toBe(1);
    expect(event.taskId).toBe(task.id);
    expect(event.accountId).toBe(task.accountId);
    expect(event.workspaceId).toBe(task.workspaceId);
    expect(event.sequence).toBe(1);
    expect(event.occurredAt).toBe(task.createdAt);
    expect(event.payload).toEqual({
      projectId: task.projectId,
      requestDigest: task.requestDigest,
      requestReference: task.requestReference
    });
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("preserves absent optional Workspace and Project scope as null in the payload", () => {
    const task = makeTask({ workspaceId: undefined, projectId: undefined, requestReference: undefined });
    const event = createTaskRequestedEvent(task, context());
    expect(event.workspaceId).toBeNull();
    expect(event.payload).toEqual({
      projectId: null,
      requestDigest: task.requestDigest,
      requestReference: null
    });
  });

  it("accepts trusted worker, device and system actors without remapping them", () => {
    const task = makeTask();
    for (const actorType of ["worker", "device", "system"] as const) {
      const event = createTaskRequestedEvent(task, context({ actorType, actorId: actorType + "-1" }));
      expect(event.actorType).toBe(actorType);
      expect(event.actorId).toBe(actorType + "-1");
    }
  });

  it("requires a principal actor to match the Task creator", () => {
    expect(() => createTaskRequestedEvent(makeTask(), context({ actorId: "another-principal" }))).toThrow(DomainError);
  });

  it("rejects Tasks that are not in the initial requested revision and event sequence", () => {
    const task = makeTask();
    for (const patch of [
      { status: "planning" },
      { revision: 1 },
      { lastEventSequence: 1 }
    ]) {
      expect(() => createTaskRequestedEvent({ ...task, ...patch } as Task, context())).toThrow(DomainError);
    }
  });

  it("requires the event occurrence timestamp to equal Task creation time", () => {
    expect(() => createTaskRequestedEvent(
      makeTask(),
      context({ occurredAt: timestamp("2026-12-22T10:00:01.000Z") })
    )).toThrow(DomainError);
  });

  it("rejects malformed context records and unsupported actor types", () => {
    const task = makeTask();
    expect(() => createTaskRequestedEvent(task, context({ unexpected: true }) as never)).toThrow(DomainError);
    expect(() => createTaskRequestedEvent(task, context({ actorType: "service" }) as never)).toThrow(DomainError);

    const withGetter = context() as Record<string, unknown>;
    Object.defineProperty(withGetter, "actorId", { enumerable: true, get: () => "principal-1" });
    expect(() => createTaskRequestedEvent(task, withGetter as never)).toThrow(DomainError);

    const withSymbol = context() as Record<string | symbol, unknown>;
    withSymbol[Symbol("unexpected")] = true;
    expect(() => createTaskRequestedEvent(task, withSymbol as never)).toThrow(DomainError);
  });
});


describe("createTaskPlanningStartedEvent", () => {
  const makeTask = (overrides: Record<string, unknown> = {}) => createTask({
    id: id("task-planning-1", "TaskId"),
    principalId: id("principal-1", "PrincipalId"),
    accountId: id("account-planning-1", "AccountId"),
    workspaceId: id("workspace-planning-1", "WorkspaceId"),
    projectId: id("project-1", "ProjectId"),
    createdAt: occurredAt,
    requestDigest: "c".repeat(64),
    requestReference: "request:planning-001",
    ...overrides
  } as Parameters<typeof createTask>[0]);

  const context = (overrides: Record<string, unknown> = {}) => ({
    eventId: id("event-planning-1", "TaskEventId"),
    occurredAt: timestamp("2026-12-22T10:01:00.000Z"),
    actorType: "worker" as const,
    actorId: "planner-worker-1",
    correlationId: id("correlation-planning-1", "CorrelationId"),
    previousSequence: 0,
    ...overrides
  });

  const transitionToPlanning = (task: Task, reason = "Planning has started") =>
    transitionTask(task, {
      to: "planning",
      expectedRevision: task.revision,
      at: timestamp("2026-12-22T10:01:00.000Z"),
      reason
    });

  it("builds the event from the exact requested-to-planning aggregate transition", () => {
    const before = makeTask();
    const after = transitionToPlanning(before);
    const event = createTaskPlanningStartedEvent(before, after, context(), "Planning has started");

    expect(event.eventType).toBe("task.planning.started");
    expect(event.schemaVersion).toBe(1);
    expect(event.taskId).toBe(before.id);
    expect(event.accountId).toBe(before.accountId);
    expect(event.workspaceId).toBe(before.workspaceId);
    expect(event.sequence).toBe(1);
    expect(event.occurredAt).toBe(context().occurredAt);
    expect(event.actorType).toBe("worker");
    expect(event.actorId).toBe("planner-worker-1");
    expect(event.payload).toEqual({ reason: "Planning has started" });
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("continues the per-Task event sequence from the aggregate cursor", () => {
    const before = { ...makeTask(), lastEventSequence: 5 } as Task;
    const after = transitionToPlanning(before);
    const event = createTaskPlanningStartedEvent(
      before,
      after,
      context({ previousSequence: 5 }),
      "Planning resumed from the current cursor"
    );

    expect(event.sequence).toBe(6);
    expect(event.taskId).toBe(before.id);
    expect(() => createTaskPlanningStartedEvent(
      before,
      after,
      context({ previousSequence: 4 }),
      "Planning resumed"
    )).toThrow(DomainError);
  });

  it("derives immutable Account and Workspace scope from the validated Task", () => {
    const before = makeTask();
    const after = transitionToPlanning(before);
    const event = createTaskPlanningStartedEvent(before, after, context(), "Planning started");

    expect(event.accountId).toBe("account-planning-1");
    expect(event.workspaceId).toBe("workspace-planning-1");
    expect(() => createTaskPlanningStartedEvent(
      before,
      { ...after, accountId: id("other-account", "AccountId") } as Task,
      context(),
      "Planning started"
    )).toThrow(DomainError);
    expect(() => createTaskPlanningStartedEvent(
      before,
      { ...after, workspaceId: id("other-workspace", "WorkspaceId") } as Task,
      context(),
      "Planning started"
    )).toThrow(DomainError);
  });

  it("rejects invalid source or destination states and fabricated transitions", () => {
    const requested = makeTask();
    const planning = transitionToPlanning(requested);
    const alreadyPlanning = transitionTask(planning, {
      to: "waiting",
      expectedRevision: planning.revision,
      at: timestamp("2026-12-22T10:02:00.000Z"),
      reason: "Waiting for input",
      waitingReason: "User input required"
    });

    expect(() => createTaskPlanningStartedEvent(planning, planning, context(), "Planning started")).toThrow(DomainError);
    expect(() => createTaskPlanningStartedEvent(requested, requested, context(), "Planning started")).toThrow(DomainError);
    expect(() => createTaskPlanningStartedEvent(requested, alreadyPlanning, context(), "Planning started")).toThrow(DomainError);
    expect(() => createTaskPlanningStartedEvent(
      requested,
      { ...planning, updatedAt: timestamp("2026-12-22T10:01:30.000Z") } as Task,
      context(),
      "Planning started"
    )).toThrow(DomainError);
  });

  it("requires a bounded non-empty reason without control characters", () => {
    const before = makeTask();
    const after = transitionToPlanning(before);
    for (const reason of ["", "   ", "r".repeat(513), "reason" + String.fromCharCode(0) + "invalid", "reason" + String.fromCharCode(31) + "invalid"]) {
      expect(() => createTaskPlanningStartedEvent(before, after, context(), reason)).toThrow(DomainError);
    }
    expect(createTaskPlanningStartedEvent(before, after, context(), "r".repeat(512)).payload).toEqual({
      reason: "r".repeat(512)
    });
  });

  it("accepts each canonical actor type and preserves actor identity", () => {
    const before = makeTask();
    const after = transitionToPlanning(before);
    for (const actorType of ["principal", "worker", "device", "system"] as const) {
      const event = createTaskPlanningStartedEvent(
        before,
        after,
        context({ actorType, actorId: actorType + "-actor" }),
        "Planning started"
      );
      expect(event.actorType).toBe(actorType);
      expect(event.actorId).toBe(actorType + "-actor");
    }
  });

  it("rejects malformed event context and invalid timestamps", () => {
    const before = makeTask();
    const after = transitionToPlanning(before);
    expect(() => createTaskPlanningStartedEvent(
      before,
      after,
      context({ unexpected: true }) as never,
      "Planning started"
    )).toThrow(DomainError);
    expect(() => createTaskPlanningStartedEvent(
      before,
      after,
      context({ actorType: "service" }) as never,
      "Planning started"
    )).toThrow(DomainError);
    expect(() => createTaskPlanningStartedEvent(
      before,
      after,
      context({ occurredAt: "not-a-timestamp" }) as never,
      "Planning started"
    )).toThrow(DomainError);
  });
});


describe("task.plan.created event payload", () => {
  const validPayload = (overrides: Record<string, unknown> = {}) => ({
    planId: id("plan-payload-1", "PlanId"),
    planVersion: positiveInteger(1, "PlanVersion") as PlanVersion,
    planSchemaVersion: 1,
    stepCount: 2,
    provenanceDigest: "d".repeat(64),
    ...overrides
  });

  it("accepts a valid compact immutable Plan reference", () => {
    const payload = validateTaskPlanCreatedEventPayload(validPayload());
    expect(payload).toEqual(validPayload());
    expect(Object.isFrozen(payload)).toBe(true);
  });

  it("rejects invalid identifiers, versions, counts and provenance digests", () => {
    expect(() => validateTaskPlanCreatedEventPayload(validPayload({ planId: "bad id" }) as never)).toThrow();
    for (const patch of [
      { planVersion: 0 }, { planVersion: 1.5 }, { planSchemaVersion: 0 },
      { planSchemaVersion: 2.5 }, { stepCount: 0 }, { stepCount: 1.5 },
      { provenanceDigest: "" }, { provenanceDigest: "g".repeat(64) },
      { provenanceDigest: "a".repeat(31) }, { provenanceDigest: "a".repeat(129) }
    ]) {
      expect(() => validateTaskPlanCreatedEventPayload(validPayload(patch) as never)).toThrow(DomainError);
    }
  });

  it("rejects unknown keys and non-plain payload records", () => {
    expect(() => validateTaskPlanCreatedEventPayload(validPayload({ unexpected: true }) as never)).toThrow(DomainError);
    const withSymbol = validPayload() as Record<string | symbol, unknown>;
    withSymbol[Symbol("unexpected")] = true;
    expect(() => validateTaskPlanCreatedEventPayload(withSymbol as never)).toThrow(DomainError);
    const withGetter = validPayload() as Record<string, unknown>;
    Object.defineProperty(withGetter, "stepCount", { enumerable: true, get: () => 2 });
    expect(() => validateTaskPlanCreatedEventPayload(withGetter as never)).toThrow(DomainError);
  });
});

describe("createTaskPlanCreatedEvent", () => {
  const planAt = timestamp("2026-12-22T10:01:00.000Z");
  const makeTask = (overrides: Record<string, unknown> = {}) => createTask({
    id: id("task-plan-created-1", "TaskId"),
    principalId: id("principal-plan-1", "PrincipalId"),
    accountId: id("account-plan-1", "AccountId"),
    workspaceId: id("workspace-plan-1", "WorkspaceId"),
    projectId: id("project-plan-1", "ProjectId"),
    createdAt: occurredAt,
    requestDigest: "e".repeat(64),
    requestReference: "request:plan-created-001",
    ...overrides
  } as Parameters<typeof createTask>[0]);

  const toPlanning = (task: Task) => transitionTask(task, {
    to: "planning",
    expectedRevision: task.revision,
    at: planAt,
    reason: "Planning has started"
  });

  const makePlan = (task: Task, overrides: Record<string, unknown> = {}) =>
    createExecutionPlan({
      id: id("plan-created-1", "PlanId"),
      taskId: task.id,
      version: positiveInteger(1, "PlanVersion") as PlanVersion,
      schemaVersion: 1,
      createdAt: planAt,
      steps: [{
        id: id("step-plan-1", "StepId"),
        key: "build.website",
        required: true,
        dependsOn: [],
        postconditions: ["Website build passes"],
        status: "pending"
      }],
      provenanceDigest: "f".repeat(64),
      ...overrides
    } as Parameters<typeof createExecutionPlan>[0]);

  const context = (overrides: Record<string, unknown> = {}) => ({
    eventId: id("event-plan-created-1", "TaskEventId"),
    occurredAt: planAt,
    actorType: "worker" as const,
    actorId: "planner-worker-1",
    correlationId: id("correlation-plan-created-1", "CorrelationId"),
    previousSequence: 0,
    ...overrides
  });

  it("builds the canonical event from the planning Task and immutable unactivated Plan", () => {
    const task = toPlanning(makeTask());
    const plan = makePlan(task);
    const event = createTaskPlanCreatedEvent(task, plan, context());

    expect(event).toMatchObject({
      eventType: "task.plan.created",
      schemaVersion: 1,
      taskId: task.id,
      accountId: task.accountId,
      workspaceId: task.workspaceId,
      sequence: 1,
      occurredAt: planAt,
      actorType: "worker",
      actorId: "planner-worker-1",
      dataClassification: "internal",
      payload: {
        planId: plan.id,
        planVersion: 1,
        planSchemaVersion: 1,
        stepCount: 1,
        provenanceDigest: plan.provenanceDigest
      }
    });
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("derives Task scope and sequence from the aggregate, rejecting a stale cursor", () => {
    const task = { ...toPlanning(makeTask()), lastEventSequence: 7 } as Task;
    const plan = makePlan(task);
    expect(createTaskPlanCreatedEvent(task, plan, context({ previousSequence: 7 })).sequence).toBe(8);
    expect(() => createTaskPlanCreatedEvent(task, plan, context({ previousSequence: 6 }))).toThrow(DomainError);
    expect(() => createTaskPlanCreatedEvent(task, plan, context({ previousSequence: 8 }))).toThrow(DomainError);
  });

  it("requires a planning Task, matching Plan owner, creation time and unactivated pending Steps", () => {
    const requested = makeTask();
    const planning = toPlanning(requested);
    const plan = makePlan(planning);
    expect(() => createTaskPlanCreatedEvent(requested, plan, context())).toThrow(DomainError);
    expect(() => createTaskPlanCreatedEvent(planning, makePlan(planning, {
      taskId: id("another-task", "TaskId")
    }), context())).toThrow(DomainError);
    expect(() => createTaskPlanCreatedEvent(planning, makePlan(planning, {
      createdAt: timestamp("2026-12-22T10:00:59.000Z")
    }), context())).toThrow(DomainError);
    expect(() => createTaskPlanCreatedEvent(planning, activateExecutionPlan(plan, undefined, planAt), context())).toThrow(DomainError);
    const nonPending = {
      ...plan,
      steps: [{ ...plan.steps[0], status: "ready" }]
    } as ExecutionPlan;
    expect(() => createTaskPlanCreatedEvent(planning, nonPending, context())).toThrow(DomainError);
  });

  it("rejects a non-initial version, an already-bound Task, and mutable Plan snapshots", () => {
    const task = toPlanning(makeTask());

    const laterVersion = makePlan(task, {
      version: positiveInteger(2, "PlanVersion") as PlanVersion
    });
    expect(() => createTaskPlanCreatedEvent(task, laterVersion, context())).toThrow(DomainError);

    const initialPlan = makePlan(task);
    const activatedPlan = activateExecutionPlan(initialPlan, undefined, planAt);
    const alreadyBoundTask = activateTaskPlan(task, activatedPlan, task.revision, planAt);
    expect(() => createTaskPlanCreatedEvent(alreadyBoundTask, initialPlan, context())).toThrow(DomainError);

    const mutableSnapshot = {
      ...initialPlan,
      steps: initialPlan.steps.map(step => ({
        ...step,
        dependsOn: [...step.dependsOn],
        postconditions: [...step.postconditions]
      })),
      topologicalOrder: [...initialPlan.topologicalOrder]
    } as ExecutionPlan;
    expect(() => createTaskPlanCreatedEvent(task, mutableSnapshot, context())).toThrow(DomainError);
  });

  it("requires principal actor identity to match the Task creator", () => {
    const task = toPlanning(makeTask());
    expect(() => createTaskPlanCreatedEvent(task, makePlan(task), context({
      actorType: "principal",
      actorId: "different-principal"
    }))).toThrow(DomainError);
    expect(createTaskPlanCreatedEvent(task, makePlan(task), context({
      actorType: "principal",
      actorId: "principal-plan-1"
    })).actorType).toBe("principal");
  });

  it("accepts each canonical non-principal actor and preserves identity", () => {
    const task = toPlanning(makeTask());
    for (const actorType of ["worker", "device", "system"] as const) {
      const event = createTaskPlanCreatedEvent(task, makePlan(task), context({
        actorType,
        actorId: actorType + "-actor"
      }));
      expect(event.actorType).toBe(actorType);
      expect(event.actorId).toBe(actorType + "-actor");
    }
  });

  it("rejects malformed event context", () => {
    const task = toPlanning(makeTask());
    const plan = makePlan(task);
    expect(() => createTaskPlanCreatedEvent(task, plan, context({ unexpected: true }) as never)).toThrow(DomainError);
    expect(() => createTaskPlanCreatedEvent(task, plan, context({ actorType: "service" }) as never)).toThrow(DomainError);
    expect(() => createTaskPlanCreatedEvent(task, plan, context({ occurredAt: "not-a-timestamp" }) as never)).toThrow(DomainError);
    expect(() => createTaskPlanCreatedEvent(task, plan, context({ actorId: "" }) as never)).toThrow();
    expect(() => createTaskPlanCreatedEvent(task, plan, context({ previousSequence: -1 }))).toThrow(DomainError);
  });
});

describe("createTaskStartedEvent", () => {
  const planAt = timestamp("2026-12-22T10:01:00.000Z");
  const startedAt = timestamp("2026-12-22T10:03:00.000Z");
  const queuedAt = timestamp("2026-12-22T10:02:00.000Z");
  const makeTask = (overrides: Record<string, unknown> = {}) => createTask({
    id: id("task-started-1", "TaskId"),
    principalId: id("principal-started-1", "PrincipalId"),
    accountId: id("account-started-1", "AccountId"),
    workspaceId: id("workspace-started-1", "WorkspaceId"),
    projectId: id("project-started-1", "ProjectId"),
    createdAt: occurredAt,
    requestDigest: "a".repeat(64),
    requestReference: "request:started-001",
    ...overrides
  } as Parameters<typeof createTask>[0]);

  const toQueued = (task: Task) => {
    const planning = transitionTask(task, {
      to: "planning",
      expectedRevision: task.revision,
      at: planAt,
      reason: "Planning has started"
    });
    const withPlan = {
      ...planning,
      activePlanId: id("plan-started-1", "PlanId"),
      activePlanVersion: positiveInteger(1, "PlanVersion") as PlanVersion
    } as Task;
    return transitionTask(withPlan, {
      to: "queued",
      expectedRevision: withPlan.revision,
      at: queuedAt,
      reason: "Plan is ready for execution"
    });
  };

  const context = (overrides: Record<string, unknown> = {}) => ({
    eventId: id("event-started-1", "TaskEventId"),
    occurredAt: startedAt,
    actorType: "worker" as const,
    actorId: "execution-worker-1",
    correlationId: id("correlation-started-1", "CorrelationId"),
    previousSequence: 0,
    ...overrides
  });

  const transitionToRunning = (task: Task, at = startedAt, reason = "Execution has started") =>
    transitionTask(task, {
      to: "running",
      expectedRevision: task.revision,
      at,
      reason
    });

  it("builds task.started from the exact queued-to-running transition and active Plan binding", () => {
    const before = toQueued(makeTask());
    const after = transitionToRunning(before);
    const event = createTaskStartedEvent(before, after, context(), "Execution has started");

    expect(event).toMatchObject({
      eventType: "task.started",
      schemaVersion: 1,
      taskId: before.id,
      accountId: before.accountId,
      workspaceId: before.workspaceId,
      sequence: 1,
      occurredAt: startedAt,
      actorType: "worker",
      actorId: "execution-worker-1",
      dataClassification: "internal",
      payload: {
        planId: before.activePlanId,
        planVersion: before.activePlanVersion,
        reason: "Execution has started"
      }
    });
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("continues the Task event cursor and rejects stale or exhausted sequences", () => {
    const before = { ...toQueued(makeTask()), lastEventSequence: 7 } as Task;
    const after = transitionToRunning(before);
    expect(createTaskStartedEvent(before, after, context({ previousSequence: 7 }), "Execution started").sequence).toBe(8);
    expect(() => createTaskStartedEvent(before, after, context({ previousSequence: 6 }), "Execution started")).toThrow(DomainError);
    expect(() => createTaskStartedEvent(before, after, context({ previousSequence: 8 }), "Execution started")).toThrow(DomainError);
    expect(() => createTaskStartedEvent(before, after, context({ previousSequence: Number.MAX_SAFE_INTEGER }), "Execution started")).toThrow(DomainError);
  });

  it("rejects non-queued sources, incorrect destinations and fabricated transitions", () => {
    const queued = toQueued(makeTask());
    const running = transitionToRunning(queued);
    expect(() => createTaskStartedEvent(running, running, context(), "Execution started")).toThrow(DomainError);
    expect(() => createTaskStartedEvent(queued, queued, context(), "Execution started")).toThrow(DomainError);
    expect(() => createTaskStartedEvent(queued, { ...running, revision: running.revision + 1 } as Task, context(), "Execution started")).toThrow(DomainError);
    expect(() => createTaskStartedEvent(queued, { ...running, updatedAt: queued.updatedAt } as Task, context(), "Execution started")).toThrow(DomainError);
  });

  it("requires a valid active Plan binding on the queued Task", () => {
    const planning = transitionTask(makeTask(), {
      to: "planning",
      expectedRevision: 0,
      at: planAt,
      reason: "Planning has started"
    });
    const queuedWithoutPlan = { ...planning, status: "queued" } as Task;
    const after = { ...queuedWithoutPlan, status: "running", revision: queuedWithoutPlan.revision + 1, updatedAt: startedAt } as Task;
    expect(() => createTaskStartedEvent(queuedWithoutPlan, after, context(), "Execution started")).toThrow(DomainError);

    const partialPlanBinding = { ...toQueued(makeTask()), activePlanVersion: undefined } as Task;
    expect(() => createTaskStartedEvent(partialPlanBinding, transitionToRunning(toQueued(makeTask())), context(), "Execution started")).toThrow(DomainError);
  });

  it("requires principal actor identity to match the Task creator", () => {
    const before = toQueued(makeTask());
    const after = transitionToRunning(before);
    expect(() => createTaskStartedEvent(before, after, context({
      actorType: "principal",
      actorId: "different-principal"
    }), "Execution started")).toThrow(DomainError);
    expect(createTaskStartedEvent(before, after, context({
      actorType: "principal",
      actorId: "principal-started-1"
    }), "Execution started").actorType).toBe("principal");
  });

  it("rejects malformed reasons and malformed event contexts", () => {
    const before = toQueued(makeTask());
    const after = transitionToRunning(before);
    for (const reason of ["", "   ", "r".repeat(513), "reason" + String.fromCharCode(0), "reason" + String.fromCharCode(31)]) {
      expect(() => createTaskStartedEvent(before, after, context(), reason)).toThrow(DomainError);
    }
    expect(() => createTaskStartedEvent(before, after, context({ unexpected: true }) as never, "Execution started")).toThrow(DomainError);
    expect(() => createTaskStartedEvent(before, after, context({ actorType: "service" }) as never, "Execution started")).toThrow(DomainError);
    expect(() => createTaskStartedEvent(before, after, context({ previousSequence: -1 }), "Execution started")).toThrow(DomainError);
    expect(() => createTaskStartedEvent(before, after, context({ occurredAt: "invalid" }) as never, "Execution started")).toThrow();
  });
});



describe("task.waiting event payload", () => {
  const validPayload = (overrides: Record<string, unknown> = {}) => ({
    reason: "Execution is paused",
    waitingReason: "Waiting for user approval",
    ...overrides
  });

  it("accepts bounded non-empty reasons and returns an immutable payload", () => {
    const payload = validateTaskWaitingEventPayload(validPayload());
    expect(payload).toEqual(validPayload());
    expect(Object.isFrozen(payload)).toBe(true);
    expect(validateTaskWaitingEventPayload(validPayload({
      reason: "r".repeat(512),
      waitingReason: "w".repeat(512)
    })).reason).toHaveLength(512);
  });

  it("rejects empty, whitespace-only, oversized and actual control characters", () => {
    const controlCharacters = [String.fromCharCode(0), String.fromCharCode(31)];
    for (const field of ["reason", "waitingReason"] as const) {
      for (const invalid of ["", "   ", "x".repeat(513), ...controlCharacters.map(char => "before" + char + "after")]) {
        expect(() => validateTaskWaitingEventPayload(validPayload({ [field]: invalid }))).toThrow(DomainError);
      }
    }
  });

  it("rejects unknown keys, symbols, accessors, hidden fields and non-plain records", () => {
    expect(() => validateTaskWaitingEventPayload(validPayload({ unexpected: true }) as never)).toThrow(DomainError);

    const withSymbol = validPayload() as Record<string | symbol, unknown>;
    withSymbol[Symbol("unexpected")] = true;
    expect(() => validateTaskWaitingEventPayload(withSymbol as never)).toThrow(DomainError);

    const withGetter = validPayload() as Record<string, unknown>;
    Object.defineProperty(withGetter, "reason", { enumerable: true, get: () => "Execution is paused" });
    expect(() => validateTaskWaitingEventPayload(withGetter as never)).toThrow(DomainError);

    const withHiddenField = validPayload() as Record<string, unknown>;
    Object.defineProperty(withHiddenField, "reason", { enumerable: false, value: "Execution is paused" });
    expect(() => validateTaskWaitingEventPayload(withHiddenField as never)).toThrow(DomainError);

    const nonPlain = Object.assign(Object.create({ inherited: true }), validPayload());
    expect(() => validateTaskWaitingEventPayload(nonPlain as never)).toThrow(DomainError);
  });
});

describe("createTaskWaitingEvent", () => {
  const planningAt = timestamp("2026-12-22T10:01:00.000Z");
  const queuedAt = timestamp("2026-12-22T10:02:00.000Z");
  const runningAt = timestamp("2026-12-22T10:03:00.000Z");
  const waitingAt = timestamp("2026-12-22T10:04:00.000Z");

  const makeTask = (overrides: Record<string, unknown> = {}) => createTask({
    id: id("task-waiting-1", "TaskId"),
    principalId: id("principal-waiting-1", "PrincipalId"),
    accountId: id("account-waiting-1", "AccountId"),
    workspaceId: id("workspace-waiting-1", "WorkspaceId"),
    projectId: id("project-waiting-1", "ProjectId"),
    createdAt: occurredAt,
    requestDigest: "b".repeat(64),
    requestReference: "request:waiting-001",
    ...overrides
  } as Parameters<typeof createTask>[0]);

  const toPlanning = (task: Task) => transitionTask(task, {
    to: "planning",
    expectedRevision: task.revision,
    at: planningAt,
    reason: "Planning has started"
  });

  const toRunning = (task: Task) => {
    const planning = toPlanning(task);
    const withPlan = {
      ...planning,
      activePlanId: id("plan-waiting-1", "PlanId"),
      activePlanVersion: positiveInteger(1, "PlanVersion") as PlanVersion
    } as Task;
    const queued = transitionTask(withPlan, {
      to: "queued",
      expectedRevision: withPlan.revision,
      at: queuedAt,
      reason: "Plan is ready for execution"
    });
    return transitionTask(queued, {
      to: "running",
      expectedRevision: queued.revision,
      at: runningAt,
      reason: "Execution has started"
    });
  };

  const context = (overrides: Record<string, unknown> = {}) => ({
    eventId: id("event-waiting-1", "TaskEventId"),
    occurredAt: waitingAt,
    actorType: "worker" as const,
    actorId: "execution-worker-1",
    correlationId: id("correlation-waiting-1", "CorrelationId"),
    causationId: id("cause-waiting-1", "CausationId"),
    previousSequence: 0,
    ...overrides
  });

  const transitionToWaiting = (task: Task, reason = "Execution is paused", waitingReason = "Waiting for user approval") =>
    transitionTask(task, {
      to: "waiting",
      expectedRevision: task.revision,
      at: waitingAt,
      reason,
      waitingReason
    });

  it("builds task.waiting from the exact planning-to-waiting transition", () => {
    const before = toPlanning(makeTask());
    const reason = "Planning requires additional input";
    const waitingReason = "Waiting for the user to provide project requirements";
    const after = transitionToWaiting(before, reason, waitingReason);
    const event = createTaskWaitingEvent(before, after, context(), reason);

    expect(event).toMatchObject({
      eventType: "task.waiting",
      schemaVersion: 1,
      taskId: before.id,
      accountId: before.accountId,
      workspaceId: before.workspaceId,
      sequence: 1,
      occurredAt: waitingAt,
      actorType: "worker",
      actorId: "execution-worker-1",
      correlationId: context().correlationId,
      causationId: context().causationId,
      dataClassification: "internal",
      payload: { reason, waitingReason }
    });
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("builds task.waiting from the exact running-to-waiting transition", () => {
    const before = toRunning(makeTask());
    const after = transitionToWaiting(before, "Execution is blocked", "Waiting for an external service response");
    const event = createTaskWaitingEvent(before, after, context(), "Execution is blocked");

    expect(event.eventType).toBe("task.waiting");
    expect(event.taskId).toBe(before.id);
    expect(event.sequence).toBe(1);
    expect(event.payload).toEqual({
      reason: "Execution is blocked",
      waitingReason: "Waiting for an external service response"
    });
  });

  it("continues the per-Task event cursor and rejects stale or exhausted sequences", () => {
    const before = { ...toPlanning(makeTask()), lastEventSequence: 7 } as Task;
    const after = transitionToWaiting(before);
    expect(createTaskWaitingEvent(before, after, context({ previousSequence: 7 }), "Execution is paused").sequence).toBe(8);
    expect(() => createTaskWaitingEvent(before, after, context({ previousSequence: 6 }), "Execution is paused")).toThrow(DomainError);
    expect(() => createTaskWaitingEvent(before, after, context({ previousSequence: 8 }), "Execution is paused")).toThrow(DomainError);
    expect(() => createTaskWaitingEvent(
      before,
      after,
      context({ previousSequence: Number.MAX_SAFE_INTEGER }),
      "Execution is paused"
    )).toThrow(DomainError);
  });

  it("rejects invalid source or destination states and fabricated aggregate transitions", () => {
    const requested = makeTask();
    const planning = toPlanning(requested);
    const waiting = transitionToWaiting(planning);
    const running = toRunning(makeTask());
    const runningWaiting = transitionToWaiting(running);

    expect(() => createTaskWaitingEvent(requested, waiting, context(), "Execution is paused")).toThrow(DomainError);
    expect(() => createTaskWaitingEvent(planning, planning, context(), "Execution is paused")).toThrow(DomainError);
    expect(() => createTaskWaitingEvent(running, running, context(), "Execution is paused")).toThrow(DomainError);
    expect(() => createTaskWaitingEvent(planning, runningWaiting, context(), "Execution is paused")).toThrow(DomainError);
    expect(() => createTaskWaitingEvent(
      planning,
      { ...waiting, revision: waiting.revision + 1 } as Task,
      context(),
      "Execution is paused"
    )).toThrow(DomainError);
    expect(() => createTaskWaitingEvent(
      planning,
      { ...waiting, updatedAt: planning.updatedAt } as Task,
      context(),
      "Execution is paused"
    )).toThrow(DomainError);
  });

  it("rejects tampered waiting reasons and mismatched principal actors", () => {
    const before = toPlanning(makeTask());
    const after = transitionToWaiting(before);
    expect(() => createTaskWaitingEvent(
      before,
      { ...after, waitingReason: "A different, fabricated reason" } as Task,
      context(),
      "Execution is paused"
    )).toThrow(DomainError);
    expect(() => createTaskWaitingEvent(
      before,
      after,
      context({ actorType: "principal", actorId: "another-principal" }),
      "Execution is paused"
    )).toThrow(DomainError);
    expect(createTaskWaitingEvent(
      before,
      after,
      context({ actorType: "principal", actorId: before.principalId }),
      "Execution is paused"
    ).actorId).toBe(before.principalId);
  });

  it("rejects malformed reasons and event contexts", () => {
    const before = toPlanning(makeTask());
    const after = transitionToWaiting(before);
    for (const reason of [
      "", "   ", "r".repeat(513),
      "reason" + String.fromCharCode(0),
      "reason" + String.fromCharCode(31)
    ]) {
      expect(() => createTaskWaitingEvent(before, after, context(), reason)).toThrow(DomainError);
    }
    expect(() => createTaskWaitingEvent(before, after, context({ unexpected: true }) as never, "Execution is paused")).toThrow(DomainError);
    expect(() => createTaskWaitingEvent(before, after, context({ actorType: "service" }) as never, "Execution is paused")).toThrow(DomainError);
    expect(() => createTaskWaitingEvent(before, after, context({ previousSequence: -1 }), "Execution is paused")).toThrow(DomainError);
    expect(() => createTaskWaitingEvent(before, after, context({ occurredAt: "not-a-timestamp" }) as never, "Execution is paused")).toThrow(DomainError);

    const withGetter = context() as Record<string, unknown>;
    Object.defineProperty(withGetter, "actorId", { enumerable: true, get: () => "execution-worker-1" });
    expect(() => createTaskWaitingEvent(before, after, withGetter as never, "Execution is paused")).toThrow(DomainError);
  });
});


describe("task.queued event payload", () => {
  const validPayload = (overrides: Record<string, unknown> = {}) => ({
    planId: id("plan-queued-1", "PlanId"),
    planVersion: positiveInteger(1, "PlanVersion") as PlanVersion,
    reason: "Execution is ready",
    ...overrides
  });

  it("accepts a valid active Plan reference and returns an immutable payload", () => {
    const payload = validateTaskQueuedEventPayload(validPayload());
    expect(payload).toEqual(validPayload());
    expect(Object.isFrozen(payload)).toBe(true);
  });

  it("rejects invalid Plan references, empty reasons, oversized reasons and control characters", () => {
    for (const planVersion of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => validateTaskQueuedEventPayload(validPayload({ planVersion }))).toThrow(DomainError);
    }
    for (const reason of ["", "   ", "r".repeat(513), "reason" + String.fromCharCode(0), "reason" + String.fromCharCode(31)]) {
      expect(() => validateTaskQueuedEventPayload(validPayload({ reason }))).toThrow(DomainError);
    }
    expect(() => validateTaskQueuedEventPayload(validPayload({ planId: "bad plan" }) as never)).toThrow();
  });

  it("rejects unknown keys, symbols, accessors, hidden fields and non-plain records", () => {
    expect(() => validateTaskQueuedEventPayload(validPayload({ unexpected: true }) as never)).toThrow(DomainError);

    const withSymbol = validPayload() as Record<string | symbol, unknown>;
    withSymbol[Symbol("unexpected")] = true;
    expect(() => validateTaskQueuedEventPayload(withSymbol as never)).toThrow(DomainError);

    const withGetter = validPayload() as Record<string, unknown>;
    Object.defineProperty(withGetter, "reason", { enumerable: true, get: () => "Execution is ready" });
    expect(() => validateTaskQueuedEventPayload(withGetter as never)).toThrow(DomainError);

    const withHiddenField = validPayload() as Record<string, unknown>;
    Object.defineProperty(withHiddenField, "reason", { enumerable: false, value: "Execution is ready" });
    expect(() => validateTaskQueuedEventPayload(withHiddenField as never)).toThrow(DomainError);

    const nonPlain = Object.assign(Object.create({ inherited: true }), validPayload());
    expect(() => validateTaskQueuedEventPayload(nonPlain as never)).toThrow(DomainError);
  });
});

describe("createTaskQueuedEvent", () => {
  const planningAt = timestamp("2026-12-22T10:01:00.000Z");
  const waitingAt = timestamp("2026-12-22T10:02:00.000Z");
  const retryingAt = timestamp("2026-12-22T10:03:00.000Z");
  const queuedAt = timestamp("2026-12-22T10:04:00.000Z");

  const makeTask = () => createTask({
    id: id("task-queued-1", "TaskId"),
    principalId: id("principal-queued-1", "PrincipalId"),
    accountId: id("account-queued-1", "AccountId"),
    workspaceId: id("workspace-queued-1", "WorkspaceId"),
    projectId: id("project-queued-1", "ProjectId"),
    createdAt: occurredAt,
    requestDigest: "d".repeat(64),
    requestReference: "request:queued-001"
  });

  const toPlanningWithPlan = (task: Task) => {
    const planning = transitionTask(task, {
      to: "planning",
      expectedRevision: task.revision,
      at: planningAt,
      reason: "Planning has started"
    });
    return {
      ...planning,
      activePlanId: id("plan-queued-1", "PlanId"),
      activePlanVersion: positiveInteger(1, "PlanVersion") as PlanVersion
    } as Task;
  };

  const context = (overrides: Record<string, unknown> = {}) => ({
    eventId: id("event-queued-1", "TaskEventId"),
    occurredAt: queuedAt,
    actorType: "worker" as const,
    actorId: "execution-worker-queued-1",
    correlationId: id("correlation-queued-1", "CorrelationId"),
    previousSequence: 0,
    ...overrides
  });

  const transitionToQueued = (before: Task) => transitionTask(before, {
    to: "queued",
    expectedRevision: before.revision,
    at: queuedAt,
    reason: "Execution is ready"
  });

  it("builds task.queued from the exact planning-to-queued transition", () => {
    const before = toPlanningWithPlan(makeTask());
    const after = transitionToQueued(before);
    const event = createTaskQueuedEvent(before, after, context(), "Execution is ready");

    expect(event).toMatchObject({
      eventType: "task.queued",
      schemaVersion: 1,
      taskId: before.id,
      accountId: before.accountId,
      workspaceId: before.workspaceId,
      sequence: 1,
      occurredAt: queuedAt,
      actorType: "worker",
      actorId: "execution-worker-queued-1",
      dataClassification: "internal",
      payload: {
        planId: before.activePlanId,
        planVersion: before.activePlanVersion,
        reason: "Execution is ready"
      }
    });
    expect(Object.isFrozen(after)).toBe(true);
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("supports waiting and retrying as eligible source states", () => {
    const planning = toPlanningWithPlan(makeTask());
    const waiting = transitionTask(planning, {
      to: "waiting",
      expectedRevision: planning.revision,
      at: waitingAt,
      reason: "Execution is paused",
      waitingReason: "Waiting for a dependency"
    });
    expect(createTaskQueuedEvent(waiting, transitionToQueued(waiting), context(), "Execution resumed").eventType).toBe("task.queued");

    const running = transitionTask(planning, {
      to: "queued",
      expectedRevision: planning.revision,
      at: waitingAt,
      reason: "Initial queue"
    });
    const started = transitionTask(running, {
      to: "running",
      expectedRevision: running.revision,
      at: retryingAt,
      reason: "Execution started"
    });
    const retrying = transitionTask(started, {
      to: "retrying",
      expectedRevision: started.revision,
      at: queuedAt,
      reason: "A retry is required"
    });
    const retryQueuedAt = timestamp("2026-12-22T10:05:00.000Z");
    const retryQueued = transitionTask(retrying, {
      to: "queued",
      expectedRevision: retrying.revision,
      at: retryQueuedAt,
      reason: "Retry is ready"
    });
    expect(createTaskQueuedEvent(retrying, retryQueued, context({ occurredAt: retryQueuedAt }), "Retry is ready").eventType).toBe("task.queued");
  });

  it("continues the per-Task event cursor and rejects stale or exhausted sequences", () => {
    const before = { ...toPlanningWithPlan(makeTask()), lastEventSequence: 7 } as Task;
    const after = transitionToQueued(before);
    expect(createTaskQueuedEvent(before, after, context({ previousSequence: 7 }), "Execution is ready").sequence).toBe(8);
    expect(() => createTaskQueuedEvent(before, after, context({ previousSequence: 6 }), "Execution is ready")).toThrow(DomainError);
    expect(() => createTaskQueuedEvent(before, after, context({ previousSequence: 8 }), "Execution is ready")).toThrow(DomainError);
    expect(() => createTaskQueuedEvent(before, after, context({ previousSequence: Number.MAX_SAFE_INTEGER }), "Execution is ready")).toThrow(DomainError);
  });

  it("rejects approval-gated, invalid and fabricated transitions", () => {
    const planning = toPlanningWithPlan(makeTask());
    const after = transitionToQueued(planning);
    const requested = makeTask();
    const awaitingApproval = transitionTask(planning, {
      to: "awaiting_approval",
      expectedRevision: planning.revision,
      at: waitingAt,
      reason: "Approval is required"
    });
    expect(() => createTaskQueuedEvent(awaitingApproval, after, context(), "Execution is ready")).toThrow(DomainError);
    expect(() => createTaskQueuedEvent(requested, after, context(), "Execution is ready")).toThrow(DomainError);
    expect(() => createTaskQueuedEvent(planning, planning, context(), "Execution is ready")).toThrow(DomainError);
    expect(() => createTaskQueuedEvent(planning, { ...after, revision: after.revision + 1 } as Task, context(), "Execution is ready")).toThrow(DomainError);
    expect(() => createTaskQueuedEvent(planning, { ...after, updatedAt: planning.updatedAt } as Task, context(), "Execution is ready")).toThrow(DomainError);
    expect(() => createTaskQueuedEvent(planning, { ...after, lastEventSequence: 1 } as Task, context(), "Execution is ready")).toThrow(DomainError);
  });

  it("requires the principal actor to match the Task creator", () => {
    const before = toPlanningWithPlan(makeTask());
    const after = transitionToQueued(before);
    expect(() => createTaskQueuedEvent(before, after, context({
      actorType: "principal",
      actorId: "another-principal"
    }), "Execution is ready")).toThrow(DomainError);
    expect(createTaskQueuedEvent(before, after, context({
      actorType: "principal",
      actorId: before.principalId
    }), "Execution is ready").actorType).toBe("principal");
  });

  it("rejects malformed reasons and event contexts", () => {
    const before = toPlanningWithPlan(makeTask());
    const after = transitionToQueued(before);
    for (const reason of ["", "   ", "r".repeat(513), "reason" + String.fromCharCode(0), "reason" + String.fromCharCode(31)]) {
      expect(() => createTaskQueuedEvent(before, after, context(), reason)).toThrow(DomainError);
    }
    expect(() => createTaskQueuedEvent(before, after, context({ unexpected: true }) as never, "Execution is ready")).toThrow(DomainError);
    expect(() => createTaskQueuedEvent(before, after, context({ actorType: "service" }) as never, "Execution is ready")).toThrow(DomainError);
    expect(() => createTaskQueuedEvent(before, after, context({ previousSequence: -1 }), "Execution is ready")).toThrow(DomainError);
    expect(() => createTaskQueuedEvent(before, after, context({ occurredAt: "not-a-timestamp" }) as never, "Execution is ready")).toThrow(DomainError);

    const withGetter = context() as Record<string, unknown>;
    Object.defineProperty(withGetter, "actorId", { enumerable: true, get: () => "execution-worker-queued-1" });
    expect(() => createTaskQueuedEvent(before, after, withGetter as never, "Execution is ready")).toThrow(DomainError);
  });
});


describe("task.retrying event payload", () => {
  const validPayload = (overrides: Record<string, unknown> = {}) => ({
    reason: "A transient execution failure requires another attempt",
    ...overrides
  });

  it("accepts and freezes a bounded retry reason", () => {
    const payload = validateTaskRetryingEventPayload(validPayload());
    expect(payload.reason).toBe("A transient execution failure requires another attempt");
    expect(Object.isFrozen(payload)).toBe(true);
  });

  it("rejects empty, oversized and control-character reasons", () => {
    for (const reason of ["", "   ", "r".repeat(513), "reason" + String.fromCharCode(0), "reason" + String.fromCharCode(31)]) {
      expect(() => validateTaskRetryingEventPayload(validPayload({ reason }))).toThrow(DomainError);
    }
  });

  it("rejects unknown keys, symbols, accessors, hidden fields and non-plain records", () => {
    expect(() => validateTaskRetryingEventPayload(validPayload({ unexpected: true }) as never)).toThrow(DomainError);

    const withSymbol = validPayload() as Record<string | symbol, unknown>;
    withSymbol[Symbol("unexpected")] = true;
    expect(() => validateTaskRetryingEventPayload(withSymbol as never)).toThrow(DomainError);

    const withGetter = validPayload() as Record<string, unknown>;
    Object.defineProperty(withGetter, "reason", { enumerable: true, get: () => "A retry is required" });
    expect(() => validateTaskRetryingEventPayload(withGetter as never)).toThrow(DomainError);

    const withHiddenField = validPayload() as Record<string, unknown>;
    Object.defineProperty(withHiddenField, "reason", { enumerable: false, value: "A retry is required" });
    expect(() => validateTaskRetryingEventPayload(withHiddenField as never)).toThrow(DomainError);

    const nonPlain = Object.assign(Object.create({ inherited: true }), validPayload());
    expect(() => validateTaskRetryingEventPayload(nonPlain as never)).toThrow(DomainError);
  });
});

describe("createTaskRetryingEvent", () => {
  const planningAt = timestamp("2026-12-22T10:01:00.000Z");
  const queuedAt = timestamp("2026-12-22T10:02:00.000Z");
  const startedAt = timestamp("2026-12-22T10:03:00.000Z");
  const verifyingAt = timestamp("2026-12-22T10:04:00.000Z");
  const retryingAt = timestamp("2026-12-22T10:05:00.000Z");

  const makeTask = () => createTask({
    id: id("task-retrying-1", "TaskId"),
    principalId: id("principal-retrying-1", "PrincipalId"),
    accountId: id("account-retrying-1", "AccountId"),
    workspaceId: id("workspace-retrying-1", "WorkspaceId"),
    projectId: id("project-retrying-1", "ProjectId"),
    createdAt: occurredAt,
    requestDigest: "e".repeat(64),
    requestReference: "request:retrying-001"
  });

  const toRunnableTask = (task: Task) => {
    const planning = transitionTask(task, {
      to: "planning",
      expectedRevision: task.revision,
      at: planningAt,
      reason: "Planning has started"
    });
    const withPlan = {
      ...planning,
      activePlanId: id("plan-retrying-1", "PlanId"),
      activePlanVersion: positiveInteger(1, "PlanVersion") as PlanVersion
    } as Task;
    const queued = transitionTask(withPlan, {
      to: "queued",
      expectedRevision: withPlan.revision,
      at: queuedAt,
      reason: "Execution is ready"
    });
    return transitionTask(queued, {
      to: "running",
      expectedRevision: queued.revision,
      at: startedAt,
      reason: "Execution started"
    });
  };

  const context = (overrides: Record<string, unknown> = {}) => ({
    eventId: id("event-retrying-1", "TaskEventId"),
    occurredAt: retryingAt,
    actorType: "worker" as const,
    actorId: "execution-worker-retrying-1",
    correlationId: id("correlation-retrying-1", "CorrelationId"),
    previousSequence: 0,
    ...overrides
  });

  const transitionToRetrying = (before: Task) => transitionTask(before, {
    to: "retrying",
    expectedRevision: before.revision,
    at: retryingAt,
    reason: "A transient execution failure requires another attempt"
  });

  it("builds task.retrying from the exact running-to-retrying transition", () => {
    const before = toRunnableTask(makeTask());
    const after = transitionToRetrying(before);
    const event = createTaskRetryingEvent(
      before,
      after,
      context(),
      "A transient execution failure requires another attempt"
    );

    expect(event).toMatchObject({
      eventType: "task.retrying",
      schemaVersion: 1,
      taskId: before.id,
      accountId: before.accountId,
      workspaceId: before.workspaceId,
      sequence: 1,
      occurredAt: retryingAt,
      actorType: "worker",
      actorId: "execution-worker-retrying-1",
      dataClassification: "internal",
      payload: { reason: "A transient execution failure requires another attempt" }
    });
    expect(Object.isFrozen(after)).toBe(true);
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("supports verifying-to-retrying and continues the per-Task event cursor", () => {
    const running = toRunnableTask(makeTask());
    const verifying = transitionTask(running, {
      to: "verifying",
      expectedRevision: running.revision,
      at: verifyingAt,
      reason: "Execution result requires verification"
    });
    const before = { ...verifying, lastEventSequence: 7 } as Task;
    const after = transitionToRetrying(before);
    const event = createTaskRetryingEvent(
      before,
      after,
      context({ previousSequence: 7 }),
      "Verification found an unmet postcondition"
    );

    expect(event.sequence).toBe(8);
    expect(event.taskId).toBe(before.id);
    expect(() => createTaskRetryingEvent(
      before,
      after,
      context({ previousSequence: 6 }),
      "Verification found an unmet postcondition"
    )).toThrow(DomainError);
  });

  it("rejects invalid source states and fabricated or mutable destination aggregates", () => {
    const running = toRunnableTask(makeTask());
    const after = transitionToRetrying(running);
    const requested = makeTask();
    const waiting = transitionTask(running, {
      to: "waiting",
      expectedRevision: running.revision,
      at: verifyingAt,
      reason: "Execution is paused",
      waitingReason: "External dependency is unavailable"
    });

    expect(() => createTaskRetryingEvent(requested, after, context(), "Retry required")).toThrow(DomainError);
    expect(() => createTaskRetryingEvent(waiting, after, context(), "Retry required")).toThrow(DomainError);
    expect(() => createTaskRetryingEvent(running, running, context(), "Retry required")).toThrow(DomainError);
    expect(() => createTaskRetryingEvent(running, { ...after }, context(), "Retry required")).toThrow(DomainError);
    expect(() => createTaskRetryingEvent(running, { ...after, revision: after.revision + 1 } as Task, context(), "Retry required")).toThrow(DomainError);
    expect(() => createTaskRetryingEvent(running, { ...after, updatedAt: running.updatedAt } as Task, context(), "Retry required")).toThrow(DomainError);
    expect(() => createTaskRetryingEvent(running, { ...after, lastEventSequence: 1 } as Task, context(), "Retry required")).toThrow(DomainError);
  });

  it("rejects invalid reasons, stale or exhausted cursors, and malformed contexts", () => {
    const before = toRunnableTask(makeTask());
    const after = transitionToRetrying(before);
    for (const reason of ["", "   ", "r".repeat(513), "reason" + String.fromCharCode(0), "reason" + String.fromCharCode(31)]) {
      expect(() => createTaskRetryingEvent(before, after, context(), reason)).toThrow(DomainError);
    }
    expect(() => createTaskRetryingEvent(before, after, context({ previousSequence: -1 }), "Retry required")).toThrow(DomainError);
    expect(() => createTaskRetryingEvent(before, after, context({ previousSequence: Number.MAX_SAFE_INTEGER }), "Retry required")).toThrow(DomainError);
    expect(() => createTaskRetryingEvent(before, after, context({ unexpected: true }) as never, "Retry required")).toThrow(DomainError);
    expect(() => createTaskRetryingEvent(before, after, context({ actorType: "service" }) as never, "Retry required")).toThrow(DomainError);
    expect(() => createTaskRetryingEvent(before, after, context({ occurredAt: "not-a-timestamp" }) as never, "Retry required")).toThrow(DomainError);

    const withGetter = context() as Record<string, unknown>;
    Object.defineProperty(withGetter, "actorId", { enumerable: true, get: () => "execution-worker-retrying-1" });
    expect(() => createTaskRetryingEvent(before, after, withGetter as never, "Retry required")).toThrow(DomainError);
  });

  it("requires a principal actor to match the Task creator", () => {
    const before = toRunnableTask(makeTask());
    const after = transitionToRetrying(before);
    expect(() => createTaskRetryingEvent(
      before,
      after,
      context({ actorType: "principal", actorId: "another-principal" }),
      "Retry required"
    )).toThrow(DomainError);
    expect(createTaskRetryingEvent(
      before,
      after,
      context({ actorType: "principal", actorId: before.principalId }),
      "Retry required"
    ).actorType).toBe("principal");
  });
});


describe("task.cancelling event payload", () => {
  const validPayload = (overrides: Record<string, unknown> = {}) => ({
    reason: "Cancellation requested; reconciling outstanding work",
    ...overrides
  });

  it("accepts and freezes a bounded cancellation reason", () => {
    const payload = validateTaskCancellingEventPayload(validPayload());
    expect(payload.reason).toBe("Cancellation requested; reconciling outstanding work");
    expect(Object.isFrozen(payload)).toBe(true);
  });

  it("rejects empty, oversized and control-character reasons", () => {
    for (const reason of ["", "   ", "r".repeat(513), "reason" + String.fromCharCode(0), "reason" + String.fromCharCode(31)]) {
      expect(() => validateTaskCancellingEventPayload(validPayload({ reason }))).toThrow(DomainError);
    }
  });

  it("rejects unknown keys, symbols, accessors, hidden fields and non-plain records", () => {
    expect(() => validateTaskCancellingEventPayload(validPayload({ unexpected: true }) as never)).toThrow(DomainError);

    const withSymbol = validPayload() as Record<string | symbol, unknown>;
    withSymbol[Symbol("unexpected")] = true;
    expect(() => validateTaskCancellingEventPayload(withSymbol as never)).toThrow(DomainError);

    const withGetter = validPayload() as Record<string, unknown>;
    Object.defineProperty(withGetter, "reason", { enumerable: true, get: () => "Cancellation requested" });
    expect(() => validateTaskCancellingEventPayload(withGetter as never)).toThrow(DomainError);

    const withHiddenField = validPayload() as Record<string, unknown>;
    Object.defineProperty(withHiddenField, "reason", { enumerable: false, value: "Cancellation requested" });
    expect(() => validateTaskCancellingEventPayload(withHiddenField as never)).toThrow(DomainError);

    const nonPlain = Object.assign(Object.create({ inherited: true }), validPayload());
    expect(() => validateTaskCancellingEventPayload(nonPlain as never)).toThrow(DomainError);
  });
});

describe("createTaskCancellingEvent", () => {
  const planningAt = timestamp("2026-12-22T10:01:00.000Z");
  const queuedAt = timestamp("2026-12-22T10:02:00.000Z");
  const startedAt = timestamp("2026-12-22T10:03:00.000Z");
  const waitingAt = timestamp("2026-12-22T10:04:00.000Z");
  const verifyingAt = timestamp("2026-12-22T10:05:00.000Z");
  const cancellingAt = timestamp("2026-12-22T10:06:00.000Z");

  const makeTask = () => createTask({
    id: id("task-cancelling-1", "TaskId"),
    principalId: id("principal-cancelling-1", "PrincipalId"),
    accountId: id("account-cancelling-1", "AccountId"),
    workspaceId: id("workspace-cancelling-1", "WorkspaceId"),
    projectId: id("project-cancelling-1", "ProjectId"),
    createdAt: occurredAt,
    requestDigest: "f".repeat(64),
    requestReference: "request:cancelling-001"
  });

  const toRunnableTask = (task: Task) => {
    const planning = transitionTask(task, {
      to: "planning",
      expectedRevision: task.revision,
      at: planningAt,
      reason: "Planning has started"
    });
    const withPlan = {
      ...planning,
      activePlanId: id("plan-cancelling-1", "PlanId"),
      activePlanVersion: positiveInteger(1, "PlanVersion") as PlanVersion
    } as Task;
    const queued = transitionTask(withPlan, {
      to: "queued",
      expectedRevision: withPlan.revision,
      at: queuedAt,
      reason: "Execution is ready"
    });
    return transitionTask(queued, {
      to: "running",
      expectedRevision: queued.revision,
      at: startedAt,
      reason: "Execution started"
    });
  };

  const context = (overrides: Record<string, unknown> = {}) => ({
    eventId: id("event-cancelling-1", "TaskEventId"),
    occurredAt: cancellingAt,
    actorType: "worker" as const,
    actorId: "execution-worker-cancelling-1",
    correlationId: id("correlation-cancelling-1", "CorrelationId"),
    previousSequence: 0,
    ...overrides
  });

  const transitionToCancelling = (before: Task, reason = "Cancellation requested; reconciling outstanding work") =>
    transitionTask(before, {
      to: "cancelling",
      expectedRevision: before.revision,
      at: cancellingAt,
      reason
    });

  it("builds task.cancelling from the exact running-to-cancelling transition", () => {
    const before = toRunnableTask(makeTask());
    const reason = "Cancellation requested; reconciling outstanding work";
    const after = transitionToCancelling(before, reason);
    const event = createTaskCancellingEvent(before, after, context(), reason);

    expect(event).toMatchObject({
      eventType: "task.cancelling",
      schemaVersion: 1,
      taskId: before.id,
      accountId: before.accountId,
      workspaceId: before.workspaceId,
      sequence: 1,
      occurredAt: cancellingAt,
      actorType: "worker",
      actorId: "execution-worker-cancelling-1",
      dataClassification: "internal",
      payload: { reason }
    });
    expect(Object.isFrozen(after)).toBe(true);
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("supports waiting and verifying source states", () => {
    const running = toRunnableTask(makeTask());
    const waiting = transitionTask(running, {
      to: "waiting",
      expectedRevision: running.revision,
      at: waitingAt,
      reason: "Execution is paused",
      waitingReason: "External dependency is unavailable"
    });
    const verifying = transitionTask(running, {
      to: "verifying",
      expectedRevision: running.revision,
      at: verifyingAt,
      reason: "Execution result requires verification"
    });

    for (const before of [waiting, verifying]) {
      const after = transitionToCancelling(before);
      expect(createTaskCancellingEvent(before, after, context(), "Cancellation requested").eventType).toBe("task.cancelling");
    }
  });

  it("continues the per-Task event cursor and rejects stale or exhausted sequences", () => {
    const before = { ...toRunnableTask(makeTask()), lastEventSequence: 7 } as Task;
    const after = transitionToCancelling(before);
    expect(createTaskCancellingEvent(before, after, context({ previousSequence: 7 }), "Cancellation requested").sequence).toBe(8);
    expect(() => createTaskCancellingEvent(before, after, context({ previousSequence: 6 }), "Cancellation requested")).toThrow(DomainError);
    expect(() => createTaskCancellingEvent(before, after, context({ previousSequence: 8 }), "Cancellation requested")).toThrow(DomainError);
    expect(() => createTaskCancellingEvent(before, after, context({ previousSequence: Number.MAX_SAFE_INTEGER }), "Cancellation requested")).toThrow(DomainError);
  });

  it("rejects ineligible source states, mutable destinations and fabricated transitions", () => {
    const requested = makeTask();
    const running = toRunnableTask(makeTask());
    const after = transitionToCancelling(running);
    const planning = transitionTask(requested, {
      to: "planning",
      expectedRevision: requested.revision,
      at: planningAt,
      reason: "Planning has started"
    });
    const withPlan = {
      ...planning,
      activePlanId: id("plan-cancelling-1", "PlanId"),
      activePlanVersion: positiveInteger(1, "PlanVersion") as PlanVersion
    } as Task;
    const queued = transitionTask(withPlan, {
      to: "queued",
      expectedRevision: withPlan.revision,
      at: queuedAt,
      reason: "Execution is ready"
    });

    expect(() => createTaskCancellingEvent(requested, after, context(), "Cancellation requested")).toThrow(DomainError);
    expect(() => createTaskCancellingEvent(planning, after, context(), "Cancellation requested")).toThrow(DomainError);
    expect(() => createTaskCancellingEvent(queued, after, context(), "Cancellation requested")).toThrow(DomainError);
    expect(() => createTaskCancellingEvent(running, running, context(), "Cancellation requested")).toThrow(DomainError);
    expect(() => createTaskCancellingEvent(running, { ...after }, context(), "Cancellation requested")).toThrow(DomainError);
    expect(() => createTaskCancellingEvent(running, { ...after, revision: after.revision + 1 } as Task, context(), "Cancellation requested")).toThrow(DomainError);
    expect(() => createTaskCancellingEvent(running, { ...after, updatedAt: running.updatedAt } as Task, context(), "Cancellation requested")).toThrow(DomainError);
    expect(() => createTaskCancellingEvent(running, { ...after, lastEventSequence: 1 } as Task, context(), "Cancellation requested")).toThrow(DomainError);
  });

  it("requires principal actors to match the Task creator and validates event context", () => {
    const before = toRunnableTask(makeTask());
    const after = transitionToCancelling(before);

    expect(() => createTaskCancellingEvent(
      before,
      after,
      context({ actorType: "principal", actorId: "another-principal" }),
      "Cancellation requested"
    )).toThrow(DomainError);
    expect(createTaskCancellingEvent(
      before,
      after,
      context({ actorType: "principal", actorId: before.principalId }),
      "Cancellation requested"
    ).actorType).toBe("principal");

    for (const reason of ["", "   ", "r".repeat(513), "reason" + String.fromCharCode(0), "reason" + String.fromCharCode(31)]) {
      expect(() => createTaskCancellingEvent(before, after, context(), reason)).toThrow(DomainError);
    }
    expect(() => createTaskCancellingEvent(before, after, context({ unexpected: true }) as never, "Cancellation requested")).toThrow(DomainError);
    expect(() => createTaskCancellingEvent(before, after, context({ actorType: "service" }) as never, "Cancellation requested")).toThrow(DomainError);
    expect(() => createTaskCancellingEvent(before, after, context({ previousSequence: -1 }), "Cancellation requested")).toThrow(DomainError);
    expect(() => createTaskCancellingEvent(before, after, context({ occurredAt: "not-a-timestamp" }) as never, "Cancellation requested")).toThrow(DomainError);

    const withGetter = context() as Record<string, unknown>;
    Object.defineProperty(withGetter, "actorId", { enumerable: true, get: () => "execution-worker-cancelling-1" });
    expect(() => createTaskCancellingEvent(before, after, withGetter as never, "Cancellation requested")).toThrow(DomainError);
  });
});


describe("task.failed event payload", () => {
  const validPayload = (overrides: Record<string, unknown> = {}) => ({
    reason: "Execution could not satisfy the required postconditions",
    ...overrides
  });

  it("accepts and freezes a bounded failure reason", () => {
    const payload = validateTaskFailedEventPayload(validPayload());
    expect(payload.reason).toBe("Execution could not satisfy the required postconditions");
    expect(Object.isFrozen(payload)).toBe(true);
  });

  it("rejects empty, oversized and control-character reasons", () => {
    for (const reason of ["", "   ", "r".repeat(513), "reason" + String.fromCharCode(0), "reason" + String.fromCharCode(31)]) {
      expect(() => validateTaskFailedEventPayload(validPayload({ reason }) as never)).toThrow(DomainError);
    }
  });

  it("rejects unknown keys, symbols, accessors, hidden fields and non-plain records", () => {
    expect(() => validateTaskFailedEventPayload(validPayload({ unexpected: true }) as never)).toThrow(DomainError);

    const withSymbol = validPayload() as Record<string | symbol, unknown>;
    withSymbol[Symbol("unexpected")] = true;
    expect(() => validateTaskFailedEventPayload(withSymbol as never)).toThrow(DomainError);

    const withGetter = validPayload() as Record<string, unknown>;
    Object.defineProperty(withGetter, "reason", { enumerable: true, get: () => "Execution failed" });
    expect(() => validateTaskFailedEventPayload(withGetter as never)).toThrow(DomainError);

    const withHiddenField = validPayload() as Record<string, unknown>;
    Object.defineProperty(withHiddenField, "reason", { enumerable: false, value: "Execution failed" });
    expect(() => validateTaskFailedEventPayload(withHiddenField as never)).toThrow(DomainError);

    const nonPlain = Object.assign(Object.create({ inherited: true }), validPayload());
    expect(() => validateTaskFailedEventPayload(nonPlain as never)).toThrow(DomainError);
  });
});

describe("createTaskFailedEvent", () => {
  const planningAt = timestamp("2026-12-22T11:01:00.000Z");
  const queuedAt = timestamp("2026-12-22T11:02:00.000Z");
  const startedAt = timestamp("2026-12-22T11:03:00.000Z");
  const waitingAt = timestamp("2026-12-22T11:04:00.000Z");
  const verifyingAt = timestamp("2026-12-22T11:05:00.000Z");
  const retryingAt = timestamp("2026-12-22T11:06:00.000Z");
  const cancellingAt = timestamp("2026-12-22T11:07:00.000Z");
  const failedAt = timestamp("2026-12-22T11:08:00.000Z");
  const reason = "Execution could not satisfy the required postconditions";

  const makeTask = () => createTask({
    id: id("task-failed-1", "TaskId"),
    principalId: id("principal-failed-1", "PrincipalId"),
    accountId: id("account-failed-1", "AccountId"),
    workspaceId: id("workspace-failed-1", "WorkspaceId"),
    projectId: id("project-failed-1", "ProjectId"),
    createdAt: occurredAt,
    requestDigest: "e".repeat(64),
    requestReference: "request:failed-001"
  });

  const toPlanning = (task: Task) => transitionTask(task, {
    to: "planning", expectedRevision: task.revision, at: planningAt, reason: "Planning has started"
  });

  const toRunnableTask = (task: Task) => {
    const planning = toPlanning(task);
    const withPlan = {
      ...planning,
      activePlanId: id("plan-failed-1", "PlanId"),
      activePlanVersion: positiveInteger(1, "PlanVersion") as PlanVersion
    } as Task;
    const queued = transitionTask(withPlan, {
      to: "queued", expectedRevision: withPlan.revision, at: queuedAt, reason: "Execution is ready"
    });
    return transitionTask(queued, {
      to: "running", expectedRevision: queued.revision, at: startedAt, reason: "Execution started"
    });
  };

  const context = (overrides: Record<string, unknown> = {}) => ({
    eventId: id("event-failed-1", "TaskEventId"),
    occurredAt: failedAt,
    actorType: "worker" as const,
    actorId: "execution-worker-failed-1",
    correlationId: id("correlation-failed-1", "CorrelationId"),
    previousSequence: 0,
    ...overrides
  });

  const transitionToFailed = (before: Task, failureReason = reason) => transitionTask(before, {
    to: "failed",
    expectedRevision: before.revision,
    at: failedAt,
    reason: failureReason
  });

  it("builds task.failed from the exact terminal transition and validated Task scope", () => {
    const before = toRunnableTask(makeTask());
    const after = transitionToFailed(before);
    const event = createTaskFailedEvent(before, after, context(), reason);

    expect(event).toMatchObject({
      eventType: "task.failed",
      schemaVersion: 1,
      taskId: before.id,
      accountId: before.accountId,
      workspaceId: before.workspaceId,
      sequence: 1,
      occurredAt: failedAt,
      actorType: "worker",
      actorId: "execution-worker-failed-1",
      dataClassification: "internal",
      payload: { reason }
    });
    expect(Object.isFrozen(after)).toBe(true);
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("supports every source state with an approved transition to failed", () => {
    const requested = makeTask();
    const planning = toPlanning(makeTask());
    const running = toRunnableTask(makeTask());
    const waiting = transitionTask(running, {
      to: "waiting", expectedRevision: running.revision, at: waitingAt,
      reason: "Execution is paused", waitingReason: "External dependency is unavailable"
    });
    const verifying = transitionTask(running, {
      to: "verifying", expectedRevision: running.revision, at: verifyingAt,
      reason: "Execution result requires verification"
    });
    const retrying = transitionTask(running, {
      to: "retrying", expectedRevision: running.revision, at: retryingAt,
      reason: "A retry is required"
    });
    const cancelling = transitionTask(running, {
      to: "cancelling", expectedRevision: running.revision, at: cancellingAt,
      reason: "Cancellation is being reconciled"
    });

    for (const before of [requested, planning, running, waiting, verifying, retrying, cancelling]) {
      const after = transitionToFailed(before);
      expect(createTaskFailedEvent(before, after, context(), reason).eventType).toBe("task.failed");
    }
  });

  it("continues the per-Task event cursor and rejects stale or exhausted sequences", () => {
    const before = { ...toRunnableTask(makeTask()), lastEventSequence: 7 } as Task;
    const after = transitionToFailed(before);
    expect(createTaskFailedEvent(before, after, context({ previousSequence: 7 }), reason).sequence).toBe(8);
    expect(() => createTaskFailedEvent(before, after, context({ previousSequence: 6 }), reason)).toThrow(DomainError);
    expect(() => createTaskFailedEvent(before, after, context({ previousSequence: 8 }), reason)).toThrow(DomainError);
    expect(() => createTaskFailedEvent(before, after, context({ previousSequence: Number.MAX_SAFE_INTEGER }), reason)).toThrow(DomainError);
  });

  it("rejects non-failure destinations, mutable or fabricated transitions and mismatched reasons", () => {
    const requested = makeTask();
    const running = toRunnableTask(makeTask());
    const after = transitionToFailed(running);
    const succeeded = transitionTask(
      transitionTask(running, {
        to: "verifying", expectedRevision: running.revision, at: verifyingAt,
        reason: "Execution result requires verification"
      }),
      {
        to: "succeeded", expectedRevision: running.revision + 1, at: failedAt,
        reason: "All mandatory postconditions verified"
      }
    );

    expect(() => createTaskFailedEvent(requested, after, context(), reason)).toThrow(DomainError);
    expect(() => createTaskFailedEvent(running, running, context(), reason)).toThrow(DomainError);
    expect(() => createTaskFailedEvent(running, { ...after }, context(), reason)).toThrow(DomainError);
    expect(() => createTaskFailedEvent(running, Object.freeze({ ...after, terminalReason: "Fabricated failure" }), context(), reason)).toThrow(DomainError);
    expect(() => createTaskFailedEvent(running, after, context(), "A different reason")).toThrow(DomainError);
    expect(() => createTaskFailedEvent(running, succeeded, context(), reason)).toThrow(DomainError);
    expect(() => createTaskFailedEvent(running, { ...after, revision: after.revision + 1 } as Task, context(), reason)).toThrow(DomainError);
    expect(() => createTaskFailedEvent(running, { ...after, lastEventSequence: 1 } as Task, context(), reason)).toThrow(DomainError);
  });

  it("requires principal actors to match the Task creator and validates event context", () => {
    const before = toRunnableTask(makeTask());
    const after = transitionToFailed(before);

    expect(() => createTaskFailedEvent(
      before, after, context({ actorType: "principal", actorId: "another-principal" }), reason
    )).toThrow(DomainError);
    expect(createTaskFailedEvent(
      before, after, context({ actorType: "principal", actorId: before.principalId }), reason
    ).actorType).toBe("principal");

    expect(() => createTaskFailedEvent(before, after, context({ unexpected: true }) as never, reason)).toThrow(DomainError);
    expect(() => createTaskFailedEvent(before, after, context({ actorType: "service" }) as never, reason)).toThrow(DomainError);
    expect(() => createTaskFailedEvent(before, after, context({ previousSequence: -1 }), reason)).toThrow(DomainError);
    expect(() => createTaskFailedEvent(before, after, context({ occurredAt: "not-a-timestamp" }) as never, reason)).toThrow(DomainError);

    const withGetter = context() as Record<string, unknown>;
    Object.defineProperty(withGetter, "actorId", { enumerable: true, get: () => "execution-worker-failed-1" });
    expect(() => createTaskFailedEvent(before, after, withGetter as never, reason)).toThrow(DomainError);
  });
});


describe("task.cancel.requested event payload", () => {
  const validPayload = (overrides: Record<string, unknown> = {}) => ({
    reason: "User requested cancellation",
    ...overrides
  });

  it("accepts and freezes a bounded cancellation request reason", () => {
    const payload = validateTaskCancelRequestedEventPayload(validPayload());
    expect(payload.reason).toBe("User requested cancellation");
    expect(Object.isFrozen(payload)).toBe(true);
  });

  it("rejects empty, oversized and control-character reasons", () => {
    for (const reason of ["", "   ", "r".repeat(513), "reason" + String.fromCharCode(0), "reason" + String.fromCharCode(31)]) {
      expect(() => validateTaskCancelRequestedEventPayload(validPayload({ reason }) as never)).toThrow(DomainError);
    }
  });

  it("rejects unknown keys, symbols, accessors, hidden fields and non-plain records", () => {
    expect(() => validateTaskCancelRequestedEventPayload(validPayload({ unexpected: true }) as never)).toThrow(DomainError);

    const withSymbol = validPayload() as Record<string | symbol, unknown>;
    withSymbol[Symbol("unexpected")] = true;
    expect(() => validateTaskCancelRequestedEventPayload(withSymbol as never)).toThrow(DomainError);

    const withGetter = validPayload() as Record<string, unknown>;
    Object.defineProperty(withGetter, "reason", { enumerable: true, get: () => "User requested cancellation" });
    expect(() => validateTaskCancelRequestedEventPayload(withGetter as never)).toThrow(DomainError);

    const withHiddenField = validPayload() as Record<string, unknown>;
    Object.defineProperty(withHiddenField, "reason", { enumerable: false, value: "User requested cancellation" });
    expect(() => validateTaskCancelRequestedEventPayload(withHiddenField as never)).toThrow(DomainError);

    const nonPlain = Object.assign(Object.create({ inherited: true }), validPayload());
    expect(() => validateTaskCancelRequestedEventPayload(nonPlain as never)).toThrow(DomainError);
  });
});

describe("createTaskCancelRequestedEvent", () => {
  const createdAt = timestamp("2026-12-22T10:00:00.000Z");
  const requestedAt = timestamp("2026-12-22T10:01:00.000Z");
  const reason = "User requested cancellation";

  const makeTask = () => createTask({
    id: id("task-cancel-request-1", "TaskId"),
    principalId: id("principal-cancel-request-1", "PrincipalId"),
    accountId: id("account-cancel-request-1", "AccountId"),
    workspaceId: id("workspace-cancel-request-1", "WorkspaceId"),
    projectId: id("project-cancel-request-1", "ProjectId"),
    createdAt,
    requestDigest: "c".repeat(64),
    requestReference: "request:cancel-001"
  });

  const context = (overrides: Record<string, unknown> = {}) => ({
    eventId: id("event-cancel-request-1", "TaskEventId"),
    occurredAt: requestedAt,
    actorType: "principal" as const,
    actorId: "principal-cancel-request-1",
    correlationId: id("correlation-cancel-request-1", "CorrelationId"),
    previousSequence: 0,
    ...overrides
  });

  it("records a cancellation request without mutating Task lifecycle state", () => {
    const task = makeTask();
    const event = createTaskCancelRequestedEvent(task, context(), reason);

    expect(event).toMatchObject({
      eventType: "task.cancel.requested",
      schemaVersion: 1,
      taskId: task.id,
      accountId: task.accountId,
      workspaceId: task.workspaceId,
      sequence: 1,
      occurredAt: requestedAt,
      actorType: "principal",
      actorId: task.principalId,
      dataClassification: "internal",
      payload: { reason }
    });
    expect(task.status).toBe("requested");
    expect(task.lastEventSequence).toBe(0);
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("accepts requests against non-terminal Task states", () => {
    const requested = makeTask();
    const planning = transitionTask(requested, {
      to: "planning",
      expectedRevision: requested.revision,
      at: requestedAt,
      reason: "Planning has started"
    });
    const waiting = transitionTask(planning, {
      to: "waiting",
      expectedRevision: planning.revision,
      at: timestamp("2026-12-22T10:02:00.000Z"),
      reason: "Execution is paused",
      waitingReason: "Awaiting an external dependency"
    });
    expect(createTaskCancelRequestedEvent(requested, context(), reason).eventType).toBe("task.cancel.requested");
    expect(createTaskCancelRequestedEvent(planning, context(), reason).eventType).toBe("task.cancel.requested");
    expect(createTaskCancelRequestedEvent(waiting, context(), reason).eventType).toBe("task.cancel.requested");
  });

  it("continues the per-Task event cursor and rejects stale or exhausted sequences", () => {
    const task = { ...makeTask(), lastEventSequence: 7 } as Task;
    expect(createTaskCancelRequestedEvent(task, context({ previousSequence: 7 }), reason).sequence).toBe(8);
    expect(() => createTaskCancelRequestedEvent(task, context({ previousSequence: 6 }), reason)).toThrow(DomainError);
    expect(() => createTaskCancelRequestedEvent(task, context({ previousSequence: 8 }), reason)).toThrow(DomainError);
    expect(() => createTaskCancelRequestedEvent(task, context({ previousSequence: Number.MAX_SAFE_INTEGER }), reason)).toThrow(DomainError);
  });

  it("rejects terminal Tasks, invalid reasons and malformed contexts", () => {
    const task = makeTask();
    const failed = transitionTask(task, {
      to: "failed",
      expectedRevision: task.revision,
      at: requestedAt,
      reason: "Task execution failed"
    });
    expect(() => createTaskCancelRequestedEvent(failed, context(), reason)).toThrow(DomainError);
    for (const invalidReason of ["", "   ", "r".repeat(513), "reason" + String.fromCharCode(0), "reason" + String.fromCharCode(31)]) {
      expect(() => createTaskCancelRequestedEvent(task, context(), invalidReason)).toThrow(DomainError);
    }
    expect(() => createTaskCancelRequestedEvent(task, context({ unexpected: true }) as never, reason)).toThrow(DomainError);
    expect(() => createTaskCancelRequestedEvent(task, context({ actorType: "service" }) as never, reason)).toThrow(DomainError);
    expect(() => createTaskCancelRequestedEvent(task, context({ previousSequence: -1 }), reason)).toThrow(DomainError);
    expect(() => createTaskCancelRequestedEvent(task, context({ occurredAt: "not-a-timestamp" }) as never, reason)).toThrow(TypeError);
    expect(() => createTaskCancelRequestedEvent(task, context({ occurredAt: timestamp("2026-12-22T09:59:59.000Z") }), reason)).toThrow(DomainError);

    const withGetter = context() as Record<string, unknown>;
    Object.defineProperty(withGetter, "actorId", { enumerable: true, get: () => "principal-cancel-request-1" });
    expect(() => createTaskCancelRequestedEvent(task, withGetter as never, reason)).toThrow(DomainError);
  });

  it("preserves optional causation and accepts trusted worker, device and system actor types", () => {
    const task = makeTask();
    const causationId = id("cause-cancel-request-1", "CausationId");
    expect(createTaskCancelRequestedEvent(
      task,
      context({ actorType: "worker", actorId: "worker-cancel-request-1", causationId }),
      reason
    )).toMatchObject({ actorType: "worker", causationId });
    expect(createTaskCancelRequestedEvent(
      task,
      context({ actorType: "device", actorId: "device-cancel-request-1" }),
      reason
    ).actorType).toBe("device");
    expect(createTaskCancelRequestedEvent(
      task,
      context({ actorType: "system", actorId: "system-cancel-request-1" }),
      reason
    ).actorType).toBe("system");
  });
});


describe("task.step.started event payload", () => {
  const validPayload = (overrides: Record<string, unknown> = {}) => ({
    planId: id("plan-step-started-1", "PlanId"),
    planVersion: positiveInteger(1, "PlanVersion") as PlanVersion,
    stepKey: "build.website",
    ...overrides
  });

  it("accepts a valid immutable Plan identity and stable Step key", () => {
    const payload = validateTaskStepStartedEventPayload(validPayload());
    expect(payload).toEqual(validPayload());
    expect(Object.isFrozen(payload)).toBe(true);
  });

  it("rejects invalid Plan versions and malformed Step keys", () => {
    for (const planVersion of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => validateTaskStepStartedEventPayload(validPayload({ planVersion } as never))).toThrow(DomainError);
    }
    for (const stepKey of ["", "Build.Website", "1build", "build website", "a".repeat(65)]) {
      expect(() => validateTaskStepStartedEventPayload(validPayload({ stepKey } as never))).toThrow(DomainError);
    }
    expect(() => validateTaskStepStartedEventPayload(validPayload({ planId: "bad id" } as never))).toThrow(TypeError);
  });

  it("rejects unknown keys, symbols, accessors, hidden fields and non-plain records", () => {
    expect(() => validateTaskStepStartedEventPayload(validPayload({ unexpected: true }) as never)).toThrow(DomainError);

    const withSymbol = validPayload() as Record<string | symbol, unknown>;
    withSymbol[Symbol("unexpected")] = true;
    expect(() => validateTaskStepStartedEventPayload(withSymbol as never)).toThrow(DomainError);

    const withGetter = validPayload() as Record<string, unknown>;
    Object.defineProperty(withGetter, "stepKey", { enumerable: true, get: () => "build.website" });
    expect(() => validateTaskStepStartedEventPayload(withGetter as never)).toThrow(DomainError);

    const withHiddenField = validPayload() as Record<string, unknown>;
    Object.defineProperty(withHiddenField, "stepKey", { enumerable: false, value: "build.website" });
    expect(() => validateTaskStepStartedEventPayload(withHiddenField as never)).toThrow(DomainError);

    const nonPlain = Object.assign(Object.create({ inherited: true }), validPayload());
    expect(() => validateTaskStepStartedEventPayload(nonPlain as never)).toThrow(DomainError);
  });
});

describe("createTaskStepStartedEvent", () => {
  const planAt = timestamp("2026-12-22T10:01:00.000Z");
  const queuedAt = timestamp("2026-12-22T10:02:00.000Z");
  const startedAt = timestamp("2026-12-22T10:03:00.000Z");
  const stepId = id("step-started-1", "StepId");

  const makeTask = () => createTask({
    id: id("task-step-started-1", "TaskId"),
    principalId: id("principal-step-started-1", "PrincipalId"),
    accountId: id("account-step-started-1", "AccountId"),
    workspaceId: id("workspace-step-started-1", "WorkspaceId"),
    projectId: id("project-step-started-1", "ProjectId"),
    createdAt: occurredAt,
    requestDigest: "d".repeat(64),
    requestReference: "request:step-started-001"
  });

  const makeRunningTaskAndPlan = (sequence = 0) => {
    const requested = makeTask();
    const planning = transitionTask(requested, {
      to: "planning",
      expectedRevision: requested.revision,
      at: planAt,
      reason: "Planning has started"
    });
    const draftPlan = createExecutionPlan({
      id: id("plan-step-started-1", "PlanId"),
      taskId: planning.id,
      version: positiveInteger(1, "PlanVersion") as PlanVersion,
      schemaVersion: 1,
      createdAt: planAt,
      steps: [{
        id: stepId,
        key: "build.website",
        required: true,
        dependsOn: [],
        postconditions: ["Website build passes"],
        status: "pending"
      }],
      provenanceDigest: "e".repeat(64)
    });
    const activatedPlan = activateExecutionPlan(draftPlan, undefined, planAt);
    const readyPlan = transitionStep(activatedPlan, stepId, "ready");
    const queuedPlan = transitionStep(readyPlan, stepId, "queued");
    const boundTask = activateTaskPlan(planning, activatedPlan, planning.revision, planAt);
    const queuedTask = transitionTask(boundTask, {
      to: "queued",
      expectedRevision: boundTask.revision,
      at: queuedAt,
      reason: "Plan is ready for execution"
    });
    const runningTask = transitionTask(queuedTask, {
      to: "running",
      expectedRevision: queuedTask.revision,
      at: startedAt,
      reason: "Execution has started"
    });
    const task = sequence === 0 ? runningTask : { ...runningTask, lastEventSequence: sequence } as Task;
    return { task, queuedPlan };
  };

  const context = (overrides: Record<string, unknown> = {}) => ({
    eventId: id("event-step-started-1", "TaskEventId"),
    occurredAt: startedAt,
    actorType: "worker" as const,
    actorId: "execution-worker-step-1",
    correlationId: id("correlation-step-started-1", "CorrelationId"),
    previousSequence: 0,
    ...overrides
  });

  it("builds task.step.started from the exact queued-to-running Step transition", () => {
    const { task, queuedPlan } = makeRunningTaskAndPlan();
    const runningPlan = transitionStep(queuedPlan, stepId, "running");
    const event = createTaskStepStartedEvent(task, queuedPlan, runningPlan, stepId, context());

    expect(event).toMatchObject({
      eventType: "task.step.started",
      schemaVersion: 1,
      taskId: task.id,
      accountId: task.accountId,
      workspaceId: task.workspaceId,
      stepId,
      sequence: 1,
      occurredAt: startedAt,
      actorType: "worker",
      actorId: "execution-worker-step-1",
      dataClassification: "internal",
      payload: {
        planId: queuedPlan.id,
        planVersion: queuedPlan.version,
        stepKey: "build.website"
      }
    });
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("continues the Task event cursor and rejects stale or exhausted sequences", () => {
    const { task, queuedPlan } = makeRunningTaskAndPlan(7);
    const runningPlan = transitionStep(queuedPlan, stepId, "running");
    expect(createTaskStepStartedEvent(task, queuedPlan, runningPlan, stepId, context({ previousSequence: 7 })).sequence).toBe(8);
    expect(() => createTaskStepStartedEvent(task, queuedPlan, runningPlan, stepId, context({ previousSequence: 6 }))).toThrow(DomainError);
    expect(() => createTaskStepStartedEvent(task, queuedPlan, runningPlan, stepId, context({ previousSequence: Number.MAX_SAFE_INTEGER }))).toThrow(DomainError);
  });

  it("rejects a Task that is not running or whose active Plan binding differs", () => {
    const { task, queuedPlan } = makeRunningTaskAndPlan();
    const runningPlan = transitionStep(queuedPlan, stepId, "running");
    expect(() => createTaskStepStartedEvent({ ...task, status: "queued" } as Task, queuedPlan, runningPlan, stepId, context())).toThrow(DomainError);
    expect(() => createTaskStepStartedEvent({
      ...task,
      activePlanId: id("another-plan", "PlanId")
    } as Task, queuedPlan, runningPlan, stepId, context())).toThrow(DomainError);
  });

  it("rejects wrong Task ownership, Plan identity, version and unactivated Plan snapshots", () => {
    const { task, queuedPlan } = makeRunningTaskAndPlan();
    const runningPlan = transitionStep(queuedPlan, stepId, "running");
    expect(() => createTaskStepStartedEvent(task, { ...queuedPlan, taskId: id("another-task", "TaskId") } as ExecutionPlan, runningPlan, stepId, context())).toThrow(DomainError);
    expect(() => createTaskStepStartedEvent(task, queuedPlan, { ...runningPlan, version: 2 } as ExecutionPlan, stepId, context())).toThrow(DomainError);
    expect(() => createTaskStepStartedEvent(task, { ...queuedPlan, activatedAt: undefined } as ExecutionPlan, runningPlan, stepId, context())).toThrow(DomainError);
  });

  it("rejects missing, non-queued and fabricated Step transitions", () => {
    const { task, queuedPlan } = makeRunningTaskAndPlan();
    const runningPlan = transitionStep(queuedPlan, stepId, "running");
    expect(() => createTaskStepStartedEvent(task, queuedPlan, runningPlan, id("missing-step", "StepId"), context())).toThrow(DomainError);
    expect(() => createTaskStepStartedEvent(task, runningPlan, runningPlan, stepId, context())).toThrow(DomainError);
    expect(() => createTaskStepStartedEvent(task, queuedPlan, { ...runningPlan, steps: queuedPlan.steps } as ExecutionPlan, stepId, context())).toThrow(DomainError);
  });

  it("requires the current Task event cursor and a non-backdated occurrence time", () => {
    const { task, queuedPlan } = makeRunningTaskAndPlan();
    const runningPlan = transitionStep(queuedPlan, stepId, "running");
    expect(() => createTaskStepStartedEvent(task, queuedPlan, runningPlan, stepId, context({
      occurredAt: timestamp("2026-12-22T10:02:59.000Z")
    }))).toThrow(DomainError);
    expect(() => createTaskStepStartedEvent(task, queuedPlan, runningPlan, stepId, context({
      previousSequence: 1
    }))).toThrow(DomainError);
  });

  it("validates actor identity and malformed context records", () => {
    const { task, queuedPlan } = makeRunningTaskAndPlan();
    const runningPlan = transitionStep(queuedPlan, stepId, "running");
    expect(() => createTaskStepStartedEvent(task, queuedPlan, runningPlan, stepId, context({
      actorType: "principal",
      actorId: "another-principal"
    }),)).toThrow(DomainError);
    expect(() => createTaskStepStartedEvent(task, queuedPlan, runningPlan, stepId, context({ unexpected: true }) as never)).toThrow(DomainError);
    expect(() => createTaskStepStartedEvent(task, queuedPlan, runningPlan, stepId, context({ actorType: "service" }) as never)).toThrow(DomainError);
    expect(() => createTaskStepStartedEvent(task, queuedPlan, runningPlan, stepId, context({ occurredAt: "not-a-timestamp" }) as never)).toThrow();
  });

  it("accepts a matching principal actor and preserves trusted worker, device and system actors", () => {
    const { task, queuedPlan } = makeRunningTaskAndPlan();
    const runningPlan = transitionStep(queuedPlan, stepId, "running");
    expect(createTaskStepStartedEvent(task, queuedPlan, runningPlan, stepId, context({
      actorType: "principal",
      actorId: task.principalId
    })).actorType).toBe("principal");
    for (const actorType of ["worker", "device", "system"] as const) {
      const event = createTaskStepStartedEvent(task, queuedPlan, runningPlan, stepId, context({
        actorType,
        actorId: actorType + "-step-actor"
      }));
      expect(event.actorType).toBe(actorType);
      expect(event.actorId).toBe(actorType + "-step-actor");
    }
  });

  it("preserves optional causation and rejects malformed Plan/Step context", () => {
    const { task, queuedPlan } = makeRunningTaskAndPlan();
    const runningPlan = transitionStep(queuedPlan, stepId, "running");
    const causationId = id("cause-step-started-1", "CausationId");
    expect(createTaskStepStartedEvent(task, queuedPlan, runningPlan, stepId, context({ causationId })).causationId).toBe(causationId);
    expect(() => createTaskStepStartedEvent(task, queuedPlan, runningPlan, stepId, {
      ...context(),
      eventId: "bad id"
    } as never)).toThrow();
  });
});


describe("task.step.completed event payload", () => {
  const validPayload = (overrides: Record<string, unknown> = {}) => ({
    planId: id("plan-step-completed-1", "PlanId"),
    planVersion: positiveInteger(1, "PlanVersion") as PlanVersion,
    stepKey: "build.website",
    attemptOrdinal: 1,
    verifiedPostconditions: ["Website build passes"],
    ...overrides
  });

  it("accepts and freezes a valid bounded completion payload", () => {
    const payload = validateTaskStepCompletedEventPayload(validPayload());
    expect(payload).toEqual(validPayload());
    expect(Object.isFrozen(payload)).toBe(true);
    expect(Object.isFrozen(payload.verifiedPostconditions)).toBe(true);
  });

  it("rejects malformed identity, version, key and Attempt ordinal", () => {
    expect(() => validateTaskStepCompletedEventPayload(validPayload({ planId: "bad id" } as never))).toThrow();
    for (const planVersion of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => validateTaskStepCompletedEventPayload(validPayload({ planVersion } as never))).toThrow(DomainError);
    }
    for (const stepKey of ["", "Build.Website", "1build", "build website", "a".repeat(65)]) {
      expect(() => validateTaskStepCompletedEventPayload(validPayload({ stepKey } as never))).toThrow(DomainError);
    }
    for (const attemptOrdinal of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => validateTaskStepCompletedEventPayload(validPayload({ attemptOrdinal } as never))).toThrow(DomainError);
    }
  });

  it("rejects empty, duplicate, malformed and control-character postconditions", () => {
    for (const verifiedPostconditions of [[], [""], ["  "], ["same", "same"], ["bad" + String.fromCharCode(0) + "condition"], ["x".repeat(257)]]) {
      expect(() => validateTaskStepCompletedEventPayload(validPayload({ verifiedPostconditions } as never))).toThrow(DomainError);
    }
    const sparse = new Array(1);
    expect(() => validateTaskStepCompletedEventPayload(validPayload({ verifiedPostconditions: sparse } as never))).toThrow(DomainError);
  });

  it("rejects unknown keys, symbols, accessors, hidden fields and non-plain records", () => {
    expect(() => validateTaskStepCompletedEventPayload(validPayload({ unexpected: true }) as never)).toThrow(DomainError);
    const withSymbol = validPayload() as Record<string | symbol, unknown>;
    withSymbol[Symbol("unexpected")] = true;
    expect(() => validateTaskStepCompletedEventPayload(withSymbol as never)).toThrow(DomainError);
    const withGetter = validPayload() as Record<string, unknown>;
    Object.defineProperty(withGetter, "stepKey", { enumerable: true, get: () => "build.website" });
    expect(() => validateTaskStepCompletedEventPayload(withGetter as never)).toThrow(DomainError);
    const withHiddenField = validPayload() as Record<string, unknown>;
    Object.defineProperty(withHiddenField, "stepKey", { enumerable: false, value: "build.website" });
    expect(() => validateTaskStepCompletedEventPayload(withHiddenField as never)).toThrow(DomainError);
    const nonPlain = Object.assign(Object.create({ inherited: true }), validPayload());
    expect(() => validateTaskStepCompletedEventPayload(nonPlain as never)).toThrow(DomainError);
  });
});

describe("createTaskStepCompletedEvent", () => {
  const planAt = timestamp("2026-12-22T10:01:00.000Z");
  const queuedAt = timestamp("2026-12-22T10:02:00.000Z");
  const startedAt = timestamp("2026-12-22T10:03:00.000Z");
  const attemptCreatedAt = timestamp("2026-12-22T10:03:30.000Z");
  const attemptLeasedAt = timestamp("2026-12-22T10:03:40.000Z");
  const attemptRunningAt = timestamp("2026-12-22T10:03:50.000Z");
  const attemptSucceededAt = timestamp("2026-12-22T10:04:00.000Z");
  const verifyingAt = timestamp("2026-12-22T10:04:30.000Z");
  const completedAt = timestamp("2026-12-22T10:05:00.000Z");
  const stepId = id("step-completed-1", "StepId");

  const makeFixture = (sequence = 0) => {
    const requested = createTask({
      id: id("task-step-completed-1", "TaskId"),
      principalId: id("principal-step-completed-1", "PrincipalId"),
      accountId: id("account-step-completed-1", "AccountId"),
      workspaceId: id("workspace-step-completed-1", "WorkspaceId"),
      projectId: id("project-step-completed-1", "ProjectId"),
      createdAt: occurredAt,
      requestDigest: "f".repeat(64),
      requestReference: "request:step-completed-001"
    });
    const planning = transitionTask(requested, {
      to: "planning",
      expectedRevision: requested.revision,
      at: planAt,
      reason: "Planning has started"
    });
    const draftPlan = createExecutionPlan({
      id: id("plan-step-completed-1", "PlanId"),
      taskId: planning.id,
      version: positiveInteger(1, "PlanVersion") as PlanVersion,
      schemaVersion: 1,
      createdAt: planAt,
      steps: [{
        id: stepId,
        key: "build.website",
        required: true,
        dependsOn: [],
        postconditions: ["Website build passes"],
        status: "pending"
      }],
      provenanceDigest: "a".repeat(64)
    });
    const activatedPlan = activateExecutionPlan(draftPlan, undefined, planAt);
    const readyPlan = transitionStep(activatedPlan, stepId, "ready");
    const queuedPlan = transitionStep(readyPlan, stepId, "queued");
    const boundTask = activateTaskPlan(planning, activatedPlan, planning.revision, planAt);
    const queuedTask = transitionTask(boundTask, {
      to: "queued",
      expectedRevision: boundTask.revision,
      at: queuedAt,
      reason: "Plan is ready for execution"
    });
    const runningTask = transitionTask(queuedTask, {
      to: "running",
      expectedRevision: queuedTask.revision,
      at: startedAt,
      reason: "Execution has started"
    });
    const task = (sequence === 0 ? runningTask : { ...runningTask, lastEventSequence: sequence }) as Task;

    const attemptDraft = {
      id: id("attempt-step-completed-1", "AttemptId"),
      taskId: task.id,
      planId: queuedPlan.id,
      planVersion: queuedPlan.version,
      stepId,
      ordinal: 1,
      status: "created" as const,
      createdAt: attemptCreatedAt,
      updatedAt: attemptCreatedAt
    } satisfies Attempt;
    const recordedAttempt = recordAttempt(attemptDraft, [], task, queuedPlan);
    const leasedAttempt = transitionAttempt(recordedAttempt, "leased", attemptLeasedAt);
    const runningAttempt = transitionAttempt(leasedAttempt, "running", attemptRunningAt);
    const succeededAttempt = transitionAttempt(runningAttempt, "succeeded", attemptSucceededAt);

    const runningPlan = transitionStep(queuedPlan, stepId, "running");
    const verifyingPlan = transitionStep(runningPlan, stepId, "verifying");
    const completedPlan = transitionStep(verifyingPlan, stepId, "succeeded");
    const evidence: OutcomeEvidence = {
      postconditionsVerified: { "Website build passes": true }
    };
    const context = (overrides: Record<string, unknown> = {}) => ({
      eventId: id("event-step-completed-1", "TaskEventId"),
      occurredAt: completedAt,
      actorType: "worker" as const,
      actorId: "execution-worker-step-completed-1",
      correlationId: id("correlation-step-completed-1", "CorrelationId"),
      previousSequence: sequence,
      ...overrides
    });
    return { task, queuedPlan, verifyingPlan, completedPlan, succeededAttempt, runningAttempt, evidence, context };
  };

  it("builds task.step.completed from the exact verifying-to-succeeded transition and verified Attempt", () => {
    const fixture = makeFixture();
    const event = createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan, fixture.completedPlan, stepId,
      fixture.succeededAttempt, fixture.evidence, fixture.context()
    );
    expect(event).toMatchObject({
      eventType: "task.step.completed",
      schemaVersion: 1,
      taskId: fixture.task.id,
      accountId: fixture.task.accountId,
      workspaceId: fixture.task.workspaceId,
      stepId,
      attemptId: fixture.succeededAttempt.id,
      sequence: 1,
      occurredAt: completedAt,
      actorType: "worker",
      actorId: "execution-worker-step-completed-1",
      dataClassification: "internal",
      payload: {
        planId: fixture.verifyingPlan.id,
        planVersion: fixture.verifyingPlan.version,
        stepKey: "build.website",
        attemptOrdinal: 1,
        verifiedPostconditions: ["Website build passes"]
      }
    });
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
    expect(Object.isFrozen((event.payload as unknown as { verifiedPostconditions: readonly string[] }).verifiedPostconditions)).toBe(true);
  });

  it("preserves the per-Task event cursor and optional causation", () => {
    const fixture = makeFixture(7);
    const causationId = id("cause-step-completed-1", "CausationId");
    const event = createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan, fixture.completedPlan, stepId,
      fixture.succeededAttempt, fixture.evidence, fixture.context({ causationId })
    );
    expect(event.sequence).toBe(8);
    expect(event.causationId).toBe(causationId);
    expect(() => createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan, fixture.completedPlan, stepId,
      fixture.succeededAttempt, fixture.evidence, fixture.context({ previousSequence: 6 })
    )).toThrow(DomainError);
    expect(() => createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan, fixture.completedPlan, stepId,
      fixture.succeededAttempt, fixture.evidence, fixture.context({ previousSequence: Number.MAX_SAFE_INTEGER })
    )).toThrow(DomainError);
  });

  it("rejects missing or false evidence for any required postcondition", () => {
    const fixture = makeFixture();
    for (const evidence of [
      { postconditionsVerified: {} },
      { postconditionsVerified: { "Website build passes": false } },
      { postconditionsVerified: { "Website build passes": true }, unexpected: true }
    ]) {
      expect(() => createTaskStepCompletedEvent(
        fixture.task, fixture.verifyingPlan, fixture.completedPlan, stepId,
        fixture.succeededAttempt, evidence as never, fixture.context()
      )).toThrow(DomainError);
    }
  });

  it("rejects wrong Task, Plan, Step and Attempt linkage", () => {
    const fixture = makeFixture();
    expect(() => createTaskStepCompletedEvent(
      { ...fixture.task, id: id("another-task", "TaskId") } as Task,
      fixture.verifyingPlan, fixture.completedPlan, stepId,
      fixture.succeededAttempt, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepCompletedEvent(
      fixture.task, { ...fixture.verifyingPlan, id: id("another-plan", "PlanId") } as ExecutionPlan,
      fixture.completedPlan, stepId, fixture.succeededAttempt, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan, fixture.completedPlan, id("missing-step", "StepId"),
      fixture.succeededAttempt, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan, fixture.completedPlan, stepId,
      { ...fixture.succeededAttempt, taskId: id("another-task", "TaskId") } as Attempt,
      fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan, fixture.completedPlan, stepId,
      { ...fixture.succeededAttempt, planId: id("another-plan", "PlanId") } as Attempt,
      fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan, fixture.completedPlan, stepId,
      { ...fixture.succeededAttempt, planVersion: 2 } as Attempt,
      fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan, fixture.completedPlan, stepId,
      { ...fixture.succeededAttempt, stepId: id("another-step", "StepId") } as Attempt,
      fixture.evidence, fixture.context()
    )).toThrow(DomainError);
  });

  it("rejects a non-succeeded Attempt, invalid ordinal and backdated Attempt result", () => {
    const fixture = makeFixture();
    expect(() => createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan, fixture.completedPlan, stepId,
      fixture.runningAttempt, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan, fixture.completedPlan, stepId,
      { ...fixture.succeededAttempt, ordinal: 2 } as Attempt,
      fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan, fixture.completedPlan, stepId,
      { ...fixture.succeededAttempt, updatedAt: timestamp("2026-12-22T10:06:00.000Z") } as Attempt,
      fixture.evidence, fixture.context()
    )).toThrow(DomainError);
  });

  it("rejects fabricated or non-immutable Plan transitions", () => {
    const fixture = makeFixture();
    expect(() => createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan, fixture.verifyingPlan, stepId,
      fixture.succeededAttempt, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan,
      { ...fixture.completedPlan } as ExecutionPlan,
      stepId, fixture.succeededAttempt, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan,
      transitionStep(fixture.queuedPlan, stepId, "cancelled"),
      stepId, fixture.succeededAttempt, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepCompletedEvent(
      { ...fixture.task, status: "queued" } as Task,
      fixture.verifyingPlan, fixture.completedPlan, stepId,
      fixture.succeededAttempt, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
  });

  it("requires the canonical actor identity and valid event context", () => {
    const fixture = makeFixture();
    expect(() => createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan, fixture.completedPlan, stepId,
      fixture.succeededAttempt, fixture.evidence,
      fixture.context({ actorType: "principal", actorId: "another-principal" })
    )).toThrow(DomainError);
    expect(() => createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan, fixture.completedPlan, stepId,
      fixture.succeededAttempt, fixture.evidence,
      fixture.context({ actorType: "service" }) as never
    )).toThrow(DomainError);
    expect(() => createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan, fixture.completedPlan, stepId,
      fixture.succeededAttempt, fixture.evidence,
      fixture.context({ occurredAt: timestamp("2026-12-22T10:02:59.000Z") })
    )).toThrow(DomainError);
    expect(() => createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan, fixture.completedPlan, stepId,
      fixture.succeededAttempt, fixture.evidence,
      fixture.context({ unexpected: true }) as never
    )).toThrow(DomainError);
  });

  it("rejects mutable Attempt records even when their values otherwise match", () => {
    const fixture = makeFixture();
    expect(() => createTaskStepCompletedEvent(
      fixture.task, fixture.verifyingPlan, fixture.completedPlan, stepId,
      { ...fixture.succeededAttempt } as Attempt,
      fixture.evidence, fixture.context()
    )).toThrow(DomainError);
  });
});


describe("task.step.failed event payload", () => {
  const validPayload = (overrides: Record<string, unknown> = {}) => ({
    planId: id("plan-step-failed-1", "PlanId"),
    planVersion: positiveInteger(1, "PlanVersion") as PlanVersion,
    stepKey: "build.website",
    attemptOrdinal: 1,
    failureCode: "BUILD_FAILED",
    ...overrides
  });

  it("accepts bounded failure payloads with an optional failure code", () => {
    expect(validateTaskStepFailedEventPayload(validPayload())).toMatchObject(validPayload());
    expect(validateTaskStepFailedEventPayload(validPayload({ failureCode: null })).failureCode).toBeNull();
    expect(Object.isFrozen(validateTaskStepFailedEventPayload(validPayload()))).toBe(true);
  });

  it("rejects malformed identity, version, key, ordinal and failure codes", () => {
    expect(() => validateTaskStepFailedEventPayload(validPayload({ planId: "bad id" } as never))).toThrow();
    for (const planVersion of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => validateTaskStepFailedEventPayload(validPayload({ planVersion } as never))).toThrow(DomainError);
    }
    for (const stepKey of ["", "Build.Website", "1build", "build website", "a".repeat(65)]) {
      expect(() => validateTaskStepFailedEventPayload(validPayload({ stepKey } as never))).toThrow(DomainError);
    }
    for (const attemptOrdinal of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => validateTaskStepFailedEventPayload(validPayload({ attemptOrdinal } as never))).toThrow(DomainError);
    }
    for (const failureCode of ["", "   ", "x".repeat(129), "bad" + String.fromCharCode(0) + "code"]) {
      expect(() => validateTaskStepFailedEventPayload(validPayload({ failureCode } as never))).toThrow(DomainError);
    }
  });

  it("rejects unknown keys, symbols, accessors, hidden fields and non-plain records", () => {
    expect(() => validateTaskStepFailedEventPayload(validPayload({ unexpected: true }) as never)).toThrow(DomainError);
    const withSymbol = validPayload() as Record<string | symbol, unknown>;
    withSymbol[Symbol("unexpected")] = true;
    expect(() => validateTaskStepFailedEventPayload(withSymbol as never)).toThrow(DomainError);
    const withGetter = validPayload() as Record<string, unknown>;
    Object.defineProperty(withGetter, "stepKey", { enumerable: true, get: () => "build.website" });
    expect(() => validateTaskStepFailedEventPayload(withGetter as never)).toThrow(DomainError);
    const withHiddenField = validPayload() as Record<string, unknown>;
    Object.defineProperty(withHiddenField, "stepKey", { enumerable: false, value: "build.website" });
    expect(() => validateTaskStepFailedEventPayload(withHiddenField as never)).toThrow(DomainError);
    const nonPlain = Object.assign(Object.create({ inherited: true }), validPayload());
    expect(() => validateTaskStepFailedEventPayload(nonPlain as never)).toThrow(DomainError);
  });
});

describe("createTaskStepFailedEvent", () => {
  const planAt = timestamp("2026-12-22T10:01:00.000Z");
  const queuedAt = timestamp("2026-12-22T10:02:00.000Z");
  const startedAt = timestamp("2026-12-22T10:03:00.000Z");
  const attemptCreatedAt = timestamp("2026-12-22T10:03:30.000Z");
  const attemptLeasedAt = timestamp("2026-12-22T10:03:40.000Z");
  const attemptRunningAt = timestamp("2026-12-22T10:03:50.000Z");
  const attemptFailedAt = timestamp("2026-12-22T10:04:00.000Z");
  const stepFailedAt = timestamp("2026-12-22T10:04:30.000Z");
  const stepId = id("step-failed-1", "StepId");

  const makeFixture = (sequence = 0) => {
    const requested = createTask({
      id: id("task-step-failed-1", "TaskId"),
      principalId: id("principal-step-failed-1", "PrincipalId"),
      accountId: id("account-step-failed-1", "AccountId"),
      workspaceId: id("workspace-step-failed-1", "WorkspaceId"),
      projectId: id("project-step-failed-1", "ProjectId"),
      createdAt: occurredAt,
      requestDigest: "e".repeat(64),
      requestReference: "request:step-failed-001"
    });
    const planning = transitionTask(requested, {
      to: "planning",
      expectedRevision: requested.revision,
      at: planAt,
      reason: "Planning has started"
    });
    const draftPlan = createExecutionPlan({
      id: id("plan-step-failed-1", "PlanId"),
      taskId: planning.id,
      version: positiveInteger(1, "PlanVersion") as PlanVersion,
      schemaVersion: 1,
      createdAt: planAt,
      steps: [{
        id: stepId,
        key: "build.website",
        required: true,
        dependsOn: [],
        postconditions: ["Website build passes"],
        status: "pending"
      }],
      provenanceDigest: "b".repeat(64)
    });
    const activatedPlan = activateExecutionPlan(draftPlan, undefined, planAt);
    const readyPlan = transitionStep(activatedPlan, stepId, "ready");
    const queuedPlan = transitionStep(readyPlan, stepId, "queued");
    const boundTask = activateTaskPlan(planning, activatedPlan, planning.revision, planAt);
    const queuedTask = transitionTask(boundTask, {
      to: "queued",
      expectedRevision: boundTask.revision,
      at: queuedAt,
      reason: "Plan is ready for execution"
    });
    const runningTask = transitionTask(queuedTask, {
      to: "running",
      expectedRevision: queuedTask.revision,
      at: startedAt,
      reason: "Execution has started"
    });
    const task = (sequence === 0 ? runningTask : { ...runningTask, lastEventSequence: sequence }) as Task;

    const attemptDraft = {
      id: id("attempt-step-failed-1", "AttemptId"),
      taskId: task.id,
      planId: queuedPlan.id,
      planVersion: queuedPlan.version,
      stepId,
      ordinal: 1,
      status: "created" as const,
      createdAt: attemptCreatedAt,
      updatedAt: attemptCreatedAt
    } satisfies Attempt;
    const recordedAttempt = recordAttempt(attemptDraft, [], task, queuedPlan);
    const leasedAttempt = transitionAttempt(recordedAttempt, "leased", attemptLeasedAt);
    const runningAttempt = transitionAttempt(leasedAttempt, "running", attemptRunningAt);
    const failedAttempt = Object.freeze({
      ...transitionAttempt(runningAttempt, "failed", attemptFailedAt),
      failureCode: "BUILD_FAILED"
    });

    const runningPlan = transitionStep(queuedPlan, stepId, "running");
    const failedPlan = transitionStep(runningPlan, stepId, "failed");
    const context = (overrides: Record<string, unknown> = {}) => ({
      eventId: id("event-step-failed-1", "TaskEventId"),
      occurredAt: stepFailedAt,
      actorType: "worker" as const,
      actorId: "execution-worker-step-failed-1",
      correlationId: id("correlation-step-failed-1", "CorrelationId"),
      previousSequence: sequence,
      ...overrides
    });
    return { task, queuedPlan, runningPlan, failedPlan, failedAttempt, runningAttempt, context };
  };

  it("builds task.step.failed from the exact executing-to-failed transition and matching failed Attempt", () => {
    const fixture = makeFixture();
    const event = createTaskStepFailedEvent(
      fixture.task, fixture.runningPlan, fixture.failedPlan, stepId,
      fixture.failedAttempt, fixture.context()
    );
    expect(event).toMatchObject({
      eventType: "task.step.failed",
      schemaVersion: 1,
      taskId: fixture.task.id,
      accountId: fixture.task.accountId,
      workspaceId: fixture.task.workspaceId,
      stepId,
      attemptId: fixture.failedAttempt.id,
      sequence: 1,
      occurredAt: stepFailedAt,
      actorType: "worker",
      actorId: "execution-worker-step-failed-1",
      dataClassification: "internal",
      payload: {
        planId: fixture.runningPlan.id,
        planVersion: fixture.runningPlan.version,
        stepKey: "build.website",
        attemptOrdinal: 1,
        failureCode: "BUILD_FAILED"
      }
    });
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("preserves the per-Task cursor and optional causation", () => {
    const fixture = makeFixture(7);
    const causationId = id("cause-step-failed-1", "CausationId");
    const event = createTaskStepFailedEvent(
      fixture.task, fixture.runningPlan, fixture.failedPlan, stepId,
      fixture.failedAttempt, fixture.context({ causationId })
    );
    expect(event.sequence).toBe(8);
    expect(event.causationId).toBe(causationId);
    expect(() => createTaskStepFailedEvent(
      fixture.task, fixture.runningPlan, fixture.failedPlan, stepId,
      fixture.failedAttempt, fixture.context({ previousSequence: 6 })
    )).toThrow(DomainError);
  });

  it("rejects mismatched Task, Plan, Step and Attempt identities", () => {
    const fixture = makeFixture();
    expect(() => createTaskStepFailedEvent(
      { ...fixture.task, id: id("another-task", "TaskId") } as Task,
      fixture.runningPlan, fixture.failedPlan, stepId, fixture.failedAttempt, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepFailedEvent(
      fixture.task, { ...fixture.runningPlan, id: id("another-plan", "PlanId") } as ExecutionPlan,
      fixture.failedPlan, stepId, fixture.failedAttempt, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepFailedEvent(
      fixture.task, fixture.runningPlan, fixture.failedPlan, id("missing-step", "StepId"),
      fixture.failedAttempt, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepFailedEvent(
      fixture.task, fixture.runningPlan, fixture.failedPlan, stepId,
      { ...fixture.failedAttempt, taskId: id("another-task", "TaskId") } as Attempt, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepFailedEvent(
      fixture.task, fixture.runningPlan, fixture.failedPlan, stepId,
      { ...fixture.failedAttempt, planVersion: 2 } as Attempt, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepFailedEvent(
      fixture.task, fixture.runningPlan, fixture.failedPlan, stepId,
      { ...fixture.failedAttempt, stepId: id("another-step", "StepId") } as Attempt, fixture.context()
    )).toThrow(DomainError);
  });

  it("rejects non-failed Attempts, mutable records and backdated outcomes", () => {
    const fixture = makeFixture();
    expect(() => createTaskStepFailedEvent(
      fixture.task, fixture.runningPlan, fixture.failedPlan, stepId,
      fixture.runningAttempt, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepFailedEvent(
      fixture.task, fixture.runningPlan, fixture.failedPlan, stepId,
      { ...fixture.failedAttempt } as Attempt, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepFailedEvent(
      fixture.task, fixture.runningPlan, fixture.failedPlan, stepId,
      { ...fixture.failedAttempt, updatedAt: timestamp("2026-12-22T10:05:00.000Z") } as Attempt,
      fixture.context()
    )).toThrow(DomainError);
  });

  it("rejects fabricated Plan transitions, non-executing source states and non-running Tasks", () => {
    const fixture = makeFixture();
    expect(() => createTaskStepFailedEvent(
      fixture.task, fixture.runningPlan, fixture.runningPlan, stepId,
      fixture.failedAttempt, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepFailedEvent(
      fixture.task, fixture.runningPlan, { ...fixture.failedPlan } as ExecutionPlan, stepId,
      fixture.failedAttempt, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepFailedEvent(
      fixture.task, fixture.queuedPlan, fixture.failedPlan, stepId,
      fixture.failedAttempt, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskStepFailedEvent(
      { ...fixture.task, status: "queued" } as Task,
      fixture.runningPlan, fixture.failedPlan, stepId, fixture.failedAttempt, fixture.context()
    )).toThrow(DomainError);
  });

  it("validates actor identity, event time and context structure", () => {
    const fixture = makeFixture();
    expect(() => createTaskStepFailedEvent(
      fixture.task, fixture.runningPlan, fixture.failedPlan, stepId, fixture.failedAttempt,
      fixture.context({ actorType: "principal", actorId: "another-principal" })
    )).toThrow(DomainError);
    expect(() => createTaskStepFailedEvent(
      fixture.task, fixture.runningPlan, fixture.failedPlan, stepId, fixture.failedAttempt,
      fixture.context({ actorType: "service" }) as never
    )).toThrow(DomainError);
    expect(() => createTaskStepFailedEvent(
      fixture.task, fixture.runningPlan, fixture.failedPlan, stepId, fixture.failedAttempt,
      fixture.context({ occurredAt: timestamp("2026-12-22T10:02:59.000Z") })
    )).toThrow(DomainError);
    expect(() => createTaskStepFailedEvent(
      fixture.task, fixture.runningPlan, fixture.failedPlan, stepId, fixture.failedAttempt,
      fixture.context({ unexpected: true }) as never
    )).toThrow(DomainError);
  });
});


describe("createTaskVerificationStartedEvent", () => {
  const planAt = timestamp("2026-12-22T10:01:00.000Z");
  const queuedAt = timestamp("2026-12-22T10:02:00.000Z");
  const runningAt = timestamp("2026-12-22T10:03:00.000Z");
  const verifyingAt = timestamp("2026-12-22T10:04:00.000Z");

  const makeTask = () => createTask({
    id: id("task-verification-1", "TaskId"),
    principalId: id("principal-verification-1", "PrincipalId"),
    accountId: id("account-verification-1", "AccountId"),
    workspaceId: id("workspace-verification-1", "WorkspaceId"),
    createdAt: occurredAt,
    requestDigest: "b".repeat(64)
  });

  const toRunning = (task: Task) => {
    const planning = transitionTask(task, {
      to: "planning", expectedRevision: task.revision, at: planAt, reason: "Planning started"
    });
    const planBound = {
      ...planning,
      activePlanId: id("plan-verification-1", "PlanId"),
      activePlanVersion: positiveInteger(1, "PlanVersion") as PlanVersion
    } as Task;
    const queued = transitionTask(planBound, {
      to: "queued", expectedRevision: planBound.revision, at: queuedAt, reason: "Plan is ready"
    });
    return transitionTask(queued, {
      to: "running", expectedRevision: queued.revision, at: runningAt, reason: "Execution started"
    });
  };

  const context = (overrides: Record<string, unknown> = {}) => ({
    eventId: id("event-verification-1", "TaskEventId"),
    occurredAt: verifyingAt,
    actorType: "worker" as const,
    actorId: "verification-worker-1",
    correlationId: id("correlation-verification-1", "CorrelationId"),
    previousSequence: 0,
    ...overrides
  });

  const transitionToVerifying = (task: Task, at = verifyingAt, reason = "Independent verification started") =>
    transitionTask(task, {
      to: "verifying", expectedRevision: task.revision, at, reason
    });

  it("builds task.verification.started from the exact running-to-verifying transition", () => {
    const before = toRunning(makeTask());
    const after = transitionToVerifying(before);
    const event = createTaskVerificationStartedEvent(before, after, context(), "Independent verification started");

    expect(event).toMatchObject({
      eventType: "task.verification.started",
      schemaVersion: 1,
      taskId: before.id,
      accountId: before.accountId,
      workspaceId: before.workspaceId,
      sequence: 1,
      occurredAt: verifyingAt,
      actorType: "worker",
      actorId: "verification-worker-1",
      dataClassification: "internal",
      payload: {
        planId: before.activePlanId,
        planVersion: before.activePlanVersion,
        reason: "Independent verification started"
      }
    });
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("preserves the per-Task event cursor and optional causation", () => {
    const before = { ...toRunning(makeTask()), lastEventSequence: 12 } as Task;
    const after = transitionToVerifying(before);
    const event = createTaskVerificationStartedEvent(
      before, after, context({ previousSequence: 12, causationId: id("cause-verification-1", "CausationId") }),
      "Verification started"
    );
    expect(event.sequence).toBe(13);
    expect(event.causationId).toBe("cause-verification-1");
    expect(() => createTaskVerificationStartedEvent(before, after, context({ previousSequence: 11 }), "Verification started")).toThrow(DomainError);
    expect(() => createTaskVerificationStartedEvent(before, after, context({ previousSequence: Number.MAX_SAFE_INTEGER }), "Verification started")).toThrow(DomainError);
  });

  it("rejects non-running sources, incorrect destinations and fabricated transitions", () => {
    const before = toRunning(makeTask());
    const after = transitionToVerifying(before);
    expect(() => createTaskVerificationStartedEvent(after, after, context(), "Verification started")).toThrow(DomainError);
    expect(() => createTaskVerificationStartedEvent(before, before, context(), "Verification started")).toThrow(DomainError);
    expect(() => createTaskVerificationStartedEvent(before, { ...after, revision: after.revision + 1 } as Task, context(), "Verification started")).toThrow(DomainError);
    expect(() => createTaskVerificationStartedEvent(before, { ...after, updatedAt: before.updatedAt } as Task, context(), "Verification started")).toThrow(DomainError);
  });

  it("requires a complete active Plan binding and matching principal actor", () => {
    const before = toRunning(makeTask());
    const after = transitionToVerifying(before);
    expect(() => createTaskVerificationStartedEvent(
      { ...before, activePlanVersion: undefined } as Task, after, context(), "Verification started"
    )).toThrow(DomainError);
    expect(() => createTaskVerificationStartedEvent(
      before, after, context({ actorType: "principal", actorId: "different-principal" }), "Verification started"
    )).toThrow(DomainError);
    expect(createTaskVerificationStartedEvent(
      before, after, context({ actorType: "principal", actorId: "principal-verification-1" }), "Verification started"
    ).actorType).toBe("principal");
  });

  it("rejects malformed reasons, timestamps, actors and context records", () => {
    const before = toRunning(makeTask());
    const after = transitionToVerifying(before);
    for (const reason of ["", "   ", "r".repeat(513), "reason" + String.fromCharCode(0), "reason" + String.fromCharCode(31)]) {
      expect(() => createTaskVerificationStartedEvent(before, after, context(), reason)).toThrow(DomainError);
    }
    expect(() => createTaskVerificationStartedEvent(before, after, context({ unexpected: true }) as never, "Verification started")).toThrow(DomainError);
    expect(() => createTaskVerificationStartedEvent(before, after, context({ actorType: "service" }) as never, "Verification started")).toThrow(DomainError);
    expect(() => createTaskVerificationStartedEvent(before, after, context({ occurredAt: "invalid" }) as never, "Verification started")).toThrow();
    expect(() => createTaskVerificationStartedEvent(before, after, context({ occurredAt: timestamp("2026-12-22T10:02:59.000Z") }), "Verification started")).toThrow(DomainError);
  });

  it("validates and freezes the versioned payload contract", () => {
    const payload = validateTaskVerificationStartedEventPayload({
      planId: id("plan-verification-1", "PlanId"),
      planVersion: positiveInteger(1, "PlanVersion") as PlanVersion,
      reason: "Independent verification"
    });
    expect(Object.isFrozen(payload)).toBe(true);
    for (const invalid of [
      { planId: "", planVersion: 1, reason: "valid" },
      { planId: "plan-verification-1", planVersion: 0, reason: "valid" },
      { planId: "plan-verification-1", planVersion: 1, reason: "" },
      { planId: "plan-verification-1", planVersion: 1, reason: "x".repeat(513) },
      { planId: "plan-verification-1", planVersion: 1, reason: "bad" + String.fromCharCode(0) },
      { planId: "plan-verification-1", planVersion: 1, reason: "valid", extra: true }
    ]) {
      expect(() => validateTaskVerificationStartedEventPayload(invalid as never)).toThrow();
    }
  });
});


describe("task.verification.passed event payload", () => {
  const validPayload = (overrides: Record<string, unknown> = {}) => ({
    planId: id("plan-verification-passed-1", "PlanId"),
    planVersion: 1,
    totalStepCount: 3,
    requiredStepCount: 2,
    verifiedStepCount: 3,
    verifiedPostconditionCount: 4,
    ...overrides
  });

  it("accepts and freezes a bounded successful outcome summary", () => {
    const payload = validateTaskVerificationPassedEventPayload(validPayload() as never);
    expect(payload).toEqual(validPayload());
    expect(Object.isFrozen(payload)).toBe(true);
  });

  it("rejects invalid identities, versions and inconsistent counters", () => {
    for (const patch of [
      { planId: "bad plan" },
      { planVersion: 0 },
      { planVersion: 1.5 },
      { totalStepCount: 0 },
      { requiredStepCount: -1 },
      { requiredStepCount: 4 },
      { verifiedStepCount: 0 },
      { verifiedStepCount: 4 },
      { verifiedPostconditionCount: -1 },
      { unexpected: true }
    ]) {
      expect(() => validateTaskVerificationPassedEventPayload(validPayload(patch) as never)).toThrow();
    }
  });
});

describe("createTaskVerificationPassedEvent", () => {
  const planAt = timestamp("2026-12-22T10:01:00.000Z");
  const queuedAt = timestamp("2026-12-22T10:02:00.000Z");
  const runningAt = timestamp("2026-12-22T10:03:00.000Z");
  const verifyingAt = timestamp("2026-12-22T10:04:00.000Z");
  const eventAt = timestamp("2026-12-22T10:05:00.000Z");
  const stepId = id("step-verification-passed-1", "StepId");

  const makeFixture = (sequence = 0) => {
    const requested = createTask({
      id: id("task-verification-passed-1", "TaskId"),
      principalId: id("principal-verification-passed-1", "PrincipalId"),
      accountId: id("account-verification-passed-1", "AccountId"),
      workspaceId: id("workspace-verification-passed-1", "WorkspaceId"),
      projectId: id("project-verification-passed-1", "ProjectId"),
      createdAt: occurredAt,
      requestDigest: "f".repeat(64),
      requestReference: "request:verification-passed-001"
    });
    const planning = transitionTask(requested, {
      to: "planning", expectedRevision: requested.revision, at: planAt, reason: "Planning started"
    });
    const draftPlan = createExecutionPlan({
      id: id("plan-verification-passed-1", "PlanId"),
      taskId: planning.id,
      version: positiveInteger(1, "PlanVersion") as PlanVersion,
      schemaVersion: 1,
      createdAt: planAt,
      steps: [{
        id: stepId,
        key: "verify.website",
        required: true,
        dependsOn: [],
        postconditions: ["Website is reachable", "Build artifact is present"],
        status: "pending"
      }],
      provenanceDigest: "c".repeat(64)
    });
    const activatedPlan = activateExecutionPlan(draftPlan, undefined, planAt);
    const readyPlan = transitionStep(activatedPlan, stepId, "ready");
    const queuedPlan = transitionStep(readyPlan, stepId, "queued");
    const runningPlan = transitionStep(queuedPlan, stepId, "running");
    const verifyingPlan = transitionStep(runningPlan, stepId, "verifying");
    const succeededPlan = transitionStep(verifyingPlan, stepId, "succeeded");
    const boundTask = activateTaskPlan(planning, activatedPlan, planning.revision, planAt);
    const queuedTask = transitionTask(boundTask, {
      to: "queued", expectedRevision: boundTask.revision, at: queuedAt, reason: "Plan queued"
    });
    const runningTask = transitionTask(queuedTask, {
      to: "running", expectedRevision: queuedTask.revision, at: runningAt, reason: "Execution started"
    });
    const verifyingTask = transitionTask(runningTask, {
      to: "verifying", expectedRevision: runningTask.revision, at: verifyingAt, reason: "Independent verification started"
    });
    const task = (sequence === 0 ? verifyingTask : { ...verifyingTask, lastEventSequence: sequence }) as Task;
    const evidence: OutcomeEvidence = {
      postconditionsVerified: {
        "Website is reachable": true,
        "Build artifact is present": true
      }
    };
    const context = (overrides: Record<string, unknown> = {}) => ({
      eventId: id("event-verification-passed-1", "TaskEventId"),
      occurredAt: eventAt,
      actorType: "worker" as const,
      actorId: "independent-verifier-1",
      correlationId: id("correlation-verification-passed-1", "CorrelationId"),
      previousSequence: sequence,
      ...overrides
    });
    return { task, succeededPlan, evidence, context, verifyingAt };
  };

  it("builds the successful verification fact without prematurely completing the Task", () => {
    const fixture = makeFixture();
    const event = createTaskVerificationPassedEvent(
      fixture.task, fixture.succeededPlan, fixture.evidence, fixture.context()
    );
    expect(event).toMatchObject({
      eventType: "task.verification.passed",
      schemaVersion: 1,
      taskId: fixture.task.id,
      accountId: fixture.task.accountId,
      workspaceId: fixture.task.workspaceId,
      sequence: 1,
      occurredAt: eventAt,
      actorType: "worker",
      actorId: "independent-verifier-1",
      dataClassification: "internal",
      payload: {
        planId: fixture.succeededPlan.id,
        planVersion: fixture.succeededPlan.version,
        totalStepCount: 1,
        requiredStepCount: 1,
        verifiedStepCount: 1,
        verifiedPostconditionCount: 2
      }
    });
    expect(fixture.task.status).toBe("verifying");
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("continues the per-Task event cursor and preserves optional causation", () => {
    const fixture = makeFixture(9);
    const causationId = id("cause-verification-passed-1", "CausationId");
    const event = createTaskVerificationPassedEvent(
      fixture.task, fixture.succeededPlan, fixture.evidence,
      fixture.context({ causationId })
    );
    expect(event.sequence).toBe(10);
    expect(event.causationId).toBe(causationId);
    expect(() => createTaskVerificationPassedEvent(
      fixture.task, fixture.succeededPlan, fixture.evidence,
      fixture.context({ previousSequence: 8 })
    )).toThrow(DomainError);
  });

  it("rejects incomplete or false independent postcondition evidence", () => {
    const fixture = makeFixture();
    expect(() => createTaskVerificationPassedEvent(
      fixture.task, fixture.succeededPlan,
      { postconditionsVerified: { "Website is reachable": true } },
      fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskVerificationPassedEvent(
      fixture.task, fixture.succeededPlan,
      { postconditionsVerified: {
        "Website is reachable": true,
        "Build artifact is present": false
      } },
      fixture.context()
    )).toThrow(DomainError);
  });

  it("rejects a Task or Plan outside the current active verification scope", () => {
    const fixture = makeFixture();
    expect(() => createTaskVerificationPassedEvent(
      { ...fixture.task, status: "running" } as Task,
      fixture.succeededPlan, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskVerificationPassedEvent(
      { ...fixture.task, activePlanVersion: 2 } as Task,
      fixture.succeededPlan, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskVerificationPassedEvent(
      fixture.task,
      { ...fixture.succeededPlan, taskId: id("another-task", "TaskId") } as ExecutionPlan,
      fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskVerificationPassedEvent(
      fixture.task, fixture.succeededPlan, fixture.evidence,
      fixture.context({ occurredAt: timestamp("2026-12-22T10:03:59.000Z") })
    )).toThrow(DomainError);
  });

  it("rejects shallow-frozen Plans whose nested Step data remains mutable", () => {
    const fixture = makeFixture();
    const mutableStep = {
      ...fixture.succeededPlan.steps[0],
      dependsOn: [...fixture.succeededPlan.steps[0].dependsOn],
      postconditions: [...fixture.succeededPlan.steps[0].postconditions]
    };
    const shallowPlan = Object.freeze({
      ...fixture.succeededPlan,
      steps: Object.freeze([mutableStep])
    }) as unknown as ExecutionPlan;
    expect(() => createTaskVerificationPassedEvent(
      fixture.task, shallowPlan, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
  });

  it("rejects a mismatched principal actor and malformed event context", () => {
    const fixture = makeFixture();
    expect(() => createTaskVerificationPassedEvent(
      fixture.task, fixture.succeededPlan, fixture.evidence,
      fixture.context({ actorType: "principal", actorId: "another-principal" })
    )).toThrow(DomainError);
    expect(() => createTaskVerificationPassedEvent(
      fixture.task, fixture.succeededPlan, fixture.evidence,
      fixture.context({ actorType: "service" }) as never
    )).toThrow(DomainError);
    expect(() => createTaskVerificationPassedEvent(
      fixture.task, fixture.succeededPlan, fixture.evidence,
      fixture.context({ unexpected: true }) as never
    )).toThrow(DomainError);
  });
});




describe("createTaskVerificationFailedEvent", () => {
  const planAt = timestamp("2026-12-22T10:01:00.000Z");
  const queuedAt = timestamp("2026-12-22T10:02:00.000Z");
  const runningAt = timestamp("2026-12-22T10:03:00.000Z");
  const verifyingAt = timestamp("2026-12-22T10:04:00.000Z");
  const eventAt = timestamp("2026-12-22T10:05:00.000Z");
  const stepId = id("step-verification-failed-1", "StepId");

  const makeFixture = (sequence = 0) => {
    const requested = createTask({
      id: id("task-verification-failed-1", "TaskId"),
      principalId: id("principal-verification-failed-1", "PrincipalId"),
      accountId: id("account-verification-failed-1", "AccountId"),
      workspaceId: id("workspace-verification-failed-1", "WorkspaceId"),
      projectId: id("project-verification-failed-1", "ProjectId"),
      createdAt: occurredAt,
      requestDigest: "f".repeat(64),
      requestReference: "request:verification-failed-001"
    });
    const planning = transitionTask(requested, {
      to: "planning", expectedRevision: requested.revision, at: planAt, reason: "Planning started"
    });
    const draftPlan = createExecutionPlan({
      id: id("plan-verification-failed-1", "PlanId"),
      taskId: planning.id,
      version: positiveInteger(1, "PlanVersion") as PlanVersion,
      schemaVersion: 1,
      createdAt: planAt,
      steps: [{
        id: stepId,
        key: "verify.website",
        required: true,
        dependsOn: [],
        postconditions: ["Website is reachable", "Build artifact is present"],
        status: "pending"
      }],
      provenanceDigest: "d".repeat(64)
    });
    const activatedPlan = activateExecutionPlan(draftPlan, undefined, planAt);
    const readyPlan = transitionStep(activatedPlan, stepId, "ready");
    const queuedPlan = transitionStep(readyPlan, stepId, "queued");
    const runningPlan = transitionStep(queuedPlan, stepId, "running");
    const verifyingPlan = transitionStep(runningPlan, stepId, "verifying");
    const succeededPlan = transitionStep(verifyingPlan, stepId, "succeeded");
    const boundTask = activateTaskPlan(planning, activatedPlan, planning.revision, planAt);
    const queuedTask = transitionTask(boundTask, {
      to: "queued", expectedRevision: boundTask.revision, at: queuedAt, reason: "Plan queued"
    });
    const runningTask = transitionTask(queuedTask, {
      to: "running", expectedRevision: queuedTask.revision, at: runningAt, reason: "Execution started"
    });
    const verifyingTask = transitionTask(runningTask, {
      to: "verifying", expectedRevision: runningTask.revision, at: verifyingAt, reason: "Independent verification started"
    });
    const task = (sequence === 0 ? verifyingTask : { ...verifyingTask, lastEventSequence: sequence }) as Task;
    const evidence: OutcomeEvidence = {
      postconditionsVerified: {
        "Website is reachable": true,
        "Build artifact is present": false
      }
    };
    const context = (overrides: Record<string, unknown> = {}) => ({
      eventId: id("event-verification-failed-1", "TaskEventId"),
      occurredAt: eventAt,
      actorType: "worker" as const,
      actorId: "independent-verifier-1",
      correlationId: id("correlation-verification-failed-1", "CorrelationId"),
      previousSequence: sequence,
      ...overrides
    });
    return { task, runningPlan, succeededPlan, evidence, context };
  };

  it("builds a failed verification fact without failing or mutating the Task", () => {
    const fixture = makeFixture();
    const event = createTaskVerificationFailedEvent(
      fixture.task, fixture.succeededPlan, fixture.evidence, fixture.context()
    );
    expect(event).toMatchObject({
      eventType: "task.verification.failed",
      schemaVersion: 1,
      taskId: fixture.task.id,
      accountId: fixture.task.accountId,
      workspaceId: fixture.task.workspaceId,
      sequence: 1,
      occurredAt: eventAt,
      actorType: "worker",
      actorId: "independent-verifier-1",
      dataClassification: "internal",
      payload: {
        planId: fixture.succeededPlan.id,
        planVersion: fixture.succeededPlan.version,
        totalPostconditionCount: 2,
        checkedPostconditionCount: 2,
        failedPostconditionCount: 1
      }
    });
    expect(fixture.task.status).toBe("verifying");
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("rejects failed verification while any Plan step is non-terminal", () => {
    const fixture = makeFixture();
    expect(() => createTaskVerificationFailedEvent(
      fixture.task, fixture.runningPlan, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
  });

  it("continues the Task event cursor and preserves optional causation", () => {
    const fixture = makeFixture(12);
    const causationId = id("cause-verification-failed-1", "CausationId");
    const event = createTaskVerificationFailedEvent(
      fixture.task, fixture.succeededPlan, fixture.evidence,
      fixture.context({ causationId })
    );
    expect(event.sequence).toBe(13);
    expect(event.causationId).toBe(causationId);
    expect(() => createTaskVerificationFailedEvent(
      fixture.task, fixture.succeededPlan, fixture.evidence,
      fixture.context({ previousSequence: 11 })
    )).toThrow(DomainError);
  });

  it("requires at least one explicit failed postcondition and rejects unknown or non-boolean evidence", () => {
    const fixture = makeFixture();
    expect(() => createTaskVerificationFailedEvent(
      fixture.task, fixture.succeededPlan,
      { postconditionsVerified: {
        "Website is reachable": true,
        "Build artifact is present": true
      } },
      fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskVerificationFailedEvent(
      fixture.task, fixture.succeededPlan,
      { postconditionsVerified: { "Unknown postcondition": false } },
      fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskVerificationFailedEvent(
      fixture.task, fixture.succeededPlan,
      { postconditionsVerified: {
        "Website is reachable": true,
        "Build artifact is present": "false"
      } as never },
      fixture.context()
    )).toThrow(DomainError);
  });

  it("rejects a Task or Plan outside the current active verification scope", () => {
    const fixture = makeFixture();
    expect(() => createTaskVerificationFailedEvent(
      { ...fixture.task, status: "running" } as Task,
      fixture.succeededPlan, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskVerificationFailedEvent(
      { ...fixture.task, activePlanVersion: 2 } as Task,
      fixture.succeededPlan, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskVerificationFailedEvent(
      fixture.task,
      { ...fixture.succeededPlan, taskId: id("another-task", "TaskId") } as ExecutionPlan,
      fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskVerificationFailedEvent(
      fixture.task, fixture.succeededPlan, fixture.evidence,
      fixture.context({ occurredAt: timestamp("2026-12-22T10:03:59.000Z") })
    )).toThrow(DomainError);
  });

  it("rejects shallow-frozen Plans whose nested Step data remains mutable", () => {
    const fixture = makeFixture();
    const mutableStep = {
      ...fixture.succeededPlan.steps[0],
      dependsOn: [...fixture.succeededPlan.steps[0].dependsOn],
      postconditions: [...fixture.succeededPlan.steps[0].postconditions]
    };
    const shallowPlan = Object.freeze({
      ...fixture.succeededPlan,
      steps: Object.freeze([mutableStep])
    }) as unknown as ExecutionPlan;
    expect(() => createTaskVerificationFailedEvent(
      fixture.task, shallowPlan, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
  });

  it("validates bounded failure summaries and rejects impossible counters", () => {
    const fixture = makeFixture();
    const payload = validateTaskVerificationFailedEventPayload({
      planId: fixture.succeededPlan.id,
      planVersion: fixture.succeededPlan.version,
      totalPostconditionCount: 2,
      checkedPostconditionCount: 1,
      failedPostconditionCount: 1
    });
    expect(Object.isFrozen(payload)).toBe(true);
    expect(() => validateTaskVerificationFailedEventPayload({
      planId: fixture.succeededPlan.id,
      planVersion: fixture.succeededPlan.version,
      totalPostconditionCount: 2,
      checkedPostconditionCount: 3,
      failedPostconditionCount: 1
    })).toThrow(DomainError);
    expect(() => validateTaskVerificationFailedEventPayload({
      planId: fixture.succeededPlan.id,
      planVersion: fixture.succeededPlan.version,
      totalPostconditionCount: 2,
      checkedPostconditionCount: 2,
      failedPostconditionCount: 0
    })).toThrow(DomainError);
  });

  it("rejects a mismatched principal actor and malformed event context", () => {
    const fixture = makeFixture();
    expect(() => createTaskVerificationFailedEvent(
      fixture.task, fixture.succeededPlan, fixture.evidence,
      fixture.context({ actorType: "principal", actorId: "another-principal" })
    )).toThrow(DomainError);
    expect(() => createTaskVerificationFailedEvent(
      fixture.task, fixture.succeededPlan, fixture.evidence,
      fixture.context({ actorType: "service" }) as never
    )).toThrow(DomainError);
    expect(() => createTaskVerificationFailedEvent(
      fixture.task, fixture.succeededPlan, fixture.evidence,
      fixture.context({ unexpected: true }) as never
    )).toThrow(DomainError);
  });
});

describe("task.succeeded event payload", () => {
  const validPayload = (overrides: Record<string, unknown> = {}) => ({
    planId: id("plan-task-succeeded-1", "PlanId"),
    planVersion: 1,
    totalStepCount: 3,
    requiredStepCount: 2,
    verifiedStepCount: 3,
    verifiedPostconditionCount: 4,
    ...overrides
  });

  it("accepts and freezes a bounded successful outcome summary", () => {
    const payload = validateTaskSucceededEventPayload(validPayload() as never);
    expect(payload).toEqual(validPayload());
    expect(Object.isFrozen(payload)).toBe(true);
  });

  it("rejects invalid identities, versions and inconsistent counters", () => {
    for (const patch of [
      { planId: "bad plan" },
      { planVersion: 0 },
      { planVersion: 1.5 },
      { totalStepCount: 0 },
      { requiredStepCount: -1 },
      { requiredStepCount: 4 },
      { verifiedStepCount: 0 },
      { verifiedStepCount: 4 },
      { verifiedStepCount: 1 },
      { verifiedPostconditionCount: -1 },
      { unexpected: true }
    ]) {
      expect(() => validateTaskSucceededEventPayload(validPayload(patch) as never)).toThrow();
    }
  });
});

describe("createTaskSucceededEvent", () => {
  const planAt = timestamp("2026-12-22T10:01:00.000Z");
  const queuedAt = timestamp("2026-12-22T10:02:00.000Z");
  const runningAt = timestamp("2026-12-22T10:03:00.000Z");
  const verifyingAt = timestamp("2026-12-22T10:04:00.000Z");
  const eventAt = timestamp("2026-12-22T10:05:00.000Z");
  const stepId = id("step-task-succeeded-1", "StepId");

  const makeFixture = (sequence = 0) => {
    const requested = createTask({
      id: id("task-succeeded-1", "TaskId"),
      principalId: id("principal-succeeded-1", "PrincipalId"),
      accountId: id("account-succeeded-1", "AccountId"),
      workspaceId: id("workspace-succeeded-1", "WorkspaceId"),
      projectId: id("project-succeeded-1", "ProjectId"),
      createdAt: occurredAt,
      requestDigest: "e".repeat(64),
      requestReference: "request:task-succeeded-001"
    });
    const planning = transitionTask(requested, {
      to: "planning", expectedRevision: requested.revision, at: planAt, reason: "Planning started"
    });
    const draftPlan = createExecutionPlan({
      id: id("plan-task-succeeded-1", "PlanId"),
      taskId: planning.id,
      version: positiveInteger(1, "PlanVersion") as PlanVersion,
      schemaVersion: 1,
      createdAt: planAt,
      steps: [{
        id: stepId,
        key: "verify.website",
        required: true,
        dependsOn: [],
        postconditions: ["Website is reachable", "Build artifact is present"],
        status: "pending"
      }],
      provenanceDigest: "d".repeat(64)
    });
    const activatedPlan = activateExecutionPlan(draftPlan, undefined, planAt);
    const readyPlan = transitionStep(activatedPlan, stepId, "ready");
    const queuedPlan = transitionStep(readyPlan, stepId, "queued");
    const runningPlan = transitionStep(queuedPlan, stepId, "running");
    const verifyingPlan = transitionStep(runningPlan, stepId, "verifying");
    const succeededPlan = transitionStep(verifyingPlan, stepId, "succeeded");
    const boundTask = activateTaskPlan(planning, activatedPlan, planning.revision, planAt);
    const queuedTask = transitionTask(boundTask, {
      to: "queued", expectedRevision: boundTask.revision, at: queuedAt, reason: "Plan queued"
    });
    const runningTask = transitionTask(queuedTask, {
      to: "running", expectedRevision: queuedTask.revision, at: runningAt, reason: "Execution started"
    });
    const verifyingTask = transitionTask(runningTask, {
      to: "verifying", expectedRevision: runningTask.revision, at: verifyingAt, reason: "Independent verification started"
    });
    const before = (sequence === 0 ? verifyingTask : { ...verifyingTask, lastEventSequence: sequence }) as Task;
    const after = transitionTask(before, {
      to: "succeeded", expectedRevision: before.revision, at: eventAt, reason: "All mandatory postconditions verified"
    });
    const evidence: OutcomeEvidence = {
      postconditionsVerified: {
        "Website is reachable": true,
        "Build artifact is present": true
      }
    };
    const context = (overrides: Record<string, unknown> = {}) => ({
      eventId: id("event-task-succeeded-1", "TaskEventId"),
      occurredAt: eventAt,
      actorType: "worker" as const,
      actorId: "independent-verifier-1",
      correlationId: id("correlation-task-succeeded-1", "CorrelationId"),
      previousSequence: sequence,
      ...overrides
    });
    return { before, after, succeededPlan, evidence, context };
  };

  it("builds task.succeeded only after independently verified success", () => {
    const fixture = makeFixture();
    const event = createTaskSucceededEvent(
      fixture.before, fixture.after, fixture.succeededPlan, fixture.evidence, fixture.context()
    );
    expect(event).toMatchObject({
      eventType: "task.succeeded",
      schemaVersion: 1,
      taskId: fixture.before.id,
      accountId: fixture.before.accountId,
      workspaceId: fixture.before.workspaceId,
      sequence: 1,
      occurredAt: eventAt,
      actorType: "worker",
      actorId: "independent-verifier-1",
      dataClassification: "internal",
      payload: {
        planId: fixture.succeededPlan.id,
        planVersion: fixture.succeededPlan.version,
        totalStepCount: 1,
        requiredStepCount: 1,
        verifiedStepCount: 1,
        verifiedPostconditionCount: 2
      }
    });
    expect(fixture.before.status).toBe("verifying");
    expect(fixture.after.status).toBe("succeeded");
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("continues the per-Task event cursor and preserves optional causation", () => {
    const fixture = makeFixture(9);
    const causationId = id("cause-task-succeeded-1", "CausationId");
    const event = createTaskSucceededEvent(
      fixture.before, fixture.after, fixture.succeededPlan, fixture.evidence,
      fixture.context({ causationId })
    );
    expect(event.sequence).toBe(10);
    expect(event.causationId).toBe(causationId);
    expect(() => createTaskSucceededEvent(
      fixture.before, fixture.after, fixture.succeededPlan, fixture.evidence,
      fixture.context({ previousSequence: 8 })
    )).toThrow(DomainError);
  });

  it("rejects missing or false independent postcondition evidence", () => {
    const fixture = makeFixture();
    expect(() => createTaskSucceededEvent(
      fixture.before, fixture.after, fixture.succeededPlan,
      { postconditionsVerified: { "Website is reachable": true } }, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskSucceededEvent(
      fixture.before, fixture.after, fixture.succeededPlan,
      { postconditionsVerified: {
        "Website is reachable": true,
        "Build artifact is present": false
      } }, fixture.context()
    )).toThrow(DomainError);
  });

  it("rejects a Task or Plan outside the current active verification scope", () => {
    const fixture = makeFixture();
    expect(() => createTaskSucceededEvent(
      { ...fixture.before, status: "running" } as Task,
      fixture.after, fixture.succeededPlan, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskSucceededEvent(
      fixture.before, { ...fixture.after, terminalReason: "Fabricated" } as Task,
      fixture.succeededPlan, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskSucceededEvent(
      fixture.before, fixture.after,
      { ...fixture.succeededPlan, taskId: id("another-task", "TaskId") } as ExecutionPlan,
      fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskSucceededEvent(
      fixture.before, fixture.after, fixture.succeededPlan, fixture.evidence,
      fixture.context({ occurredAt: timestamp("2026-12-22T10:03:59.000Z") })
    )).toThrow(DomainError);
  });

  it("rejects shallow-frozen Plans whose nested Step data remains mutable", () => {
    const fixture = makeFixture();
    const mutableStep = {
      ...fixture.succeededPlan.steps[0],
      dependsOn: [...fixture.succeededPlan.steps[0].dependsOn],
      postconditions: [...fixture.succeededPlan.steps[0].postconditions]
    };
    const shallowPlan = Object.freeze({
      ...fixture.succeededPlan,
      steps: Object.freeze([mutableStep])
    }) as unknown as ExecutionPlan;
    expect(() => createTaskSucceededEvent(
      fixture.before, fixture.after, shallowPlan, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
  });

  it("requires matching principal identity and rejects malformed contexts", () => {
    const fixture = makeFixture();
    expect(() => createTaskSucceededEvent(
      fixture.before, fixture.after, fixture.succeededPlan, fixture.evidence,
      fixture.context({ actorType: "principal", actorId: "another-principal" })
    )).toThrow(DomainError);
    expect(() => createTaskSucceededEvent(
      fixture.before, fixture.after, fixture.succeededPlan, fixture.evidence,
      fixture.context({ actorType: "service" }) as never
    )).toThrow(DomainError);
    expect(() => createTaskSucceededEvent(
      fixture.before, fixture.after, fixture.succeededPlan, fixture.evidence,
      fixture.context({ unexpected: true }) as never
    )).toThrow(DomainError);
  });
});


describe("task.partially_succeeded event payload", () => {
  const validPayload = (overrides: Record<string, unknown> = {}) => ({
    planId: id("plan-task-partial-1", "PlanId"),
    planVersion: 1,
    totalStepCount: 2,
    requiredStepCount: 2,
    succeededStepCount: 1,
    verifiedPostconditionCount: 1,
    reconciliationVerified: true,
    ...overrides
  });

  it("accepts and freezes a reconciled partial outcome summary", () => {
    const payload = validateTaskPartiallySucceededEventPayload(validPayload() as never);
    expect(payload).toEqual(validPayload());
    expect(Object.isFrozen(payload)).toBe(true);
  });

  it("rejects inconsistent counters and missing reconciliation", () => {
    for (const patch of [
      { planId: "bad plan" },
      { planVersion: 0 },
      { totalStepCount: 0 },
      { requiredStepCount: 3 },
      { succeededStepCount: 0 },
      { succeededStepCount: 2 },
      { verifiedPostconditionCount: -1 },
      { reconciliationVerified: false },
      { unexpected: true }
    ]) {
      expect(() => validateTaskPartiallySucceededEventPayload(validPayload(patch) as never)).toThrow();
    }
  });
});

describe("createTaskPartiallySucceededEvent", () => {
  const planAt = timestamp("2026-12-22T11:01:00.000Z");
  const queuedAt = timestamp("2026-12-22T11:02:00.000Z");
  const runningAt = timestamp("2026-12-22T11:03:00.000Z");
  const verifyingAt = timestamp("2026-12-22T11:04:00.000Z");
  const eventAt = timestamp("2026-12-22T11:05:00.000Z");
  const successfulStepId = id("step-partial-success-1", "StepId");
  const incompleteStepId = id("step-partial-incomplete-1", "StepId");

  const makeFixture = (sequence = 0) => {
    const requested = createTask({
      id: id("task-partial-1", "TaskId"),
      principalId: id("principal-partial-1", "PrincipalId"),
      accountId: id("account-partial-1", "AccountId"),
      workspaceId: id("workspace-partial-1", "WorkspaceId"),
      projectId: id("project-partial-1", "ProjectId"),
      createdAt: occurredAt,
      requestDigest: "f".repeat(64),
      requestReference: "request:task-partial-001"
    });
    const planning = transitionTask(requested, {
      to: "planning", expectedRevision: requested.revision, at: planAt, reason: "Planning started"
    });
    const draftPlan = createExecutionPlan({
      id: id("plan-task-partial-1", "PlanId"),
      taskId: planning.id,
      version: positiveInteger(1, "PlanVersion") as PlanVersion,
      schemaVersion: 1,
      createdAt: planAt,
      steps: [
        {
          id: successfulStepId,
          key: "verify.api",
          required: true,
          dependsOn: [],
          postconditions: ["API endpoint responds"],
          status: "pending"
        },
        {
          id: incompleteStepId,
          key: "deliver.notification",
          required: true,
          dependsOn: [],
          postconditions: ["Notification delivered"],
          status: "pending"
        }
      ],
      provenanceDigest: "c".repeat(64)
    });
    const activatedPlan = activateExecutionPlan(draftPlan, undefined, planAt);
    let plan = transitionStep(activatedPlan, successfulStepId, "ready");
    plan = transitionStep(plan, successfulStepId, "queued");
    plan = transitionStep(plan, successfulStepId, "running");
    plan = transitionStep(plan, successfulStepId, "verifying");
    plan = transitionStep(plan, successfulStepId, "succeeded");
    plan = transitionStep(plan, incompleteStepId, "ready");
    plan = transitionStep(plan, incompleteStepId, "queued");
    plan = transitionStep(plan, incompleteStepId, "cancelled");

    const boundTask = activateTaskPlan(planning, activatedPlan, planning.revision, planAt);
    const queuedTask = transitionTask(boundTask, {
      to: "queued", expectedRevision: boundTask.revision, at: queuedAt, reason: "Plan queued"
    });
    const runningTask = transitionTask(queuedTask, {
      to: "running", expectedRevision: queuedTask.revision, at: runningAt, reason: "Execution started"
    });
    const verifyingTask = transitionTask(runningTask, {
      to: "verifying", expectedRevision: runningTask.revision, at: verifyingAt, reason: "Independent verification started"
    });
    const before = (sequence === 0 ? verifyingTask : { ...verifyingTask, lastEventSequence: sequence }) as Task;
    const after = transitionTask(before, {
      to: "partially_succeeded",
      expectedRevision: before.revision,
      at: eventAt,
      reason: "Execution stopped after reconciliation",
      reconciliationVerified: true
    });
    const evidence: OutcomeEvidence = {
      postconditionsVerified: { "API endpoint responds": true },
      reconciliationVerified: true
    };
    const context = (overrides: Record<string, unknown> = {}) => ({
      eventId: id("event-task-partial-1", "TaskEventId"),
      occurredAt: eventAt,
      actorType: "worker" as const,
      actorId: "independent-verifier-1",
      correlationId: id("correlation-task-partial-1", "CorrelationId"),
      previousSequence: sequence,
      ...overrides
    });
    return { before, after, plan, evidence, context };
  };

  it("records partial success only with verified work and explicit reconciliation", () => {
    const fixture = makeFixture();
    const event = createTaskPartiallySucceededEvent(
      fixture.before, fixture.after, fixture.plan, fixture.evidence, fixture.context()
    );
    expect(event).toMatchObject({
      eventType: "task.partially_succeeded",
      schemaVersion: 1,
      taskId: fixture.before.id,
      accountId: fixture.before.accountId,
      workspaceId: fixture.before.workspaceId,
      sequence: 1,
      occurredAt: eventAt,
      actorType: "worker",
      actorId: "independent-verifier-1",
      dataClassification: "internal",
      payload: {
        planId: fixture.plan.id,
        planVersion: fixture.plan.version,
        totalStepCount: 2,
        requiredStepCount: 2,
        succeededStepCount: 1,
        verifiedPostconditionCount: 1,
        reconciliationVerified: true
      }
    });
    expect(fixture.before.status).toBe("verifying");
    expect(fixture.after.status).toBe("partially_succeeded");
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("continues the per-Task event cursor and preserves optional causation", () => {
    const fixture = makeFixture(7);
    const causationId = id("cause-task-partial-1", "CausationId");
    const event = createTaskPartiallySucceededEvent(
      fixture.before, fixture.after, fixture.plan, fixture.evidence,
      fixture.context({ causationId })
    );
    expect(event.sequence).toBe(8);
    expect(event.causationId).toBe(causationId);
    expect(() => createTaskPartiallySucceededEvent(
      fixture.before, fixture.after, fixture.plan, fixture.evidence,
      fixture.context({ previousSequence: 6 })
    )).toThrow(DomainError);
  });

  it("rejects unverified postconditions and missing reconciliation evidence", () => {
    const fixture = makeFixture();
    expect(() => createTaskPartiallySucceededEvent(
      fixture.before, fixture.after, fixture.plan,
      { postconditionsVerified: { "API endpoint responds": false }, reconciliationVerified: true },
      fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskPartiallySucceededEvent(
      fixture.before, fixture.after, fixture.plan,
      { postconditionsVerified: { "API endpoint responds": true }, reconciliationVerified: false },
      fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskPartiallySucceededEvent(
      fixture.before, fixture.after, fixture.plan,
      { postconditionsVerified: { "API endpoint responds": true } },
      fixture.context()
    )).toThrow(DomainError);
  });

  it("rejects a fabricated transition, wrong active Plan, or mismatched actor", () => {
    const fixture = makeFixture();
    expect(() => createTaskPartiallySucceededEvent(
      { ...fixture.before, status: "running" } as Task,
      fixture.after, fixture.plan, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskPartiallySucceededEvent(
      fixture.before, { ...fixture.after, terminalReason: "Fabricated" } as Task,
      fixture.plan, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskPartiallySucceededEvent(
      fixture.before, fixture.after,
      { ...fixture.plan, taskId: id("another-task", "TaskId") } as ExecutionPlan,
      fixture.evidence, fixture.context()
    )).toThrow(DomainError);
    expect(() => createTaskPartiallySucceededEvent(
      fixture.before, fixture.after, fixture.plan, fixture.evidence,
      fixture.context({ actorType: "principal", actorId: "another-principal" })
    )).toThrow(DomainError);
  });

  it("rejects shallow-frozen Plans whose nested Step data remains mutable", () => {
    const fixture = makeFixture();
    const mutableStep = {
      ...fixture.plan.steps[0],
      dependsOn: [...fixture.plan.steps[0].dependsOn],
      postconditions: [...fixture.plan.steps[0].postconditions]
    };
    const shallowPlan = Object.freeze({
      ...fixture.plan,
      steps: Object.freeze([mutableStep, fixture.plan.steps[1]])
    }) as unknown as ExecutionPlan;
    expect(() => createTaskPartiallySucceededEvent(
      fixture.before, fixture.after, shallowPlan, fixture.evidence, fixture.context()
    )).toThrow(DomainError);
  });
});


describe("task.cancelled event payload", () => {
  const validPayload = (overrides: Record<string, unknown> = {}) => ({
    reason: "Cancellation was reconciled",
    ...overrides
  });

  it("accepts and freezes a bounded cancellation reason", () => {
    const payload = validateTaskCancelledEventPayload(validPayload());
    expect(payload.reason).toBe("Cancellation was reconciled");
    expect(Object.isFrozen(payload)).toBe(true);
  });

  it("rejects empty, oversized and control-character reasons", () => {
    for (const reason of ["", "   ", "r".repeat(513), "reason" + String.fromCharCode(0), "reason" + String.fromCharCode(31)]) {
      expect(() => validateTaskCancelledEventPayload(validPayload({ reason }) as never)).toThrow(DomainError);
    }
  });

  it("rejects unknown keys and non-plain payload records", () => {
    expect(() => validateTaskCancelledEventPayload(validPayload({ unexpected: true }) as never)).toThrow(DomainError);
    const inherited = Object.assign(Object.create({ inherited: true }), validPayload());
    expect(() => validateTaskCancelledEventPayload(inherited as never)).toThrow(DomainError);
  });
});

describe("createTaskCancelledEvent", () => {
  const planningAt = timestamp("2026-12-22T12:01:00.000Z");
  const queuedAt = timestamp("2026-12-22T12:02:00.000Z");
  const startedAt = timestamp("2026-12-22T12:03:00.000Z");
  const cancellingAt = timestamp("2026-12-22T12:04:00.000Z");
  const cancelledAt = timestamp("2026-12-22T12:05:00.000Z");
  const reason = "Cancellation was reconciled";

  const makeRunningTask = () => {
    const requested = createTask({
      id: id("task-cancelled-1", "TaskId"),
      principalId: id("principal-cancelled-1", "PrincipalId"),
      accountId: id("account-cancelled-1", "AccountId"),
      workspaceId: id("workspace-cancelled-1", "WorkspaceId"),
      projectId: id("project-cancelled-1", "ProjectId"),
      createdAt: occurredAt,
      requestDigest: "a".repeat(64),
      requestReference: "request:cancelled-001"
    });
    const planning = transitionTask(requested, {
      to: "planning", expectedRevision: requested.revision, at: planningAt, reason: "Planning started"
    });
    const withPlan = {
      ...planning,
      activePlanId: id("plan-cancelled-1", "PlanId"),
      activePlanVersion: positiveInteger(1, "PlanVersion") as PlanVersion
    } as Task;
    const queued = transitionTask(withPlan, {
      to: "queued", expectedRevision: withPlan.revision, at: queuedAt, reason: "Execution queued"
    });
    return transitionTask(queued, {
      to: "running", expectedRevision: queued.revision, at: startedAt, reason: "Execution started"
    });
  };

  const context = (overrides: Record<string, unknown> = {}) => ({
    eventId: id("event-task-cancelled-1", "TaskEventId"),
    occurredAt: cancelledAt,
    actorType: "worker" as const,
    actorId: "orchestrator-cancel-1",
    correlationId: id("correlation-task-cancelled-1", "CorrelationId"),
    previousSequence: 0,
    ...overrides
  });

  const makeCancellingTask = () => {
    const running = makeRunningTask();
    return transitionTask(running, {
      to: "cancelling",
      expectedRevision: running.revision,
      at: cancellingAt,
      reason: "Cancellation reconciliation started"
    });
  };

  const transitionToCancelled = (before: Task, cancellationReason = reason) =>
    transitionTask(before, {
      to: "cancelled",
      expectedRevision: before.revision,
      at: cancelledAt,
      reason: cancellationReason
    });

  it("builds task.cancelled from the exact cancelling-to-cancelled transition", () => {
    const before = makeCancellingTask();
    const after = transitionToCancelled(before);
    const event = createTaskCancelledEvent(before, after, context(), reason);

    expect(event).toMatchObject({
      eventType: "task.cancelled",
      schemaVersion: 1,
      taskId: before.id,
      accountId: before.accountId,
      workspaceId: before.workspaceId,
      sequence: 1,
      occurredAt: cancelledAt,
      actorType: "worker",
      actorId: "orchestrator-cancel-1",
      dataClassification: "internal",
      payload: { reason }
    });
    expect(before.status).toBe("cancelling");
    expect(after.status).toBe("cancelled");
    expect(Object.isFrozen(after)).toBe(true);
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("continues the per-Task event cursor and preserves optional causation", () => {
    const before = { ...makeCancellingTask(), lastEventSequence: 11 } as Task;
    const after = transitionToCancelled(before);
    const causationId = id("cause-task-cancelled-1", "CausationId");
    const event = createTaskCancelledEvent(
      before, after, context({ previousSequence: 11, causationId }), reason
    );

    expect(event.sequence).toBe(12);
    expect(event.causationId).toBe(causationId);
    expect(() => createTaskCancelledEvent(
      before, after, context({ previousSequence: 10 }), reason
    )).toThrow(DomainError);
    expect(() => createTaskCancelledEvent(
      before, after, context({ previousSequence: Number.MAX_SAFE_INTEGER }), reason
    )).toThrow(DomainError);
  });

  it("rejects a fabricated transition, wrong destination, or mismatched reason", () => {
    const before = makeCancellingTask();
    const after = transitionToCancelled(before);
    const failed = transitionTask(before, {
      to: "failed", expectedRevision: before.revision, at: cancelledAt, reason
    });

    expect(() => createTaskCancelledEvent(before, before, context(), reason)).toThrow(DomainError);
    expect(() => createTaskCancelledEvent(before, { ...after }, context(), reason)).toThrow(DomainError);
    expect(() => createTaskCancelledEvent(
      before, Object.freeze({ ...after, terminalReason: "Fabricated" }), context(), reason
    )).toThrow(DomainError);
    expect(() => createTaskCancelledEvent(before, after, context(), "A different reason")).toThrow(DomainError);
    expect(() => createTaskCancelledEvent(before, failed, context(), reason)).toThrow(DomainError);
    expect(() => createTaskCancelledEvent(
      before, { ...after, lastEventSequence: 1 } as Task, context(), reason
    )).toThrow(DomainError);
  });

  it("requires the principal actor to match the Task creator and validates context", () => {
    const before = makeCancellingTask();
    const after = transitionToCancelled(before);

    expect(() => createTaskCancelledEvent(
      before, after, context({ actorType: "principal", actorId: "another-principal" }), reason
    )).toThrow(DomainError);
    expect(createTaskCancelledEvent(
      before, after, context({ actorType: "principal", actorId: before.principalId }), reason
    ).actorType).toBe("principal");
    expect(() => createTaskCancelledEvent(
      before, after, context({ unexpected: true }) as never, reason
    )).toThrow(DomainError);
    expect(() => createTaskCancelledEvent(
      before, after, context({ actorType: "service" }) as never, reason
    )).toThrow(DomainError);
    expect(() => createTaskCancelledEvent(
      before, after, context({ occurredAt: "not-a-timestamp" }) as never, reason
    )).toThrow(DomainError);
  });
});


describe("task.expired event payload", () => {
  const validPayload = (overrides: Record<string, unknown> = {}) => ({
    reason: "Task exceeded its permitted lifetime",
    ...overrides
  });

  it("accepts and freezes a bounded expiration reason", () => {
    const payload = validateTaskExpiredEventPayload(validPayload());
    expect(payload.reason).toBe("Task exceeded its permitted lifetime");
    expect(Object.isFrozen(payload)).toBe(true);
  });

  it("rejects empty, oversized and control-character reasons", () => {
    for (const reason of ["", "   ", "r".repeat(513), "reason" + String.fromCharCode(0), "reason" + String.fromCharCode(31)]) {
      expect(() => validateTaskExpiredEventPayload(validPayload({ reason }) as never)).toThrow(DomainError);
    }
  });

  it("rejects unknown keys and non-plain payload records", () => {
    expect(() => validateTaskExpiredEventPayload(validPayload({ unexpected: true }) as never)).toThrow(DomainError);
    const inherited = Object.assign(Object.create({ inherited: true }), validPayload());
    expect(() => validateTaskExpiredEventPayload(inherited as never)).toThrow(DomainError);
  });
});

describe("createTaskExpiredEvent", () => {
  const expiredAt = timestamp("2026-12-22T12:06:00.000Z");
  const reason = "Task exceeded its permitted lifetime";

  const makeRequestedTask = (overrides: Record<string, unknown> = {}) => createTask({
    id: id("task-expired-1", "TaskId"),
    principalId: id("principal-expired-1", "PrincipalId"),
    accountId: id("account-expired-1", "AccountId"),
    workspaceId: id("workspace-expired-1", "WorkspaceId"),
    projectId: id("project-expired-1", "ProjectId"),
    createdAt: occurredAt,
    requestDigest: "e".repeat(64),
    requestReference: "request:expired-001",
    ...overrides
  } as Parameters<typeof createTask>[0]);

  const context = (overrides: Record<string, unknown> = {}) => ({
    eventId: id("event-task-expired-1", "TaskEventId"),
    occurredAt: expiredAt,
    actorType: "system" as const,
    actorId: "expiration-service",
    correlationId: id("correlation-task-expired-1", "CorrelationId"),
    previousSequence: 0,
    ...overrides
  });

  const transitionToExpired = (before: Task, expirationReason = reason) =>
    transitionTask(before, {
      to: "expired",
      expectedRevision: before.revision,
      at: expiredAt,
      reason: expirationReason
    });

  it("builds task.expired from the exact transition into the terminal expired state", () => {
    const before = makeRequestedTask();
    const after = transitionToExpired(before);
    const event = createTaskExpiredEvent(before, after, context(), reason);

    expect(event).toMatchObject({
      eventType: "task.expired",
      schemaVersion: 1,
      taskId: before.id,
      accountId: before.accountId,
      workspaceId: before.workspaceId,
      sequence: 1,
      occurredAt: expiredAt,
      actorType: "system",
      actorId: "expiration-service",
      dataClassification: "internal",
      payload: { reason }
    });
    expect(before.status).toBe("requested");
    expect(after.status).toBe("expired");
    expect(Object.isFrozen(after)).toBe(true);
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("continues the per-Task event cursor and preserves optional causation", () => {
    const before = { ...makeRequestedTask(), lastEventSequence: 11 } as Task;
    const after = transitionToExpired(before);
    const causationId = id("cause-task-expired-1", "CausationId");
    const event = createTaskExpiredEvent(
      before, after, context({ previousSequence: 11, causationId }), reason
    );

    expect(event.sequence).toBe(12);
    expect(event.causationId).toBe(causationId);
    expect(() => createTaskExpiredEvent(
      before, after, context({ previousSequence: 10 }), reason
    )).toThrow(DomainError);
    expect(() => createTaskExpiredEvent(
      before, after, context({ previousSequence: Number.MAX_SAFE_INTEGER }), reason
    )).toThrow(DomainError);
  });

  it("rejects fabricated transitions, wrong destinations, and mismatched reasons", () => {
    const before = makeRequestedTask();
    const after = transitionToExpired(before);
    const failed = transitionTask(before, {
      to: "failed",
      expectedRevision: before.revision,
      at: expiredAt,
      reason
    });

    expect(() => createTaskExpiredEvent(before, before, context(), reason)).toThrow(DomainError);
    expect(() => createTaskExpiredEvent(before, { ...after }, context(), reason)).toThrow(DomainError);
    expect(() => createTaskExpiredEvent(
      before, Object.freeze({ ...after, terminalReason: "Fabricated" }), context(), reason
    )).toThrow(DomainError);
    expect(() => createTaskExpiredEvent(before, after, context(), "A different reason")).toThrow(DomainError);
    expect(() => createTaskExpiredEvent(before, failed, context(), reason)).toThrow(DomainError);
    expect(() => createTaskExpiredEvent(
      before, { ...after, lastEventSequence: 1 } as Task, context(), reason
    )).toThrow(DomainError);
  });

  it("requires the principal actor to match the Task creator and validates context", () => {
    const before = makeRequestedTask();
    const after = transitionToExpired(before);

    expect(() => createTaskExpiredEvent(
      before, after, context({ actorType: "principal", actorId: "another-principal" }), reason
    )).toThrow(DomainError);
    expect(createTaskExpiredEvent(
      before, after, context({ actorType: "principal", actorId: before.principalId }), reason
    ).actorType).toBe("principal");
    expect(() => createTaskExpiredEvent(
      before, after, context({ unexpected: true }) as never, reason
    )).toThrow(DomainError);
    expect(() => createTaskExpiredEvent(
      before, after, context({ actorType: "service" }) as never, reason
    )).toThrow(DomainError);
    expect(() => createTaskExpiredEvent(
      before, after, context({ occurredAt: "not-a-timestamp" }) as never, reason
    )).toThrow(DomainError);
  });
});


describe("createTaskReplannedEvent", () => {
  const planningAt = timestamp("2026-12-22T10:01:00.000Z");
  const firstPlanAt = timestamp("2026-12-22T10:02:00.000Z");
  const replannedAt = timestamp("2026-12-22T10:03:00.000Z");
  const reason = "A required integration dependency changed";

  const makePlanningTask = () => {
    const requested = createTask({
      id: id("task-replanned-1", "TaskId"),
      principalId: id("principal-replanned-1", "PrincipalId"),
      accountId: id("account-replanned-1", "AccountId"),
      workspaceId: id("workspace-replanned-1", "WorkspaceId"),
      projectId: id("project-replanned-1", "ProjectId"),
      createdAt: occurredAt,
      requestDigest: "a".repeat(64),
      requestReference: "request:replanned-001"
    });
    return transitionTask(requested, {
      to: "planning",
      expectedRevision: requested.revision,
      at: planningAt,
      reason: "Planning started"
    });
  };

  const makePlan = (
    task: Task,
    version: number,
    planId: string,
    createdAt: ReturnType<typeof timestamp>
  ) => createExecutionPlan({
    id: id(planId, "PlanId"),
    taskId: task.id,
    version: positiveInteger(version, "PlanVersion") as PlanVersion,
    schemaVersion: 1,
    createdAt,
    steps: [{
      id: id(`step-${planId}`, "StepId"),
      key: "build.website",
      required: true,
      dependsOn: [],
      postconditions: ["Website build passes"],
      status: "pending"
    }],
    provenanceDigest: version === 1 ? "b".repeat(64) : "c".repeat(64)
  });

  const makeFixture = (sequence = 0) => {
    const planning = { ...makePlanningTask(), lastEventSequence: sequence } as Task;
    const previousPlan = activateExecutionPlan(
      makePlan(planning, 1, "plan-replanned-old", firstPlanAt), undefined, firstPlanAt
    );
    const before = activateTaskPlan(planning, previousPlan, planning.revision, firstPlanAt);
    const nextPlan = activateExecutionPlan(
      makePlan(before, 2, "plan-replanned-new", replannedAt), 1, replannedAt
    );
    const after = activateTaskPlan(before, nextPlan, before.revision, replannedAt);
    return { before, after, previousPlan, nextPlan };
  };

  const context = (overrides: Record<string, unknown> = {}) => ({
    eventId: id("event-task-replanned-1", "TaskEventId"),
    occurredAt: replannedAt,
    actorType: "worker" as const,
    actorId: "planner-worker-replan-1",
    correlationId: id("correlation-task-replanned-1", "CorrelationId"),
    previousSequence: 0,
    ...overrides
  });

  it("builds task.replanned only for the exact next activated immutable Plan binding", () => {
    const fixture = makeFixture();
    const event = createTaskReplannedEvent(
      fixture.before, fixture.after, fixture.previousPlan, fixture.nextPlan, context(), reason
    );

    expect(event).toMatchObject({
      eventType: "task.replanned",
      schemaVersion: 1,
      taskId: fixture.before.id,
      accountId: fixture.before.accountId,
      workspaceId: fixture.before.workspaceId,
      sequence: 1,
      occurredAt: replannedAt,
      actorType: "worker",
      actorId: "planner-worker-replan-1",
      dataClassification: "internal",
      payload: {
        previousPlanId: fixture.previousPlan.id,
        previousPlanVersion: 1,
        planId: fixture.nextPlan.id,
        planVersion: 2,
        provenanceDigest: fixture.nextPlan.provenanceDigest,
        reason
      }
    });
    expect(fixture.before.activePlanId).toBe(fixture.previousPlan.id);
    expect(fixture.after.activePlanId).toBe(fixture.nextPlan.id);
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("continues the Task event cursor and preserves optional causation", () => {
    const fixture = makeFixture(7);
    const causationId = id("cause-task-replanned-1", "CausationId");
    const event = createTaskReplannedEvent(
      fixture.before, fixture.after, fixture.previousPlan, fixture.nextPlan,
      context({ previousSequence: 7, causationId }), reason
    );
    expect(event.sequence).toBe(8);
    expect(event.causationId).toBe(causationId);
    expect(() => createTaskReplannedEvent(
      fixture.before, fixture.after, fixture.previousPlan, fixture.nextPlan,
      context({ previousSequence: 6 }), reason
    )).toThrow(DomainError);
    expect(() => createTaskReplannedEvent(
      fixture.before, fixture.after, fixture.previousPlan, fixture.nextPlan,
      context({ previousSequence: Number.MAX_SAFE_INTEGER }), reason
    )).toThrow(DomainError);
  });

  it("rejects a fabricated Task binding, wrong prior Plan, or non-sequential Plan version", () => {
    const fixture = makeFixture();
    expect(() => createTaskReplannedEvent(
      fixture.before, fixture.before, fixture.previousPlan, fixture.nextPlan, context(), reason
    )).toThrow(DomainError);
    expect(() => createTaskReplannedEvent(
      fixture.before,
      { ...fixture.after, activePlanId: fixture.previousPlan.id } as Task,
      fixture.previousPlan, fixture.nextPlan, context(), reason
    )).toThrow(DomainError);
    expect(() => createTaskReplannedEvent(
      fixture.before, fixture.after,
      { ...fixture.previousPlan, id: id("another-old-plan", "PlanId") } as ExecutionPlan,
      fixture.nextPlan, context(), reason
    )).toThrow(DomainError);
    const skippedVersion = activateExecutionPlan(
      makePlan(fixture.before, 3, "plan-replanned-skipped", replannedAt), 2, replannedAt
    );
    expect(() => createTaskReplannedEvent(
      fixture.before, fixture.after, fixture.previousPlan, skippedVersion, context(), reason
    )).toThrow(DomainError);
  });

  it("rejects wrong activation time, Task scope, reason, actor, and malformed context", () => {
    const fixture = makeFixture();
    const wrongActivationAt = timestamp("2026-12-22T10:03:01.000Z");
    const wrongTimePlan = activateExecutionPlan(
      makePlan(fixture.before, 2, "plan-replanned-wrong-time", replannedAt),
      1,
      wrongActivationAt
    );
    const wrongTimeAfter = activateTaskPlan(
      fixture.before, wrongTimePlan, fixture.before.revision, wrongActivationAt
    );
    expect(() => createTaskReplannedEvent(
      fixture.before, wrongTimeAfter, fixture.previousPlan, wrongTimePlan, context(), reason
    )).toThrow(DomainError);
    expect(() => createTaskReplannedEvent(
      fixture.before, fixture.after, fixture.previousPlan,
      { ...fixture.nextPlan, taskId: id("another-task", "TaskId") } as ExecutionPlan,
      context(), reason
    )).toThrow(DomainError);
    expect(() => createTaskReplannedEvent(
      fixture.before, fixture.after, fixture.previousPlan, fixture.nextPlan, context(), " "
    )).toThrow(DomainError);
    expect(() => createTaskReplannedEvent(
      fixture.before, fixture.after, fixture.previousPlan, fixture.nextPlan,
      context({ actorType: "principal", actorId: "another-principal" }), reason
    )).toThrow(DomainError);
    expect(() => createTaskReplannedEvent(
      fixture.before, fixture.after, fixture.previousPlan, fixture.nextPlan,
      context({ unexpected: true }) as never, reason
    )).toThrow(DomainError);
  });
});
