import { describe, expect, it } from "vitest";
import { DomainError } from "../errors.js";
import { createTask, type Task } from "../task.js";
import { identifier, positiveInteger, timestamp, type Sequence, type PlanVersion } from "../primitives.js";
import { transitionTask, activateTaskPlan } from "../task-state-machine.js";
import { createExecutionPlan, activateExecutionPlan, type ExecutionPlan } from "../execution-plan.js";
import {
  CANONICAL_TASK_EVENT_TYPES,
  validateCanonicalTaskEvent,
  validateTaskRequestedEventPayload,
  createTaskRequestedEvent,
  createTaskPlanningStartedEvent,
  createTaskPlanCreatedEvent,
  validateTaskPlanCreatedEventPayload,
  validateTaskPlanActivatedEventPayload,
  createTaskPlanActivatedEvent,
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
    expect(CANONICAL_TASK_EVENT_TYPES).toHaveLength(24);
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


describe("task.plan.activated event payload", () => {
  const validPayload = () => ({
    planId: id("plan-activated-1", "PlanId"),
    planVersion: positiveInteger(1, "PlanVersion") as PlanVersion,
    planSchemaVersion: 1,
    provenanceDigest: "a".repeat(64)
  });

  it("accepts a valid immutable Plan reference", () => {
    expect(validateTaskPlanActivatedEventPayload(validPayload())).toEqual(validPayload());
  });

  it("rejects malformed versions, identifiers, digests and unknown fields", () => {
    const malformedPlanVersion = { ...validPayload(), planVersion: 0 };
    expect(() => validateTaskPlanActivatedEventPayload(malformedPlanVersion as never)).toThrow(DomainError);
    expect(() => validateTaskPlanActivatedEventPayload({ ...validPayload(), planSchemaVersion: 1.5 })).toThrow(DomainError);
    expect(() => validateTaskPlanActivatedEventPayload({ ...validPayload(), planId: "bad id" } as never)).toThrow();
    expect(() => validateTaskPlanActivatedEventPayload({ ...validPayload(), provenanceDigest: "z".repeat(64) })).toThrow(DomainError);
    expect(() => validateTaskPlanActivatedEventPayload({ ...validPayload(), unexpected: true } as never)).toThrow(DomainError);
  });
});

describe("createTaskPlanActivatedEvent", () => {
  const planCreatedAt = timestamp("2026-12-22T10:01:00.000Z");
  const activatedAt = timestamp("2026-12-22T10:02:00.000Z");

  const makeTask = (overrides: Record<string, unknown> = {}) => createTask({
    id: id("task-plan-activated-1", "TaskId"),
    principalId: id("principal-plan-activated-1", "PrincipalId"),
    accountId: id("account-plan-activated-1", "AccountId"),
    workspaceId: id("workspace-plan-activated-1", "WorkspaceId"),
    projectId: id("project-plan-activated-1", "ProjectId"),
    createdAt: occurredAt,
    requestDigest: "b".repeat(64),
    requestReference: "request:plan-activated-001",
    ...overrides
  } as Parameters<typeof createTask>[0]);

  const toPlanning = (task: Task): Task => ({
    ...transitionTask(task, {
      to: "planning",
      expectedRevision: task.revision,
      at: planCreatedAt,
      reason: "Planning has started"
    }),
    // The planning-started event is assumed persisted before Plan activation.
    lastEventSequence: 1
  });

  const makePlan = (task: Task, overrides: Record<string, unknown> = {}) =>
    createExecutionPlan({
      id: id("plan-activated-1", "PlanId"),
      taskId: task.id,
      version: positiveInteger(1, "PlanVersion") as PlanVersion,
      schemaVersion: 1,
      createdAt: planCreatedAt,
      steps: [{
        id: id("step-plan-activated-1", "StepId"),
        key: "build.website",
        required: true,
        dependsOn: [],
        postconditions: ["Website build passes"],
        status: "pending"
      }],
      provenanceDigest: "c".repeat(64),
      ...overrides
    } as Parameters<typeof createExecutionPlan>[0]);

  const context = (overrides: Record<string, unknown> = {}) => ({
    eventId: id("event-plan-activated-1", "TaskEventId"),
    occurredAt: activatedAt,
    actorType: "worker" as const,
    actorId: "planner-worker-1",
    correlationId: id("correlation-plan-activated-1", "CorrelationId"),
    previousSequence: 1,
    ...overrides
  });

  const activated = (task: Task, plan = makePlan(task), at = activatedAt) => {
    const activatedPlan = activateExecutionPlan(plan, undefined, at);
    const after = activateTaskPlan(task, activatedPlan, task.revision, at);
    return { activatedPlan, after };
  };

  it("builds the event from the exact Task-to-Plan activation", () => {
    const before = toPlanning(makeTask());
    const { activatedPlan, after } = activated(before);
    const event = createTaskPlanActivatedEvent(before, after, activatedPlan, context());

    expect(event).toMatchObject({
      eventType: "task.plan.activated",
      schemaVersion: 1,
      taskId: before.id,
      accountId: before.accountId,
      workspaceId: before.workspaceId,
      sequence: 2,
      occurredAt: activatedAt,
      actorType: "worker",
      actorId: "planner-worker-1",
      dataClassification: "internal",
      payload: {
        planId: activatedPlan.id,
        planVersion: 1,
        planSchemaVersion: 1,
        provenanceDigest: activatedPlan.provenanceDigest
      }
    });
    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("continues the per-Task event sequence and rejects a stale cursor", () => {
    const before = { ...toPlanning(makeTask()), lastEventSequence: 7 } as Task;
    const { activatedPlan, after } = activated(before);
    expect(createTaskPlanActivatedEvent(before, after, activatedPlan, context({ previousSequence: 7 })).sequence).toBe(8);
    expect(() => createTaskPlanActivatedEvent(before, after, activatedPlan, context({ previousSequence: 6 }))).toThrow(DomainError);
  });

  it("rejects a mismatched Task, unactivated Plan and activation timestamp", () => {
    const before = toPlanning(makeTask());
    const { activatedPlan, after } = activated(before);
    expect(() => createTaskPlanActivatedEvent(before, after, makePlan(toPlanning(makeTask())), context())).toThrow(DomainError);
    expect(() => createTaskPlanActivatedEvent(before, after, makePlan(before), context())).toThrow(DomainError);
    expect(() => createTaskPlanActivatedEvent(before, after, activatedPlan, context({
      occurredAt: timestamp("2026-12-22T10:03:00.000Z")
    }))).toThrow(DomainError);
  });

  it("rejects fabricated aggregate transitions and principal actor mismatch", () => {
    const before = toPlanning(makeTask());
    const { activatedPlan, after } = activated(before);
    expect(() => createTaskPlanActivatedEvent(before, { ...after, revision: before.revision } as Task, activatedPlan, context())).toThrow(DomainError);
    expect(() => createTaskPlanActivatedEvent(before, after, activatedPlan, context({
      actorType: "principal",
      actorId: "different-principal"
    }))).toThrow(DomainError);
  });

  it("does not encode approval or queueing as an implication of activation", () => {
    const before = toPlanning(makeTask());
    const { activatedPlan, after } = activated(before);
    const event = createTaskPlanActivatedEvent(before, after, activatedPlan, context());
    expect(event.eventType).toBe("task.plan.activated");
    expect(event.payload).not.toHaveProperty("approved");
    expect(event.payload).not.toHaveProperty("queued");
    expect(after.status).toBe("planning");
  });
});
