import { describe, expect, it } from "vitest";
import {
  ENGINE_VERSION, FinancialEngineError, calculateFinancialObligation,
  canonicalJson, attachPolicyDigest, evidenceDigest, parseQuantity,
  roundRational, sha256Canonical, validateSourceEvent,
  type FinancialPricingPolicy, type NormalizedSourceEvent,
} from "../index.js";

const occurredAt = "2026-12-18T10:00:00.000Z";
const principalId = "principal-001";

function usageEvent(id: string, quantity: string): NormalizedSourceEvent {
  const base = {
    id, sourceKey: "source:" + id, sourceDomain: "platform",
    eventType: "metered_usage", schemaVersion: "1", principalId,
    projectId: null, occurredAt,
    payload: { metric: "quantity", quantity, unit: "unit" },
  };
  return { ...base, evidenceDigest: evidenceDigest(base) };
}

function basisEvent(id: string, basisMinor: string): NormalizedSourceEvent {
  const base = {
    id, sourceKey: "source:" + id, sourceDomain: "platform",
    eventType: "monetary_basis", schemaVersion: "1", principalId,
    projectId: null, occurredAt,
    payload: { basisMinor, basisCode: "verified_basis" },
  };
  return { ...base, evidenceDigest: evidenceDigest(base) };
}

function policy(overrides: Partial<Omit<FinancialPricingPolicy, "digest">> = {}) {
  return attachPolicyDigest({
    id: "policy-001", code: "platform.usage", version: 1, status: "approved",
    sourceDomain: "platform", obligationType: "usage", currency: "RUB",
    effectiveFrom: "2026-01-01T00:00:00.000Z", effectiveUntil: null,
    engineVersion: ENGINE_VERSION, calculatorId: "unit_rate.v1",
    roundingMode: "HALF_UP", parameters: { unit: "unit", rateMinorPerUnit: "25" },
    ...overrides,
  });
}

function request(selected: FinancialPricingPolicy, events: NormalizedSourceEvent[] = [usageEvent("event-1", "2.5")]) {
  return {
    requestSchemaVersion: "1" as const, calculationEngineVersion: ENGINE_VERSION,
    sourceDomain: "platform", obligationType: "usage", businessOccurredAt: occurredAt,
    currency: "RUB", principalId, projectId: null, sourceEvents: events,
    policyCandidates: [selected], correlationId: "calculation-001",
  };
}

describe("exact arithmetic", () => {
  it("parses canonical decimal quantities at 8-digit precision", () => {
    expect(parseQuantity("12")).toBe(1_200_000_000n);
    expect(parseQuantity("0.00000001")).toBe(1n);
    expect(parseQuantity("2.5")).toBe(250_000_000n);
    expect(parseQuantity("9999999999999999.99999999")).toBe(10n ** 24n - 1n);
    expect(() => parseQuantity("10000000000000000")).toThrow(expect.objectContaining({ code: "NUMERIC_OVERFLOW" }));
  });

  it("rejects float-like, noncanonical and excessive precision inputs", () => {
    for (const value of ["01", "1e3", "1.000000001", "-1", "1,2", ""]) {
      expect(() => parseQuantity(value)).toThrow(FinancialEngineError);
    }
    expect(() => parseQuantity(1 as unknown as string)).toThrow(FinancialEngineError);
  });

  it("applies all explicit rounding modes and tie rules", () => {
    expect(roundRational(5n, 2n, "HALF_UP")).toBe(3n);
    expect(roundRational(5n, 2n, "HALF_EVEN")).toBe(2n);
    expect(roundRational(7n, 2n, "HALF_EVEN")).toBe(4n);
    expect(roundRational(5n, 2n, "DOWN")).toBe(2n);
    expect(roundRational(5n, 2n, "UP")).toBe(3n);
  });
});

describe("canonical evidence and policy", () => {
  it("canonicalizes key order and produces stable hashes", () => {
    expect(canonicalJson({ z: 1, a: { y: "2", b: "1" } })).toBe(canonicalJson({ a: { b: "1", y: "2" }, z: 1 }));
    expect(sha256Canonical({ z: 1, a: 2 })).toBe(sha256Canonical({ a: 2, z: 1 }));
  });

  it("verifies evidence digests and detects payload tampering", () => {
    const event = usageEvent("event-1", "1.25");
    expect(() => validateSourceEvent(event, { sourceDomain: "platform", principalId })).not.toThrow();
    expect(() => validateSourceEvent({ ...event, payload: { ...event.payload, quantity: "9" } }, {
      sourceDomain: "platform", principalId,
    })).toThrow(expect.objectContaining({ code: "SOURCE_DIGEST_MISMATCH" }));
  });

  it("rejects unknown schemas and mismatched ownership", () => {
    const event = usageEvent("event-1", "1");
    expect(() => validateSourceEvent({ ...event, eventType: "unknown" }, {
      sourceDomain: "platform", principalId,
    })).toThrow(expect.objectContaining({ code: "UNKNOWN_SOURCE_SCHEMA" }));
    expect(() => validateSourceEvent(event, {
      sourceDomain: "platform", principalId: "other-principal",
    })).toThrow(expect.objectContaining({ code: "INVALID_SOURCE_EVIDENCE" }));
  });

  it("rejects draft, overlapping, tampered and unsupported policies", () => {
    const draft = policy({ status: "draft" });
    expect(() => calculateFinancialObligation(request(draft))).toThrow(expect.objectContaining({ code: "POLICY_NOT_FOUND" }));
    const first = policy();
    const second = policy({ id: "policy-2", version: 2 });
    expect(() => calculateFinancialObligation({ ...request(first), policyCandidates: [first, second] }))
      .toThrow(expect.objectContaining({ code: "POLICY_AMBIGUOUS" }));
    const tampered = { ...first, parameters: { unit: "unit", rateMinorPerUnit: "999" } };
    expect(() => calculateFinancialObligation(request(tampered)))
      .toThrow(expect.objectContaining({ code: "POLICY_DIGEST_MISMATCH" }));
    expect(() => calculateFinancialObligation({ ...request(first), currency: "USD" }))
      .toThrow(expect.objectContaining({ code: "CURRENCY_UNSUPPORTED" }));
    expect(() => calculateFinancialObligation(request(policy({ engineVersion: "9.0.0" }))))
      .toThrow(expect.objectContaining({ code: "ENGINE_VERSION_UNSUPPORTED" }));
  });

  it("enforces half-open effective intervals and valid interval definitions", () => {
    expect(() => calculateFinancialObligation(request(policy({ effectiveUntil: occurredAt })))
    ).toThrow(expect.objectContaining({ code: "POLICY_NOT_FOUND" }));
    expect(() => calculateFinancialObligation(request(policy({
      effectiveUntil: "2026-01-01T00:00:00.000Z",
    })))).toThrow(FinancialEngineError);
  });
});

