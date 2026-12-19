import { describe, expect, it } from "vitest";
import {
  attachPolicyDigest,
  ENGINE_VERSION,
  policyDigest,
  type FinancialPricingPolicy,
} from "@starttechpro/financial-engine";
import {
  calculateAndCreateFinancialObligation,
  mapApprovedPolicyRow,
  mapPersistedSourceEventRow,
  StaticTrustedSourceAdapterRegistry,
  trustedSourceAdapterKey,
  type CreateFinancialObligationInput,
  type FinancialLedgerRepository,
  type PersistedSourceEvent,
  type TrustedSourceAdapter,
} from "../index.js";

const principalId = "08000000-0000-4000-8000-000000000001";
const projectId = "08400000-0000-4000-8000-000000000001";
const correlationId = "08600000-0000-4000-8000-000000000001";
const occurredAt = "2026-12-18T10:00:00.000Z";

function approvedPolicy(): FinancialPricingPolicy {
  return attachPolicyDigest({
    id: "08200000-0000-4000-8000-000000000001",
    code: "platform.test.usage", version: 1, status: "approved",
    sourceDomain: "platform", obligationType: "usage", currency: "RUB",
    effectiveFrom: "2026-01-01T00:00:00.000Z", effectiveUntil: null,
    engineVersion: ENGINE_VERSION, calculatorId: "unit_rate.v1",
    roundingMode: "HALF_UP", parameters: { unit: "unit", rateMinorPerUnit: "25" },
  });
}

class MemoryRepository implements FinancialLedgerRepository {
  row: PersistedSourceEvent | null = null;
  policy = approvedPolicy();
  createCalls: CreateFinancialObligationInput[] = [];
  recordCalls: Parameters<FinancialLedgerRepository["recordSourceEvent"]>[0][] = [];
  async recordSourceEvent(input: Parameters<FinancialLedgerRepository["recordSourceEvent"]>[0]) {
    this.recordCalls.push(input);
    this.row = {
      id: "08700000-0000-4000-8000-000000000001",
      sourceDomain: input.sourceDomain,
      eventType: input.eventType,
      sourceEventKey: input.sourceEventKey,
      principalId: input.principalId,
      projectId: input.projectId,
      occurredAt: input.occurredAt,
      verificationMethod: input.verificationMethod,
      verifiedAt: occurredAt,
      payloadSchemaVersion: input.schemaVersion,
      normalizedEvidence: input.payload,
      ledgerEvidenceDigest: "a".repeat(64),
    };
    return { id: this.row.id, ledgerEvidenceDigest: this.row.ledgerEvidenceDigest, replayed: false };
  }
  async getSourceEvent(_id: string) { return this.row; }
  async findApprovedPolicies() { return [this.policy]; }
  async createObligation(input: CreateFinancialObligationInput) {
    this.createCalls.push(input);
    return { id: "08800000-0000-4000-8000-000000000001", status: "open", replayed: false };
  }
}

const adapter: TrustedSourceAdapter<{ usage: string }> = {
  sourceDomain: "platform",
  eventType: "metered_usage",
  schemaVersion: "1",
  obligationType: "usage",
  direction: "principal_owes_platform",
  verificationMethod: "internal_transaction",
  async verifyAndNormalize(command) {
    return {
      sourceEventKey: "usage:" + command.usage,
      principalId, projectId, occurredAt,
      payload: { metric: "quantity", quantity: command.usage, unit: "unit" },
      correlationId,
    };
  },
};

