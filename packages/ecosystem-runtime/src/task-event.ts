import { DomainError } from "./errors.js";
import { validateJsonValue, type JsonValue } from "./json-value.js";
import type { CorrelationId, CausationId, Sequence, TaskEventId, TaskId, Timestamp } from "./primitives.js";
export interface TaskEvent { readonly id:TaskEventId; readonly taskId:TaskId; readonly sequence:Sequence; readonly type:string; readonly schemaVersion:number; readonly actorType:"principal"|"system"|"service"; readonly actorReference:string; readonly occurredAt:Timestamp; readonly recordedAt:Timestamp; readonly correlationId:CorrelationId; readonly causationId?:CausationId; readonly payload:JsonValue; readonly classification:"public"|"internal"|"sensitive"; readonly aggregateRevision:number; }
export function validateTaskEvent(event:TaskEvent, previousSequence:number):TaskEvent {
 if(event.sequence!==previousSequence+1) throw new DomainError("INVALID_EVENT_SEQUENCE","Task event sequence must be contiguous");
 if(!/^[a-z][a-z0-9_.-]{1,127}$/.test(event.type)||event.schemaVersion<1||!Number.isSafeInteger(event.schemaVersion)) throw new DomainError("INVALID_VALUE","Invalid event type or schema version");
 if(event.recordedAt<event.occurredAt) throw new DomainError("INVALID_TIMESTAMP","Recorded timestamp precedes occurrence");
 validateJsonValue(event.payload); return Object.freeze({...event,payload:event.payload});
}
