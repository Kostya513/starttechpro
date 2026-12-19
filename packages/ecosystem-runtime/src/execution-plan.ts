import { DomainError } from "./errors.js";
import { identifier, timestamp, type PlanId, type PlanVersion, type StepId, type TaskId, type Timestamp } from "./primitives.js";
export type StepStatus = "pending"|"ready"|"awaiting_approval"|"queued"|"running"|"waiting"|"verifying"|"succeeded"|"failed"|"skipped"|"cancelled";
const STEP_STATUSES: readonly StepStatus[] = ["pending","ready","awaiting_approval","queued","running","waiting","verifying","succeeded","failed","skipped","cancelled"];
export interface PlanStep { readonly id: StepId; readonly key: string; readonly required: boolean; readonly dependsOn: readonly StepId[]; readonly postconditions: readonly string[]; readonly status: StepStatus; }
export interface ExecutionPlan { readonly id: PlanId; readonly taskId: TaskId; readonly version: PlanVersion; readonly schemaVersion:number; readonly createdAt: Timestamp; readonly activatedAt?: Timestamp; readonly steps: readonly PlanStep[]; readonly topologicalOrder: readonly StepId[]; readonly provenanceDigest: string; }
export function validatePlanGraph(steps: readonly PlanStep[]): readonly StepId[] {
  if (!steps.length) throw new DomainError("INVALID_PLAN","Plan must contain at least one Step");
  const ids = new Set<string>(), keys = new Set<string>();
  for (const step of steps) {
    identifier(step.id,"StepId");
    if(typeof step.key!=="string"||!/^[a-z][a-z0-9._-]{0,63}$/.test(step.key)||typeof step.required!=="boolean"||!STEP_STATUSES.includes(step.status)||!Array.isArray(step.dependsOn)||!Array.isArray(step.postconditions)) throw new DomainError("INVALID_PLAN","Invalid Step contract");
    if(ids.has(step.id)||keys.has(step.key)) throw new DomainError("INVALID_PLAN","Duplicate Step identity");
    ids.add(step.id); keys.add(step.key);
    const postconditions=new Set<string>();
    for(const condition of step.postconditions){if(typeof condition!=="string"||!condition.trim()||condition.length>256||postconditions.has(condition))throw new DomainError("INVALID_PLAN","Invalid or duplicate postcondition descriptor");postconditions.add(condition);}
  }
  const indegree = new Map<string,number>(), outgoing = new Map<string,string[]>();
  for (const s of steps) { indegree.set(s.id,0); outgoing.set(s.id,[]); }
  for (const s of steps) {
    const dependencies = new Set<string>();
    for (const dep of s.dependsOn) {
      identifier(dep,"StepId");
      if(dep===s.id || !ids.has(dep)) throw new DomainError("INVALID_DEPENDENCY","Missing or self dependency");
      if(dependencies.has(dep)) throw new DomainError("INVALID_DEPENDENCY","Duplicate dependency edge");
      dependencies.add(dep);
      indegree.set(s.id,indegree.get(s.id)!+1); outgoing.get(dep)!.push(s.id);
    }
  }
  const ready = [...indegree].filter(([,n])=>n===0).map(([id])=>id).sort(), order:string[]=[];
  while(ready.length){const id=ready.shift()!;order.push(id);for(const next of outgoing.get(id)!.sort()){const n=indegree.get(next)!-1;indegree.set(next,n);if(n===0){ready.push(next);ready.sort();}}}
  if(order.length!==steps.length) throw new DomainError("DEPENDENCY_CYCLE","Plan dependency cycle detected");
  return Object.freeze(order as StepId[]);
}
export function validateExecutionPlan(plan:ExecutionPlan):readonly StepId[] {
 const allowed=new Set(["id","taskId","version","schemaVersion","createdAt","activatedAt","steps","topologicalOrder","provenanceDigest"]);
 if(!plan||typeof plan!=="object"||Reflect.ownKeys(plan).some(key=>typeof key!=="string"||!allowed.has(key)))
  throw new DomainError("INVALID_PLAN","Invalid ExecutionPlan envelope");
 try { identifier(plan.id,"PlanId"); identifier(plan.taskId,"TaskId"); timestamp(plan.createdAt); if(plan.activatedAt!==undefined) timestamp(plan.activatedAt); }
 catch { throw new DomainError("INVALID_PLAN","Invalid ExecutionPlan identity or timestamp"); }
 if(!Number.isSafeInteger(plan.version)||plan.version<1||!Number.isSafeInteger(plan.schemaVersion)||plan.schemaVersion<1||
    !/^[a-f0-9]{32,128}$/i.test(plan.provenanceDigest)||!Array.isArray(plan.steps)||!Array.isArray(plan.topologicalOrder))
  throw new DomainError("INVALID_PLAN","Invalid ExecutionPlan contract");
 if(plan.activatedAt!==undefined&&plan.activatedAt<plan.createdAt)
  throw new DomainError("INVALID_TIMESTAMP","Plan activation cannot precede creation");
 const stepFields=new Set(["id","key","required","dependsOn","postconditions","status"]);
 for(const step of plan.steps) if(!step||typeof step!=="object"||Reflect.ownKeys(step).some(key=>typeof key!=="string"||!stepFields.has(key)))
  throw new DomainError("INVALID_PLAN","Plan Step contains unsupported fields");
 const order=validatePlanGraph(plan.steps);
 if(order.length!==plan.topologicalOrder.length||order.some((id,index)=>id!==plan.topologicalOrder[index]))
  throw new DomainError("INVALID_PLAN","Plan topological order does not match its dependency graph");
 return order;
}
export function freezeExecutionPlanSnapshot(plan:ExecutionPlan):ExecutionPlan {
 validateExecutionPlan(plan);
 const steps=Object.freeze(plan.steps.map(step=>Object.freeze({
  id:step.id,key:step.key,required:step.required,dependsOn:Object.freeze([...step.dependsOn]),
  postconditions:Object.freeze([...step.postconditions]),status:step.status
 })));
 return Object.freeze({
  id:plan.id,taskId:plan.taskId,version:plan.version,schemaVersion:plan.schemaVersion,createdAt:plan.createdAt,
  ...(plan.activatedAt!==undefined?{activatedAt:plan.activatedAt}:{}),steps,
  topologicalOrder:Object.freeze([...plan.topologicalOrder]),provenanceDigest:plan.provenanceDigest
 });
}
export function createExecutionPlan(input: Omit<ExecutionPlan,"topologicalOrder"|"activatedAt">): ExecutionPlan {
  const allowed = new Set(["id","taskId","version","schemaVersion","createdAt","steps","provenanceDigest"]);
  if (Reflect.ownKeys(input).some(key => typeof key !== "string" || !allowed.has(key))) throw new DomainError("INVALID_PLAN","Plan creation accepts design fields only");
  identifier(input.id,"PlanId"); identifier(input.taskId,"TaskId");
  try { timestamp(input.createdAt); } catch { throw new DomainError("INVALID_TIMESTAMP","Invalid Plan creation timestamp"); }
  if(!Number.isSafeInteger(input.version)||input.version<1||!Number.isSafeInteger(input.schemaVersion)||input.schemaVersion<1) throw new DomainError("INVALID_PLAN","Plan version and schema version must be positive integers");
  const order=validatePlanGraph(input.steps);
  const stepFields = new Set(["id","key","required","dependsOn","postconditions","status"]);
  for (const step of input.steps) {
    if (Reflect.ownKeys(step).some(key => typeof key !== "string" || !stepFields.has(key))) throw new DomainError("INVALID_PLAN","Step creation contains unsupported runtime fields");
    if (step.status !== "pending") throw new DomainError("INVALID_PLAN","New Plan Steps must begin in pending state");
  }
  if(!/^[a-f0-9]{32,128}$/i.test(input.provenanceDigest)) throw new DomainError("INVALID_PLAN","Invalid planning provenance digest");
  const steps=Object.freeze(input.steps.map(s=>Object.freeze({
    id:s.id,key:s.key,required:s.required,
    dependsOn:Object.freeze([...s.dependsOn]),postconditions:Object.freeze([...s.postconditions]),status:"pending" as const
  })));
  return Object.freeze({id:input.id,taskId:input.taskId,version:input.version,schemaVersion:input.schemaVersion,createdAt:input.createdAt,steps,topologicalOrder:order,provenanceDigest:input.provenanceDigest});
}
export function activateExecutionPlan(plan: ExecutionPlan, previousVersion?: number, at?: Timestamp): ExecutionPlan {
  validateExecutionPlan(plan);
  if(plan.activatedAt) throw new DomainError("INVALID_PLAN","Activated Plan is immutable");
  if(previousVersion===undefined ? plan.version!==1 : (!Number.isSafeInteger(previousVersion)||previousVersion<1||plan.version!==previousVersion+1)) throw new DomainError("INVALID_PLAN","Plan version must increase monotonically");
  if(!at) throw new DomainError("INVALID_VALUE","Activation timestamp required");
  try { timestamp(at); } catch { throw new DomainError("INVALID_TIMESTAMP","Invalid Plan activation timestamp"); }
  if(at<plan.createdAt) throw new DomainError("INVALID_TIMESTAMP","Plan activation cannot precede creation");
  return freezeExecutionPlanSnapshot({...plan,activatedAt:at});
}
