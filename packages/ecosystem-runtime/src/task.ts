import { DomainError } from "./errors.js";
import { identifier, timestamp, type AccountId, type PrincipalId, type ProjectId, type PlanId, type PlanVersion, type Revision, type TaskId, type Timestamp, type WorkspaceId } from "./primitives.js";
export const TASK_STATES = Object.freeze(["requested","planning","awaiting_approval","queued","running","waiting","verifying","retrying","cancelling","succeeded","partially_succeeded","failed","cancelled","expired"] as const);
export type TaskStatus = typeof TASK_STATES[number];
export const TERMINAL_TASK_STATES: readonly TaskStatus[] = Object.freeze(["succeeded","partially_succeeded","failed","cancelled","expired"]);
export interface TaskScope { readonly id: TaskId; readonly principalId: PrincipalId; readonly accountId: AccountId; readonly workspaceId?: WorkspaceId; readonly projectId?: ProjectId; readonly createdAt: Timestamp; readonly requestDigest: string; readonly requestReference?: string; }
export interface Task extends TaskScope { readonly status: TaskStatus; readonly waitingReason?: string; readonly revision: Revision; readonly activePlanId?: PlanId; readonly activePlanVersion?: PlanVersion; readonly lastEventSequence: number; readonly updatedAt: Timestamp; readonly terminalAt?: Timestamp; readonly terminalReason?: string; }
function assertDataRecord(value:unknown,allowed:ReadonlySet<string>,required:readonly string[],message:string):asserts value is Record<string,unknown> {
  if(!value||typeof value!=="object"||Array.isArray(value)) throw new DomainError("INVALID_VALUE",message);
  const prototype=Object.getPrototypeOf(value);
  if(prototype!==Object.prototype&&prototype!==null) throw new DomainError("INVALID_VALUE",message);
  const keys=Reflect.ownKeys(value);
  if(keys.some(key=>typeof key!=="string"||!allowed.has(key))) throw new DomainError("INVALID_VALUE",message);
  for(const key of required) if(!Object.prototype.hasOwnProperty.call(value,key)) throw new DomainError("INVALID_VALUE",message);
  for(const key of keys as string[]) {
    const descriptor=Object.getOwnPropertyDescriptor(value,key);
    if(!descriptor||!descriptor.enumerable||!("value" in descriptor)) throw new DomainError("INVALID_VALUE",message);
  }
}
function validateIdentifier(value:string,name:string):void { try { identifier(value,name); } catch { throw new DomainError("INVALID_VALUE", "Invalid " + name); } }
export function createTask(scope: TaskScope): Task {
  const allowed = new Set(["id","principalId","accountId","workspaceId","projectId","createdAt","requestDigest","requestReference"]);
  assertDataRecord(scope,allowed,["id","principalId","accountId","createdAt","requestDigest"],"Task creation accepts only plain data scope fields");
  validateIdentifier(scope.id,"TaskId"); validateIdentifier(scope.principalId,"PrincipalId"); validateIdentifier(scope.accountId,"AccountId");
  if(scope.workspaceId!==undefined) validateIdentifier(scope.workspaceId,"WorkspaceId");
  if(scope.projectId!==undefined) validateIdentifier(scope.projectId,"ProjectId");
  try { timestamp(scope.createdAt); } catch { throw new DomainError("INVALID_TIMESTAMP","Invalid Task creation timestamp"); }
  if (typeof scope.requestDigest!=="string"||!/^[a-f0-9]{32,128}$/i.test(scope.requestDigest)) throw new DomainError("INVALID_VALUE","Request digest must be a hex digest");
  if(scope.requestReference!==undefined&&(typeof scope.requestReference!=="string"||!scope.requestReference.trim()||scope.requestReference.length>256||/[\u0000-\u001f]/.test(scope.requestReference))) throw new DomainError("INVALID_VALUE","Invalid bounded request reference");
  return Object.freeze({
    id:scope.id,principalId:scope.principalId,accountId:scope.accountId,
    ...(scope.workspaceId!==undefined?{workspaceId:scope.workspaceId}:{}),
    ...(scope.projectId!==undefined?{projectId:scope.projectId}:{}),
    createdAt:scope.createdAt,requestDigest:scope.requestDigest,
    ...(scope.requestReference!==undefined?{requestReference:scope.requestReference}:{}),
    status:"requested",revision:0 as Revision,lastEventSequence:0,updatedAt:scope.createdAt
  });
}
export function validateTaskAggregate(task: Task): Task {
  const allowed = new Set(["id","principalId","accountId","workspaceId","projectId","createdAt","requestDigest","requestReference","status","waitingReason","revision","activePlanId","activePlanVersion","lastEventSequence","updatedAt","terminalAt","terminalReason"]);
  assertDataRecord(task,allowed,["id","principalId","accountId","createdAt","requestDigest","status","revision","lastEventSequence","updatedAt"],"Invalid Task aggregate envelope");
  validateIdentifier(task.id,"TaskId"); validateIdentifier(task.principalId,"PrincipalId"); validateIdentifier(task.accountId,"AccountId");
  if(task.workspaceId!==undefined) validateIdentifier(task.workspaceId,"WorkspaceId");
  if(task.projectId!==undefined) validateIdentifier(task.projectId,"ProjectId");
  try { timestamp(task.createdAt); timestamp(task.updatedAt); } catch { throw new DomainError("INVALID_TIMESTAMP","Invalid Task aggregate timestamp"); }
  if(task.updatedAt<task.createdAt || typeof task.requestDigest!=="string" || !/^[a-f0-9]{32,128}$/i.test(task.requestDigest))
    throw new DomainError("INVALID_VALUE","Invalid Task creation or update contract");
  if(task.requestReference!==undefined&&(typeof task.requestReference!=="string"||!task.requestReference.trim()||task.requestReference.length>256||/[\u0000-\u001f]/.test(task.requestReference)))
    throw new DomainError("INVALID_VALUE","Invalid Task request reference");
  if(!TASK_STATES.includes(task.status)||!Number.isSafeInteger(task.revision)||task.revision<0||!Number.isSafeInteger(task.lastEventSequence)||task.lastEventSequence<0)
    throw new DomainError("INVALID_VALUE","Invalid Task state, revision, or event sequence");
  if(task.status==="waiting") {
    if(typeof task.waitingReason!=="string"||!task.waitingReason.trim()||task.waitingReason.length>512||/[\\u0000-\\u001f]/.test(task.waitingReason))
      throw new DomainError("INVALID_VALUE","Waiting Task requires a bounded waiting reason");
  } else if(task.waitingReason!==undefined) {
    throw new DomainError("INVALID_VALUE","Only a waiting Task may carry a waiting reason");
  }
  const hasPlanId=task.activePlanId!==undefined, hasPlanVersion=task.activePlanVersion!==undefined;
  if(hasPlanId!==hasPlanVersion) throw new DomainError("INVALID_PLAN","Task active Plan identity and version must be present together");
  if(hasPlanId) {
    validateIdentifier(task.activePlanId as string,"PlanId");
    if(!Number.isSafeInteger(task.activePlanVersion)||Number(task.activePlanVersion)<1) throw new DomainError("INVALID_PLAN","Invalid Task active Plan version");
  }
  const terminal=TERMINAL_TASK_STATES.includes(task.status);
  if(terminal) {
    if(task.terminalAt===undefined||typeof task.terminalReason!=="string"||!task.terminalReason.trim()||task.terminalReason.length>512||/[\u0000-\u001f]/.test(task.terminalReason))
      throw new DomainError("INVALID_VALUE","Terminal Task requires a bounded terminal timestamp and reason");
    try { timestamp(task.terminalAt); } catch { throw new DomainError("INVALID_TIMESTAMP","Invalid Task terminal timestamp"); }
    if(task.terminalAt!==task.updatedAt||task.terminalAt<task.createdAt)
      throw new DomainError("INVALID_TIMESTAMP","Terminal Task timestamp must equal its update timestamp");
  } else if(task.terminalAt!==undefined||task.terminalReason!==undefined) {
    throw new DomainError("INVALID_VALUE","Non-terminal Task cannot carry terminal metadata");
  }
  return task;
}

export function assertTaskScopeUnchanged(before: Task, after: Task): void {
  validateTaskAggregate(before);
  validateTaskAggregate(after);
  for (const key of ["id","principalId","accountId","workspaceId","projectId","createdAt","requestDigest","requestReference"] as const)
    if (before[key] !== after[key]) throw new DomainError("INVALID_VALUE","Task ownership and request scope are immutable");
}
