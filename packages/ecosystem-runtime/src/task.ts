import { DomainError } from "./errors.js";
import type { AccountId, PrincipalId, ProjectId, Revision, TaskId, Timestamp, WorkspaceId } from "./primitives.js";
export const TASK_STATES = ["requested","planning","awaiting_approval","queued","running","waiting","verifying","retrying","cancelling","succeeded","partially_succeeded","failed","cancelled","expired"] as const;
export type TaskStatus = typeof TASK_STATES[number];
export const TERMINAL_TASK_STATES: readonly TaskStatus[] = ["succeeded","partially_succeeded","failed","cancelled","expired"];
export interface TaskScope { readonly id: TaskId; readonly principalId: PrincipalId; readonly accountId: AccountId; readonly workspaceId?: WorkspaceId; readonly projectId?: ProjectId; readonly createdAt: Timestamp; readonly requestDigest: string; readonly requestReference?: string; }
export interface Task extends TaskScope { readonly status: TaskStatus; readonly revision: Revision; readonly activePlanId?: string; readonly activePlanVersion?: number; readonly lastEventSequence: number; readonly updatedAt: Timestamp; readonly terminalAt?: Timestamp; readonly terminalReason?: string; }
export function createTask(scope: TaskScope): Task {
  if (!/^[a-f0-9]{32,128}$/i.test(scope.requestDigest)) throw new DomainError("INVALID_VALUE","Request digest must be a hex digest");
  return Object.freeze({...scope,status:"requested",revision:0 as Revision,lastEventSequence:0,updatedAt:scope.createdAt});
}
export function assertTaskScopeUnchanged(before: Task, after: Task): void {
  for (const key of ["id","principalId","accountId","workspaceId","projectId","createdAt","requestDigest","requestReference"] as const)
    if (before[key] !== after[key]) throw new DomainError("INVALID_VALUE","Task ownership and request scope are immutable");
}
