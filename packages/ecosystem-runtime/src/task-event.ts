import { DomainError } from "./errors.js";
import { freezeJsonValue, validateJsonValue, type JsonValue } from "./json-value.js";
import { assertTaskScopeUnchanged, createTask, TASK_STATES, validateTaskAggregate, type Task, type TaskScope } from "./task.js";
import { activateTaskPlan, allowedTaskTransitions, transitionTask, type TaskTransition } from "./task-state-machine.js";
import type { ExecutionPlan } from "./execution-plan.js";
import { identifier, timestamp, type CorrelationId, type CausationId, type Sequence, type TaskEventId, type TaskId, type Timestamp } from "./primitives.js";

export interface TaskEvent { readonly id:TaskEventId; readonly taskId:TaskId; readonly sequence:Sequence; readonly type:string; readonly schemaVersion:number; readonly actorType:"principal"|"system"|"service"; readonly actorReference:string; readonly occurredAt:Timestamp; readonly recordedAt:Timestamp; readonly correlationId:CorrelationId; readonly causationId?:CausationId; readonly payload:JsonValue; readonly classification:"public"|"internal"|"sensitive"; readonly aggregateRevision:number; }
export interface TaskEventContext { readonly actorType:"principal"|"system"|"service"; readonly actorReference:string; readonly occurredAt:Timestamp; readonly correlationId:CorrelationId; readonly causationId?:CausationId; }
export interface TaskEventIntent { readonly taskId:TaskId; readonly type:string; readonly schemaVersion:number; readonly actorType:"principal"|"system"|"service"; readonly actorReference:string; readonly occurredAt:Timestamp; readonly correlationId:CorrelationId; readonly causationId?:CausationId; readonly payload:JsonValue; readonly classification:"internal"; readonly aggregateRevision:number; }

const TASK_EVENT_FIELDS=new Set(["id","taskId","sequence","type","schemaVersion","actorType","actorReference","occurredAt","recordedAt","correlationId","causationId","payload","classification","aggregateRevision"]);
const TASK_EVENT_INTENT_FIELDS=new Set(["taskId","type","schemaVersion","actorType","actorReference","occurredAt","correlationId","causationId","payload","classification","aggregateRevision"]);
const TASK_EVENT_CONTEXT_FIELDS=new Set(["actorType","actorReference","occurredAt","correlationId","causationId"]);
const TASK_EVENT_PARTIAL_CONTEXT_FIELDS=new Set(["actorType","actorReference","correlationId","causationId"]);
function assertEventRecord(value:unknown,allowed:ReadonlySet<string>,required:readonly string[],message:string):void {
 if(value===null||typeof value!=="object"||Array.isArray(value)) throw new DomainError("INVALID_VALUE",message);
 const prototype=Object.getPrototypeOf(value);
 if(prototype!==Object.prototype&&prototype!==null) throw new DomainError("INVALID_VALUE",message);
 const keys=Reflect.ownKeys(value);
 for(const key of keys) {
  if(typeof key!=="string"||!allowed.has(key)) throw new DomainError("INVALID_VALUE",message);
  const descriptor=Object.getOwnPropertyDescriptor(value,key);
  if(!descriptor||!("value" in descriptor)||!descriptor.enumerable) throw new DomainError("INVALID_VALUE",message);
 }
 for(const key of required) if(!Object.prototype.hasOwnProperty.call(value,key)) throw new DomainError("INVALID_VALUE",message);
}
function assertTaskEventContext(context:TaskEventContext):void {
 assertEventRecord(context,TASK_EVENT_CONTEXT_FIELDS,["actorType","actorReference","occurredAt","correlationId"],"Invalid Task event context record");
}
function assertPartialTaskEventContext(context:Omit<TaskEventContext,"occurredAt">):void {
 assertEventRecord(context,TASK_EVENT_PARTIAL_CONTEXT_FIELDS,["actorType","actorReference","correlationId"],"Invalid Task event context record");
}

