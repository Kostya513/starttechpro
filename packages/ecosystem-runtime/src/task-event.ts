import { DomainError } from "./errors.js";
import { freezeJsonValue, validateJsonValue, type JsonValue } from "./json-value.js";
import { identifier, timestamp, type CorrelationId, type CausationId, type Sequence, type TaskEventId, type TaskId, type Timestamp } from "./primitives.js";
export interface TaskEvent { readonly id:TaskEventId; readonly taskId:TaskId; readonly sequence:Sequence; readonly type:string; readonly schemaVersion:number; readonly actorType:"principal"|"system"|"service"; readonly actorReference:string; readonly occurredAt:Timestamp; readonly recordedAt:Timestamp; readonly correlationId:CorrelationId; readonly causationId?:CausationId; readonly payload:JsonValue; readonly classification:"public"|"internal"|"sensitive"; readonly aggregateRevision:number; }
export function validateTaskEvent(event:TaskEvent, previousSequence:number):TaskEvent {
 if(!Number.isSafeInteger(previousSequence)||previousSequence<0||!Number.isSafeInteger(event.sequence)||event.sequence!==previousSequence+1) throw new DomainError("INVALID_EVENT_SEQUENCE","Task event sequence must be contiguous and positive");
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
