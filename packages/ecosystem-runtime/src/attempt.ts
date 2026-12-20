import { DomainError } from "./errors.js";
import { validateExecutionPlan, type ExecutionPlan } from "./execution-plan.js";
import { validateTaskAggregate, type Task } from "./task.js";
import { identifier, timestamp, type AttemptId, type PlanId, type StepId, type TaskId, type Timestamp } from "./primitives.js";
export type AttemptStatus = "created"|"leased"|"running"|"succeeded"|"failed"|"timed_out"|"cancelled"|"abandoned";
const ATTEMPT_STATUSES:readonly AttemptStatus[]=["created","leased","running","succeeded","failed","timed_out","cancelled","abandoned"];
export interface Attempt { readonly id:AttemptId; readonly taskId:TaskId; readonly planId:PlanId; readonly planVersion:number; readonly stepId:StepId; readonly ordinal:number; readonly status:AttemptStatus; readonly createdAt:Timestamp; readonly updatedAt:Timestamp; readonly failureCode?:string; readonly diagnosticReference?:string; }

const ATTEMPT_FIELDS=new Set(["id","taskId","planId","planVersion","stepId","ordinal","status","createdAt","updatedAt","failureCode","diagnosticReference"]);
function assertAttemptRecord(value:unknown):asserts value is Attempt {
 if(!value||typeof value!=="object"||Array.isArray(value)) throw new DomainError("INVALID_VALUE","Attempt must be a plain data record");
 const prototype=Object.getPrototypeOf(value);
 if(prototype!==Object.prototype&&prototype!==null) throw new DomainError("INVALID_VALUE","Attempt must be a plain data record");
 const keys=Reflect.ownKeys(value);
 if(keys.some(key=>typeof key!=="string"||!ATTEMPT_FIELDS.has(key))) throw new DomainError("INVALID_VALUE","Attempt contains unsupported fields");
 for(const key of ["id","taskId","planId","planVersion","stepId","ordinal","status","createdAt","updatedAt"])
  if(!Object.prototype.hasOwnProperty.call(value,key)) throw new DomainError("INVALID_VALUE","Attempt is missing a required field");
 for(const key of keys as string[]){
  const descriptor=Object.getOwnPropertyDescriptor(value,key);
  if(!descriptor||!descriptor.enumerable||!("value" in descriptor)) throw new DomainError("INVALID_VALUE","Attempt fields must be enumerable data properties");
 }
}
function assertAttemptArray(value:unknown):asserts value is readonly Attempt[] {
 if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype) throw new DomainError("INVALID_VALUE","Prior Attempts must be a plain array");
 const keys=Reflect.ownKeys(value);
 if(keys.length!==value.length+1||!keys.includes("length")) throw new DomainError("INVALID_VALUE","Prior Attempts must be dense and undecorated");
 for(const key of keys){
  if(key==="length") continue;
  if(typeof key!=="string"||!/^(0|[1-9]\d*)$/.test(key)||Number(key)>=value.length) throw new DomainError("INVALID_VALUE","Prior Attempts must be dense and undecorated");
  const descriptor=Object.getOwnPropertyDescriptor(value,key);
  if(!descriptor||!descriptor.enumerable||!("value" in descriptor)) throw new DomainError("INVALID_VALUE","Prior Attempts must contain data entries only");
 }
}

