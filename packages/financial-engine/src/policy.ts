import { FinancialPricingPolicy, FinancialEngineError, ENGINE_VERSION, assertCanonicalTimestamp } from "./contracts.js";
import { sha256Canonical } from "./canonical-json.js";

export function policyDigest(policy: Omit<FinancialPricingPolicy, "digest"> | FinancialPricingPolicy): string {
  const { digest: _digest, ...body } = policy as FinancialPricingPolicy;
  return sha256Canonical(body);
}

export function resolvePolicy(candidates: FinancialPricingPolicy[], input: {
  sourceDomain: string; obligationType: string; currency: string; occurredAt: string;
}): FinancialPricingPolicy {
  assertCanonicalTimestamp(input.occurredAt);
  const matching = candidates.filter((policy) =>
    policy.sourceDomain === input.sourceDomain &&
    policy.obligationType === input.obligationType &&
    policy.currency === input.currency &&
    policy.status === "approved" &&
    policy.effectiveFrom <= input.occurredAt &&
    (policy.effectiveUntil === null || input.occurredAt < policy.effectiveUntil)
  );
  if (matching.length === 0) throw new FinancialEngineError("POLICY_NOT_FOUND", "No approved effective policy matches the calculation request");
  if (matching.length !== 1) throw new FinancialEngineError("POLICY_AMBIGUOUS", "More than one approved policy matches the calculation request");

  const policy = matching[0];
  assertCanonicalTimestamp(policy.effectiveFrom);
  if (policy.effectiveUntil !== null) {
    assertCanonicalTimestamp(policy.effectiveUntil);
    if (policy.effectiveUntil <= policy.effectiveFrom) {
      throw new FinancialEngineError("INVALID_POLICY_PARAMETERS", "Policy effective interval must be non-empty");
    }
  }
  if (!Number.isSafeInteger(policy.version) || policy.version <= 0 || !policy.id || !policy.code) {
    throw new FinancialEngineError("INVALID_POLICY_PARAMETERS", "Policy identity and version are invalid");
  }
  if (policy.engineVersion !== ENGINE_VERSION) {
    throw new FinancialEngineError("ENGINE_VERSION_UNSUPPORTED", "Policy requires an unsupported calculation engine version");
  }
  if (policyDigest(policy) !== policy.digest) {
    throw new FinancialEngineError("POLICY_DIGEST_MISMATCH", "Pricing policy digest does not match its immutable content");
  }
  if (!["HALF_UP", "HALF_EVEN", "DOWN", "UP"].includes(policy.roundingMode)) {
    throw new FinancialEngineError("INVALID_POLICY_PARAMETERS", "Policy rounding mode is not supported");
  }
  return policy;
}
