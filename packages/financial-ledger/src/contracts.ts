import type {
  CalculationResult,
  FinancialPricingPolicy,
  NormalizedSourceEvent,
} from "@starttechpro/financial-engine";

export type FinancialVerificationMethod =
  | "internal_transaction"
  | "provider_webhook"
  | "signed_provider_api"
  | "operator_review"
  | "system_observation";

export interface TrustedSourceEventDraft {
  sourceEventKey: string;
  principalId: string;
  projectId: string | null;
  occurredAt: string;
  payload: Record<string, unknown>;
  providerName?: string | null;
  providerEventId?: string | null;
  correlationId: string;
}

export interface TrustedSourceAdapter<TCommand> {
  readonly sourceDomain: string;
  readonly eventType: string;
  readonly schemaVersion: string;
  readonly obligationType: string;
  readonly direction: "principal_owes_platform" | "platform_owes_principal";
  readonly verificationMethod: FinancialVerificationMethod;
  verifyAndNormalize(command: TCommand): Promise<TrustedSourceEventDraft>;
}

export interface PersistedSourceEvent {
  id: string;
  sourceDomain: string;
  eventType: string;
  sourceEventKey: string;
  principalId: string | null;
  projectId: string | null;
  occurredAt: string | null;
  verificationMethod: FinancialVerificationMethod;
  verifiedAt: string | null;
  payloadSchemaVersion: number;
  normalizedEvidence: Record<string, unknown>;
  ledgerEvidenceDigest: string;
}

export interface ApprovedPolicyQuery {
  sourceDomain: string;
  obligationType: string;
  currency: string;
  occurredAt: string;
}

export interface FinancialObligationItemInput {
  source_event_id: string;
  item_key: string;
  description: string;
  quantity: string;
  unit: string;
  unit_rate_minor: string;
  amount_minor: string;
  calculation_snapshot: Record<string, unknown>;
}

export interface CreateFinancialObligationInput {
  obligation_key: string;
  obligation_type: string;
  source_domain: string;
  debtor_type: "principal" | "platform";
  debtor_principal_id: string | null;
  debtor_external_ref: null;
  creditor_type: "principal" | "platform";
  creditor_principal_id: string | null;
  creditor_external_ref: null;
  amount_minor: string;
  currency: "RUB";
  pricing_policy_id: string;
  calculation_snapshot: Record<string, unknown>;
  items: FinancialObligationItemInput[];
  created_by_service: "starttechpro_financial_ledger";
  due_at: null;
  correlation_id: string;
}

export interface CreatedFinancialObligation {
  id: string;
  status: string;
  replayed: boolean;
}

export interface FinancialLedgerRepository {
  recordSourceEvent(input: TrustedSourceEventDraft & {
    sourceDomain: string;
    eventType: string;
    schemaVersion: number;
    verificationMethod: FinancialVerificationMethod;
  }): Promise<{ id: string; ledgerEvidenceDigest: string; replayed: boolean }>;
  getSourceEvent(id: string): Promise<PersistedSourceEvent | null>;
  findApprovedPolicies(query: ApprovedPolicyQuery): Promise<FinancialPricingPolicy[]>;
  createObligation(input: CreateFinancialObligationInput): Promise<CreatedFinancialObligation>;
}

export interface FinancialLedgerCommandContext {
  principalId: string;
  projectId: string | null;
  correlationId: string;
}

export interface FinancialLedgerCommandResult {
  status: "created" | "no_charge";
  obligationId?: string;
  obligationStatus?: string;
  replayed?: boolean;
  calculationDigest?: string;
  policyId: string;
  sourceEventId: string;
  ledgerEvidenceDigest: string;
  engineEvidenceDigest: string;
}

export type { CalculationResult, FinancialPricingPolicy, NormalizedSourceEvent };

export interface TrustedSourceAdapterRegistry {
  resolve<TCommand>(adapterKey: string): TrustedSourceAdapter<TCommand>;
}
