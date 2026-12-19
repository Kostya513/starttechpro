export type Brand<T, Name extends string> = T & { readonly __brand: Name };
export type PrincipalId = Brand<string, "PrincipalId">;
export type AccountId = Brand<string, "AccountId">;
export type WorkspaceId = Brand<string, "WorkspaceId">;
export type ProjectId = Brand<string, "ProjectId">;
export type TaskId = Brand<string, "TaskId">;
export type PlanId = Brand<string, "PlanId">;
export type StepId = Brand<string, "StepId">;
export type AttemptId = Brand<string, "AttemptId">;
export type TaskEventId = Brand<string, "TaskEventId">;
export type CorrelationId = Brand<string, "CorrelationId">;
export type CausationId = Brand<string, "CausationId">;
export type IdempotencyKey = Brand<string, "IdempotencyKey">;
export type Timestamp = Brand<string, "Timestamp">;
export type Revision = Brand<number, "Revision">;
export type Sequence = Brand<number, "Sequence">;
export type PlanVersion = Brand<number, "PlanVersion">;
export type AttemptOrdinal = Brand<number, "AttemptOrdinal">;

export function identifier<T extends string>(value: string, name: T): Brand<string, T> {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value)) throw new TypeError(`Invalid ${name}`);
  return value as Brand<string, T>;
}
export function timestamp(value: string): Timestamp {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,19) !== value.slice(0,19)) throw new TypeError("Invalid canonical UTC timestamp");
  return value as Timestamp;
}
export function nonNegativeInteger<T extends number>(value: number, name: string): Brand<number, string> {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError(`Invalid ${name}`);
  return value as Brand<number, string>;
}
export function positiveInteger<T extends number>(value: number, name: string): Brand<number, string> {
  if (!Number.isSafeInteger(value) || value < 1) throw new TypeError(`Invalid ${name}`);
  return value as Brand<number, string>;
}