function eventPayloadRecord(payload:JsonValue,keys:readonly string[]):Record<string,JsonValue> {
 if(payload===null||typeof payload!=="object"||Array.isArray(payload)) throw new DomainError("INVALID_VALUE","Task event payload must be an object");
 const actual=Object.keys(payload).sort(), expected=[...keys].sort();
 if(actual.length!==expected.length||actual.some((key,index)=>key!==expected[index])) throw new DomainError("INVALID_VALUE","Task event payload fields do not match its versioned contract");
 return payload as Record<string,JsonValue>;
}
function eventPayloadString(value:JsonValue|undefined,label:string):string {
 if(typeof value!=="string"||!value.trim()) throw new DomainError("INVALID_VALUE","Invalid Task event "+label);
 return value;
}
function validateTaskEventPayload(type:string,schemaVersion:number,payload:JsonValue,aggregateRevision:number,occurredAt:Timestamp):void {
 if(schemaVersion!==1) throw new DomainError("INVALID_VALUE","Unsupported Task event schema version");
 if(type==="task.created") {
  const p=eventPayloadRecord(payload,["accountId","workspaceId","projectId","requestDigest","requestReference","status"]);
  identifier(eventPayloadString(p.accountId,"account reference"),"AccountId");
  for(const key of ["workspaceId","projectId"] as const) if(p[key]!==null) identifier(eventPayloadString(p[key],key+" reference"),key==="workspaceId"?"WorkspaceId":"ProjectId");
  if(typeof p.requestDigest!=="string"||!/^[a-f0-9]{32,128}$/i.test(p.requestDigest)) throw new DomainError("INVALID_VALUE","Invalid Task creation event digest");
  if(p.requestReference!==null&&(typeof p.requestReference!=="string"||!p.requestReference.trim()||p.requestReference.length>256||/[\u0000-\u001f]/.test(p.requestReference))) throw new DomainError("INVALID_VALUE","Invalid Task creation event request reference");
  if(p.status!=="requested"||aggregateRevision!==0) throw new DomainError("INVALID_VALUE","Task creation event must describe the initial aggregate state");
  return;
 }
 if(type==="task.status_changed") {
  const p=eventPayloadRecord(payload,["from","to","revision","reason"]);
  const from=eventPayloadString(p.from,"previous status"),to=eventPayloadString(p.to,"next status");
  if(!TASK_STATES.includes(from as typeof TASK_STATES[number])||!TASK_STATES.includes(to as typeof TASK_STATES[number])||from===to||!allowedTaskTransitions(from as typeof TASK_STATES[number]).includes(to as typeof TASK_STATES[number])) throw new DomainError("INVALID_VALUE","Task status event describes an invalid transition");
  if(typeof p.revision!=="number"||!Number.isSafeInteger(p.revision)||p.revision<1||p.revision!==aggregateRevision) throw new DomainError("INVALID_VALUE","Task status event revision must match its aggregate revision");
  const reason=eventPayloadString(p.reason,"transition reason");
  if(reason.length>512||/[\u0000-\u001f]/.test(reason)) throw new DomainError("INVALID_VALUE","Invalid Task transition reason");
  return;
 }
 if(type==="task.plan_activated") {
  const p=eventPayloadRecord(payload,["planId","planVersion","activatedAt","revision"]);
  identifier(eventPayloadString(p.planId,"Plan reference"),"PlanId");
  if(typeof p.planVersion!=="number"||!Number.isSafeInteger(p.planVersion)||p.planVersion<1) throw new DomainError("INVALID_VALUE","Invalid Task event Plan version");
  const activatedAt=eventPayloadString(p.activatedAt,"Plan activation timestamp");
  timestamp(activatedAt);
  if(activatedAt!==occurredAt||typeof p.revision!=="number"||!Number.isSafeInteger(p.revision)||p.revision<1||p.revision!==aggregateRevision) throw new DomainError("INVALID_VALUE","Plan activation event timestamp or revision is inconsistent");
  return;
 }
 throw new DomainError("INVALID_VALUE","Unsupported Task event type");
}

