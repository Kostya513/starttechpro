import { assertCanonicalTimestamp, FinancialEngineError, NormalizedSourceEvent } from "./contracts.js";
import { sha256Canonical } from "./canonical-json.js";
import { parseQuantity, parseUnsignedInteger } from "./decimal.js";

export interface EvidenceSchema<T extends Record<string, unknown> = Record<string, unknown>> {
  sourceDomain: string;
  eventType: string;
  schemaVersion: string;
  validatePayload(payload: Record<string, unknown>): T;
}

const usageV1: EvidenceSchema = {
  sourceDomain: "platform",
  eventType: "metered_usage",
  schemaVersion: "1",
  validatePayload(payload) {
    const allowed = ["metric", "quantity", "unit"];
    if (Object.keys(payload).some((key) => !allowed.includes(key)) ||
        payload.metric !== "quantity" || payload.unit !== "unit" ||
        typeof payload.quantity !== "string") {
      throw new FinancialEngineError("INVALID_SOURCE_EVIDENCE", "Metered usage payload does not match the allowlisted schema");
    }
    parseQuantity(payload.quantity);
    return payload;
  },
};

const monetaryBasisV1: EvidenceSchema = {
  sourceDomain: "platform",
  eventType: "monetary_basis",
  schemaVersion: "1",
  validatePayload(payload) {
    const allowed = ["basisMinor", "basisCode"];
    if (Object.keys(payload).some((key) => !allowed.includes(key)) ||
        typeof payload.basisMinor !== "string" || typeof payload.basisCode !== "string" ||
        !/^[a-z][a-z0-9_.-]{1,63}$/.test(payload.basisCode)) {
      throw new FinancialEngineError("INVALID_SOURCE_EVIDENCE", "Monetary basis payload does not match the allowlisted schema");
    }
    if (parseUnsignedInteger(payload.basisMinor, "basisMinor") <= 0n) {
      throw new FinancialEngineError("INVALID_SOURCE_EVIDENCE", "Monetary basis must be positive");
    }
    return payload;
  },
};

export const EVIDENCE_SCHEMAS: readonly EvidenceSchema[] = Object.freeze([usageV1, monetaryBasisV1]);

export function evidenceDigest(event: Omit<NormalizedSourceEvent, "evidenceDigest">): string {
  return sha256Canonical({
    id: event.id,
    sourceKey: event.sourceKey,
    sourceDomain: event.sourceDomain,
    eventType: event.eventType,
    schemaVersion: event.schemaVersion,
    principalId: event.principalId,
    projectId: event.projectId ?? null,
    occurredAt: event.occurredAt,
    payload: event.payload,
  });
}

export function validateSourceEvent(event: NormalizedSourceEvent, expected: {
  sourceDomain: string; principalId: string; projectId?: string | null;
}): void {
  const schema = EVIDENCE_SCHEMAS.find((candidate) =>
    candidate.sourceDomain === event.sourceDomain &&
    candidate.eventType === event.eventType &&
    candidate.schemaVersion === event.schemaVersion
  );
  if (!schema) throw new FinancialEngineError("UNKNOWN_SOURCE_SCHEMA", "Source event schema is not allowlisted");
  if (!event.id || !event.sourceKey || !/^[a-f0-9]{64}$/.test(event.evidenceDigest)) {
    throw new FinancialEngineError("INVALID_SOURCE_EVIDENCE", "Source event identity or digest is invalid");
  }
  if (event.sourceDomain !== expected.sourceDomain || event.principalId !== expected.principalId ||
      (event.projectId ?? null) !== (expected.projectId ?? null)) {
    throw new FinancialEngineError("INVALID_SOURCE_EVIDENCE", "Source event ownership or domain does not match the request");
  }
  assertCanonicalTimestamp(event.occurredAt);
  schema.validatePayload(event.payload);
  const { evidenceDigest: supplied, ...digestInput } = event;
  if (evidenceDigest(digestInput) !== supplied) {
    throw new FinancialEngineError("SOURCE_DIGEST_MISMATCH", "Normalized source evidence digest does not match its payload");
  }
}
