import { DomainError } from "./errors.js";
import type { PlanStep } from "./execution-plan.js";
import type { TaskStatus } from "./task.js";

export interface OutcomeEvidence {
  readonly postconditionsVerified: Readonly<Record<string, boolean>>;
  readonly reconciliationVerified?: boolean;
}

const TERMINAL_STEP_STATUSES = new Set(["succeeded", "failed", "skipped", "cancelled"]);

function postconditionVerified(evidence: OutcomeEvidence, key: string): boolean {
  const map = evidence?.postconditionsVerified;
  return !!map && typeof map === "object" &&
    (Object.getPrototypeOf(map) === Object.prototype || Object.getPrototypeOf(map) === null) &&
    Object.prototype.hasOwnProperty.call(map, key) && map[key] === true;
}

function succeededStepsAreVerified(steps: readonly PlanStep[], evidence: OutcomeEvidence): boolean {
  return steps.filter(step => step.status === "succeeded").every(step =>
    step.postconditions.every(condition => postconditionVerified(evidence, condition))
  );
}

export function evaluateTaskOutcome(
  steps: readonly PlanStep[],
  evidence: OutcomeEvidence
): Extract<TaskStatus, "succeeded" | "partially_succeeded" | "failed"> {
  if (!steps.length || !evidence || typeof evidence !== "object") {
    throw new DomainError("PREMATURE_SUCCESS", "Task outcome requires Steps and verification evidence");
  }

  // A terminal Task must not leave any Step or Attempt-equivalent work unresolved.
  if (!steps.every(step => TERMINAL_STEP_STATUSES.has(step.status))) {
    throw new DomainError("PREMATURE_SUCCESS", "Task outcome cannot be finalized while Steps remain active");
  }

  const required = steps.filter(step => step.required);
  const requiredComplete = required.length > 0 && required.every(step =>
    step.status === "succeeded" &&
    step.postconditions.length > 0 &&
    step.postconditions.every(condition => postconditionVerified(evidence, condition))
  );
  const optionalOnlyComplete = required.length === 0 && steps.every(step =>
    step.status === "succeeded" &&
    step.postconditions.every(condition => postconditionVerified(evidence, condition))
  );

  if ((requiredComplete || optionalOnlyComplete) && succeededStepsAreVerified(steps, evidence)) {
    return "succeeded";
  }

  const succeededWorkExists = steps.some(step => step.status === "succeeded");
  if (succeededWorkExists) {
    if (!succeededStepsAreVerified(steps, evidence)) {
      throw new DomainError("PREMATURE_SUCCESS", "Every succeeded Step requires verified postconditions");
    }
    const requiredWorkIncomplete = required.length > 0
      ? required.some(step => step.status !== "succeeded")
      : steps.some(step => step.status !== "succeeded");
    if (requiredWorkIncomplete && evidence.reconciliationVerified === true) {
      return "partially_succeeded";
    }
    throw new DomainError("INVALID_RECONCILIATION", "Partial success requires incomplete required work and verified reconciliation");
  }

  if (steps.some(step => ["failed", "skipped", "cancelled"].includes(step.status))) {
    return "failed";
  }

  throw new DomainError("PREMATURE_SUCCESS", "Task outcome cannot be established from the supplied evidence");
}
