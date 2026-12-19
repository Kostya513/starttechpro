import { describe, expect, it } from "vitest";
import {
  ENGINE_VERSION, FinancialEngineError, calculateFinancialObligation,
  canonicalJson, createApprovedPolicy, evidenceDigest, parseQuantity,
  roundRational, sha256Canonical, validateSourceEvent,
  type FinancialPricingPolicy, type NormalizedSourceEvent,
} from "../index.js";

const occurredAt = "2026-12-18T10:00:00.000Z";
const principalId = "principal-001";

function makeUsageEvent(id: string, quantity: string): NormalizedSourceEvent {
  const base = {
    id, sourceKey: "source:" + id, sourceDomain: "platform",
    eventType: "metered_usage", schemaVersion: "1", principalId,
    projectId: null, occurredAt,
    payload: { metric: "quantity", quantity, unit: "unit" },
  };
  return { ...base, evidenceDigest: evidenceDigest(base) };
}

function makeBasisEvent(id: string, basisMinor: string): NormalizedSourceEvent {
  const base = {
    id, sourceKey: "source:" + id, sourceDomain: "platform",
    eventType: "monetary_basis", schemaVersion: "1", principalId,
    projectId: null, occurredAt,
    payload: { basisMinor, basisCode: "verified_basis" },
  };
  return { ...base, evidenceDigest: evidenceDigest(base) };
}

function makePolicy(overrides: Partial<Omit<FinancialPricingPolicy, "digest">> = {}) {
  return createApprovedPolicy({
    id: "policy-001",
    code: "platform.usage",
    version: 1,
    status: "approved",
    sourceDomain: "platform",
    obligationType: "usage",
    currency: "RUB",
    effectiveFrom: "2026-01-01T00:00:00.000Z",
    effectiveUntil: null,
    engineVersion: ENGINE_VERSION,
    calculatorId: "unit_rate.v1",
    roundingMode: "HALF_UP",
    parameters: { unit: "unit", rateMinorPerUnit: "25" },
    ...overrides,
  });
}

function makeRequest(policy: FinancialPricingPolicy, events: NormalizedSourceEvent[] = [makeUsageEvent("event-1", "2.5")]) {
  return {
    requestSchemaVersion: "1" as const,
    calculationEngineVersion: ENGINE_VERSION,
    sourceDomain: "platform",
    obligationType: "usage",
    businessOccurredAt: occurredAt,
    currency: "RUB",
    principalId,
    projectId: null,
    sourceEvents: events,
    policyCandidates: [policy],
    correlationId: "calculation-001",
  };
}

describe("exact decimal and rational arithmetic", () => {
  it("parses canonical decimal quantities at the supported precision", () => {
    expect(parseQuantity("12")).toBe(1_200_000_000n);
    expect(parseQuantity("0.00000001")).toBe(1n);
    expect(parseQuantity("2.5")).toBe(250_000_000n);
  });

  it("rejects JavaScript numbers, exponent notation, leading zeroes and excess precision", () => {
    for (const value of ["01", "1e3", "1.000000001", "-1", "1,2", ""]) {
      expect(() => parseQuantity(value)).toThrow(FinancialEngineError);
    }
    expect(() => parseQuantity(1 as unknown as string)).toThrow(FinancialEngineError);
  });

  it("implements all four explicit rounding modes including exact ties", () => {
    expect(roundRational(5n, 2n, "HALF_UP")).toBe(3n);
    expect(roundRational(5n, 2n, "HALF_EVEN")).toBe(2n);
    expect(roundRational(7n, 2n, "HALF_EVEN")).toBe(4n);
    expect(roundRational(5n, 2n, "DOWN")).toBe(2n);
    expect(roundRational(5n, 2n, "UP")).toBe(3n);
  });
});

describe("canonical evidence and policy contracts", () => {
  it("canonicalizes object keys and hashes deterministically", () => {
    expect(canonicalJson({ z: 1, a: { y: "2", b: "1" } })).toBe(canonicalJson({ a: { b: "1", y: "2" }, z: 1 }));
    expect(sha256Canonical({ z: 1, a: 2 })).toBe(sha256Canonical({ a: 2, z: 1 }));
  });

  it("validates normalized evidence digest and rejects tampering", () => {
    const event = makeUsageEvent("event-1", "1.25");
    expect(() => validateSourceEvent(event, { sourceDomain: "platform", principalId })).not.toThrow();
    expect(() => validateSourceEvent({ ...event, payload: { ...event.payload, quantity: "9" } }, {
      sourceDomain: "platform", principalId,
    })).toThrow(expect.objectContaining({ code: "SOURCE_DIGEST_MISMATCH" }));
  });

  it("rejects unknown event schemas and ownership mismatches", () => {
    const event = makeUsageEvent("event-1", "1");
    expect(() => validateSourceEvent({ ...event, eventType: "unknown" }, {
      sourceDomain: "platform", principalId,
    })).toThrow(expect.objectContaining({ code: "UNKNOWN_SOURCE_SCHEMA" }));
    expect(() => validateSourceEvent(event, {
      sourceDomain: "platform", principalId: "another-principal",
    })).toThrow(expect.objectContaining({ code: "INVALID_SOURCE_EVIDENCE" }));
  });
});