describe("deterministic calculation", () => {
  it("calculates unit rates with exact rational intermediates", () => {
    const result = calculateFinancialObligation(request(policy()));
    expect(result).toMatchObject({ status: "calculated", totalAmountMinor: "63", currency: "RUB" });
    if (result.status === "calculated") {
      expect(result.lines[0]).toMatchObject({
        sourceEventId: "event-1",
        quantity: "2.5", unitRateMinor: "25", exactNumerator: "6250000000",
        exactDenominator: "100000000", amountMinor: "63",
      });
      expect(result.digest).toMatch(/^[a-f0-9]{64}$/);
      expect(JSON.parse(result.snapshot).totalAmountMinor).toBe("63");
      expect(JSON.parse(result.snapshot).sourceEvents[0].evidenceDigest).toBeTruthy();
    }
  });

  it("is byte-identical when a set of source events is reordered", () => {
    const p = policy();
    const a = request(p, [usageEvent("event-b", "2"), usageEvent("event-a", "1")]);
    const b = request(p, [usageEvent("event-a", "1"), usageEvent("event-b", "2")]);
    expect(calculateFinancialObligation(a)).toEqual(calculateFinancialObligation(b));
  });

  it("rejects duplicate event IDs and unrecognized caller amount fields", () => {
    const duplicate = usageEvent("event-a", "1");
    expect(() => calculateFinancialObligation(request(policy(), [duplicate, duplicate])))
      .toThrow(expect.objectContaining({ code: "INVALID_SOURCE_EVIDENCE" }));
    const altered = { ...duplicate, payload: { ...duplicate.payload, amountMinor: "1" } };
    altered.evidenceDigest = evidenceDigest({
      id: altered.id, sourceKey: altered.sourceKey, sourceDomain: altered.sourceDomain,
      eventType: altered.eventType, schemaVersion: altered.schemaVersion,
      principalId: altered.principalId, projectId: altered.projectId,
      occurredAt: altered.occurredAt, payload: altered.payload,
    });
    expect(() => calculateFinancialObligation(request(policy(), [altered])))
      .toThrow(expect.objectContaining({ code: "INVALID_SOURCE_EVIDENCE" }));
  });

  it("returns no_charge when all valid lines round to zero", () => {
    const p = policy({ roundingMode: "DOWN", parameters: { unit: "unit", rateMinorPerUnit: "1" } });
    expect(calculateFinancialObligation(request(p, [usageEvent("tiny", "0.1")]))).toMatchObject({
      status: "no_charge", reason: "ALL_LINES_ROUNDED_TO_ZERO",
    });
  });

  it("calculates percentage-of-basis without floating point", () => {
    const p = policy({ calculatorId: "percentage_of_basis.v1", parameters: { numerator: "1", denominator: "2" } });
    expect(calculateFinancialObligation(request(p, [basisEvent("basis-1", "1005")]))).toMatchObject({
      status: "calculated", totalAmountMinor: "503",
    });
  });

  it("calculates a fixed amount from one validated source event", () => {
    const p = policy({ calculatorId: "fixed_amount.v1", parameters: { amountMinor: "777" } });
    expect(calculateFinancialObligation(request(p, [basisEvent("basis-fixed", "1")]))).toMatchObject({
      status: "calculated", totalAmountMinor: "777",
    });
  });

  it("rejects unsupported units even when evidence and policy agree", () => {
    const p = policy({ parameters: { unit: "tokens", rateMinorPerUnit: "25" } });
    expect(() => calculateFinancialObligation(request(p))).toThrow(
      expect.objectContaining({ code: "INVALID_POLICY_PARAMETERS" }),
    );
  });

  it("rejects unsupported calculator parameters", () => {
    const p = policy({ parameters: { unit: "unit", rateMinorPerUnit: "25", fallbackRate: "1" } });
    expect(() => calculateFinancialObligation(request(p)))
      .toThrow(expect.objectContaining({ code: "INVALID_POLICY_PARAMETERS" }));
  });
});
