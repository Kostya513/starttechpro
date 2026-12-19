import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  mapApprovedPolicyRow,
  mapPersistedSourceEventRow,
  type ApprovedPolicyQuery,
  type CreateFinancialObligationInput,
  type CreatedFinancialObligation,
  type FinancialLedgerRepository,
  type FinancialVerificationMethod,
  type PersistedSourceEvent,
  type TrustedSourceEventDraft,
} from "@starttechpro/financial-ledger";

type RpcRow = Record<string, unknown>;
function rpcRow(data: unknown, code: string): RpcRow {
  if (!Array.isArray(data) || !data[0] || typeof data[0] !== "object") throw new Error(code);
  return data[0] as RpcRow;
}
function requiredText(value: unknown, code: string): string {
  if (typeof value !== "string" || !value.length) throw new Error(code);
  return value;
}

export class SupabaseFinancialLedgerRepository implements FinancialLedgerRepository {
  constructor(private readonly client: SupabaseClient) {}

  async recordSourceEvent(input: TrustedSourceEventDraft & {
    sourceDomain: string; eventType: string; schemaVersion: number;
    verificationMethod: FinancialVerificationMethod;
  }) {
    const { data, error } = await this.client.rpc("record_financial_source_event", {
      p_source_domain: input.sourceDomain,
      p_source_event_type: input.eventType,
      p_source_event_key: input.sourceEventKey,
      p_principal_id: input.principalId,
      p_project_id: input.projectId,
      p_provider_name: input.providerName ?? null,
      p_provider_event_id: input.providerEventId ?? null,
      p_occurred_at: input.occurredAt,
      p_verification_method: input.verificationMethod,
      p_payload_schema_version: input.schemaVersion,
      p_normalized_evidence: input.payload,
      p_correlation_id: input.correlationId,
    });
    if (error) throw new Error("FOL_SOURCE_EVENT_RPC_FAILED");
    const row = rpcRow(data, "FOL_SOURCE_EVENT_RPC_EMPTY");
    return {
      id: requiredText(row.source_event_id, "FOL_SOURCE_EVENT_ID_MISSING"),
      ledgerEvidenceDigest: requiredText(row.evidence_digest, "FOL_SOURCE_EVENT_DIGEST_MISSING"),
      replayed: row.replayed === true,
    };
  }

  async getSourceEvent(id: string): Promise<PersistedSourceEvent | null> {
    const { data, error } = await this.client.from("financial_source_events").select("*").eq("id", id).maybeSingle();
    if (error) throw new Error("FOL_SOURCE_EVENT_READ_FAILED");
    return data ? mapPersistedSourceEventRow(data) : null;
  }

  async findApprovedPolicies(query: ApprovedPolicyQuery) {
    const { data, error } = await this.client.from("financial_pricing_policies")
      .select("*")
      .eq("status", "approved")
      .eq("source_domain", query.sourceDomain)
      .eq("obligation_type", query.obligationType)
      .eq("currency", query.currency);
    if (error) throw new Error("FOL_POLICY_READ_FAILED");
    return (data ?? []).map(mapApprovedPolicyRow).filter((policy) =>
      policy.effectiveFrom <= query.occurredAt &&
      (policy.effectiveUntil === null || query.occurredAt < policy.effectiveUntil)
    );
  }

  async createObligation(input: CreateFinancialObligationInput): Promise<CreatedFinancialObligation> {
    const { data, error } = await this.client.rpc("create_financial_obligation", {
      p_obligation_key: input.obligation_key,
      p_obligation_type: input.obligation_type,
      p_source_domain: input.source_domain,
      p_debtor_type: input.debtor_type,
      p_debtor_principal_id: input.debtor_principal_id,
      p_debtor_external_ref: input.debtor_external_ref,
      p_creditor_type: input.creditor_type,
      p_creditor_principal_id: input.creditor_principal_id,
      p_creditor_external_ref: input.creditor_external_ref,
      p_amount_minor: input.amount_minor,
      p_currency: input.currency,
      p_pricing_policy_id: input.pricing_policy_id,
      p_calculation_snapshot: input.calculation_snapshot,
      p_items: input.items,
      p_created_by_service: input.created_by_service,
      p_due_at: input.due_at,
      p_correlation_id: input.correlation_id,
    });
    if (error) throw new Error("FOL_OBLIGATION_RPC_FAILED");
    const row = rpcRow(data, "FOL_OBLIGATION_RPC_EMPTY");
    return {
      id: requiredText(row.obligation_id, "FOL_OBLIGATION_ID_MISSING"),
      status: requiredText(row.obligation_status, "FOL_OBLIGATION_STATUS_MISSING"),
      replayed: row.replayed === true,
    };
  }
}

export async function createFinancialLedgerRepository(): Promise<SupabaseFinancialLedgerRepository> {
  const { createServiceClient } = await import("@/lib/supabase-server");
  return new SupabaseFinancialLedgerRepository(createServiceClient());
}
