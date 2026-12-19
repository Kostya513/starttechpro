import { DomainError } from "./errors.js";
import { freezeJsonValue, validateJsonValue, type JsonValue } from "./json-value.js";
import { assertTaskScopeUnchanged, createTask, validateTaskAggregate, type Task, type TaskScope } from "./task.js";
import { activateTaskPlan, transitionTask, type TaskTransition } from "./task-state-machine.js";
import type { ExecutionPlan } from "./execution-plan.js";
import { identifier, timestamp, type CorrelationId, type CausationId, type Sequence, type TaskEventId, type TaskId, type Timestamp } from "./primitives.js";

export interface TaskEvent { readonly id:TaskEventId; readonly taskId:TaskId; readonly sequence:Sequence; readonly type:string; readonly schemaVersion:number; readonly actorType:"principal"|"system"|"service"; readonly actorReference:string; readonly occurredAt:Timestamp; readonly recordedAt:Timestamp; readonly correlationId:CorrelationId; readonly causationId?:CausationId; readonly payload:JsonValue; readonly classification:"public"|"internal"|"sensitive"; readonly aggregateRevision:number; }
export interface TaskEventContext { readonly actorType:"principal"|"system"|"service"; readonly actorReference:string; readonly occurredAt:Timestamp; readonly correlationId:CorrelationId; readonly causationId?:CausationId; }
export interface TaskEventIntent { readonly taskId:TaskId; readonly type:string; readonly schemaVersion:number; readonly actorType:"principal"|"system"|"service"; readonly actorReference:string; readonly occurredAt:Timestamp; readonly correlationId:CorrelationId; readonly causationId?:CausationId; readonly payload:JsonValue; readonly classification:"internal"; readonly aggregateRevision:number; }

export function validateTaskEventIntent(intent:TaskEventIntent):TaskEventIntent {
 identifier(intent.taskId,"TaskId"); identifier(intent.actorReference,"ActorReference"); identifier(intent.correlationId,"CorrelationId");
 if(intent.causationId!==undefined) identifier(intent.causationId,"CausationId");
 if(!/^[a-z][a-z0-9_.-]{1,127}$/.test(intent.type)||!Number.isSafeInteger(intent.schemaVersion)||intent.schemaVersion<1||!["principal","system","service"].includes(intent.actorType)||intent.classification!=="internal"||!Number.isSafeInteger(intent.aggregateRevision)||intent.aggregateRevision<0) throw new DomainError("INVALID_VALUE","Invalid Task event intent envelope");
 try { timestamp(intent.occurredAt); } catch { throw new DomainError("INVALID_TIMESTAMP","Invalid Task event intent timestamp"); }
 validateJsonValue(intent.payload);
 return Object.freeze({...intent,payload:freezeJsonValue(intent.payload)});
}

export function createTaskCreatedEventIntent(task:Task,context:TaskEventContext):TaskEventIntent {
 validateTaskAggregate(task);
 if(context.occurredAt!==task.createdAt) throw new DomainError("INVALID_TIMESTAMP","Task creation event must use the aggregate creation timestamp");
 return validateTaskEventIntent({
  taskId:task.id,type:"task.created",schemaVersion:1,actorType:context.actorType,actorReference:context.actorReference,
  occurredAt:context.occurredAt,correlationId:context.correlationId,...(context.causationId?{causationId:context.causationId}:{}),
  payload:{accountId:task.accountId,workspaceId:task.workspaceId??null,projectId:task.projectId??null,requestDigest:task.requestDigest,requestReference:task.requestReference??null,status:task.status},
  classification:"internal",aggregateRevision:task.revision
 });
}

export function createTaskTransitionEventIntent(before:Task,after:Task,reason:string,context:TaskEventContext,reconciliationVerified=false,approvalVerified=false):TaskEventIntent {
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
  occurredAt:context.occurredAt,correlationId:context.correlationId,...(context.causationId?{causationId:context.causationId}:{}),
  payload:{from:before.status,to:after.status,revision:after.revision,reason},
  classification:"internal",aggregateRevision:after.revision
 });
}


export function createTaskPlanActivatedEventIntent(before:Task,after:Task,plan:ExecutionPlan,context:TaskEventContext):TaskEventIntent {
 const expected=activateTaskPlan(before,plan,before.revision,context.occurredAt);
 const actualEntries=Object.entries(after).sort(([a],[b])=>a.localeCompare(b));
 const expectedEntries=Object.entries(expected).sort(([a],[b])=>a.localeCompare(b));
 if(actualEntries.length!==expectedEntries.length||actualEntries.some(([key,value],index)=>key!==expectedEntries[index][0]||value!==expectedEntries[index][1]))
  throw new DomainError("INVALID_VALUE","Plan activation event must describe the exact validated Task binding transition");
 return validateTaskEventIntent({
  taskId:after.id,type:"task.plan_activated",schemaVersion:1,actorType:context.actorType,actorReference:context.actorReference,
  occurredAt:context.occurredAt,correlationId:context.correlationId,...(context.causationId?{causationId:context.causationId}:{}),
  payload:{planId:plan.id,planVersion:plan.version,activatedAt:plan.activatedAt ?? null,revision:after.revision},
  classification:"internal",aggregateRevision:after.revision
 });
}
export function activateTaskPlanWithEventIntent(task:Task,plan:ExecutionPlan,context:TaskEventContext):Readonly<{task:Task;eventIntent:TaskEventIntent}> {
 const next=activateTaskPlan(task,plan,task.revision,context.occurredAt);
 const eventIntent=createTaskPlanActivatedEventIntent(task,next,plan,context);
 return Object.freeze({task:next,eventIntent});
}

export function createTaskWithEventIntent(scope:TaskScope,context:Omit<TaskEventContext,"occurredAt">):Readonly<{task:Task;eventIntent:TaskEventIntent}> {
 const task=createTask(scope);
 const eventIntent=createTaskCreatedEventIntent(task,{...context,occurredAt:task.createdAt});
 return Object.freeze({task,eventIntent});
}

export function transitionTaskWithEventIntent(task:Task,command:TaskTransition,context:Omit<TaskEventContext,"occurredAt">):Readonly<{task:Task;eventIntent:TaskEventIntent}> {
 const next=transitionTask(task,command);
 const eventIntent=createTaskTransitionEventIntent(task,next,command.reason,{...context,occurredAt:command.at},command.reconciliationVerified===true,command.approvalVerified===true);
 return Object.freeze({task:next,eventIntent});
}

export function validateTaskEvent(event:TaskEvent, previousSequence:number, previousAggregateRevision?:number):TaskEvent {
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
 const payload=freezeJsonValue(event.payload);
 return Object.freeze({...event,payload});
}
