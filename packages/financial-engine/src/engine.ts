import {
  CalculationRequest, CalculationResult, CalculatedResult, ENGINE_VERSION,
  FinancialEngineError, FinancialPricingPolicy, assertCanonicalTimestamp,
} from "./contracts.js";
import { calculatePolicyLine } from "./calculators.js";
import { canonicalJson, sha256Canonical } from "./canonical-json.js";
import { validateSourceEvent } from "./evidence.js";
import { resolvePolicy } from "./policy.js";

export function calculateFinancialObligation(request: CalculationRequest): CalculationResult {
  if (request.requestSchemaVersion !== "1" || request.calculationEngineVersion !== ENGINE_VERSION ||
      !request.correlationId || !request.principalId || !request.sourceEvents.length) {
    throw new FinancialEngineError("INVALID_REQUEST", "Calculation request envelope is incomplete or unsupported");
  }
  if (request.currency !== "RUB") throw new FinancialEngineError("CURRENCY_UNSUPPORTED", "Only RUB calculation is enabled in v1");
  assertCanonicalTimestamp(request.businessOccurredAt);

  const policy = resolvePolicy(request.policyCandidates, {
    sourceDomain: request.sourceDomain,
    obligationType: request.obligationType,
    currency: request.currency,
    occurredAt: request.businessOccurredAt,
  });
  if (policy.calculatorId !== "unit_rate.v1" && policy.calculatorId !== "percentage_of_basis.v1" &&
      policy.calculatorId !== "fixed_amount.v1") {
    throw new FinancialEngineError("CALCULATOR_UNSUPPORTED", "Calculator is not in the closed v1 registry");
  }
  if (policy.calculatorId === "unit_rate.v1" && request.sourceEvents.some((event) => event.eventType !== "metered_usage")) {
    throw new FinancialEngineError("INVALID_SOURCE_EVIDENCE", "Unit-rate calculator requires metered-usage evidence");
  }
  if (policy.calculatorId !== "unit_rate.v1" && request.sourceEvents.some((event) => event.eventType !== "monetary_basis")) {
    throw new FinancialEngineError("INVALID_SOURCE_EVIDENCE", "Calculator requires a monetary-basis source event");
  }
  if (policy.calculatorId === "fixed_amount.v1" && request.sourceEvents.length !== 1) {
    throw new FinancialEngineError("INVALID_SOURCE_EVIDENCE", "Fixed-amount calculator requires exactly one source event");
  }
  const eventIds = request.sourceEvents.map((event) => event.id);
  if (new Set(eventIds).size !== eventIds.length) {
    throw new FinancialEngineError("INVALID_SOURCE_EVIDENCE", "Duplicate source event IDs are not allowed");
  }

  const orderedEvents = [...request.sourceEvents].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const lines = orderedEvents.map((event) => {
    validateSourceEvent(event, {
      sourceDomain: request.sourceDomain,
      principalId: request.principalId,
      projectId: request.projectId,
    });
    if (event.occurredAt < policy.effectiveFrom ||
        (policy.effectiveUntil !== null && event.occurredAt >= policy.effectiveUntil)) {
      throw new FinancialEngineError("POLICY_NOT_EFFECTIVE", "Pricing policy is not effective at source event time");
    }
    const calculated = calculatePolicyLine(policy, event.payload);
    return {
      sourceEventId: event.id,
      lineKey: event.id + ":" + calculated.lineKey,
      description: calculated.description,
      quantity: calculated.quantity,
      unit: calculated.unit,
      unitRateMinor: calculated.unitRateMinor,
      amountMinor: calculated.amountMinor.toString(),
      exactNumerator: calculated.numerator.toString(),
      exactDenominator: calculated.denominator.toString(),
    };
  }).filter((line) => BigInt(line.amountMinor) > 0n);

  if (lines.length === 0) {
    return { status: "no_charge", engineVersion: ENGINE_VERSION, reason: "ALL_LINES_ROUNDED_TO_ZERO", policyId: policy.id };
  }

  const total = lines.reduce((sum, line) => sum + BigInt(line.amountMinor), 0n);
  if (total > 9_223_372_036_854_775_807n) {
    throw new FinancialEngineError("NUMERIC_OVERFLOW", "Obligation total exceeds PostgreSQL bigint");
  }

  const body = {
    engineVersion: ENGINE_VERSION,
    policy: { id: policy.id, code: policy.code, version: policy.version, digest: policy.digest },
    sourceEvents: orderedEvents.map((event) => ({
      id: event.id,
      sourceKey: event.sourceKey,
      eventType: event.eventType,
      schemaVersion: event.schemaVersion,
      occurredAt: event.occurredAt,
      evidenceDigest: event.evidenceDigest,
    })),
    currency: "RUB" as const,
    minorUnitExponent: 2 as const,
    roundingMode: policy.roundingMode,
    lines,
    totalAmountMinor: total.toString(),
    request: {
      correlationId: request.correlationId,
      businessOccurredAt: request.businessOccurredAt,
      principalId: request.principalId,
      projectId: request.projectId ?? null,
      obligationType: request.obligationType,
    },
  };
  const snapshot = canonicalJson(body);
  const result: CalculatedResult = {
    status: "calculated",
    engineVersion: ENGINE_VERSION,
    calculatorId: policy.calculatorId,
    policy: body.policy,
    sourceEventIds: orderedEvents.map((event) => event.id),
    currency: "RUB",
    minorUnitExponent: 2,
    roundingMode: policy.roundingMode,
    lines,
    totalAmountMinor: total.toString(),
    snapshot,
    digest: sha256Canonical(body),
  };
  return result;
}

export function attachPolicyDigest(input: Omit<FinancialPricingPolicy, "digest">): FinancialPricingPolicy {
  return { ...input, digest: sha256Canonical(input) };
}
