import { DomainError } from "./errors.js";
import { TERMINAL_TASK_STATES, TASK_STATES, type Task, type TaskStatus, assertTaskScopeUnchanged, validateTaskAggregate } from "./task.js";
import { identifier, timestamp, type PlanVersion, type Revision, type Timestamp } from "./primitives.js";
import { validateExecutionPlan, type ExecutionPlan } from "./execution-plan.js";
const transitions: Record<TaskStatus, readonly TaskStatus[]> = {
 requested:["planning","cancelled","expired","failed"], planning:["awaiting_approval","queued","waiting","failed","cancelled","expired"],
 awaiting_approval:["planning","queued","cancelled","expired"], queued:["running","cancelled","expired"],
 running:["waiting","verifying","retrying","cancelling","failed"], waiting:["queued","running","cancelling","cancelled","expired","failed"],
 verifying:["succeeded","partially_succeeded","retrying","cancelling","failed"], retrying:["queued","running","cancelled","expired","failed"],
 cancelling:["cancelled","failed","partially_succeeded"], succeeded:[], partially_succeeded:[], failed:[], cancelled:[], expired:[]
};
export interface TaskTransition { readonly to: TaskStatus; readonly expectedRevision: number; readonly at: Timestamp; readonly reason: string; readonly waitingReason?: string; readonly reconciliationVerified?: boolean; readonly approvalVerified?: boolean; }
const TASK_TRANSITION_FIELDS=new Set(["to","expectedRevision","at","reason","waitingReason","reconciliationVerified","approvalVerified"]);
function assertTaskTransitionRecord(value:unknown):asserts value is TaskTransition {
  const message="Invalid Task transition command record";
  if(value===null||typeof value!=="object"||Array.isArray(value)) throw new DomainError("INVALID_VALUE",message);
  const prototype=Object.getPrototypeOf(value);
  if(prototype!==Object.prototype&&prototype!==null) throw new DomainError("INVALID_VALUE",message);
  const keys=Reflect.ownKeys(value);
  for(const key of keys) {
    if(typeof key!=="string"||!TASK_TRANSITION_FIELDS.has(key)) throw new DomainError("INVALID_VALUE",message);
    const descriptor=Object.getOwnPropertyDescriptor(value,key);
    if(!descriptor||!("value" in descriptor)||!descriptor.enumerable) throw new DomainError("INVALID_VALUE",message);
  }
  for(const key of ["to","expectedRevision","at","reason"]) if(!Object.prototype.hasOwnProperty.call(value,key)) throw new DomainError("INVALID_VALUE",message);
  const record=value as Record<string,unknown>;
  if((record.reconciliationVerified!==undefined&&typeof record.reconciliationVerified!=="boolean")||
     (record.approvalVerified!==undefined&&typeof record.approvalVerified!=="boolean")||
     (record.waitingReason!==undefined&&typeof record.waitingReason!=="string")) throw new DomainError("INVALID_VALUE",message);
}
export function transitionTask(task: Task, command: TaskTransition): Task {
  assertTaskTransitionRecord(command);
  validateTaskAggregate(task);
  if (!Number.isSafeInteger(command.expectedRevision)||command.expectedRevision<0||task.revision !== command.expectedRevision) throw new DomainError("STALE_REVISION","Task revision does not match");
  if (TERMINAL_TASK_STATES.includes(task.status)) throw new DomainError("TERMINAL_MUTATION","Terminal Task cannot change");
  if (!TASK_STATES.includes(command.to)) throw new DomainError("INVALID_TRANSITION","Unknown Task state");
  if (!transitions[task.status].includes(command.to)) throw new DomainError("INVALID_TRANSITION",`Cannot transition ${task.status} to ${command.to}`);
  try { timestamp(command.at); } catch { throw new DomainError("INVALID_TIMESTAMP","Invalid Task transition timestamp"); }
  if (command.at < task.updatedAt) throw new DomainError("INVALID_TIMESTAMP","Task timestamp cannot move backwards");
  if ((command.to === "queued" || command.to === "running") && (!task.activePlanId || !task.activePlanVersion)) throw new DomainError("INVALID_PLAN","Task must have an active Plan binding before execution");
  if (task.status === "awaiting_approval" && command.to === "queued" && command.approvalVerified !== true) throw new DomainError("APPROVAL_REQUIRED","Task cannot be queued until its required approval is verified");
  if (command.to === "partially_succeeded" && command.reconciliationVerified !== true) throw new DomainError("INVALID_RECONCILIATION","Partial success requires verified reconciliation");
  if(command.to==="waiting") {
    if(typeof command.waitingReason!=="string"||!command.waitingReason.trim()||command.waitingReason.length>512||/[\u0000-\u001f]/.test(command.waitingReason))
      throw new DomainError("INVALID_VALUE","Entering waiting requires a bounded waiting reason");
  } else if(command.waitingReason!==undefined) {
    throw new DomainError("INVALID_VALUE","A waiting reason is only valid when entering waiting");
  }
  if (typeof command.reason!=="string"||!command.reason.trim()||command.reason.length>512||/[\u0000-\u001f]/.test(command.reason)) throw new DomainError("INVALID_VALUE","Transition reason must be non-empty, bounded, and contain no control characters");
  if(task.revision>=Number.MAX_SAFE_INTEGER) throw new DomainError("INVALID_VALUE","Task revision exhausted");
  const terminal = TERMINAL_TASK_STATES.includes(command.to);
  const {waitingReason: _previousWaitingReason, ...taskWithoutWaitingReason} = task;
  const next: Task = Object.freeze({...taskWithoutWaitingReason,status:command.to,...(command.to==="waiting"?{waitingReason:command.waitingReason as string}:{}),revision:(task.revision+1) as Revision,updatedAt:command.at,...(terminal?{terminalAt:command.at,terminalReason:command.reason}:{})});
  assertTaskScopeUnchanged(task,next); return next;
}
export function allowedTaskTransitions(status: TaskStatus): readonly TaskStatus[] {
  if(!TASK_STATES.includes(status)) throw new DomainError("INVALID_TRANSITION","Unknown Task state");
  return Object.freeze([...transitions[status]]);
}