export function recordAttempt(attempt:Attempt, prior:readonly Attempt[], task:Task, plan:ExecutionPlan):Attempt {
 assertAttemptRecord(attempt);
 assertAttemptArray(prior);
 validateTaskAggregate(task);
 validateExecutionPlan(plan);
 validateAttemptEnvelope(attempt);
 identifier(attempt.id,"AttemptId"); identifier(attempt.taskId,"TaskId"); identifier(attempt.planId,"PlanId"); identifier(attempt.stepId,"StepId");
 try { timestamp(attempt.createdAt); timestamp(attempt.updatedAt); } catch { throw new DomainError("INVALID_TIMESTAMP","Invalid Attempt timestamp"); }
 if(!Number.isSafeInteger(attempt.planVersion)||attempt.planVersion<1||!Number.isSafeInteger(attempt.ordinal)||attempt.ordinal<1||!ATTEMPT_STATUSES.includes(attempt.status)||attempt.updatedAt<attempt.createdAt) throw new DomainError("INVALID_VALUE","Invalid Attempt contract");
 if(attempt.status!=="created"||attempt.updatedAt!==attempt.createdAt||attempt.failureCode!==undefined||attempt.diagnosticReference!==undefined) throw new DomainError("INVALID_VALUE","A new Attempt must start in the created state without terminal diagnostics");
 if(!plan.activatedAt) throw new DomainError("INVALID_PLAN","Attempts can only be recorded against an activated Plan");
 if(task.id!==plan.taskId||task.activePlanId!==plan.id||task.activePlanVersion!==plan.version) throw new DomainError("ATTEMPT_CONFLICT","Attempt Plan is not the Task current active Plan version");
 if(attempt.createdAt<plan.activatedAt) throw new DomainError("INVALID_TIMESTAMP","Attempt creation cannot precede Plan activation");
 const targetStep=plan.steps.find(s=>s.id===attempt.stepId);
 if(attempt.taskId!==plan.taskId||attempt.planId!==plan.id||attempt.planVersion!==plan.version||!targetStep) throw new DomainError("ATTEMPT_CONFLICT","Attempt must bind to a Step in its exact Task and Plan version");
 if(targetStep.status!=="queued") throw new DomainError("STEP_NOT_READY","Attempt can only be recorded for a queued Step");
 for(const existing of prior) validateAttemptEnvelope(existing);
 if(prior.some(a=>a.id===attempt.id || (a.taskId===attempt.taskId&&a.planId===attempt.planId&&a.stepId===attempt.stepId&&a.ordinal===attempt.ordinal))) throw new DomainError("ATTEMPT_CONFLICT","Attempt identity or ordinal already exists");
 const scopedPrior=prior.filter(a=>a.taskId===attempt.taskId&&a.planId===attempt.planId&&a.stepId===attempt.stepId);
 if(scopedPrior.some(a=>!["succeeded","failed","timed_out","cancelled","abandoned"].includes(a.status)))
  throw new DomainError("ATTEMPT_CONFLICT","A new Attempt cannot start while a prior Attempt for this Step is still active");
 const priorOrdinals=scopedPrior.map(a=>a.ordinal).sort((a,b)=>a-b);
 if(priorOrdinals.some((ordinal,index)=>ordinal!==index+1)) throw new DomainError("ATTEMPT_CONFLICT","Existing Attempt ordinals are not contiguous");
 const max=priorOrdinals.length;
 if(attempt.ordinal!==max+1) throw new DomainError("ATTEMPT_CONFLICT","Attempt ordinal must be sequential");
 return Object.freeze({...attempt});
}
export function validateAttemptConsistency(task:Task,plan:ExecutionPlan,attempts:readonly Attempt[]):void {
 validateTaskAggregate(task);
 validateExecutionPlan(plan);
 assertAttemptArray(attempts);
 if(!plan.activatedAt||task.id!==plan.taskId||task.activePlanId!==plan.id||task.activePlanVersion!==plan.version)
  throw new DomainError("ATTEMPT_CONFLICT","Attempt history must belong to the Task's current activated Plan");
 const stepsById=new Map(plan.steps.map(step=>[step.id,step]));
 const attemptIds=new Set<string>();
 const ordinalsByStep=new Map<string,number[]>();
 const activeByStep=new Map<string,number>();
 const activeStatuses:readonly AttemptStatus[]=["created","leased","running"];
 for(const attempt of attempts) {
  validateAttemptEnvelope(attempt);
  const step=stepsById.get(attempt.stepId);
  if(attempt.taskId!==task.id||attempt.planId!==plan.id||attempt.planVersion!==plan.version||!step)
   throw new DomainError("ATTEMPT_CONFLICT","Attempt history contains a record outside the current Task Plan");
  if(attemptIds.has(attempt.id)) throw new DomainError("ATTEMPT_CONFLICT","Attempt history contains a duplicate Attempt identity");
  attemptIds.add(attempt.id);
  const ordinals=ordinalsByStep.get(attempt.stepId)??[];
  ordinals.push(attempt.ordinal);
  ordinalsByStep.set(attempt.stepId,ordinals);
  if(activeStatuses.includes(attempt.status)) {
   const activeCount=(activeByStep.get(attempt.stepId)??0)+1;
   activeByStep.set(attempt.stepId,activeCount);
   if(activeCount>1) throw new DomainError("ATTEMPT_CONFLICT","A Step cannot have overlapping active Attempts");
   if(["succeeded","failed","skipped","cancelled"].includes(step.status))
    throw new DomainError("ATTEMPT_CONFLICT","A terminal Step cannot retain an active Attempt");
   if(!["queued","running","waiting","verifying"].includes(step.status))
    throw new DomainError("ATTEMPT_CONFLICT","An active Attempt requires a schedulable or executing Step state");
   if(["succeeded","partially_succeeded","failed","cancelled","expired"].includes(task.status))
    throw new DomainError("ATTEMPT_CONFLICT","A terminal Task cannot retain an active Attempt");
  }
 }
 for(const ordinals of ordinalsByStep.values()) {
  ordinals.sort((a,b)=>a-b);
  if(ordinals.some((ordinal,index)=>ordinal!==index+1))
   throw new DomainError("ATTEMPT_CONFLICT","Attempt history ordinals must be contiguous per Step");
 }
}

