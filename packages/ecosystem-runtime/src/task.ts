import { DomainError } from "./errors.js";
import { identifier, timestamp, type AccountId, type PrincipalId, type ProjectId, type PlanId, type PlanVersion, type Revision, type TaskId, type Timestamp, type WorkspaceId } from "./primitives.js";
export const TASK_STATES = ["requested","planning","awaiting_approval","queued","running","waiting","verifying","retrying","cancelling","succeeded","partially_succeeded","failed","cancelled","expired"] as const;
export type TaskStatus = typeof TASK_STATES[number];
export const TERMINAL_TASK_STATES: readonly TaskStatus[] = ["succeeded","partially_succeeded","failed","cancelled","expired"];
export interface TaskScope { readonly id: TaskId; readonly principalId: PrincipalId; readonly accountId: AccountId; readonly workspaceId?: WorkspaceId; readonly projectId?: ProjectId; readonly createdAt: Timestamp; readonly requestDigest: string; readonly requestReference?: string; }
export interface Task extends TaskScope { readonly status: TaskStatus; readonly revision: Revision; readonly activePlanId?: PlanId; readonly activePlanVersion?: PlanVersion; readonly lastEventSequence: number; readonly updatedAt: Timestamp; readonly terminalAt?: Timestamp; readonly terminalReason?: string; }
function validateIdentifier(value:string,name:string):void { try { identifier(value,name); } catch { throw new DomainError("INVALID_VALUE", "Invalid " + name); } }
export function createTask(scope: TaskScope): Task {
  const allowed = new Set(["id","principalId","accountId","workspaceId","projectId","createdAt","requestDigest","requestReference"]);
  if (Reflect.ownKeys(scope).some(key => typeof key !== "string" || !allowed.has(key))) throw new DomainError("INVALID_VALUE","Task creation accepts scope fields only");
  validateIdentifier(scope.id,"TaskId"); validateIdentifier(scope.principalId,"PrincipalId"); validateIdentifier(scope.accountId,"AccountId");
  if(scope.workspaceId!==undefined) validateIdentifier(scope.workspaceId,"WorkspaceId");
  if(scope.projectId!==undefined) validateIdentifier(scope.projectId,"ProjectId");
  try { timestamp(scope.createdAt); } catch { throw new DomainError("INVALID_TIMESTAMP","Invalid Task creation timestamp"); }
  if (!/^[a-f0-9]{32,128}$/i.test(scope.requestDigest)) throw new DomainError("INVALID_VALUE","Request digest must be a hex digest");
  if(scope.requestReference!==undefined&&(!scope.requestReference.trim()||scope.requestReference.length>256||/[\u0000-\u001f]/.test(scope.requestReference))) throw new DomainError("INVALID_VALUE","Invalid bounded request reference");
  return Object.freeze({
    id:scope.id,principalId:scope.principalId,accountId:scope.accountId,
    ...(scope.workspaceId!==undefined?{workspaceId:scope.workspaceId}:{}),
    ...(scope.projectId!==undefined?{projectId:scope.projectId}:{}),
    createdAt:scope.createdAt,requestDigest:scope.requestDigest,
    ...(scope.requestReference!==undefined?{requestReference:scope.requestReference}:{}),
    status:"requested",revision:0 as Revision,lastEventSequence:0,updatedAt:scope.createdAt
  });
}
export function assertTaskScopeUnchanged(before: Task, after: Task): void {
  for (const key of ["id","principalId","accountId","workspaceId","projectId","createdAt","requestDigest","requestReference"] as const)
    if (before[key] !== after[key]) throw new DomainError("INVALID_VALUE","Task ownership and request scope are immutable");
}