describe("approved policy row mapping", () => {
  it("maps the explicit immutable DB envelope and verifies the WP-15C digest", () => {
    const policy = approvedPolicy();
    const row = {
      id: policy.id, policy_code: policy.code, version: policy.version, status: policy.status,
      source_domain: policy.sourceDomain, obligation_type: policy.obligationType, currency: policy.currency,
      effective_from: policy.effectiveFrom, effective_until: null,
      calculation_engine_version: policy.engineVersion,
      parameters: { calculatorId: policy.calculatorId, roundingMode: policy.roundingMode, values: policy.parameters },
      policy_digest: policy.digest,
    };
    expect(mapApprovedPolicyRow(row)).toEqual(policy);
    expect(() => mapApprovedPolicyRow({ ...row, policy_digest: "0".repeat(64) })).toThrow("POLICY_DIGEST_MISMATCH");
    expect(() => mapApprovedPolicyRow({ ...row, status: "draft" })).toThrow("POLICY_NOT_APPROVED");
    expect(() => mapApprovedPolicyRow({ ...row, parameters: { ...row.parameters, fallback: "1" } })).toThrow();
  });
  it("normalizes supported Postgres UTC timestamp spellings without sub-ms loss", () => {
    const policy = approvedPolicy();
    const row = {
      id: policy.id, policy_code: policy.code, version: policy.version, status: policy.status,
      source_domain: policy.sourceDomain, obligation_type: policy.obligationType, currency: policy.currency,
      effective_from: "2026-01-01T00:00:00+00:00", effective_until: null,
      calculation_engine_version: policy.engineVersion,
      parameters: { calculatorId: policy.calculatorId, roundingMode: policy.roundingMode, values: policy.parameters },
      policy_digest: policy.digest,
    };
    expect(mapApprovedPolicyRow(row).effectiveFrom).toBe(policy.effectiveFrom);
    expect(() => mapApprovedPolicyRow({ ...row, effective_from: "2026-01-01T00:00:00.000001+00:00" })).toThrow();
  });
});

describe("persisted source-event mapping", () => {
  it("keeps the database ledger digest and verification state explicit", () => {
    const row = mapPersistedSourceEventRow({
      id: "08700000-0000-4000-8000-000000000001",
      source_domain: "platform", source_event_type: "metered_usage", source_event_key: "usage:1",
      principal_id: principalId, project_id: projectId, occurred_at: occurredAt,
      verification_method: "internal_transaction", verified_at: occurredAt,
      payload_schema_version: 1, normalized_evidence: { metric: "quantity", quantity: "1", unit: "unit" },
      evidence_digest: "b".repeat(64),
    });
    expect(row.ledgerEvidenceDigest).toBe("b".repeat(64));
    expect(() => mapPersistedSourceEventRow({
      id: "08700000-0000-4000-8000-000000000001", source_domain: "platform",
      source_event_type: "metered_usage", source_event_key: "usage:1", principal_id: principalId,
      project_id: projectId, occurred_at: occurredAt, verification_method: "untrusted",
      verified_at: occurredAt, payload_schema_version: 1, normalized_evidence: {}, evidence_digest: "b".repeat(64),
    })).toThrow();
  });
});

function registryFor(selected: TrustedSourceAdapter<{ usage: string }> = adapter) {
  return new StaticTrustedSourceAdapterRegistry([selected]);
}
const adapterKey = trustedSourceAdapterKey(adapter);

