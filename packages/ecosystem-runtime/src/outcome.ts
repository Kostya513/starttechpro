import { DomainError } from "./errors.js";
import { validatePlanGraph, type PlanStep } from "./execution-plan.js";
import type { TaskStatus } from "./task.js";

export interface OutcomeEvidence {
  readonly postconditionsVerified: Readonly<Record<string, boolean>>;
  readonly reconciliationVerified?: boolean;
}

const TERMINAL_STEP_STATUSES = new Set(["succeeded", "failed", "skipped", "cancelled"]);
const STEP_FIELDS = new Set(["id", "key", "required", "dependsOn", "postconditions", "status"]);

function validateOutcomeSteps(steps: readonly PlanStep[]): void {
  if (!Array.isArray(steps) || steps.length === 0) {
    throw new DomainError("INVALID_VALUE", "Task outcome requires at least one Step");
  }
  for (const step of steps) {
    if (!step || typeof step !== "object" || Array.isArray(step) ||
        Reflect.ownKeys(step).some(key => typeof key !== "string" || !STEP_FIELDS.has(key))) {
      throw new DomainError("INVALID_VALUE", "Task outcome contains an invalid Step envelope");
    }
  }
  validatePlanGraph(steps);
}

function validateOutcomeEvidence(evidence: OutcomeEvidence): void {
  const evidenceFields = new Set(["postconditionsVerified", "reconciliationVerified"]);
  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence) ||
      (Object.getPrototypeOf(evidence) !== Object.prototype && Object.getPrototypeOf(evidence) !== null) ||
      Reflect.ownKeys(evidence).some(key => typeof key !== "string" || !evidenceFields.has(key))) {
    throw new DomainError("INVALID_VALUE", "Task outcome evidence has an invalid envelope");
  }
  if (evidence.reconciliationVerified !== undefined && typeof evidence.reconciliationVerified !== "boolean") {
    throw new DomainError("INVALID_VALUE", "Reconciliation evidence must be boolean");
  }
  const map = evidence.postconditionsVerified;
  if (!map || typeof map !== "object" || Array.isArray(map) ||
      (Object.getPrototypeOf(map) !== Object.prototype && Object.getPrototypeOf(map) !== null)) {
    throw new DomainError("INVALID_VALUE", "Postcondition evidence must be a plain record");
  }
  for (const key of Reflect.ownKeys(map)) {
    if (typeof key !== "string" || !key.trim() || key.length > 256 || /[\\u0000-\\u001f]/.test(key) ||
        typeof map[key] !== "boolean") {
      throw new DomainError("INVALID_VALUE", "Postcondition evidence entries must have bounded keys and boolean values");
    }
  }
}

function postconditionVerified(evidence: OutcomeEvidence, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(evidence.postconditionsVerified, key) &&
    evidence.postconditionsVerified[key] === true;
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
  validateOutcomeSteps(steps);
  validateOutcomeEvidence(evidence);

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
