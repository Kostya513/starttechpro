import { DomainError } from "./errors.js";
import type { PlanId, PlanVersion, StepId, TaskId, Timestamp } from "./primitives.js";
export type StepStatus = "pending"|"ready"|"awaiting_approval"|"queued"|"running"|"waiting"|"verifying"|"succeeded"|"failed"|"skipped"|"cancelled";
export interface PlanStep { readonly id: StepId; readonly key: string; readonly required: boolean; readonly dependsOn: readonly StepId[]; readonly postconditions: readonly string[]; readonly status: StepStatus; }
export interface ExecutionPlan { readonly id: PlanId; readonly taskId: TaskId; readonly version: PlanVersion; readonly createdAt: Timestamp; readonly activatedAt?: Timestamp; readonly steps: readonly PlanStep[]; readonly topologicalOrder: readonly StepId[]; readonly provenanceDigest: string; }
export function validatePlanGraph(steps: readonly PlanStep[]): readonly StepId[] {
  if (!steps.length) throw new DomainError("INVALID_PLAN","Plan must contain at least one Step");
  const ids = new Set<string>(), keys = new Set<string>();
  for (const step of steps) { if(ids.has(step.id)||keys.has(step.key)) throw new DomainError("INVALID_PLAN","Duplicate Step identity"); ids.add(step.id); keys.add(step.key); }
  const indegree = new Map<string,number>(), outgoing = new Map<string,string[]>();
  for (const s of steps) { indegree.set(s.id,0); outgoing.set(s.id,[]); }
  for (const s of steps) {
    const dependencies = new Set<string>();
    for (const dep of s.dependsOn) {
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
export function createExecutionPlan(input: Omit<ExecutionPlan,"topologicalOrder"|"activatedAt">): ExecutionPlan {
  const order=validatePlanGraph(input.steps);
  if(!/^[a-f0-9]{32,128}$/i.test(input.provenanceDigest)) throw new DomainError("INVALID_PLAN","Invalid planning provenance digest");
  return Object.freeze({...input,steps:Object.freeze(input.steps.map(s=>Object.freeze({...s,dependsOn:Object.freeze([...s.dependsOn]),postconditions:Object.freeze([...s.postconditions])}))),topologicalOrder:order});
}
export function activateExecutionPlan(plan: ExecutionPlan, previousVersion?: number, at?: Timestamp): ExecutionPlan {
  if(plan.activatedAt) throw new DomainError("INVALID_PLAN","Activated Plan is immutable");
  if(previousVersion !== undefined && plan.version !== previousVersion+1) throw new DomainError("INVALID_PLAN","Plan version must increase by one");
  if(!at) throw new DomainError("INVALID_VALUE","Activation timestamp required");
  return Object.freeze({...plan,activatedAt:at});
}