describe("trusted financial ledger orchestration", () => {
  it("persists adapter-owned verification and creates only an engine-derived obligation", async () => {
    const repository = new MemoryRepository();
    const result = await calculateAndCreateFinancialObligation({
      registry: registryFor(), adapterKey, command: { usage: "2.5" },
      context: { principalId, projectId, correlationId },
      repository,
    });
    expect(result).toMatchObject({ status: "created", obligationStatus: "open" });
    expect(repository.recordCalls[0].verificationMethod).toBe("internal_transaction");
    expect(repository.createCalls[0]).toMatchObject({
      debtor_type: "principal", debtor_principal_id: principalId,
      creditor_type: "platform", amount_minor: "63", currency: "RUB",
    });
    expect(repository.createCalls[0].items[0].source_event_id).toBe(repository.row?.id);
  });

  it("does not create an obligation when the engine returns no_charge", async () => {
    const repository = new MemoryRepository();
    const { digest: _digest, ...base } = approvedPolicy();
    repository.policy = attachPolicyDigest({
      ...base, roundingMode: "DOWN", parameters: { unit: "unit", rateMinorPerUnit: "1" },
    });
    const result = await calculateAndCreateFinancialObligation({
      registry: registryFor(), adapterKey, command: { usage: "0.1" },
      context: { principalId, projectId, correlationId },
      repository,
    });
    expect(result.status).toBe("no_charge");
    expect(repository.createCalls).toHaveLength(0);
  });

  it("rejects a source adapter that attempts to bind a different Principal", async () => {
    const repository = new MemoryRepository();
    const forged: TrustedSourceAdapter<{ usage: string }> = {
      ...adapter,
      async verifyAndNormalize(command) {
        return { ...await adapter.verifyAndNormalize(command), principalId: "08000000-0000-4000-8000-000000000002" };
      },
    };
    await expect(calculateAndCreateFinancialObligation({
      registry: registryFor(forged), adapterKey, command: { usage: "1" },
      context: { principalId, projectId, correlationId },
      repository,
    })).rejects.toThrow("SOURCE_OWNERSHIP_MISMATCH");
    expect(repository.recordCalls).toHaveLength(0);
  });

  it("fails closed if persisted verification state is absent", async () => {
    const repository = new MemoryRepository();
    const original = repository.getSourceEvent.bind(repository);
    repository.getSourceEvent = async (id) => {
      const row = await original(id);
      return row ? { ...row, verifiedAt: null } : null;
    };
    await expect(calculateAndCreateFinancialObligation({
      registry: registryFor(), adapterKey, command: { usage: "1" },
      context: { principalId, projectId, correlationId },
      repository,
    })).rejects.toThrow("PERSISTED_SOURCE_EVENT_MISMATCH");
    expect(repository.createCalls).toHaveLength(0);
  });

  it("rejects tampered persisted evidence and does not create an obligation", async () => {
    const repository = new MemoryRepository();
    const original = repository.getSourceEvent.bind(repository);
    repository.getSourceEvent = async (id) => {
      const row = await original(id);
      return row ? { ...row, normalizedEvidence: { metric: "quantity", quantity: "999", unit: "unit" } } : null;
    };
    await expect(calculateAndCreateFinancialObligation({
      registry: registryFor(), adapterKey, command: { usage: "1" },
      context: { principalId, projectId, correlationId },
      repository,
    })).rejects.toThrow();
    expect(repository.createCalls).toHaveLength(0);
  });

  it("rejects unapproved policy rows before obligation creation", async () => {
    const repository = new MemoryRepository();
    repository.policy = { ...approvedPolicy(), status: "draft" };
    await expect(calculateAndCreateFinancialObligation({
      registry: registryFor(), adapterKey, command: { usage: "1" },
      context: { principalId, projectId, correlationId },
      repository,
    })).rejects.toThrow("POLICY_NOT_APPROVED_OR_INVALID");
    expect(repository.createCalls).toHaveLength(0);
  });

  it("rejects an adapter key that is not in the trusted registry", async () => {
    const repository = new MemoryRepository();
    await expect(calculateAndCreateFinancialObligation({
      registry: registryFor(), adapterKey: "platform:unknown:1", command: { usage: "1" },
      context: { principalId, projectId, correlationId }, repository,
    })).rejects.toThrow("TRUSTED_SOURCE_ADAPTER_NOT_REGISTERED");
    expect(repository.recordCalls).toHaveLength(0);
  });

  it("rejects an invalid Principal/project scope before persistence", async () => {
    const repository = new MemoryRepository();
    await expect(calculateAndCreateFinancialObligation({
      registry: registryFor(), adapterKey, command: { usage: "1" },
      context: { principalId, projectId: "08400000-0000-4000-8000-000000000002", correlationId },
      repository,
    })).rejects.toThrow("SOURCE_OWNERSHIP_MISMATCH");
    expect(repository.recordCalls).toHaveLength(0);
  });
});