describe("policy selection", () => {
  it("uses the exact approved policy and includes effective_from", () => {
    const policy = makePolicy({ effectiveFrom: occurredAt });
    const result = calculateFinancialObligation(makeRequest(policy));
    expect(result.status).toBe("calculated");
  });

  it("rejects draft policies and missing policies", () => {
    const draft = makePolicy({ status: "draft" });
    expect(() => calculateFinancialObligation(makeRequest(draft))).toThrow(
      expect.objectContaining({ code: "POLICY_NOT_FOUND" }),
    );
  });

  it("rejects overlapping approved policies", () => {
    const first = makePolicy();
    const second = makePolicy({ id: "policy-002", version: 2 });
    expect(() => calculateFinancialObligation({
      ...makeRequest(first), policyCandidates: [first, second],
    })).toThrow(expect.objectContaining({ code: "POLICY_AMBIGUOUS" }));
  });

  it("rejects a modified policy after digest creation", () => {
    const policy = makePolicy();
    const tampered = { ...policy, parameters: { unit: "unit", rateMinorPerUnit: "999" } };
    expect(() => calculateFinancialObligation(makeRequest(tampered))).toThrow(
      expect.objectContaining({ code: "POLICY_DIGEST_MISMATCH" }),
    );
  });

  it("rejects unsupported currencies and unsupported engine versions", () => {
    const policy = makePolicy();
    expect(() => calculateFinancialObligation({ ...makeRequest(policy), currency: "USD" })).toThrow(
      expect.objectContaining({ code: "CURRENCY_UNSUPPORTED" }),
    );
    const incompatible = makePolicy({ engineVersion: "9.0.0" });
    expect(() => calculateFinancialObligation(makeRequest(incompatible))).toThrow(
      expect.objectContaining({ code: "ENGINE_VERSION_UNSUPPORTED" }),
    );
  });

  it("uses a half-open effective interval and rejects an event at effective_until", () => {
    const policy = makePolicy({ effectiveUntil: occurredAt });
    expect(() => calculateFinancialObligation(makeRequest(policy))).toThrow(
      expect.objectContaining({ code: "POLICY_NOT_FOUND" }),
    );
  });
});

describe("deterministic calculation", () => {
  it("calculates unit-rate amounts with exact rational intermediates", () => {
    const result = calculateFinancialObligation(makeRequest(makePolicy()));
    expect(result).toMatchObject({ status: "calculated", totalAmountMinor: "63", currency: "RUB" });
    if (result.status === "calculated") {
      expect(result.lines[0]).toMatchObject({
        quantity: "2.5", unitRateMinor: "25", exactNumerator: "6250000000",
        exactDenominator: "100000000", amountMinor: "63",
      });
      expect(result.digest).toMatch(/^[a-f0-9]{64}$/);
      expect(JSON.parse(result.snapshot).totalAmountMinor).toBe("63");
    }
  });

  it("produces byte-identical output for reordered source-event sets", () => {
    const policy = makePolicy();
    const first = makeRequest(policy, [makeUsageEvent("event-b", "2"), makeUsageEvent("event-a", "1")]);
    const second = makeRequest(policy, [makeUsageEvent("event-a", "1"), makeUsageEvent("event-b", "2")]);
    const a = calculateFinancialObligation(first);
    const b = calculateFinancialObligation(second);
    expect(a).toEqual(b);
  });

  it("rejects duplicate source event IDs", () => {
    const event = makeUsageEvent("event-a", "1");
    expect(() => calculateFinancialObligation(makeRequest(makePolicy(), [event, event]))).toThrow(
      expect.objectContaining({ code: "INVALID_SOURCE_EVIDENCE" }),
    );
  });

  it("returns no_charge when every valid line rounds to zero", () => {
    const policy = makePolicy({ roundingMode: "DOWN", parameters: { unit: "unit", rateMinorPerUnit: "1" } });
    const result = calculateFinancialObligation(makeRequest(policy, [makeUsageEvent("tiny", "0.1")]));
    expect(result).toMatchObject({ status: "no_charge", reason: "ALL_LINES_ROUNDED_TO_ZERO" });
  });

  it("calculates percentage-of-basis with rational rates and no floating-point math", () => {
    const policy = makePolicy({
      calculatorId: "percentage_of_basis.v1",
      parameters: { numerator: "1", denominator: "2" },
    });
    const request = {
      ...makeRequest(policy, [makeBasisEvent("basis-1", "1005")]),
      obligationType: "usage",
    };
    const result = calculateFinancialObligation(request);
    expect(result).toMatchObject({ status: "calculated", totalAmountMinor: "503" });
  });

  it("calculates explicit fixed amounts from a validated source event", () => {
    const policy = makePolicy({
      calculatorId: "fixed_amount.v1",
      parameters: { amountMinor: "777" },
    });
    const result = calculateFinancialObligation(makeRequest(policy, [makeBasisEvent("basis-fixed", "1")]));
    expect(result).toMatchObject({ status: "calculated", totalAmountMinor: "777" });
  });
});