export function validateTaskEventIntent(intent:TaskEventIntent):TaskEventIntent {
 assertEventRecord(intent,TASK_EVENT_INTENT_FIELDS,["taskId","type","schemaVersion","actorType","actorReference","occurredAt","correlationId","payload","classification","aggregateRevision"],"Invalid Task event intent record");
 identifier(intent.taskId,"TaskId"); identifier(intent.actorReference,"ActorReference"); identifier(intent.correlationId,"CorrelationId");
 if(intent.causationId!==undefined) identifier(intent.causationId,"CausationId");
 if(!/^[a-z][a-z0-9_.-]{1,127}$/.test(intent.type)||!Number.isSafeInteger(intent.schemaVersion)||intent.schemaVersion<1||!["principal","system","service"].includes(intent.actorType)||intent.classification!=="internal"||!Number.isSafeInteger(intent.aggregateRevision)||intent.aggregateRevision<0) throw new DomainError("INVALID_VALUE","Invalid Task event intent envelope");
 try { timestamp(intent.occurredAt); } catch { throw new DomainError("INVALID_TIMESTAMP","Invalid Task event intent timestamp"); }
 validateJsonValue(intent.payload);
 validateTaskEventPayload(intent.type,intent.schemaVersion,intent.payload,intent.aggregateRevision,intent.occurredAt);
 return Object.freeze({...intent,payload:freezeJsonValue(intent.payload)});
}

export function createTaskCreatedEventIntent(task:Task,context:TaskEventContext):TaskEventIntent {
 assertTaskEventContext(context);
 validateTaskAggregate(task);
 if(context.occurredAt!==task.createdAt) throw new DomainError("INVALID_TIMESTAMP","Task creation event must use the aggregate creation timestamp");
 return validateTaskEventIntent({
  taskId:task.id,type:"task.created",schemaVersion:1,actorType:context.actorType,actorReference:context.actorReference,
  occurredAt:context.occurredAt,correlationId:context.correlationId,...(context.causationId!==undefined?{causationId:context.causationId}:{}),
  payload:{accountId:task.accountId,workspaceId:task.workspaceId??null,projectId:task.projectId??null,requestDigest:task.requestDigest,requestReference:task.requestReference??null,status:task.status},
  classification:"internal",aggregateRevision:task.revision
 });
}

export function createTaskTransitionEventIntent(before:Task,after:Task,reason:string,context:TaskEventContext,reconciliationVerified=false,approvalVerified=false):TaskEventIntent {
 assertTaskEventContext(context);
 validateTaskAggregate(before);
 validateTaskAggregate(after);
 assertTaskScopeUnchanged(before,after);
 const command:TaskTransition={
  to:after.status,expectedRevision:before.revision,at:context.occurredAt,reason,
  ...(reconciliationVerified?{reconciliationVerified:true}:{}),
  ...(approvalVerified?{approvalVerified:true}:{})
 };
 const expected=transitionTask(before,command);
 const actualEntries=Object.entries(after).sort(([a],[b])=>a.localeCompare(b));
 const expectedEntries=Object.entries(expected).sort(([a],[b])=>a.localeCompare(b));
 if(actualEntries.length!==expectedEntries.length||actualEntries.some(([key,value],index)=>key!==expectedEntries[index][0]||value!==expectedEntries[index][1])) {
  throw new DomainError("INVALID_VALUE","Task transition event must describe the exact validated aggregate transition");
 }
 return validateTaskEventIntent({
  taskId:after.id,type:"task.status_changed",schemaVersion:1,actorType:context.actorType,actorReference:context.actorReference,
  occurredAt:context.occurredAt,correlationId:context.correlationId,...(context.causationId!==undefined?{causationId:context.causationId}:{}),
  payload:{from:before.status,to:after.status,revision:after.revision,reason},
  classification:"internal",aggregateRevision:after.revision
 });
}


export function createTaskPlanActivatedEventIntent(before:Task,after:Task,plan:ExecutionPlan,context:TaskEventContext):TaskEventIntent {
 assertTaskEventContext(context);
 validateTaskAggregate(before);
 validateTaskAggregate(after);
 const expected=activateTaskPlan(before,plan,before.revision,context.occurredAt);
 if(typeof plan.activatedAt!=="string") throw new DomainError("INVALID_PLAN","Activated Plan must carry its activation timestamp");
 const actualEntries=Object.entries(after).sort(([a],[b])=>a.localeCompare(b));
 const expectedEntries=Object.entries(expected).sort(([a],[b])=>a.localeCompare(b));
 if(actualEntries.length!==expectedEntries.length||actualEntries.some(([key,value],index)=>key!==expectedEntries[index][0]||value!==expectedEntries[index][1]))
  throw new DomainError("INVALID_VALUE","Plan activation event must describe the exact validated Task binding transition");
 return validateTaskEventIntent({
  taskId:after.id,type:"task.plan_activated",schemaVersion:1,actorType:context.actorType,actorReference:context.actorReference,
  occurredAt:context.occurredAt,correlationId:context.correlationId,...(context.causationId!==undefined?{causationId:context.causationId}:{}),
  payload:{planId:plan.id,planVersion:plan.version,activatedAt:plan.activatedAt,revision:after.revision},
  classification:"internal",aggregateRevision:after.revision
 });
}
export function activateTaskPlanWithEventIntent(task:Task,plan:ExecutionPlan,context:TaskEventContext):Readonly<{task:Task;eventIntent:TaskEventIntent}> {
 assertTaskEventContext(context);
 const next=activateTaskPlan(task,plan,task.revision,context.occurredAt);
 const eventIntent=createTaskPlanActivatedEventIntent(task,next,plan,context);
 return Object.freeze({task:next,eventIntent});
}