const transitions:Record<AttemptStatus,readonly AttemptStatus[]>={created:["leased","cancelled","abandoned"],leased:["running","cancelled","abandoned"],running:["succeeded","failed","timed_out","cancelled","abandoned"],succeeded:[],failed:[],timed_out:[],cancelled:[],abandoned:[]};
function validateAttemptEnvelope(attempt:Attempt):void {
 assertAttemptRecord(attempt);
 try {
  identifier(attempt.id,"AttemptId"); identifier(attempt.taskId,"TaskId"); identifier(attempt.planId,"PlanId"); identifier(attempt.stepId,"StepId");
  timestamp(attempt.createdAt); timestamp(attempt.updatedAt);
 } catch { throw new DomainError("INVALID_VALUE","Invalid Attempt identity or timestamp"); }
 if(!Number.isSafeInteger(attempt.planVersion)||attempt.planVersion<1||!Number.isSafeInteger(attempt.ordinal)||attempt.ordinal<1||
    !ATTEMPT_STATUSES.includes(attempt.status)||attempt.updatedAt<attempt.createdAt)
  throw new DomainError("INVALID_VALUE","Invalid Attempt lifecycle envelope");
 if(attempt.failureCode!==undefined&&(typeof attempt.failureCode!=="string"||!attempt.failureCode.trim()||attempt.failureCode.length>128||/[\u0000-\u001f]/.test(attempt.failureCode)))
  throw new DomainError("INVALID_VALUE","Invalid Attempt failure code");
 if(attempt.diagnosticReference!==undefined&&(typeof attempt.diagnosticReference!=="string"||!attempt.diagnosticReference.trim()||attempt.diagnosticReference.length>256||/[\u0000-\u001f]/.test(attempt.diagnosticReference)))
  throw new DomainError("INVALID_VALUE","Invalid Attempt diagnostic reference");
}
export function transitionAttempt(attempt:Attempt,to:AttemptStatus,at:Timestamp):Attempt {
 validateAttemptEnvelope(attempt);
 if(!ATTEMPT_STATUSES.includes(to)||!transitions[attempt.status].includes(to)) throw new DomainError("INVALID_TRANSITION","Invalid Attempt transition");
 try { timestamp(at); } catch { throw new DomainError("INVALID_TIMESTAMP","Invalid Attempt transition timestamp"); }
 if(at<attempt.updatedAt) throw new DomainError("INVALID_TIMESTAMP","Attempt timestamp cannot move backwards");
 return Object.freeze({...attempt,status:to,updatedAt:at});
}
