import {
  calculateFinancialObligation,
  evidenceDigest,
  sha256Canonical,
  type CalculationRequest,
  type FinancialPricingPolicy,
  type NormalizedSourceEvent,
} from "@starttechpro/financial-engine";
import type {
  FinancialLedgerCommandContext,
  FinancialLedgerCommandResult,
  FinancialLedgerRepository,
  TrustedSourceAdapter,
  TrustedSourceAdapterRegistry,
} from "./contracts.js";

const SERVICE_ID = "starttechpro_financial_ledger" as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256 = /^[a-f0-9]{64}$/;
const VERIFICATION_METHODS = new Set(["internal_transaction", "provider_webhook", "signed_provider_api", "operator_review", "system_observation"]);

function requireUuid(value: string, label: string): void {
  if (!UUID.test(value)) throw new Error(label + "_INVALID");
}

function requireCanonicalTimestamp(value: string): void {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ||
      new Date(value).toISOString() !== value) {
    throw new Error("SOURCE_TIMESTAMP_INVALID");
  }
}

function mapPersistedEvent(
  row: NonNullable<Awaited<ReturnType<FinancialLedgerRepository["getSourceEvent"]>>>,
  expected: {
    sourceDomain: string; eventType: string; schemaVersion: number;
    sourceEventKey: string; principalId: string; projectId: string | null;
    occurredAt: string; verificationMethod: string;
  },
): NormalizedSourceEvent {
  if (row.sourceDomain !== expected.sourceDomain ||
      row.eventType !== expected.eventType ||
      row.payloadSchemaVersion !== expected.schemaVersion ||
      row.sourceEventKey !== expected.sourceEventKey ||
      row.principalId !== expected.principalId ||
      row.projectId !== expected.projectId ||
      row.occurredAt !== expected.occurredAt ||
      row.verificationMethod !== expected.verificationMethod ||
      !row.verifiedAt ||
      !SHA256.test(row.ledgerEvidenceDigest) ||
      !row.id ||
      !row.normalizedEvidence ||
      typeof row.normalizedEvidence !== "object" ||
      Array.isArray(row.normalizedEvidence)) {
    throw new Error("PERSISTED_SOURCE_EVENT_MISMATCH");
  }
  const base = {
    id: row.id,
    sourceKey: row.sourceEventKey,
    sourceDomain: row.sourceDomain,
    eventType: row.eventType,
    schemaVersion: String(row.payloadSchemaVersion),
    principalId: row.principalId,
    projectId: row.projectId,
    occurredAt: row.occurredAt,
    payload: row.normalizedEvidence,
  };
  return { ...base, evidenceDigest: evidenceDigest(base) };
}

function assertApprovedPolicyProjection(policy: FinancialPricingPolicy): void {
  if (policy.status !== "approved" || !SHA256.test(policy.digest)) {
    throw new Error("POLICY_NOT_APPROVED_OR_INVALID");
  }
}