export function createTaskWithEventIntent(scope:TaskScope,context:Omit<TaskEventContext,"occurredAt">):Readonly<{task:Task;eventIntent:TaskEventIntent}> {
 assertPartialTaskEventContext(context);
 const task=createTask(scope);
 const eventIntent=createTaskCreatedEventIntent(task,{...context,occurredAt:task.createdAt});
 return Object.freeze({task,eventIntent});
}

export function transitionTaskWithEventIntent(task:Task,command:TaskTransition,context:Omit<TaskEventContext,"occurredAt">):Readonly<{task:Task;eventIntent:TaskEventIntent}> {
 assertPartialTaskEventContext(context);
 const next=transitionTask(task,command);
 const eventIntent=createTaskTransitionEventIntent(task,next,command.reason,{...context,occurredAt:command.at},command.reconciliationVerified===true,command.approvalVerified===true);
 return Object.freeze({task:next,eventIntent});
}

export function validateTaskEvent(event:TaskEvent, previousSequence:number, previousAggregateRevision?:number):TaskEvent {
 assertEventRecord(event,TASK_EVENT_FIELDS,["id","taskId","sequence","type","schemaVersion","actorType","actorReference","occurredAt","recordedAt","correlationId","payload","classification","aggregateRevision"],"Invalid Task event record");
 if(!Number.isSafeInteger(previousSequence)||previousSequence<0||!Number.isSafeInteger(event.sequence)||event.sequence!==previousSequence+1) throw new DomainError("INVALID_EVENT_SEQUENCE","Task event sequence must be contiguous and positive");
 if(previousAggregateRevision!==undefined&&(!Number.isSafeInteger(previousAggregateRevision)||previousAggregateRevision<0||!Number.isSafeInteger(event.aggregateRevision)||event.aggregateRevision<previousAggregateRevision)) throw new DomainError("INVALID_VALUE","Task event aggregate revision cannot move backwards");
 identifier(event.id,"TaskEventId"); identifier(event.taskId,"TaskId"); identifier(event.actorReference,"ActorReference");
 identifier(event.correlationId,"CorrelationId");
 if(event.causationId!==undefined) identifier(event.causationId,"CausationId");
 if(!/^[a-z][a-z0-9_.-]{1,127}$/.test(event.type)||!Number.isSafeInteger(event.schemaVersion)||event.schemaVersion<1) throw new DomainError("INVALID_VALUE","Invalid event type or schema version");
 if(!["principal","system","service"].includes(event.actorType)) throw new DomainError("INVALID_VALUE","Invalid event actor type");
 if(!["public","internal","sensitive"].includes(event.classification)) throw new DomainError("INVALID_VALUE","Invalid event classification");
 if(!Number.isSafeInteger(event.aggregateRevision)||event.aggregateRevision<0) throw new DomainError("INVALID_VALUE","Invalid aggregate revision");
 timestamp(event.occurredAt); timestamp(event.recordedAt);
 if(event.recordedAt<event.occurredAt) throw new DomainError("INVALID_TIMESTAMP","Recorded timestamp precedes occurrence");
 validateJsonValue(event.payload);
 validateTaskEventPayload(event.type,event.schemaVersion,event.payload,event.aggregateRevision,event.occurredAt);
 const payload=freezeJsonValue(event.payload);
 return Object.freeze({...event,payload});
}
