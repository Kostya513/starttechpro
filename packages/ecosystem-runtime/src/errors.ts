export type DomainErrorCode =
  | "INVALID_VALUE" | "INVALID_TIMESTAMP" | "INVALID_TRANSITION" | "TERMINAL_MUTATION"
  | "STALE_REVISION" | "IDEMPOTENCY_CONFLICT" | "INVALID_PLAN" | "INVALID_DEPENDENCY"
  | "DEPENDENCY_CYCLE" | "STEP_NOT_READY" | "APPROVAL_REQUIRED" | "ATTEMPT_CONFLICT" | "INVALID_EVENT_SEQUENCE"
  | "PREMATURE_SUCCESS" | "INVALID_RECONCILIATION";
export class DomainError extends Error {
  readonly code: DomainErrorCode;
  constructor(code: DomainErrorCode, message: string) { super(message); this.name = "DomainError"; this.code = code; }
}