export async function calculateAndCreateFinancialObligation<TCommand>(input: {
  registry: TrustedSourceAdapterRegistry;
  adapterKey: string;
  command: TCommand;
  context: FinancialLedgerCommandContext;
  repository: FinancialLedgerRepository;
}): Promise<FinancialLedgerCommandResult> {
  const { registry, adapterKey, command, context, repository } = input;
  const adapter = registry.resolve<TCommand>(adapterKey);
  requireUuid(context.principalId, "PRINCIPAL_ID");
  requireUuid(context.correlationId, "CORRELATION_ID");
  if (context.projectId) requireUuid(context.projectId, "PROJECT_ID");
  if (!/^[a-z][a-z0-9_]{1,63}$/.test(adapter.sourceDomain) ||
      !/^[a-z][a-z0-9_]{1,63}$/.test(adapter.eventType) ||
      !/^[a-z][a-z0-9_]{1,63}$/.test(adapter.obligationType) ||
      !["principal_owes_platform", "platform_owes_principal"].includes(adapter.direction) ||
      !/^\d+$/.test(adapter.schemaVersion) ||
      !VERIFICATION_METHODS.has(adapter.verificationMethod)) {
    throw new Error("SOURCE_ADAPTER_CONTRACT_INVALID");
  }
  const schemaVersion = Number(adapter.schemaVersion);
  if (!Number.isSafeInteger(schemaVersion) || schemaVersion <= 0) {
    throw new Error("SOURCE_SCHEMA_VERSION_INVALID");
  }

  const draft = await adapter.verifyAndNormalize(command);
  requireUuid(draft.principalId, "SOURCE_PRINCIPAL_ID");
  if (draft.projectId) requireUuid(draft.projectId, "SOURCE_PROJECT_ID");
  requireUuid(draft.correlationId, "SOURCE_CORRELATION_ID");
  requireCanonicalTimestamp(draft.occurredAt);
  if (draft.principalId !== context.principalId || draft.projectId !== context.projectId ||
      draft.correlationId !== context.correlationId) {
    throw new Error("SOURCE_OWNERSHIP_MISMATCH");
  }
  if (!draft.sourceEventKey || !draft.sourceEventKey.trim() || draft.sourceEventKey.length > 200 ||
      !draft.payload || typeof draft.payload !== "object" || Array.isArray(draft.payload)) {
    throw new Error("SOURCE_EVENT_DRAFT_INVALID");
  }

  const persisted = await repository.recordSourceEvent({
    ...draft,
    sourceDomain: adapter.sourceDomain,
    eventType: adapter.eventType,
    schemaVersion,
    verificationMethod: adapter.verificationMethod,
  });
  if (!UUID.test(persisted.id) || !SHA256.test(persisted.ledgerEvidenceDigest)) {
    throw new Error("SOURCE_EVENT_PERSISTENCE_INVALID");
  }
  const stored = await repository.getSourceEvent(persisted.id);
  if (!stored) throw new Error("SOURCE_EVENT_NOT_FOUND_AFTER_PERSISTENCE");
  const sourceEvent = mapPersistedEvent(stored, {
    sourceDomain: adapter.sourceDomain,
    eventType: adapter.eventType,
    schemaVersion,
    sourceEventKey: draft.sourceEventKey,
    principalId: context.principalId,
    projectId: context.projectId,
    occurredAt: draft.occurredAt,
    verificationMethod: adapter.verificationMethod,
  });
  if (stored.ledgerEvidenceDigest !== persisted.ledgerEvidenceDigest) {
    throw new Error("LEDGER_EVIDENCE_DIGEST_MISMATCH");
  }
  const expectedEngineEvidence = evidenceDigest({
    id: persisted.id,
    sourceKey: draft.sourceEventKey,
    sourceDomain: adapter.sourceDomain,
    eventType: adapter.eventType,
    schemaVersion: adapter.schemaVersion,
    principalId: draft.principalId,
    projectId: draft.projectId,
    occurredAt: draft.occurredAt,
    payload: draft.payload,
  });
  if (sourceEvent.evidenceDigest !== expectedEngineEvidence) {
    throw new Error("PERSISTED_ENGINE_EVIDENCE_MISMATCH");
  }

  const policies = await repository.findApprovedPolicies({
    sourceDomain: adapter.sourceDomain,
    obligationType: adapter.obligationType,
    currency: "RUB",
    occurredAt: sourceEvent.occurredAt,
  });
  policies.forEach(assertApprovedPolicyProjection);
  const calculationRequest: CalculationRequest = {
    requestSchemaVersion: "1",
    calculationEngineVersion: "1.0.0",
    sourceDomain: adapter.sourceDomain,
    obligationType: adapter.obligationType,
    businessOccurredAt: sourceEvent.occurredAt,
    currency: "RUB",
    principalId: context.principalId,
    projectId: context.projectId,
    sourceEvents: [sourceEvent],
    policyCandidates: policies,
    correlationId: context.correlationId,
  };
  const calculated = calculateFinancialObligation(calculationRequest);
  const policyId = calculated.status === "calculated" ? calculated.policy.id : calculated.policyId;

  if (calculated.status === "no_charge") {
    return {
      status: "no_charge", policyId, sourceEventId: sourceEvent.id,
      ledgerEvidenceDigest: stored.ledgerEvidenceDigest,
      engineEvidenceDigest: sourceEvent.evidenceDigest,
    };
  }

  const snapshot = JSON.parse(calculated.snapshot) as Record<string, unknown>;
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot) ||
      sha256Canonical(snapshot) !== calculated.digest ||
      calculated.lines.some((line) => line.sourceEventId !== sourceEvent.id)) {
    throw new Error("ENGINE_RESULT_INTEGRITY_FAILURE");
  }
  const parties = adapter.direction === "principal_owes_platform"
    ? {
        debtor_type: "principal" as const, debtor_principal_id: context.principalId,
        creditor_type: "platform" as const, creditor_principal_id: null,
      }
    : {
        debtor_type: "platform" as const, debtor_principal_id: null,
        creditor_type: "principal" as const, creditor_principal_id: context.principalId,
      };
  const obligationKey = "fol:v1:" + sha256Canonical({
    sourceEventId: sourceEvent.id,
    ledgerEvidenceDigest: stored.ledgerEvidenceDigest,
    engineEvidenceDigest: sourceEvent.evidenceDigest,
    policyId,
    calculationDigest: calculated.digest,
    principalId: context.principalId,
    projectId: context.projectId,
    direction: adapter.direction,
    obligationType: adapter.obligationType,
    currency: calculated.currency,
  });
  const created = await repository.createObligation({
    obligation_key: obligationKey,
    obligation_type: adapter.obligationType,
    source_domain: adapter.sourceDomain,
    debtor_type: parties.debtor_type,
    debtor_principal_id: parties.debtor_principal_id,
    debtor_external_ref: null,
    creditor_type: parties.creditor_type,
    creditor_principal_id: parties.creditor_principal_id,
    creditor_external_ref: null,
    amount_minor: calculated.totalAmountMinor,
    currency: calculated.currency,
    pricing_policy_id: policyId,
    calculation_snapshot: snapshot,
    items: calculated.lines.map((line) => ({
      source_event_id: line.sourceEventId,
      item_key: line.lineKey,
      description: line.description,
      quantity: line.quantity,
      unit: line.unit,
      unit_rate_minor: line.unitRateMinor,
      amount_minor: line.amountMinor,
      calculation_snapshot: {
        engineVersion: calculated.engineVersion,
        calculationDigest: calculated.digest,
        sourceEventId: line.sourceEventId,
      },
    })),
    created_by_service: SERVICE_ID,
    due_at: null,
    correlation_id: context.correlationId,
  });
  return {
    status: "created", obligationId: created.id, obligationStatus: created.status,
    replayed: created.replayed, calculationDigest: calculated.digest, policyId,
    sourceEventId: sourceEvent.id, ledgerEvidenceDigest: stored.ledgerEvidenceDigest,
    engineEvidenceDigest: sourceEvent.evidenceDigest,
  };
}
