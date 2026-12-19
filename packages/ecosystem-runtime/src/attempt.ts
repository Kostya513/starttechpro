import { DomainError } from "./errors.js";
import type { AttemptId, PlanId, StepId, TaskId, Timestamp } from "./primitives.js";
export type AttemptStatus = "created"|"leased"|"running"|"succeeded"|"failed"|"timed_out"|"cancelled"|"abandoned";
export interface Attempt { readonly id:AttemptId; readonly taskId:TaskId; readonly planId:PlanId; readonly planVersion:number; readonly stepId:StepId; readonly ordinal:number; readonly status:AttemptStatus; readonly createdAt:Timestamp; readonly updatedAt:Timestamp; readonly failureCode?:string; readonly diagnosticReference?:string; }
export function recordAttempt(attempt:Attempt, prior:readonly Attempt[]):Attempt {
 if(prior.some(a=>a.id===attempt.id || (a.taskId===attempt.taskId&&a.planId===attempt.planId&&a.stepId===attempt.stepId&&a.ordinal===attempt.ordinal))) throw new DomainError("ATTEMPT_CONFLICT","Attempt identity or ordinal already exists");
 const max=prior.filter(a=>a.taskId===attempt.taskId&&a.planId===attempt.planId&&a.stepId===attempt.stepId).reduce((m,a)=>Math.max(m,a.ordinal),0);
 if(attempt.ordinal!==max+1) throw new DomainError("ATTEMPT_CONFLICT","Attempt ordinal must be sequential");
 return Object.freeze({...attempt});
}
const transitions:Record<AttemptStatus,readonly AttemptStatus[]>={created:["leased","cancelled","abandoned"],leased:["running","cancelled","abandoned"],running:["succeeded","failed","timed_out","cancelled","abandoned"],succeeded:[],failed:[],timed_out:[],cancelled:[],abandoned:[]};
export function transitionAttempt(attempt:Attempt,to:AttemptStatus,at:Timestamp):Attempt {
 if(!transitions[attempt.status].includes(to)) throw new DomainError("INVALID_TRANSITION","Invalid Attempt transition");
 if(at<attempt.updatedAt) throw new DomainError("INVALID_TIMESTAMP","Attempt timestamp cannot move backwards");
 return Object.freeze({...attempt,status:to,updatedAt:at});
}