/**
 * Binds the next immutable, activated Plan version to its Task aggregate.
 * The Task revision is the optimistic-concurrency boundary; persistence adapters
 * must commit this aggregate and its event intent atomically.
 */
export function activateTaskPlan(task:Task, plan:ExecutionPlan, expectedRevision:number, at:Timestamp):Task {
  validateTaskAggregate(task);
  validateExecutionPlan(plan);
  if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0||task.revision!==expectedRevision)
    throw new DomainError("STALE_REVISION","Task revision does not match for Plan activation");
  if(task.status!=="planning"&&task.status!=="awaiting_approval")
    throw new DomainError("INVALID_TRANSITION","A Plan can only be bound while Task is planning or awaiting approval");
  const activatedAt=plan.activatedAt;
  try {
    identifier(plan.id,"PlanId");
    identifier(plan.taskId,"TaskId");
    timestamp(plan.createdAt);
    timestamp(activatedAt ?? "");
    timestamp(at);
  } catch {
    throw new DomainError("INVALID_PLAN","Task Plan identity, creation time, and activation time must be valid");
  }
  if(!Number.isSafeInteger(plan.version)||plan.version<1||plan.taskId!==task.id||!activatedAt||activatedAt!==at)
    throw new DomainError("INVALID_PLAN","Activated Plan must have a valid version, belong to this Task, and match the activation timestamp");
  if(at<plan.createdAt) throw new DomainError("INVALID_TIMESTAMP","Plan activation cannot precede Plan creation");
  if(at<task.updatedAt) throw new DomainError("INVALID_TIMESTAMP","Plan activation cannot precede Task update time");
  const hasPlanId=task.activePlanId!==undefined;
  const hasPlanVersion=task.activePlanVersion!==undefined;
  if(hasPlanId!==hasPlanVersion) throw new DomainError("INVALID_PLAN","Task active Plan identity and version must be present together");
  if(!Number.isSafeInteger(task.revision)||task.revision>=Number.MAX_SAFE_INTEGER)
    throw new DomainError("INVALID_VALUE","Task revision exhausted");
  if(hasPlanId) {
    if(plan.version!==(task.activePlanVersion as number)+1||plan.id===task.activePlanId)
      throw new DomainError("INVALID_PLAN","New Task Plan must be a distinct, sequential version");
  } else if(plan.version!==1) {
    throw new DomainError("INVALID_PLAN","First Task Plan version must be 1");
  }
  const next:Task=Object.freeze({...task,activePlanId:plan.id,activePlanVersion:plan.version as PlanVersion,revision:(task.revision+1) as Revision,updatedAt:at});
  assertTaskScopeUnchanged(task,next);
  return next;
}
