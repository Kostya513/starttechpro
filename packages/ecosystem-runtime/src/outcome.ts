import { DomainError } from "./errors.js";
import { validatePlanGraph, type PlanStep } from "./execution-plan.js";
import type { TaskStatus } from "./task.js";

export interface OutcomeEvidence {
  readonly postconditionsVerified: Readonly<Record<string, boolean>>;
  readonly reconciliationVerified?: boolean;
}

const TERMINAL_STEP_STATUSES = new Set(["succeeded", "failed", "skipped", "cancelled"]);
const STEP_FIELDS = new Set(["id", "key", "required", "dependsOn", "postconditions", "status"]);
const EVIDENCE_FIELDS = new Set(["postconditionsVerified", "reconciliationVerified"]);

function validateDataRecord(
  value: unknown,
  allowedFields: ReadonlySet<string>,
  message: string
): asserts value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new DomainError("INVALID_VALUE", message);
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new DomainError("INVALID_VALUE", message);
  }
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string" || !allowedFields.has(key)) {
      throw new DomainError("INVALID_VALUE", message);
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !descriptor.enumerable || !Object.prototype.hasOwnProperty.call(descriptor, "value")) {
      throw new DomainError("INVALID_VALUE", message);
    }
  }
}

function validateDenseArray(value: unknown, message: string): asserts value is readonly unknown[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) {
    throw new DomainError("INVALID_VALUE", message);
  }
  const keys = Reflect.ownKeys(value);
  if (keys.length !== value.length + 1 || !keys.includes("length")) {
    throw new DomainError("INVALID_VALUE", message);
  }
  for (let index = 0; index < value.length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (!descriptor || !descriptor.enumerable || !Object.prototype.hasOwnProperty.call(descriptor, "value")) {
      throw new DomainError("INVALID_VALUE", message);
    }
  }
}

function validateOutcomeSteps(steps: readonly PlanStep[]): void {
  validateDenseArray(steps, "Task outcome Steps must be a dense data array");
  if (steps.length === 0) {
    throw new DomainError("INVALID_VALUE", "Task outcome requires at least one Step");
  }
  for (const step of steps) {
    validateDataRecord(step, STEP_FIELDS, "Task outcome contains an invalid Step envelope");
    validateDenseArray(step.dependsOn, "Step dependencies must be a dense data array");
    validateDenseArray(step.postconditions, "Step postconditions must be a dense data array");
  }
  validatePlanGraph(steps);

  const stepsById = new Map(steps.map(step => [step.id, step]));
  for (const step of steps) {
    if (step.status !== "succeeded") continue;
    for (const dependencyId of step.dependsOn) {
      const dependency = stepsById.get(dependencyId);
      if (!dependency || dependency.status !== "succeeded") {
        throw new DomainError(
          "INVALID_DEPENDENCY",
          "A succeeded Step requires every dependency to have succeeded"
        );
      }
    }
  }
}

function validateOutcomeEvidence(evidence: OutcomeEvidence): void {
  validateDataRecord(evidence, EVIDENCE_FIELDS, "Task outcome evidence has an invalid envelope");
  if (evidence.reconciliationVerified !== undefined && typeof evidence.reconciliationVerified !== "boolean") {
    throw new DomainError("INVALID_VALUE", "Reconciliation evidence must be boolean");
  }
  const map = evidence.postconditionsVerified;
  if (map === null || typeof map !== "object" || Array.isArray(map)) {
    throw new DomainError("INVALID_VALUE", "Postcondition evidence must be a plain data record");
  }
  validateDataRecord(map, new Set(Reflect.ownKeys(map).filter((key): key is string => typeof key === "string")), "Postcondition evidence must be a plain data record");
  for (const key of Reflect.ownKeys(map)) {
    const descriptor = Object.getOwnPropertyDescriptor(map, key);
    if (typeof key !== "string" || !key.trim() || key.length > 256 || /[\u0000-\u001f]/.test(key) ||
        !descriptor || typeof descriptor.value !== "boolean") {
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
