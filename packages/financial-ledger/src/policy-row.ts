import {
  policyDigest,
  type FinancialPricingPolicy,
} from "@starttechpro/financial-engine";
import type { FinancialVerificationMethod, PersistedSourceEvent } from "./contracts.js";

type Row = Record<string, unknown>;
const methods = new Set<FinancialVerificationMethod>([
  "internal_transaction", "provider_webhook", "signed_provider_api",
  "operator_review", "system_observation",
]);
function object(value: unknown, code: string): Row {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(code);
  return value as Row;
}
function string(value: unknown, code: string): string {
  if (typeof value !== "string" || !value.length) throw new Error(code);
  return value;
}
function nullableString(value: unknown, code: string): string | null {
  return value === null ? null : string(value, code);
}
function timestamp(value: unknown, code: string): string {
  const raw = string(value, code);
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/.exec(raw);
  if (!match || (match[2] && match[2].length > 3 && /[1-9]/.test(match[2].slice(3)))) {
    throw new Error(code);
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) throw new Error(code);
  return parsed.toISOString();
}
function stringMap(value: unknown): Record<string, string> {
  const row = object(value, "POLICY_VALUES_INVALID");
  const output: Record<string, string> = {};
  for (const [key, item] of Object.entries(row)) {
    if (typeof item !== "string") throw new Error("POLICY_VALUES_INVALID");
    output[key] = item;
  }
  return output;
}

/**
 * DB policy envelope is deliberately versioned by shape:
 * { calculatorId, roundingMode, values }. The digest is computed over the
 * normalized WP-15C FinancialPricingPolicy projection, not raw JSONB text.
 */
export function mapApprovedPolicyRow(value: unknown): FinancialPricingPolicy {
  const row = object(value, "POLICY_ROW_INVALID");
  if (row.status !== "approved") throw new Error("POLICY_NOT_APPROVED");
  const envelope = object(row.parameters, "POLICY_PARAMETERS_ENVELOPE_INVALID");
  const keys = Object.keys(envelope).sort();
  if (keys.join(",") !== "calculatorId,roundingMode,values") throw new Error("POLICY_PARAMETERS_ENVELOPE_INVALID");
  const calculatorId = string(envelope.calculatorId, "POLICY_CALCULATOR_INVALID");
  const roundingMode = string(envelope.roundingMode, "POLICY_ROUNDING_INVALID");
  if (!["unit_rate.v1", "percentage_of_basis.v1", "fixed_amount.v1"].includes(calculatorId) ||
      !["HALF_UP", "HALF_EVEN", "DOWN", "UP"].includes(roundingMode)) {
    throw new Error("POLICY_CALCULATOR_OR_ROUNDING_UNSUPPORTED");
  }
  const policy: FinancialPricingPolicy = {
    id: string(row.id, "POLICY_ID_INVALID"),
    code: string(row.policy_code, "POLICY_CODE_INVALID"),
    version: Number(row.version),
    status: "approved",
    sourceDomain: string(row.source_domain, "POLICY_SOURCE_DOMAIN_INVALID"),
    obligationType: string(row.obligation_type, "POLICY_OBLIGATION_TYPE_INVALID"),
    currency: string(row.currency, "POLICY_CURRENCY_INVALID"),
    effectiveFrom: timestamp(row.effective_from, "POLICY_EFFECTIVE_FROM_INVALID"),
    effectiveUntil: row.effective_until === null ? null : timestamp(row.effective_until, "POLICY_EFFECTIVE_UNTIL_INVALID"),
    engineVersion: string(row.calculation_engine_version, "POLICY_ENGINE_VERSION_INVALID"),
    calculatorId: calculatorId as FinancialPricingPolicy["calculatorId"],
    roundingMode: roundingMode as FinancialPricingPolicy["roundingMode"],
    parameters: stringMap(envelope.values),
    digest: string(row.policy_digest, "POLICY_DIGEST_INVALID"),
  };
  if (!Number.isSafeInteger(policy.version) || policy.version <= 0 ||
      !/^[a-f0-9]{64}$/.test(policy.digest) || policyDigest(policy) !== policy.digest) {
    throw new Error("POLICY_DIGEST_MISMATCH");
  }
  return policy;
}

export function mapPersistedSourceEventRow(value: unknown): PersistedSourceEvent {
  const row = object(value, "SOURCE_EVENT_ROW_INVALID");
  const method = string(row.verification_method, "SOURCE_EVENT_VERIFICATION_METHOD_INVALID") as FinancialVerificationMethod;
  if (!methods.has(method)) throw new Error("SOURCE_EVENT_VERIFICATION_METHOD_INVALID");
  const version = Number(row.payload_schema_version);
  const digest = string(row.evidence_digest, "SOURCE_EVENT_LEDGER_DIGEST_INVALID");
  if (!Number.isSafeInteger(version) || version <= 0 || !/^[a-f0-9]{64}$/.test(digest)) {
    throw new Error("SOURCE_EVENT_ROW_INVALID");
  }
  return {
    id: string(row.id, "SOURCE_EVENT_ID_INVALID"),
    sourceDomain: string(row.source_domain, "SOURCE_EVENT_DOMAIN_INVALID"),
    eventType: string(row.source_event_type, "SOURCE_EVENT_TYPE_INVALID"),
    sourceEventKey: string(row.source_event_key, "SOURCE_EVENT_KEY_INVALID"),
    principalId: nullableString(row.principal_id, "SOURCE_EVENT_PRINCIPAL_INVALID"),
    projectId: nullableString(row.project_id, "SOURCE_EVENT_PROJECT_INVALID"),
    occurredAt: row.occurred_at === null ? null : timestamp(row.occurred_at, "SOURCE_EVENT_TIMESTAMP_INVALID"),
    verificationMethod: method,
    verifiedAt: row.verified_at === null ? null : timestamp(row.verified_at, "SOURCE_EVENT_VERIFIED_AT_INVALID"),
    payloadSchemaVersion: version,
    normalizedEvidence: object(row.normalized_evidence, "SOURCE_EVENT_EVIDENCE_INVALID"),
    ledgerEvidenceDigest: digest,
  };
}
