export const ENGINE_VERSION = "1.0.0" as const;
export const REQUEST_SCHEMA_VERSION = "1" as const;
export const RUB_MINOR_UNITS = 2 as const;
export const QUANTITY_SCALE = 100_000_000n;
export const POSTGRES_BIGINT_MAX = 9_223_372_036_854_775_807n;

export type RoundingMode = "HALF_UP" | "HALF_EVEN" | "DOWN" | "UP";
export type CalculatorId = "unit_rate.v1" | "percentage_of_basis.v1" | "fixed_amount.v1";

export type EngineErrorCode =
  | "INVALID_REQUEST" | "INVALID_SOURCE_EVIDENCE" | "UNKNOWN_SOURCE_SCHEMA"
  | "UNKNOWN_METRIC" | "UNKNOWN_UNIT" | "POLICY_NOT_FOUND" | "POLICY_AMBIGUOUS"
  | "POLICY_DIGEST_MISMATCH" | "POLICY_NOT_APPROVED" | "POLICY_NOT_EFFECTIVE"
  | "ENGINE_VERSION_UNSUPPORTED" | "CALCULATOR_UNSUPPORTED"
  | "INVALID_POLICY_PARAMETERS" | "INVALID_DECIMAL" | "NUMERIC_OVERFLOW"
  | "CURRENCY_UNSUPPORTED" | "SOURCE_DIGEST_MISMATCH";

export class FinancialEngineError extends Error {
  constructor(public readonly code: EngineErrorCode, message: string) {
    super(message);
    this.name = "FinancialEngineError";
  }
}

export interface NormalizedSourceEvent {
  id: string;
  sourceKey: string;
  sourceDomain: string;
  eventType: string;
  schemaVersion: string;
  principalId: string;
  projectId?: string | null;
  occurredAt: string;
  evidenceDigest: string;
  payload: Record<string, unknown>;
}

export interface FinancialPricingPolicy {
  id: string;
  code: string;
  version: number;
  status: "draft" | "approved" | "retired";
  sourceDomain: string;
  obligationType: string;
  currency: string;
  effectiveFrom: string;
  effectiveUntil: string | null;
  engineVersion: string;
  calculatorId: CalculatorId;
  roundingMode: RoundingMode;
  parameters: Record<string, string>;
  digest: string;
}

export interface CalculationRequest {
  requestSchemaVersion: typeof REQUEST_SCHEMA_VERSION;
  calculationEngineVersion: typeof ENGINE_VERSION;
  sourceDomain: string;
  obligationType: string;
  businessOccurredAt: string;
  currency: string;
  principalId: string;
  projectId?: string | null;
  sourceEvents: NormalizedSourceEvent[];
  policyCandidates: FinancialPricingPolicy[];
  correlationId: string;
}

export interface CalculationLine {
  sourceEventId: string;
  lineKey: string;
  description: string;
  quantity: string;
  unit: string;
  unitRateMinor: string;
  amountMinor: string;
  exactNumerator: string;
  exactDenominator: string;
}

export interface CalculatedResult {
  status: "calculated";
  engineVersion: typeof ENGINE_VERSION;
  calculatorId: CalculatorId;
  policy: Pick<FinancialPricingPolicy, "id" | "code" | "version" | "digest">;
  sourceEventIds: string[];
  currency: "RUB";
  minorUnitExponent: typeof RUB_MINOR_UNITS;
  roundingMode: RoundingMode;
  lines: CalculationLine[];
  totalAmountMinor: string;
  snapshot: string;
  digest: string;
}

export interface NoChargeResult {
  status: "no_charge";
  engineVersion: typeof ENGINE_VERSION;
  reason: "ALL_LINES_ROUNDED_TO_ZERO";
  policyId: string;
}

export type CalculationResult = CalculatedResult | NoChargeResult;

export interface MeteredUsagePayload {
  metric: "quantity";
  quantity: string;
  unit: "unit";
}

export function assertCanonicalTimestamp(value: string): void {
  try {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ||
        new Date(value).toISOString() !== value) {
      throw new Error("not canonical");
    }
  } catch {
    throw new FinancialEngineError("INVALID_REQUEST", "Timestamp must be canonical UTC ISO-8601 with millisecond precision");
  }
}
