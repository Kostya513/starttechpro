import { DomainError } from "./errors.js";
import { TERMINAL_TASK_STATES, TASK_STATES, type Task, type TaskStatus, assertTaskScopeUnchanged } from "./task.js";
import { timestamp, type Revision, type Timestamp } from "./primitives.js";
const transitions: Record<TaskStatus, readonly TaskStatus[]> = {
 requested:["planning","cancelled","expired","failed"], planning:["awaiting_approval","queued","waiting","failed","cancelled","expired"],
 awaiting_approval:["planning","queued","cancelled","expired"], queued:["running","cancelled","expired"],
 running:["waiting","verifying","retrying","cancelling","failed"], waiting:["queued","running","cancelling","cancelled","expired","failed"],
 verifying:["succeeded","partially_succeeded","retrying","cancelling","failed"], retrying:["queued","running","cancelled","expired","failed"],
 cancelling:["cancelled","failed","partially_succeeded"], succeeded:[], partially_succeeded:[], failed:[], cancelled:[], expired:[]
};
export interface TaskTransition { readonly to: TaskStatus; readonly expectedRevision: number; readonly at: Timestamp; readonly reason: string; readonly reconciliationVerified?: boolean; }
export function transitionTask(task: Task, command: TaskTransition): Task {
  if (!Number.isSafeInteger(command.expectedRevision)||command.expectedRevision<0||task.revision !== command.expectedRevision) throw new DomainError("STALE_REVISION","Task revision does not match");
  if (TERMINAL_TASK_STATES.includes(task.status)) throw new DomainError("TERMINAL_MUTATION","Terminal Task cannot change");
  if (!TASK_STATES.includes(command.to)) throw new DomainError("INVALID_TRANSITION","Unknown Task state");
  if (!transitions[task.status].includes(command.to)) throw new DomainError("INVALID_TRANSITION",`Cannot transition ${task.status} to ${command.to}`);
  try { timestamp(command.at); } catch { throw new DomainError("INVALID_TIMESTAMP","Invalid Task transition timestamp"); }
  if (command.at < task.updatedAt) throw new DomainError("INVALID_TIMESTAMP","Task timestamp cannot move backwards");
  if (command.to === "partially_succeeded" && command.reconciliationVerified !== true) throw new DomainError("INVALID_RECONCILIATION","Partial success requires verified reconciliation");
  if (typeof command.reason!=="string"||!command.reason.trim()||command.reason.length>512) throw new DomainError("INVALID_VALUE","Transition reason must be non-empty and bounded");
  if(task.revision>=Number.MAX_SAFE_INTEGER) throw new DomainError("INVALID_VALUE","Task revision exhausted");
  const terminal = TERMINAL_TASK_STATES.includes(command.to);
  const next: Task = Object.freeze({...task,status:command.to,revision:(task.revision+1) as Revision,updatedAt:command.at,...(terminal?{terminalAt:command.at,terminalReason:command.reason}:{})});
  assertTaskScopeUnchanged(task,next); return next;
}
export function allowedTaskTransitions(status: TaskStatus): readonly TaskStatus[] { return transitions[status]; }
