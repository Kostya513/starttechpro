-- WP-15B: shared Financial Obligation Ledger foundation.
-- Finance remains the sole source of truth for monetary movement.
-- This migration creates records and settlement intents only; it does not move money.

CREATE TABLE public.financial_source_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_domain text NOT NULL CHECK (source_domain ~ '^[a-z][a-z0-9_]{1,63}$'),
  source_event_type text NOT NULL CHECK (source_event_type ~ '^[a-z][a-z0-9_]{1,63}$'),
  source_event_key text NOT NULL CHECK (length(btrim(source_event_key)) BETWEEN 1 AND 200),
  principal_id uuid REFERENCES public.principal_lifecycle(principal_id) ON DELETE RESTRICT,
  project_id uuid REFERENCES public.projects(id) ON DELETE RESTRICT,
  provider_name text,
  provider_event_id text,
  occurred_at timestamptz,
  received_at timestamptz NOT NULL DEFAULT now(),
  verified_at timestamptz,
  verification_method text NOT NULL CHECK (verification_method IN ('internal_transaction','provider_webhook','signed_provider_api','operator_review','system_observation')),
  payload_schema_version integer NOT NULL CHECK (payload_schema_version > 0),
  normalized_evidence jsonb NOT NULL CHECK (jsonb_typeof(normalized_evidence) = 'object'),
  evidence_digest text NOT NULL CHECK (evidence_digest ~ '^[0-9a-f]{64}$'),
  correlation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  supersedes_event_id uuid REFERENCES public.financial_source_events(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_domain, source_event_key),
  CHECK ((provider_name IS NULL) = (provider_event_id IS NULL))
);

CREATE UNIQUE INDEX financial_source_events_provider_identity_uq
  ON public.financial_source_events(provider_name, provider_event_id)
  WHERE provider_name IS NOT NULL;

CREATE INDEX financial_source_events_principal_time_idx
  ON public.financial_source_events(principal_id, received_at DESC);
CREATE INDEX financial_source_events_project_time_idx
  ON public.financial_source_events(project_id, received_at DESC);

CREATE TABLE public.financial_pricing_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_code text NOT NULL CHECK (policy_code ~ '^[a-z][a-z0-9_.-]{1,95}$'),
  version integer NOT NULL CHECK (version > 0),
  source_domain text NOT NULL CHECK (source_domain ~ '^[a-z][a-z0-9_]{1,63}$'),
  obligation_type text NOT NULL CHECK (obligation_type ~ '^[a-z][a-z0-9_]{1,63}$'),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  effective_from timestamptz NOT NULL,
  effective_until timestamptz,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','retired')),
  calculation_engine_version text NOT NULL,
  parameters jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(parameters) = 'object'),
  policy_digest text NOT NULL CHECK (policy_digest ~ '^[0-9a-f]{64}$'),
  approval_reference text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (policy_code, version),
  CHECK (effective_until IS NULL OR effective_until > effective_from),
  CHECK (
    (status = 'approved' AND approved_at IS NOT NULL AND approval_reference IS NOT NULL)
    OR (status <> 'approved')
  )
);

CREATE INDEX financial_pricing_policies_lookup_idx
  ON public.financial_pricing_policies(source_domain, obligation_type, currency, status, effective_from DESC);

CREATE TABLE public.financial_obligations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_key text NOT NULL UNIQUE CHECK (length(btrim(obligation_key)) BETWEEN 1 AND 200),
  obligation_type text NOT NULL CHECK (obligation_type ~ '^[a-z][a-z0-9_]{1,63}$'),
  source_domain text NOT NULL CHECK (source_domain ~ '^[a-z][a-z0-9_]{1,63}$'),
  debtor_type text NOT NULL CHECK (debtor_type IN ('principal','platform','external')),
  debtor_principal_id uuid REFERENCES public.principal_lifecycle(principal_id) ON DELETE RESTRICT,
  debtor_external_ref text,
  creditor_type text NOT NULL CHECK (creditor_type IN ('principal','platform','external')),
  creditor_principal_id uuid REFERENCES public.principal_lifecycle(principal_id) ON DELETE RESTRICT,
  creditor_external_ref text,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  pricing_policy_id uuid NOT NULL REFERENCES public.financial_pricing_policies(id) ON DELETE RESTRICT,
  policy_snapshot jsonb NOT NULL CHECK (jsonb_typeof(policy_snapshot) = 'object'),
  calculation_snapshot jsonb NOT NULL CHECK (jsonb_typeof(calculation_snapshot) = 'object'),
  request_digest text NOT NULL CHECK (length(request_digest) = 64 AND request_digest ~ '^[0-9a-f]{64}'),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','partially_settled','settled','disputed','cancelled','written_off')),
  due_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by_service text NOT NULL CHECK (length(btrim(created_by_service)) BETWEEN 1 AND 100),
  correlation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  CHECK (
    (debtor_type = 'principal' AND debtor_principal_id IS NOT NULL AND debtor_external_ref IS NULL)
    OR (debtor_type = 'platform' AND debtor_principal_id IS NULL AND debtor_external_ref IS NULL)
    OR (debtor_type = 'external' AND debtor_principal_id IS NULL AND debtor_external_ref IS NOT NULL)
  ),
  CHECK (
    (creditor_type = 'principal' AND creditor_principal_id IS NOT NULL AND creditor_external_ref IS NULL)
    OR (creditor_type = 'platform' AND creditor_principal_id IS NULL AND creditor_external_ref IS NULL)
    OR (creditor_type = 'external' AND creditor_principal_id IS NULL AND creditor_external_ref IS NOT NULL)
  ),
  CHECK (debtor_type <> creditor_type OR
    debtor_principal_id IS DISTINCT FROM creditor_principal_id OR debtor_type <> 'principal')
);

CREATE INDEX financial_obligations_debtor_idx
  ON public.financial_obligations(debtor_principal_id, status, created_at DESC);
CREATE INDEX financial_obligations_creditor_idx
  ON public.financial_obligations(creditor_principal_id, status, created_at DESC);
CREATE INDEX financial_obligations_status_due_idx
  ON public.financial_obligations(status, due_at) WHERE status IN ('open','partially_settled');

CREATE TABLE public.financial_obligation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES public.financial_obligations(id) ON DELETE RESTRICT,
  source_event_id uuid NOT NULL REFERENCES public.financial_source_events(id) ON DELETE RESTRICT,
  item_key text NOT NULL CHECK (length(btrim(item_key)) BETWEEN 1 AND 120),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 500),
  quantity numeric(24,8) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL CHECK (length(btrim(unit)) BETWEEN 1 AND 40),
  unit_rate_minor bigint NOT NULL CHECK (unit_rate_minor >= 0),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  calculation_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(calculation_snapshot) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (obligation_id, item_key)
);

CREATE INDEX financial_obligation_items_source_idx
  ON public.financial_obligation_items(source_event_id);

CREATE TABLE public.financial_obligation_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES public.financial_obligations(id) ON DELETE RESTRICT,
  adjustment_key text NOT NULL CHECK (length(btrim(adjustment_key)) BETWEEN 1 AND 200),
  adjustment_type text NOT NULL CHECK (adjustment_type IN ('increase','decrease','compensating_obligation')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  reason_code text NOT NULL CHECK (length(btrim(reason_code)) BETWEEN 1 AND 100),
  source_event_id uuid REFERENCES public.financial_source_events(id) ON DELETE RESTRICT,
  approval_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (obligation_id, adjustment_key)
);

CREATE TABLE public.financial_obligation_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES public.financial_obligations(id) ON DELETE RESTRICT,
  settlement_key text NOT NULL CHECK (length(btrim(settlement_key)) BETWEEN 1 AND 200),
  settlement_method text NOT NULL CHECK (settlement_method IN ('wallet_debit','wallet_credit','provider_payment','external_manual')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','succeeded','failed','unknown')),
  wallet_transaction_id uuid REFERENCES public.wallet_transactions(id) ON DELETE RESTRICT,
  payment_id uuid REFERENCES public.payments(id) ON DELETE RESTRICT,
  external_reference text,
  error_code text,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  correlation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  UNIQUE (obligation_id, settlement_key),
  CHECK (
    (status = 'succeeded' AND completed_at IS NOT NULL
      AND num_nonnulls(wallet_transaction_id, payment_id, external_reference) = 1)
    OR
    (status <> 'succeeded' AND completed_at IS NULL
      AND wallet_transaction_id IS NULL AND payment_id IS NULL AND external_reference IS NULL)
  )
);

CREATE UNIQUE INDEX financial_obligation_settlements_wallet_tx_uq
  ON public.financial_obligation_settlements(wallet_transaction_id)
  WHERE wallet_transaction_id IS NOT NULL;
CREATE UNIQUE INDEX financial_obligation_settlements_payment_uq
  ON public.financial_obligation_settlements(payment_id)
  WHERE payment_id IS NOT NULL;

CREATE INDEX financial_obligation_settlements_obligation_idx
  ON public.financial_obligation_settlements(obligation_id, started_at DESC);

CREATE TABLE public.financial_obligation_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES public.financial_obligations(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN (
    'created','adjusted','settlement_started','settlement_succeeded',
    'settlement_failed','settlement_unknown','disputed','dispute_resolved',
    'cancelled','written_off'
  )),
  previous_status text,
  next_status text,
  actor_service text NOT NULL CHECK (length(btrim(actor_service)) BETWEEN 1 AND 100),
  event_payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(event_payload) = 'object'),
  correlation_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX financial_obligation_events_history_idx
  ON public.financial_obligation_events(obligation_id, occurred_at, id);

-- All ledger tables are private. No browser role receives table access.
ALTER TABLE public.financial_source_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_pricing_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligation_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligation_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligation_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.financial_source_events,
  public.financial_pricing_policies,
  public.financial_obligations,
  public.financial_obligation_items,
  public.financial_obligation_adjustments,
  public.financial_obligation_settlements,
  public.financial_obligation_events
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE
  public.financial_source_events,
  public.financial_pricing_policies,
  public.financial_obligations,
  public.financial_obligation_items,
  public.financial_obligation_adjustments,
  public.financial_obligation_settlements,
  public.financial_obligation_events
TO service_role;

CREATE OR REPLACE FUNCTION public.reject_financial_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Financial ledger evidence is append-only'
    USING ERRCODE = '55000';
END;
$$;

REVOKE ALL ON FUNCTION public.reject_financial_ledger_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER financial_source_events_immutable
BEFORE UPDATE OR DELETE ON public.financial_source_events
FOR EACH ROW EXECUTE FUNCTION public.reject_financial_ledger_mutation();

CREATE TRIGGER financial_obligation_items_immutable
BEFORE UPDATE OR DELETE ON public.financial_obligation_items
FOR EACH ROW EXECUTE FUNCTION public.reject_financial_ledger_mutation();

CREATE TRIGGER financial_obligation_adjustments_immutable
BEFORE UPDATE OR DELETE ON public.financial_obligation_adjustments
FOR EACH ROW EXECUTE FUNCTION public.reject_financial_ledger_mutation();

CREATE TRIGGER financial_obligation_events_immutable
BEFORE UPDATE OR DELETE ON public.financial_obligation_events
FOR EACH ROW EXECUTE FUNCTION public.reject_financial_ledger_mutation();

CREATE OR REPLACE FUNCTION public.guard_financial_pricing_policy_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'Approved or retired pricing policies cannot be deleted'
        USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status IN ('approved','retired') THEN
    RAISE EXCEPTION 'Approved or retired pricing policies are immutable'
      USING ERRCODE = '55000';
  END IF;
  IF NEW.policy_code IS DISTINCT FROM OLD.policy_code
     OR NEW.version IS DISTINCT FROM OLD.version THEN
    RAISE EXCEPTION 'Pricing policy identity is immutable'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_financial_pricing_policy_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER financial_pricing_policy_immutability
BEFORE UPDATE OR DELETE ON public.financial_pricing_policies
FOR EACH ROW EXECUTE FUNCTION public.guard_financial_pricing_policy_mutation();

CREATE OR REPLACE FUNCTION public.record_financial_source_event(
  p_source_domain text,
  p_source_event_type text,
  p_source_event_key text,
  p_principal_id uuid,
  p_project_id uuid,
  p_provider_name text,
  p_provider_event_id text,
  p_occurred_at timestamptz,
  p_verification_method text,
  p_payload_schema_version integer,
  p_normalized_evidence jsonb,
  p_correlation_id uuid DEFAULT NULL
)
RETURNS TABLE(source_event_id uuid, evidence_digest text, replayed boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_digest text;
  v_id uuid;
  v_existing_digest text;
BEGIN
  IF p_normalized_evidence IS NULL OR jsonb_typeof(p_normalized_evidence) <> 'object' THEN
    RAISE EXCEPTION 'Normalized evidence must be a JSON object' USING ERRCODE = '22023';
  END IF;

  v_digest := pg_catalog.encode(public.digest(pg_catalog.convert_to(jsonb_build_object(
    'source_domain', p_source_domain,
    'source_event_type', p_source_event_type,
    'source_event_key', p_source_event_key,
    'principal_id', p_principal_id,
    'project_id', p_project_id,
    'provider_name', p_provider_name,
    'provider_event_id', p_provider_event_id,
    'occurred_at', p_occurred_at,
    'verification_method', p_verification_method,
    'payload_schema_version', p_payload_schema_version,
    'normalized_evidence', p_normalized_evidence
  )::text, 'UTF8'), 'sha256'), 'hex');

  INSERT INTO public.financial_source_events (
    source_domain, source_event_type, source_event_key, principal_id, project_id,
    provider_name, provider_event_id, occurred_at, verified_at, verification_method,
    payload_schema_version, normalized_evidence, evidence_digest, correlation_id
  ) VALUES (
    p_source_domain, p_source_event_type, p_source_event_key, p_principal_id, p_project_id,
    p_provider_name, p_provider_event_id, p_occurred_at, now(), p_verification_method,
    p_payload_schema_version, p_normalized_evidence, v_digest, COALESCE(p_correlation_id, gen_random_uuid())
  )
  ON CONFLICT (source_domain, source_event_key) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NOT NULL THEN
    RETURN QUERY SELECT v_id, v_digest, false;
    RETURN;
  END IF;

  SELECT id, evidence_digest INTO v_id, v_existing_digest
    FROM public.financial_source_events
   WHERE source_domain = p_source_domain AND source_event_key = p_source_event_key
   FOR SHARE;

  IF v_id IS NULL OR v_existing_digest IS DISTINCT FROM v_digest THEN
    RAISE EXCEPTION 'Source event idempotency conflict'
      USING ERRCODE = '23505';
  END IF;

  RETURN QUERY SELECT v_id, v_digest, true;
END;
$$;

REVOKE ALL ON FUNCTION public.record_financial_source_event(
  text,text,text,uuid,uuid,text,text,timestamptz,text,integer,jsonb,uuid
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_financial_source_event(
  text,text,text,uuid,uuid,text,text,timestamptz,text,integer,jsonb,uuid
) TO service_role;

CREATE OR REPLACE FUNCTION public.create_financial_obligation(
  p_obligation_key text,
  p_obligation_type text,
  p_source_domain text,
  p_debtor_type text,
  p_debtor_principal_id uuid,
  p_debtor_external_ref text,
  p_creditor_type text,
  p_creditor_principal_id uuid,
  p_creditor_external_ref text,
  p_amount_minor bigint,
  p_currency text,
  p_pricing_policy_id uuid,
  p_calculation_snapshot jsonb,
  p_items jsonb,
  p_created_by_service text,
  p_due_at timestamptz DEFAULT NULL,
  p_correlation_id uuid DEFAULT NULL
)
RETURNS TABLE(obligation_id uuid, obligation_status text, replayed boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_policy public.financial_pricing_policies%ROWTYPE;
  v_obligation public.financial_obligations%ROWTYPE;
  v_item jsonb;
  v_total bigint := 0;
  v_event_principal uuid;
  v_event_domain text;
  v_event_occurred_at timestamptz;
  v_existing_count integer;
  v_snapshot jsonb;
  v_request_digest text;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0
     OR p_calculation_snapshot IS NULL OR jsonb_typeof(p_calculation_snapshot) <> 'object' THEN
    RAISE EXCEPTION 'Calculation snapshot and non-empty item array are required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_policy FROM public.financial_pricing_policies
   WHERE id = p_pricing_policy_id AND status = 'approved'
     AND source_domain = p_source_domain AND currency = p_currency
   FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'An approved matching pricing policy is required' USING ERRCODE = '55000';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_item) <> 'object'
       OR NULLIF(v_item ->> 'source_event_id','') IS NULL
       OR NULLIF(v_item ->> 'item_key','') IS NULL
       OR NULLIF(v_item ->> 'description','') IS NULL
       OR NULLIF(v_item ->> 'quantity','') IS NULL
       OR NULLIF(v_item ->> 'unit','') IS NULL
       OR NULLIF(v_item ->> 'unit_rate_minor','') IS NULL
       OR NULLIF(v_item ->> 'amount_minor','') IS NULL THEN
      RAISE EXCEPTION 'Each obligation item requires complete normalized fields' USING ERRCODE = '22023';
    END IF;
    SELECT e.principal_id, e.source_domain, e.occurred_at
      INTO v_event_principal, v_event_domain, v_event_occurred_at
      FROM public.financial_source_events e
     WHERE e.id = (v_item ->> 'source_event_id')::uuid
     FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Obligation item references an unknown source event' USING ERRCODE = '23503';
    END IF;
    IF v_event_domain <> p_source_domain THEN
      RAISE EXCEPTION 'Source event domain does not match the obligation domain' USING ERRCODE = '23514';
    END IF;
    IF v_event_principal IS NOT NULL
       AND v_event_principal IS DISTINCT FROM p_debtor_principal_id
       AND v_event_principal IS DISTINCT FROM p_creditor_principal_id THEN
      RAISE EXCEPTION 'Source event Principal is unrelated to the obligation parties' USING ERRCODE = '23514';
    END IF;
    IF v_event_occurred_at IS NOT NULL
       AND (v_event_occurred_at < v_policy.effective_from
         OR (v_policy.effective_until IS NOT NULL AND v_event_occurred_at >= v_policy.effective_until)) THEN
      RAISE EXCEPTION 'Source event falls outside the approved policy effective period' USING ERRCODE = '23514';
    END IF;
    v_total := v_total + (v_item ->> 'amount_minor')::bigint;
  END LOOP;

  IF v_total <> p_amount_minor THEN
    RAISE EXCEPTION 'Obligation amount does not equal the sum of its items' USING ERRCODE = '23514';
  END IF;

  IF p_obligation_type <> v_policy.obligation_type THEN
    RAISE EXCEPTION 'Obligation type does not match the approved pricing policy' USING ERRCODE = '23514';
  END IF;

  v_request_digest := pg_catalog.encode(public.digest(pg_catalog.convert_to(jsonb_build_object(
    'obligation_type', p_obligation_type,
    'source_domain', p_source_domain,
    'debtor_type', p_debtor_type,
    'debtor_principal_id', p_debtor_principal_id,
    'debtor_external_ref', p_debtor_external_ref,
    'creditor_type', p_creditor_type,
    'creditor_principal_id', p_creditor_principal_id,
    'creditor_external_ref', p_creditor_external_ref,
    'amount_minor', p_amount_minor,
    'currency', p_currency,
    'pricing_policy_id', p_pricing_policy_id,
    'calculation_snapshot', p_calculation_snapshot,
    'items', p_items,
    'due_at', p_due_at
  )::text, 'UTF8'), 'sha256'), 'hex');

  v_snapshot := jsonb_build_object(
    'policy_code', v_policy.policy_code,
    'policy_version', v_policy.version,
    'policy_digest', v_policy.policy_digest,
    'calculation_engine_version', v_policy.calculation_engine_version,
    'parameters', v_policy.parameters
  );

  INSERT INTO public.financial_obligations (
    obligation_key, obligation_type, source_domain, debtor_type, debtor_principal_id,
    debtor_external_ref, creditor_type, creditor_principal_id, creditor_external_ref,
    amount_minor, currency, pricing_policy_id, policy_snapshot, calculation_snapshot, request_digest,
    created_by_service, due_at, correlation_id
  ) VALUES (
    p_obligation_key, p_obligation_type, p_source_domain, p_debtor_type, p_debtor_principal_id,
    p_debtor_external_ref, p_creditor_type, p_creditor_principal_id, p_creditor_external_ref,
    p_amount_minor, p_currency, p_pricing_policy_id, v_snapshot, p_calculation_snapshot, v_request_digest,
    p_created_by_service, p_due_at, COALESCE(p_correlation_id, gen_random_uuid())
  )
  ON CONFLICT (obligation_key) DO NOTHING
  RETURNING * INTO v_obligation;

  IF v_obligation.id IS NULL THEN
    SELECT * INTO v_obligation FROM public.financial_obligations
     WHERE obligation_key = p_obligation_key FOR SHARE;
    IF v_obligation.id IS NULL
       OR v_obligation.amount_minor <> p_amount_minor
       OR v_obligation.currency <> p_currency
       OR v_obligation.pricing_policy_id <> p_pricing_policy_id
       OR v_obligation.request_digest <> v_request_digest THEN
      RAISE EXCEPTION 'Obligation idempotency conflict' USING ERRCODE = '23505';
    END IF;
    RETURN QUERY SELECT v_obligation.id, v_obligation.status, true;
    RETURN;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    INSERT INTO public.financial_obligation_items (
      obligation_id, source_event_id, item_key, description, quantity, unit,
      unit_rate_minor, amount_minor, currency, calculation_snapshot
    ) VALUES (
      v_obligation.id, (v_item ->> 'source_event_id')::uuid, v_item ->> 'item_key',
      v_item ->> 'description', (v_item ->> 'quantity')::numeric, v_item ->> 'unit',
      (v_item ->> 'unit_rate_minor')::bigint, (v_item ->> 'amount_minor')::bigint,
      p_currency, COALESCE(v_item -> 'calculation_snapshot', '{}'::jsonb)
    );
  END LOOP;

  INSERT INTO public.financial_obligation_events (
    obligation_id, event_type, previous_status, next_status, actor_service, event_payload, correlation_id
  ) VALUES (
    v_obligation.id, 'created', NULL, 'open', p_created_by_service,
    jsonb_build_object('item_count', jsonb_array_length(p_items), 'amount_minor', p_amount_minor, 'currency', p_currency),
    v_obligation.correlation_id
  );

  RETURN QUERY SELECT v_obligation.id, v_obligation.status, false;
END;
$$;

REVOKE ALL ON FUNCTION public.create_financial_obligation(
  text,text,text,text,uuid,text,text,uuid,text,bigint,text,uuid,jsonb,jsonb,text,timestamptz,uuid
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_financial_obligation(
  text,text,text,text,uuid,text,text,uuid,text,bigint,text,uuid,jsonb,jsonb,text,timestamptz,uuid
) TO service_role;

CREATE OR REPLACE FUNCTION public.begin_financial_obligation_settlement(
  p_obligation_id uuid,
  p_settlement_key text,
  p_settlement_method text,
  p_amount_minor bigint
)
RETURNS TABLE(settlement_id uuid, settlement_status text, replayed boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_obligation public.financial_obligations%ROWTYPE;
  v_existing public.financial_obligation_settlements%ROWTYPE;
  v_settled bigint;
  v_principal_state text;
  v_id uuid;
BEGIN
  SELECT * INTO v_obligation FROM public.financial_obligations
   WHERE id = p_obligation_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Financial obligation was not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_existing FROM public.financial_obligation_settlements
   WHERE obligation_id = p_obligation_id AND settlement_key = p_settlement_key;
  IF FOUND THEN
    IF v_existing.amount_minor <> p_amount_minor OR v_existing.settlement_method <> p_settlement_method THEN
      RAISE EXCEPTION 'Settlement idempotency conflict' USING ERRCODE = '23505';
    END IF;
    RETURN QUERY SELECT v_existing.id, v_existing.status, true;
    RETURN;
  END IF;

  IF v_obligation.status NOT IN ('open','partially_settled') THEN
    RAISE EXCEPTION 'Obligation is not available for settlement' USING ERRCODE = '55000';
  END IF;
  IF v_obligation.currency <> 'RUB' OR p_amount_minor <= 0 OR p_amount_minor > 2147483647 THEN
    RAISE EXCEPTION 'Settlement amount or currency is not supported by the current wallet contract' USING ERRCODE = '22023';
  END IF;
  IF p_settlement_method NOT IN ('wallet_debit','wallet_credit') THEN
    RAISE EXCEPTION 'Only internal wallet settlement intents are supported in this foundation' USING ERRCODE = '22023';
  END IF;
  IF NOT (
    (p_settlement_method = 'wallet_debit' AND v_obligation.debtor_type = 'principal'
      AND v_obligation.creditor_type = 'platform')
    OR
    (p_settlement_method = 'wallet_credit' AND v_obligation.debtor_type = 'platform'
      AND v_obligation.creditor_type = 'principal')
  ) THEN
    RAISE EXCEPTION 'Settlement method does not match obligation parties' USING ERRCODE = '23514';
  END IF;

  SELECT COALESCE(sum(s.amount_minor),0) INTO v_settled
    FROM public.financial_obligation_settlements s
   WHERE s.obligation_id = p_obligation_id AND s.status IN ('pending','unknown','succeeded');
  IF v_settled + p_amount_minor > v_obligation.amount_minor THEN
    RAISE EXCEPTION 'Settlement exceeds the outstanding obligation amount' USING ERRCODE = '23514';
  END IF;

  IF p_settlement_method = 'wallet_debit' THEN
    SELECT lifecycle.state INTO v_principal_state
      FROM public.principal_lifecycle lifecycle
     WHERE lifecycle.principal_id = v_obligation.debtor_principal_id
     FOR SHARE;
    IF v_principal_state IS DISTINCT FROM 'active' THEN
      RAISE EXCEPTION 'Principal lifecycle blocks a new wallet debit' USING ERRCODE = '55000';
    END IF;
  END IF;

  INSERT INTO public.financial_obligation_settlements (
    obligation_id, settlement_key, settlement_method, amount_minor, currency
  ) VALUES (
    p_obligation_id, p_settlement_key, p_settlement_method, p_amount_minor, v_obligation.currency
  ) RETURNING id INTO v_id;

  INSERT INTO public.financial_obligation_events (
    obligation_id, event_type, previous_status, next_status, actor_service, event_payload, correlation_id
  ) VALUES (
    p_obligation_id, 'settlement_started', v_obligation.status, v_obligation.status,
    'financial_ledger', jsonb_build_object('settlement_id', v_id, 'amount_minor', p_amount_minor, 'currency', v_obligation.currency),
    v_obligation.correlation_id
  );

  RETURN QUERY SELECT v_id, 'pending'::text, false;
END;
$$;

REVOKE ALL ON FUNCTION public.begin_financial_obligation_settlement(uuid,text,text,bigint)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_financial_obligation_settlement(uuid,text,text,bigint)
  TO service_role;

COMMENT ON TABLE public.financial_obligations IS
  'Shared StartTechPro obligation register. Not a wallet or monetary transaction ledger; Finance remains the source of truth for money movement.';
COMMENT ON TABLE public.financial_source_events IS
  'Immutable normalized source evidence for financial obligations; excludes raw prompts, secrets, IP and user-agent data.';
COMMENT ON TABLE public.financial_obligation_settlements IS
  'Settlement attempts and references to canonical Finance records. This table never moves money.';
),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','partially_settled','settled','disputed','cancelled','written_off')),
  due_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by_service text NOT NULL CHECK (length(btrim(created_by_service)) BETWEEN 1 AND 100),
  correlation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  CHECK (
    (debtor_type = 'principal' AND debtor_principal_id IS NOT NULL AND debtor_external_ref IS NULL)
    OR (debtor_type = 'platform' AND debtor_principal_id IS NULL AND debtor_external_ref IS NULL)
    OR (debtor_type = 'external' AND debtor_principal_id IS NULL AND debtor_external_ref IS NOT NULL)
  ),
  CHECK (
    (creditor_type = 'principal' AND creditor_principal_id IS NOT NULL AND creditor_external_ref IS NULL)
    OR (creditor_type = 'platform' AND creditor_principal_id IS NULL AND creditor_external_ref IS NULL)
    OR (creditor_type = 'external' AND creditor_principal_id IS NULL AND creditor_external_ref IS NOT NULL)
  ),
  CHECK (debtor_type <> creditor_type OR
    debtor_principal_id IS DISTINCT FROM creditor_principal_id OR debtor_type <> 'principal')
);

CREATE INDEX financial_obligations_debtor_idx
  ON public.financial_obligations(debtor_principal_id, status, created_at DESC);
CREATE INDEX financial_obligations_creditor_idx
  ON public.financial_obligations(creditor_principal_id, status, created_at DESC);
CREATE INDEX financial_obligations_status_due_idx
  ON public.financial_obligations(status, due_at) WHERE status IN ('open','partially_settled');

CREATE TABLE public.financial_obligation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES public.financial_obligations(id) ON DELETE RESTRICT,
  source_event_id uuid NOT NULL REFERENCES public.financial_source_events(id) ON DELETE RESTRICT,
  item_key text NOT NULL CHECK (length(btrim(item_key)) BETWEEN 1 AND 120),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 500),
  quantity numeric(24,8) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL CHECK (length(btrim(unit)) BETWEEN 1 AND 40),
  unit_rate_minor bigint NOT NULL CHECK (unit_rate_minor >= 0),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  calculation_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(calculation_snapshot) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (obligation_id, item_key)
);

CREATE INDEX financial_obligation_items_source_idx
  ON public.financial_obligation_items(source_event_id);

CREATE TABLE public.financial_obligation_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES public.financial_obligations(id) ON DELETE RESTRICT,
  adjustment_key text NOT NULL,
  adjustment_type text NOT NULL CHECK (adjustment_type IN ('increase','decrease','compensating_obligation')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  reason_code text NOT NULL CHECK (length(btrim(reason_code)) BETWEEN 1 AND 100),
  source_event_id uuid REFERENCES public.financial_source_events(id) ON DELETE RESTRICT,
  approval_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (obligation_id, adjustment_key)
);

CREATE TABLE public.financial_obligation_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES public.financial_obligations(id) ON DELETE RESTRICT,
  settlement_key text NOT NULL,
  settlement_method text NOT NULL CHECK (settlement_method IN ('wallet_debit','wallet_credit','provider_payment','external_manual')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','succeeded','failed','unknown')),
  wallet_transaction_id uuid REFERENCES public.wallet_transactions(id) ON DELETE RESTRICT,
  payment_id uuid REFERENCES public.payments(id) ON DELETE RESTRICT,
  external_reference text,
  error_code text,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  correlation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  UNIQUE (obligation_id, settlement_key),
  CHECK (
    (status = 'succeeded' AND completed_at IS NOT NULL
      AND num_nonnulls(wallet_transaction_id, payment_id, external_reference) = 1)
    OR
    (status <> 'succeeded' AND completed_at IS NULL
      AND wallet_transaction_id IS NULL AND payment_id IS NULL AND external_reference IS NULL)
  )
);

CREATE UNIQUE INDEX financial_obligation_settlements_wallet_tx_uq
  ON public.financial_obligation_settlements(wallet_transaction_id)
  WHERE wallet_transaction_id IS NOT NULL;
CREATE UNIQUE INDEX financial_obligation_settlements_payment_uq
  ON public.financial_obligation_settlements(payment_id)
  WHERE payment_id IS NOT NULL;

CREATE INDEX financial_obligation_settlements_obligation_idx
  ON public.financial_obligation_settlements(obligation_id, started_at DESC);

CREATE TABLE public.financial_obligation_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES public.financial_obligations(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN (
    'created','adjusted','settlement_started','settlement_succeeded',
    'settlement_failed','settlement_unknown','disputed','dispute_resolved',
    'cancelled','written_off'
  )),
  previous_status text,
  next_status text,
  actor_service text NOT NULL CHECK (length(btrim(actor_service)) BETWEEN 1 AND 100),
  event_payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(event_payload) = 'object'),
  correlation_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX financial_obligation_events_history_idx
  ON public.financial_obligation_events(obligation_id, occurred_at, id);

-- All ledger tables are private. No browser role receives table access.
ALTER TABLE public.financial_source_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_pricing_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligation_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligation_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligation_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.financial_source_events,
  public.financial_pricing_policies,
  public.financial_obligations,
  public.financial_obligation_items,
  public.financial_obligation_adjustments,
  public.financial_obligation_settlements,
  public.financial_obligation_events
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE
  public.financial_source_events,
  public.financial_pricing_policies,
  public.financial_obligations,
  public.financial_obligation_items,
  public.financial_obligation_adjustments,
  public.financial_obligation_settlements,
  public.financial_obligation_events
TO service_role;

CREATE OR REPLACE FUNCTION public.reject_financial_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Financial ledger evidence is append-only'
    USING ERRCODE = '55000';
END;
$$;

REVOKE ALL ON FUNCTION public.reject_financial_ledger_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER financial_source_events_immutable
BEFORE UPDATE OR DELETE ON public.financial_source_events
FOR EACH ROW EXECUTE FUNCTION public.reject_financial_ledger_mutation();

CREATE TRIGGER financial_obligation_items_immutable
BEFORE UPDATE OR DELETE ON public.financial_obligation_items
FOR EACH ROW EXECUTE FUNCTION public.reject_financial_ledger_mutation();

CREATE TRIGGER financial_obligation_adjustments_immutable
BEFORE UPDATE OR DELETE ON public.financial_obligation_adjustments
FOR EACH ROW EXECUTE FUNCTION public.reject_financial_ledger_mutation();

CREATE TRIGGER financial_obligation_events_immutable
BEFORE UPDATE OR DELETE ON public.financial_obligation_events
FOR EACH ROW EXECUTE FUNCTION public.reject_financial_ledger_mutation();

CREATE OR REPLACE FUNCTION public.guard_financial_pricing_policy_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'Approved or retired pricing policies cannot be deleted'
        USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status IN ('approved','retired') THEN
    RAISE EXCEPTION 'Approved or retired pricing policies are immutable'
      USING ERRCODE = '55000';
  END IF;
  IF NEW.policy_code IS DISTINCT FROM OLD.policy_code
     OR NEW.version IS DISTINCT FROM OLD.version THEN
    RAISE EXCEPTION 'Pricing policy identity is immutable'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_financial_pricing_policy_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER financial_pricing_policy_immutability
BEFORE UPDATE OR DELETE ON public.financial_pricing_policies
FOR EACH ROW EXECUTE FUNCTION public.guard_financial_pricing_policy_mutation();

CREATE OR REPLACE FUNCTION public.record_financial_source_event(
  p_source_domain text,
  p_source_event_type text,
  p_source_event_key text,
  p_principal_id uuid,
  p_project_id uuid,
  p_provider_name text,
  p_provider_event_id text,
  p_occurred_at timestamptz,
  p_verification_method text,
  p_payload_schema_version integer,
  p_normalized_evidence jsonb,
  p_correlation_id uuid DEFAULT NULL
)
RETURNS TABLE(source_event_id uuid, evidence_digest text, replayed boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_digest text;
  v_id uuid;
  v_existing_digest text;
BEGIN
  IF p_normalized_evidence IS NULL OR jsonb_typeof(p_normalized_evidence) <> 'object' THEN
    RAISE EXCEPTION 'Normalized evidence must be a JSON object' USING ERRCODE = '22023';
  END IF;

  v_digest := pg_catalog.encode(public.digest(pg_catalog.convert_to(p_normalized_evidence::text, 'UTF8'), 'sha256'), 'hex');

  INSERT INTO public.financial_source_events (
    source_domain, source_event_type, source_event_key, principal_id, project_id,
    provider_name, provider_event_id, occurred_at, verification_method,
    payload_schema_version, normalized_evidence, evidence_digest, correlation_id
  ) VALUES (
    p_source_domain, p_source_event_type, p_source_event_key, p_principal_id, p_project_id,
    p_provider_name, p_provider_event_id, p_occurred_at, p_verification_method,
    p_payload_schema_version, p_normalized_evidence, v_digest, COALESCE(p_correlation_id, gen_random_uuid())
  )
  ON CONFLICT (source_domain, source_event_key) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NOT NULL THEN
    RETURN QUERY SELECT v_id, v_digest, false;
    RETURN;
  END IF;

  SELECT id, evidence_digest INTO v_id, v_existing_digest
    FROM public.financial_source_events
   WHERE source_domain = p_source_domain AND source_event_key = p_source_event_key
   FOR SHARE;

  IF v_id IS NULL OR v_existing_digest IS DISTINCT FROM v_digest THEN
    RAISE EXCEPTION 'Source event idempotency conflict'
      USING ERRCODE = '23505';
  END IF;

  RETURN QUERY SELECT v_id, v_digest, true;
END;
$$;

REVOKE ALL ON FUNCTION public.record_financial_source_event(
  text,text,text,uuid,uuid,text,text,timestamptz,text,integer,jsonb,uuid
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_financial_source_event(
  text,text,text,uuid,uuid,text,text,timestamptz,text,integer,jsonb,uuid
) TO service_role;

CREATE OR REPLACE FUNCTION public.create_financial_obligation(
  p_obligation_key text,
  p_obligation_type text,
  p_source_domain text,
  p_debtor_type text,
  p_debtor_principal_id uuid,
  p_debtor_external_ref text,
  p_creditor_type text,
  p_creditor_principal_id uuid,
  p_creditor_external_ref text,
  p_amount_minor bigint,
  p_currency text,
  p_pricing_policy_id uuid,
  p_calculation_snapshot jsonb,
  p_items jsonb,
  p_created_by_service text,
  p_due_at timestamptz DEFAULT NULL,
  p_correlation_id uuid DEFAULT NULL
)
RETURNS TABLE(obligation_id uuid, obligation_status text, replayed boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_policy public.financial_pricing_policies%ROWTYPE;
  v_obligation public.financial_obligations%ROWTYPE;
  v_item jsonb;
  v_total bigint := 0;
  v_existing_count integer;
  v_snapshot jsonb;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0
     OR p_calculation_snapshot IS NULL OR jsonb_typeof(p_calculation_snapshot) <> 'object' THEN
    RAISE EXCEPTION 'Calculation snapshot and non-empty item array are required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_policy FROM public.financial_pricing_policies
   WHERE id = p_pricing_policy_id AND status = 'approved'
     AND source_domain = p_source_domain AND currency = p_currency
   FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'An approved matching pricing policy is required' USING ERRCODE = '55000';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_item) <> 'object'
       OR NULLIF(v_item ->> 'source_event_id','') IS NULL
       OR NULLIF(v_item ->> 'item_key','') IS NULL
       OR NULLIF(v_item ->> 'description','') IS NULL
       OR NULLIF(v_item ->> 'quantity','') IS NULL
       OR NULLIF(v_item ->> 'unit','') IS NULL
       OR NULLIF(v_item ->> 'unit_rate_minor','') IS NULL
       OR NULLIF(v_item ->> 'amount_minor','') IS NULL THEN
      RAISE EXCEPTION 'Each obligation item requires complete normalized fields' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.financial_source_events e WHERE e.id = (v_item ->> 'source_event_id')::uuid) THEN
      RAISE EXCEPTION 'Obligation item references an unknown source event' USING ERRCODE = '23503';
    END IF;
    v_total := v_total + (v_item ->> 'amount_minor')::bigint;
  END LOOP;

  IF v_total <> p_amount_minor THEN
    RAISE EXCEPTION 'Obligation amount does not equal the sum of its items' USING ERRCODE = '23514';
  END IF;

  v_snapshot := jsonb_build_object(
    'policy_code', v_policy.policy_code,
    'policy_version', v_policy.version,
    'policy_digest', v_policy.policy_digest,
    'calculation_engine_version', v_policy.calculation_engine_version,
    'parameters', v_policy.parameters
  );

  INSERT INTO public.financial_obligations (
    obligation_key, obligation_type, source_domain, debtor_type, debtor_principal_id,
    debtor_external_ref, creditor_type, creditor_principal_id, creditor_external_ref,
    amount_minor, currency, pricing_policy_id, policy_snapshot, calculation_snapshot,
    created_by_service, due_at, correlation_id
  ) VALUES (
    p_obligation_key, p_obligation_type, p_source_domain, p_debtor_type, p_debtor_principal_id,
    p_debtor_external_ref, p_creditor_type, p_creditor_principal_id, p_creditor_external_ref,
    p_amount_minor, p_currency, p_pricing_policy_id, v_snapshot, p_calculation_snapshot,
    p_created_by_service, p_due_at, COALESCE(p_correlation_id, gen_random_uuid())
  )
  ON CONFLICT (obligation_key) DO NOTHING
  RETURNING * INTO v_obligation;

  IF v_obligation.id IS NULL THEN
    SELECT * INTO v_obligation FROM public.financial_obligations
     WHERE obligation_key = p_obligation_key FOR SHARE;
    IF v_obligation.id IS NULL
       OR v_obligation.amount_minor <> p_amount_minor
       OR v_obligation.currency <> p_currency
       OR v_obligation.pricing_policy_id <> p_pricing_policy_id
       OR v_obligation.calculation_snapshot <> p_calculation_snapshot THEN
      RAISE EXCEPTION 'Obligation idempotency conflict' USING ERRCODE = '23505';
    END IF;
    RETURN QUERY SELECT v_obligation.id, v_obligation.status, true;
    RETURN;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    INSERT INTO public.financial_obligation_items (
      obligation_id, source_event_id, item_key, description, quantity, unit,
      unit_rate_minor, amount_minor, currency, calculation_snapshot
    ) VALUES (
      v_obligation.id, (v_item ->> 'source_event_id')::uuid, v_item ->> 'item_key',
      v_item ->> 'description', (v_item ->> 'quantity')::numeric, v_item ->> 'unit',
      (v_item ->> 'unit_rate_minor')::bigint, (v_item ->> 'amount_minor')::bigint,
      p_currency, COALESCE(v_item -> 'calculation_snapshot', '{}'::jsonb)
    );
  END LOOP;

  INSERT INTO public.financial_obligation_events (
    obligation_id, event_type, previous_status, next_status, actor_service, event_payload, correlation_id
  ) VALUES (
    v_obligation.id, 'created', NULL, 'open', p_created_by_service,
    jsonb_build_object('item_count', jsonb_array_length(p_items), 'amount_minor', p_amount_minor, 'currency', p_currency),
    v_obligation.correlation_id
  );

  RETURN QUERY SELECT v_obligation.id, v_obligation.status, false;
END;
$$;

REVOKE ALL ON FUNCTION public.create_financial_obligation(
  text,text,text,text,uuid,text,text,uuid,text,bigint,text,uuid,jsonb,jsonb,text,timestamptz,uuid
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_financial_obligation(
  text,text,text,text,uuid,text,text,uuid,text,bigint,text,uuid,jsonb,jsonb,text,timestamptz,uuid
) TO service_role;

CREATE OR REPLACE FUNCTION public.begin_financial_obligation_settlement(
  p_obligation_id uuid,
  p_settlement_key text,
  p_settlement_method text,
  p_amount_minor bigint
)
RETURNS TABLE(settlement_id uuid, settlement_status text, replayed boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_obligation public.financial_obligations%ROWTYPE;
  v_existing public.financial_obligation_settlements%ROWTYPE;
  v_settled bigint;
  v_principal_state text;
  v_id uuid;
BEGIN
  SELECT * INTO v_obligation FROM public.financial_obligations
   WHERE id = p_obligation_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Financial obligation was not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_existing FROM public.financial_obligation_settlements
   WHERE obligation_id = p_obligation_id AND settlement_key = p_settlement_key;
  IF FOUND THEN
    IF v_existing.amount_minor <> p_amount_minor OR v_existing.settlement_method <> p_settlement_method THEN
      RAISE EXCEPTION 'Settlement idempotency conflict' USING ERRCODE = '23505';
    END IF;
    RETURN QUERY SELECT v_existing.id, v_existing.status, true;
    RETURN;
  END IF;

  IF v_obligation.status NOT IN ('open','partially_settled') THEN
    RAISE EXCEPTION 'Obligation is not available for settlement' USING ERRCODE = '55000';
  END IF;
  IF v_obligation.currency <> 'RUB' OR p_amount_minor <= 0 OR p_amount_minor > 2147483647 THEN
    RAISE EXCEPTION 'Settlement amount or currency is not supported by the current wallet contract' USING ERRCODE = '22023';
  END IF;
  IF p_settlement_method NOT IN ('wallet_debit','wallet_credit') THEN
    RAISE EXCEPTION 'Only internal wallet settlement intents are supported in this foundation' USING ERRCODE = '22023';
  END IF;
  IF NOT (
    (p_settlement_method = 'wallet_debit' AND v_obligation.debtor_type = 'principal'
      AND v_obligation.creditor_type = 'platform')
    OR
    (p_settlement_method = 'wallet_credit' AND v_obligation.debtor_type = 'platform'
      AND v_obligation.creditor_type = 'principal')
  ) THEN
    RAISE EXCEPTION 'Settlement method does not match obligation parties' USING ERRCODE = '23514';
  END IF;

  SELECT COALESCE(sum(s.amount_minor),0) INTO v_settled
    FROM public.financial_obligation_settlements s
   WHERE s.obligation_id = p_obligation_id AND s.status = 'succeeded';
  IF v_settled + p_amount_minor > v_obligation.amount_minor THEN
    RAISE EXCEPTION 'Settlement exceeds the outstanding obligation amount' USING ERRCODE = '23514';
  END IF;

  IF p_settlement_method = 'wallet_debit' THEN
    SELECT lifecycle.state INTO v_principal_state
      FROM public.principal_lifecycle lifecycle
     WHERE lifecycle.principal_id = v_obligation.debtor_principal_id
     FOR SHARE;
    IF v_principal_state IS DISTINCT FROM 'active' THEN
      RAISE EXCEPTION 'Principal lifecycle blocks a new wallet debit' USING ERRCODE = '55000';
    END IF;
  END IF;

  INSERT INTO public.financial_obligation_settlements (
    obligation_id, settlement_key, settlement_method, amount_minor, currency
  ) VALUES (
    p_obligation_id, p_settlement_key, p_settlement_method, p_amount_minor, v_obligation.currency
  ) RETURNING id INTO v_id;

  INSERT INTO public.financial_obligation_events (
    obligation_id, event_type, previous_status, next_status, actor_service, event_payload, correlation_id
  ) VALUES (
    p_obligation_id, 'settlement_started', v_obligation.status, v_obligation.status,
    'financial_ledger', jsonb_build_object('settlement_id', v_id, 'amount_minor', p_amount_minor, 'currency', v_obligation.currency),
    v_obligation.correlation_id
  );

  RETURN QUERY SELECT v_id, 'pending'::text, false;
END;
$$;

REVOKE ALL ON FUNCTION public.begin_financial_obligation_settlement(uuid,text,text,bigint)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_financial_obligation_settlement(uuid,text,text,bigint)
  TO service_role;

COMMENT ON TABLE public.financial_obligations IS
  'Shared StartTechPro obligation register. Not a wallet or monetary transaction ledger; Finance remains the source of truth for money movement.';
COMMENT ON TABLE public.financial_source_events IS
  'Immutable normalized source evidence for financial obligations; excludes raw prompts, secrets, IP and user-agent data.';
COMMENT ON TABLE public.financial_obligation_settlements IS
  'Settlement attempts and references to canonical Finance records. This table never moves money.';
),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','partially_settled','settled','disputed','cancelled','written_off')),
  due_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by_service text NOT NULL CHECK (length(btrim(created_by_service)) BETWEEN 1 AND 100),
  correlation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  CHECK (
    (debtor_type = 'principal' AND debtor_principal_id IS NOT NULL AND debtor_external_ref IS NULL)
    OR (debtor_type = 'platform' AND debtor_principal_id IS NULL AND debtor_external_ref IS NULL)
    OR (debtor_type = 'external' AND debtor_principal_id IS NULL AND debtor_external_ref IS NOT NULL)
  ),
  CHECK (
    (creditor_type = 'principal' AND creditor_principal_id IS NOT NULL AND creditor_external_ref IS NULL)
    OR (creditor_type = 'platform' AND creditor_principal_id IS NULL AND creditor_external_ref IS NULL)
    OR (creditor_type = 'external' AND creditor_principal_id IS NULL AND creditor_external_ref IS NOT NULL)
  ),
  CHECK (debtor_type <> creditor_type OR
    debtor_principal_id IS DISTINCT FROM creditor_principal_id OR debtor_type <> 'principal')
);

CREATE INDEX financial_obligations_debtor_idx
  ON public.financial_obligations(debtor_principal_id, status, created_at DESC);
CREATE INDEX financial_obligations_creditor_idx
  ON public.financial_obligations(creditor_principal_id, status, created_at DESC);
CREATE INDEX financial_obligations_status_due_idx
  ON public.financial_obligations(status, due_at) WHERE status IN ('open','partially_settled');

CREATE TABLE public.financial_obligation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES public.financial_obligations(id) ON DELETE RESTRICT,
  source_event_id uuid NOT NULL REFERENCES public.financial_source_events(id) ON DELETE RESTRICT,
  item_key text NOT NULL CHECK (length(btrim(item_key)) BETWEEN 1 AND 120),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 500),
  quantity numeric(24,8) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL CHECK (length(btrim(unit)) BETWEEN 1 AND 40),
  unit_rate_minor bigint NOT NULL CHECK (unit_rate_minor >= 0),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  calculation_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(calculation_snapshot) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (obligation_id, item_key)
);

CREATE INDEX financial_obligation_items_source_idx
  ON public.financial_obligation_items(source_event_id);

CREATE TABLE public.financial_obligation_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES public.financial_obligations(id) ON DELETE RESTRICT,
  adjustment_key text NOT NULL CHECK (length(btrim(adjustment_key)) BETWEEN 1 AND 200),
  adjustment_type text NOT NULL CHECK (adjustment_type IN ('increase','decrease','compensating_obligation')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  reason_code text NOT NULL CHECK (length(btrim(reason_code)) BETWEEN 1 AND 100),
  source_event_id uuid REFERENCES public.financial_source_events(id) ON DELETE RESTRICT,
  approval_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (obligation_id, adjustment_key)
);

CREATE TABLE public.financial_obligation_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES public.financial_obligations(id) ON DELETE RESTRICT,
  settlement_key text NOT NULL CHECK (length(btrim(settlement_key)) BETWEEN 1 AND 200),
  settlement_method text NOT NULL CHECK (settlement_method IN ('wallet_debit','wallet_credit','provider_payment','external_manual')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','succeeded','failed','unknown')),
  wallet_transaction_id uuid REFERENCES public.wallet_transactions(id) ON DELETE RESTRICT,
  payment_id uuid REFERENCES public.payments(id) ON DELETE RESTRICT,
  external_reference text,
  error_code text,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  correlation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  UNIQUE (obligation_id, settlement_key),
  CHECK (
    (status = 'succeeded' AND completed_at IS NOT NULL
      AND num_nonnulls(wallet_transaction_id, payment_id, external_reference) = 1)
    OR
    (status <> 'succeeded' AND completed_at IS NULL
      AND wallet_transaction_id IS NULL AND payment_id IS NULL AND external_reference IS NULL)
  )
);

CREATE UNIQUE INDEX financial_obligation_settlements_wallet_tx_uq
  ON public.financial_obligation_settlements(wallet_transaction_id)
  WHERE wallet_transaction_id IS NOT NULL;
CREATE UNIQUE INDEX financial_obligation_settlements_payment_uq
  ON public.financial_obligation_settlements(payment_id)
  WHERE payment_id IS NOT NULL;

CREATE INDEX financial_obligation_settlements_obligation_idx
  ON public.financial_obligation_settlements(obligation_id, started_at DESC);

CREATE TABLE public.financial_obligation_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES public.financial_obligations(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN (
    'created','adjusted','settlement_started','settlement_succeeded',
    'settlement_failed','settlement_unknown','disputed','dispute_resolved',
    'cancelled','written_off'
  )),
  previous_status text,
  next_status text,
  actor_service text NOT NULL CHECK (length(btrim(actor_service)) BETWEEN 1 AND 100),
  event_payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(event_payload) = 'object'),
  correlation_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX financial_obligation_events_history_idx
  ON public.financial_obligation_events(obligation_id, occurred_at, id);

-- All ledger tables are private. No browser role receives table access.
ALTER TABLE public.financial_source_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_pricing_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligation_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligation_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligation_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.financial_source_events,
  public.financial_pricing_policies,
  public.financial_obligations,
  public.financial_obligation_items,
  public.financial_obligation_adjustments,
  public.financial_obligation_settlements,
  public.financial_obligation_events
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE
  public.financial_source_events,
  public.financial_pricing_policies,
  public.financial_obligations,
  public.financial_obligation_items,
  public.financial_obligation_adjustments,
  public.financial_obligation_settlements,
  public.financial_obligation_events
TO service_role;

CREATE OR REPLACE FUNCTION public.reject_financial_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Financial ledger evidence is append-only'
    USING ERRCODE = '55000';
END;
$$;

REVOKE ALL ON FUNCTION public.reject_financial_ledger_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER financial_source_events_immutable
BEFORE UPDATE OR DELETE ON public.financial_source_events
FOR EACH ROW EXECUTE FUNCTION public.reject_financial_ledger_mutation();

CREATE TRIGGER financial_obligation_items_immutable
BEFORE UPDATE OR DELETE ON public.financial_obligation_items
FOR EACH ROW EXECUTE FUNCTION public.reject_financial_ledger_mutation();

CREATE TRIGGER financial_obligation_adjustments_immutable
BEFORE UPDATE OR DELETE ON public.financial_obligation_adjustments
FOR EACH ROW EXECUTE FUNCTION public.reject_financial_ledger_mutation();

CREATE TRIGGER financial_obligation_events_immutable
BEFORE UPDATE OR DELETE ON public.financial_obligation_events
FOR EACH ROW EXECUTE FUNCTION public.reject_financial_ledger_mutation();

CREATE OR REPLACE FUNCTION public.guard_financial_pricing_policy_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'Approved or retired pricing policies cannot be deleted'
        USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status IN ('approved','retired') THEN
    RAISE EXCEPTION 'Approved or retired pricing policies are immutable'
      USING ERRCODE = '55000';
  END IF;
  IF NEW.policy_code IS DISTINCT FROM OLD.policy_code
     OR NEW.version IS DISTINCT FROM OLD.version THEN
    RAISE EXCEPTION 'Pricing policy identity is immutable'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_financial_pricing_policy_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER financial_pricing_policy_immutability
BEFORE UPDATE OR DELETE ON public.financial_pricing_policies
FOR EACH ROW EXECUTE FUNCTION public.guard_financial_pricing_policy_mutation();

CREATE OR REPLACE FUNCTION public.record_financial_source_event(
  p_source_domain text,
  p_source_event_type text,
  p_source_event_key text,
  p_principal_id uuid,
  p_project_id uuid,
  p_provider_name text,
  p_provider_event_id text,
  p_occurred_at timestamptz,
  p_verification_method text,
  p_payload_schema_version integer,
  p_normalized_evidence jsonb,
  p_correlation_id uuid DEFAULT NULL
)
RETURNS TABLE(source_event_id uuid, evidence_digest text, replayed boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_digest text;
  v_id uuid;
  v_existing_digest text;
BEGIN
  IF p_normalized_evidence IS NULL OR jsonb_typeof(p_normalized_evidence) <> 'object' THEN
    RAISE EXCEPTION 'Normalized evidence must be a JSON object' USING ERRCODE = '22023';
  END IF;

  v_digest := pg_catalog.encode(public.digest(pg_catalog.convert_to(jsonb_build_object(
    'source_domain', p_source_domain,
    'source_event_type', p_source_event_type,
    'source_event_key', p_source_event_key,
    'principal_id', p_principal_id,
    'project_id', p_project_id,
    'provider_name', p_provider_name,
    'provider_event_id', p_provider_event_id,
    'occurred_at', p_occurred_at,
    'verification_method', p_verification_method,
    'payload_schema_version', p_payload_schema_version,
    'normalized_evidence', p_normalized_evidence
  )::text, 'UTF8'), 'sha256'), 'hex');

  INSERT INTO public.financial_source_events (
    source_domain, source_event_type, source_event_key, principal_id, project_id,
    provider_name, provider_event_id, occurred_at, verified_at, verification_method,
    payload_schema_version, normalized_evidence, evidence_digest, correlation_id
  ) VALUES (
    p_source_domain, p_source_event_type, p_source_event_key, p_principal_id, p_project_id,
    p_provider_name, p_provider_event_id, p_occurred_at, now(), p_verification_method,
    p_payload_schema_version, p_normalized_evidence, v_digest, COALESCE(p_correlation_id, gen_random_uuid())
  )
  ON CONFLICT (source_domain, source_event_key) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NOT NULL THEN
    RETURN QUERY SELECT v_id, v_digest, false;
    RETURN;
  END IF;

  SELECT id, evidence_digest INTO v_id, v_existing_digest
    FROM public.financial_source_events
   WHERE source_domain = p_source_domain AND source_event_key = p_source_event_key
   FOR SHARE;

  IF v_id IS NULL OR v_existing_digest IS DISTINCT FROM v_digest THEN
    RAISE EXCEPTION 'Source event idempotency conflict'
      USING ERRCODE = '23505';
  END IF;

  RETURN QUERY SELECT v_id, v_digest, true;
END;
$$;

REVOKE ALL ON FUNCTION public.record_financial_source_event(
  text,text,text,uuid,uuid,text,text,timestamptz,text,integer,jsonb,uuid
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_financial_source_event(
  text,text,text,uuid,uuid,text,text,timestamptz,text,integer,jsonb,uuid
) TO service_role;

CREATE OR REPLACE FUNCTION public.create_financial_obligation(
  p_obligation_key text,
  p_obligation_type text,
  p_source_domain text,
  p_debtor_type text,
  p_debtor_principal_id uuid,
  p_debtor_external_ref text,
  p_creditor_type text,
  p_creditor_principal_id uuid,
  p_creditor_external_ref text,
  p_amount_minor bigint,
  p_currency text,
  p_pricing_policy_id uuid,
  p_calculation_snapshot jsonb,
  p_items jsonb,
  p_created_by_service text,
  p_due_at timestamptz DEFAULT NULL,
  p_correlation_id uuid DEFAULT NULL
)
RETURNS TABLE(obligation_id uuid, obligation_status text, replayed boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_policy public.financial_pricing_policies%ROWTYPE;
  v_obligation public.financial_obligations%ROWTYPE;
  v_item jsonb;
  v_total bigint := 0;
  v_event_principal uuid;
  v_event_domain text;
  v_event_occurred_at timestamptz;
  v_existing_count integer;
  v_snapshot jsonb;
  v_request_digest text;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0
     OR p_calculation_snapshot IS NULL OR jsonb_typeof(p_calculation_snapshot) <> 'object' THEN
    RAISE EXCEPTION 'Calculation snapshot and non-empty item array are required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_policy FROM public.financial_pricing_policies
   WHERE id = p_pricing_policy_id AND status = 'approved'
     AND source_domain = p_source_domain AND currency = p_currency
   FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'An approved matching pricing policy is required' USING ERRCODE = '55000';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_item) <> 'object'
       OR NULLIF(v_item ->> 'source_event_id','') IS NULL
       OR NULLIF(v_item ->> 'item_key','') IS NULL
       OR NULLIF(v_item ->> 'description','') IS NULL
       OR NULLIF(v_item ->> 'quantity','') IS NULL
       OR NULLIF(v_item ->> 'unit','') IS NULL
       OR NULLIF(v_item ->> 'unit_rate_minor','') IS NULL
       OR NULLIF(v_item ->> 'amount_minor','') IS NULL THEN
      RAISE EXCEPTION 'Each obligation item requires complete normalized fields' USING ERRCODE = '22023';
    END IF;
    SELECT e.principal_id, e.source_domain, e.occurred_at
      INTO v_event_principal, v_event_domain, v_event_occurred_at
      FROM public.financial_source_events e
     WHERE e.id = (v_item ->> 'source_event_id')::uuid
     FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Obligation item references an unknown source event' USING ERRCODE = '23503';
    END IF;
    IF v_event_domain <> p_source_domain THEN
      RAISE EXCEPTION 'Source event domain does not match the obligation domain' USING ERRCODE = '23514';
    END IF;
    IF v_event_principal IS NOT NULL
       AND v_event_principal IS DISTINCT FROM p_debtor_principal_id
       AND v_event_principal IS DISTINCT FROM p_creditor_principal_id THEN
      RAISE EXCEPTION 'Source event Principal is unrelated to the obligation parties' USING ERRCODE = '23514';
    END IF;
    IF v_event_occurred_at IS NOT NULL
       AND (v_event_occurred_at < v_policy.effective_from
         OR (v_policy.effective_until IS NOT NULL AND v_event_occurred_at >= v_policy.effective_until)) THEN
      RAISE EXCEPTION 'Source event falls outside the approved policy effective period' USING ERRCODE = '23514';
    END IF;
    v_total := v_total + (v_item ->> 'amount_minor')::bigint;
  END LOOP;

  IF v_total <> p_amount_minor THEN
    RAISE EXCEPTION 'Obligation amount does not equal the sum of its items' USING ERRCODE = '23514';
  END IF;

  IF p_obligation_type <> v_policy.obligation_type THEN
    RAISE EXCEPTION 'Obligation type does not match the approved pricing policy' USING ERRCODE = '23514';
  END IF;

  v_request_digest := pg_catalog.encode(public.digest(pg_catalog.convert_to(jsonb_build_object(
    'obligation_type', p_obligation_type,
    'source_domain', p_source_domain,
    'debtor_type', p_debtor_type,
    'debtor_principal_id', p_debtor_principal_id,
    'debtor_external_ref', p_debtor_external_ref,
    'creditor_type', p_creditor_type,
    'creditor_principal_id', p_creditor_principal_id,
    'creditor_external_ref', p_creditor_external_ref,
    'amount_minor', p_amount_minor,
    'currency', p_currency,
    'pricing_policy_id', p_pricing_policy_id,
    'calculation_snapshot', p_calculation_snapshot,
    'items', p_items,
    'due_at', p_due_at
  )::text, 'UTF8'), 'sha256'), 'hex');

  v_snapshot := jsonb_build_object(
    'policy_code', v_policy.policy_code,
    'policy_version', v_policy.version,
    'policy_digest', v_policy.policy_digest,
    'calculation_engine_version', v_policy.calculation_engine_version,
    'parameters', v_policy.parameters
  );

  INSERT INTO public.financial_obligations (
    obligation_key, obligation_type, source_domain, debtor_type, debtor_principal_id,
    debtor_external_ref, creditor_type, creditor_principal_id, creditor_external_ref,
    amount_minor, currency, pricing_policy_id, policy_snapshot, calculation_snapshot, request_digest,
    created_by_service, due_at, correlation_id
  ) VALUES (
    p_obligation_key, p_obligation_type, p_source_domain, p_debtor_type, p_debtor_principal_id,
    p_debtor_external_ref, p_creditor_type, p_creditor_principal_id, p_creditor_external_ref,
    p_amount_minor, p_currency, p_pricing_policy_id, v_snapshot, p_calculation_snapshot, v_request_digest,
    p_created_by_service, p_due_at, COALESCE(p_correlation_id, gen_random_uuid())
  )
  ON CONFLICT (obligation_key) DO NOTHING
  RETURNING * INTO v_obligation;

  IF v_obligation.id IS NULL THEN
    SELECT * INTO v_obligation FROM public.financial_obligations
     WHERE obligation_key = p_obligation_key FOR SHARE;
    IF v_obligation.id IS NULL
       OR v_obligation.amount_minor <> p_amount_minor
       OR v_obligation.currency <> p_currency
       OR v_obligation.pricing_policy_id <> p_pricing_policy_id
       OR v_obligation.request_digest <> v_request_digest THEN
      RAISE EXCEPTION 'Obligation idempotency conflict' USING ERRCODE = '23505';
    END IF;
    RETURN QUERY SELECT v_obligation.id, v_obligation.status, true;
    RETURN;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    INSERT INTO public.financial_obligation_items (
      obligation_id, source_event_id, item_key, description, quantity, unit,
      unit_rate_minor, amount_minor, currency, calculation_snapshot
    ) VALUES (
      v_obligation.id, (v_item ->> 'source_event_id')::uuid, v_item ->> 'item_key',
      v_item ->> 'description', (v_item ->> 'quantity')::numeric, v_item ->> 'unit',
      (v_item ->> 'unit_rate_minor')::bigint, (v_item ->> 'amount_minor')::bigint,
      p_currency, COALESCE(v_item -> 'calculation_snapshot', '{}'::jsonb)
    );
  END LOOP;

  INSERT INTO public.financial_obligation_events (
    obligation_id, event_type, previous_status, next_status, actor_service, event_payload, correlation_id
  ) VALUES (
    v_obligation.id, 'created', NULL, 'open', p_created_by_service,
    jsonb_build_object('item_count', jsonb_array_length(p_items), 'amount_minor', p_amount_minor, 'currency', p_currency),
    v_obligation.correlation_id
  );

  RETURN QUERY SELECT v_obligation.id, v_obligation.status, false;
END;
$$;

REVOKE ALL ON FUNCTION public.create_financial_obligation(
  text,text,text,text,uuid,text,text,uuid,text,bigint,text,uuid,jsonb,jsonb,text,timestamptz,uuid
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_financial_obligation(
  text,text,text,text,uuid,text,text,uuid,text,bigint,text,uuid,jsonb,jsonb,text,timestamptz,uuid
) TO service_role;

CREATE OR REPLACE FUNCTION public.begin_financial_obligation_settlement(
  p_obligation_id uuid,
  p_settlement_key text,
  p_settlement_method text,
  p_amount_minor bigint
)
RETURNS TABLE(settlement_id uuid, settlement_status text, replayed boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_obligation public.financial_obligations%ROWTYPE;
  v_existing public.financial_obligation_settlements%ROWTYPE;
  v_settled bigint;
  v_principal_state text;
  v_id uuid;
BEGIN
  SELECT * INTO v_obligation FROM public.financial_obligations
   WHERE id = p_obligation_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Financial obligation was not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_existing FROM public.financial_obligation_settlements
   WHERE obligation_id = p_obligation_id AND settlement_key = p_settlement_key;
  IF FOUND THEN
    IF v_existing.amount_minor <> p_amount_minor OR v_existing.settlement_method <> p_settlement_method THEN
      RAISE EXCEPTION 'Settlement idempotency conflict' USING ERRCODE = '23505';
    END IF;
    RETURN QUERY SELECT v_existing.id, v_existing.status, true;
    RETURN;
  END IF;

  IF v_obligation.status NOT IN ('open','partially_settled') THEN
    RAISE EXCEPTION 'Obligation is not available for settlement' USING ERRCODE = '55000';
  END IF;
  IF v_obligation.currency <> 'RUB' OR p_amount_minor <= 0 OR p_amount_minor > 2147483647 THEN
    RAISE EXCEPTION 'Settlement amount or currency is not supported by the current wallet contract' USING ERRCODE = '22023';
  END IF;
  IF p_settlement_method NOT IN ('wallet_debit','wallet_credit') THEN
    RAISE EXCEPTION 'Only internal wallet settlement intents are supported in this foundation' USING ERRCODE = '22023';
  END IF;
  IF NOT (
    (p_settlement_method = 'wallet_debit' AND v_obligation.debtor_type = 'principal'
      AND v_obligation.creditor_type = 'platform')
    OR
    (p_settlement_method = 'wallet_credit' AND v_obligation.debtor_type = 'platform'
      AND v_obligation.creditor_type = 'principal')
  ) THEN
    RAISE EXCEPTION 'Settlement method does not match obligation parties' USING ERRCODE = '23514';
  END IF;

  SELECT COALESCE(sum(s.amount_minor),0) INTO v_settled
    FROM public.financial_obligation_settlements s
   WHERE s.obligation_id = p_obligation_id AND s.status IN ('pending','unknown','succeeded');
  IF v_settled + p_amount_minor > v_obligation.amount_minor THEN
    RAISE EXCEPTION 'Settlement exceeds the outstanding obligation amount' USING ERRCODE = '23514';
  END IF;

  IF p_settlement_method = 'wallet_debit' THEN
    SELECT lifecycle.state INTO v_principal_state
      FROM public.principal_lifecycle lifecycle
     WHERE lifecycle.principal_id = v_obligation.debtor_principal_id
     FOR SHARE;
    IF v_principal_state IS DISTINCT FROM 'active' THEN
      RAISE EXCEPTION 'Principal lifecycle blocks a new wallet debit' USING ERRCODE = '55000';
    END IF;
  END IF;

  INSERT INTO public.financial_obligation_settlements (
    obligation_id, settlement_key, settlement_method, amount_minor, currency
  ) VALUES (
    p_obligation_id, p_settlement_key, p_settlement_method, p_amount_minor, v_obligation.currency
  ) RETURNING id INTO v_id;

  INSERT INTO public.financial_obligation_events (
    obligation_id, event_type, previous_status, next_status, actor_service, event_payload, correlation_id
  ) VALUES (
    p_obligation_id, 'settlement_started', v_obligation.status, v_obligation.status,
    'financial_ledger', jsonb_build_object('settlement_id', v_id, 'amount_minor', p_amount_minor, 'currency', v_obligation.currency),
    v_obligation.correlation_id
  );

  RETURN QUERY SELECT v_id, 'pending'::text, false;
END;
$$;

REVOKE ALL ON FUNCTION public.begin_financial_obligation_settlement(uuid,text,text,bigint)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_financial_obligation_settlement(uuid,text,text,bigint)
  TO service_role;

COMMENT ON TABLE public.financial_obligations IS
  'Shared StartTechPro obligation register. Not a wallet or monetary transaction ledger; Finance remains the source of truth for money movement.';
COMMENT ON TABLE public.financial_source_events IS
  'Immutable normalized source evidence for financial obligations; excludes raw prompts, secrets, IP and user-agent data.';
COMMENT ON TABLE public.financial_obligation_settlements IS
  'Settlement attempts and references to canonical Finance records. This table never moves money.';
),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','partially_settled','settled','disputed','cancelled','written_off')),
  due_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by_service text NOT NULL CHECK (length(btrim(created_by_service)) BETWEEN 1 AND 100),
  correlation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  CHECK (
    (debtor_type = 'principal' AND debtor_principal_id IS NOT NULL AND debtor_external_ref IS NULL)
    OR (debtor_type = 'platform' AND debtor_principal_id IS NULL AND debtor_external_ref IS NULL)
    OR (debtor_type = 'external' AND debtor_principal_id IS NULL AND debtor_external_ref IS NOT NULL)
  ),
  CHECK (
    (creditor_type = 'principal' AND creditor_principal_id IS NOT NULL AND creditor_external_ref IS NULL)
    OR (creditor_type = 'platform' AND creditor_principal_id IS NULL AND creditor_external_ref IS NULL)
    OR (creditor_type = 'external' AND creditor_principal_id IS NULL AND creditor_external_ref IS NOT NULL)
  ),
  CHECK (debtor_type <> creditor_type OR
    debtor_principal_id IS DISTINCT FROM creditor_principal_id OR debtor_type <> 'principal')
);

CREATE INDEX financial_obligations_debtor_idx
  ON public.financial_obligations(debtor_principal_id, status, created_at DESC);
CREATE INDEX financial_obligations_creditor_idx
  ON public.financial_obligations(creditor_principal_id, status, created_at DESC);
CREATE INDEX financial_obligations_status_due_idx
  ON public.financial_obligations(status, due_at) WHERE status IN ('open','partially_settled');

CREATE TABLE public.financial_obligation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES public.financial_obligations(id) ON DELETE RESTRICT,
  source_event_id uuid NOT NULL REFERENCES public.financial_source_events(id) ON DELETE RESTRICT,
  item_key text NOT NULL CHECK (length(btrim(item_key)) BETWEEN 1 AND 120),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 500),
  quantity numeric(24,8) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL CHECK (length(btrim(unit)) BETWEEN 1 AND 40),
  unit_rate_minor bigint NOT NULL CHECK (unit_rate_minor >= 0),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  calculation_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(calculation_snapshot) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (obligation_id, item_key)
);

CREATE INDEX financial_obligation_items_source_idx
  ON public.financial_obligation_items(source_event_id);

CREATE TABLE public.financial_obligation_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES public.financial_obligations(id) ON DELETE RESTRICT,
  adjustment_key text NOT NULL,
  adjustment_type text NOT NULL CHECK (adjustment_type IN ('increase','decrease','compensating_obligation')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  reason_code text NOT NULL CHECK (length(btrim(reason_code)) BETWEEN 1 AND 100),
  source_event_id uuid REFERENCES public.financial_source_events(id) ON DELETE RESTRICT,
  approval_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (obligation_id, adjustment_key)
);

CREATE TABLE public.financial_obligation_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES public.financial_obligations(id) ON DELETE RESTRICT,
  settlement_key text NOT NULL,
  settlement_method text NOT NULL CHECK (settlement_method IN ('wallet_debit','wallet_credit','provider_payment','external_manual')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','succeeded','failed','unknown')),
  wallet_transaction_id uuid REFERENCES public.wallet_transactions(id) ON DELETE RESTRICT,
  payment_id uuid REFERENCES public.payments(id) ON DELETE RESTRICT,
  external_reference text,
  error_code text,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  correlation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  UNIQUE (obligation_id, settlement_key),
  CHECK (
    (status = 'succeeded' AND completed_at IS NOT NULL
      AND num_nonnulls(wallet_transaction_id, payment_id, external_reference) = 1)
    OR
    (status <> 'succeeded' AND completed_at IS NULL
      AND wallet_transaction_id IS NULL AND payment_id IS NULL AND external_reference IS NULL)
  )
);

CREATE UNIQUE INDEX financial_obligation_settlements_wallet_tx_uq
  ON public.financial_obligation_settlements(wallet_transaction_id)
  WHERE wallet_transaction_id IS NOT NULL;
CREATE UNIQUE INDEX financial_obligation_settlements_payment_uq
  ON public.financial_obligation_settlements(payment_id)
  WHERE payment_id IS NOT NULL;

CREATE INDEX financial_obligation_settlements_obligation_idx
  ON public.financial_obligation_settlements(obligation_id, started_at DESC);

CREATE TABLE public.financial_obligation_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES public.financial_obligations(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN (
    'created','adjusted','settlement_started','settlement_succeeded',
    'settlement_failed','settlement_unknown','disputed','dispute_resolved',
    'cancelled','written_off'
  )),
  previous_status text,
  next_status text,
  actor_service text NOT NULL CHECK (length(btrim(actor_service)) BETWEEN 1 AND 100),
  event_payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(event_payload) = 'object'),
  correlation_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX financial_obligation_events_history_idx
  ON public.financial_obligation_events(obligation_id, occurred_at, id);

-- All ledger tables are private. No browser role receives table access.
ALTER TABLE public.financial_source_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_pricing_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligation_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligation_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_obligation_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.financial_source_events,
  public.financial_pricing_policies,
  public.financial_obligations,
  public.financial_obligation_items,
  public.financial_obligation_adjustments,
  public.financial_obligation_settlements,
  public.financial_obligation_events
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE
  public.financial_source_events,
  public.financial_pricing_policies,
  public.financial_obligations,
  public.financial_obligation_items,
  public.financial_obligation_adjustments,
  public.financial_obligation_settlements,
  public.financial_obligation_events
TO service_role;

CREATE OR REPLACE FUNCTION public.reject_financial_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Financial ledger evidence is append-only'
    USING ERRCODE = '55000';
END;
$$;

REVOKE ALL ON FUNCTION public.reject_financial_ledger_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER financial_source_events_immutable
BEFORE UPDATE OR DELETE ON public.financial_source_events
FOR EACH ROW EXECUTE FUNCTION public.reject_financial_ledger_mutation();

CREATE TRIGGER financial_obligation_items_immutable
BEFORE UPDATE OR DELETE ON public.financial_obligation_items
FOR EACH ROW EXECUTE FUNCTION public.reject_financial_ledger_mutation();

CREATE TRIGGER financial_obligation_adjustments_immutable
BEFORE UPDATE OR DELETE ON public.financial_obligation_adjustments
FOR EACH ROW EXECUTE FUNCTION public.reject_financial_ledger_mutation();

CREATE TRIGGER financial_obligation_events_immutable
BEFORE UPDATE OR DELETE ON public.financial_obligation_events
FOR EACH ROW EXECUTE FUNCTION public.reject_financial_ledger_mutation();

CREATE OR REPLACE FUNCTION public.guard_financial_pricing_policy_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'Approved or retired pricing policies cannot be deleted'
        USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status IN ('approved','retired') THEN
    RAISE EXCEPTION 'Approved or retired pricing policies are immutable'
      USING ERRCODE = '55000';
  END IF;
  IF NEW.policy_code IS DISTINCT FROM OLD.policy_code
     OR NEW.version IS DISTINCT FROM OLD.version THEN
    RAISE EXCEPTION 'Pricing policy identity is immutable'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_financial_pricing_policy_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER financial_pricing_policy_immutability
BEFORE UPDATE OR DELETE ON public.financial_pricing_policies
FOR EACH ROW EXECUTE FUNCTION public.guard_financial_pricing_policy_mutation();

CREATE OR REPLACE FUNCTION public.record_financial_source_event(
  p_source_domain text,
  p_source_event_type text,
  p_source_event_key text,
  p_principal_id uuid,
  p_project_id uuid,
  p_provider_name text,
  p_provider_event_id text,
  p_occurred_at timestamptz,
  p_verification_method text,
  p_payload_schema_version integer,
  p_normalized_evidence jsonb,
  p_correlation_id uuid DEFAULT NULL
)
RETURNS TABLE(source_event_id uuid, evidence_digest text, replayed boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_digest text;
  v_id uuid;
  v_existing_digest text;
BEGIN
  IF p_normalized_evidence IS NULL OR jsonb_typeof(p_normalized_evidence) <> 'object' THEN
    RAISE EXCEPTION 'Normalized evidence must be a JSON object' USING ERRCODE = '22023';
  END IF;

  v_digest := pg_catalog.encode(public.digest(pg_catalog.convert_to(p_normalized_evidence::text, 'UTF8'), 'sha256'), 'hex');

  INSERT INTO public.financial_source_events (
    source_domain, source_event_type, source_event_key, principal_id, project_id,
    provider_name, provider_event_id, occurred_at, verification_method,
    payload_schema_version, normalized_evidence, evidence_digest, correlation_id
  ) VALUES (
    p_source_domain, p_source_event_type, p_source_event_key, p_principal_id, p_project_id,
    p_provider_name, p_provider_event_id, p_occurred_at, p_verification_method,
    p_payload_schema_version, p_normalized_evidence, v_digest, COALESCE(p_correlation_id, gen_random_uuid())
  )
  ON CONFLICT (source_domain, source_event_key) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NOT NULL THEN
    RETURN QUERY SELECT v_id, v_digest, false;
    RETURN;
  END IF;

  SELECT id, evidence_digest INTO v_id, v_existing_digest
    FROM public.financial_source_events
   WHERE source_domain = p_source_domain AND source_event_key = p_source_event_key
   FOR SHARE;

  IF v_id IS NULL OR v_existing_digest IS DISTINCT FROM v_digest THEN
    RAISE EXCEPTION 'Source event idempotency conflict'
      USING ERRCODE = '23505';
  END IF;

  RETURN QUERY SELECT v_id, v_digest, true;
END;
$$;

REVOKE ALL ON FUNCTION public.record_financial_source_event(
  text,text,text,uuid,uuid,text,text,timestamptz,text,integer,jsonb,uuid
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_financial_source_event(
  text,text,text,uuid,uuid,text,text,timestamptz,text,integer,jsonb,uuid
) TO service_role;

CREATE OR REPLACE FUNCTION public.create_financial_obligation(
  p_obligation_key text,
  p_obligation_type text,
  p_source_domain text,
  p_debtor_type text,
  p_debtor_principal_id uuid,
  p_debtor_external_ref text,
  p_creditor_type text,
  p_creditor_principal_id uuid,
  p_creditor_external_ref text,
  p_amount_minor bigint,
  p_currency text,
  p_pricing_policy_id uuid,
  p_calculation_snapshot jsonb,
  p_items jsonb,
  p_created_by_service text,
  p_due_at timestamptz DEFAULT NULL,
  p_correlation_id uuid DEFAULT NULL
)
RETURNS TABLE(obligation_id uuid, obligation_status text, replayed boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_policy public.financial_pricing_policies%ROWTYPE;
  v_obligation public.financial_obligations%ROWTYPE;
  v_item jsonb;
  v_total bigint := 0;
  v_existing_count integer;
  v_snapshot jsonb;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0
     OR p_calculation_snapshot IS NULL OR jsonb_typeof(p_calculation_snapshot) <> 'object' THEN
    RAISE EXCEPTION 'Calculation snapshot and non-empty item array are required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_policy FROM public.financial_pricing_policies
   WHERE id = p_pricing_policy_id AND status = 'approved'
     AND source_domain = p_source_domain AND currency = p_currency
   FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'An approved matching pricing policy is required' USING ERRCODE = '55000';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_item) <> 'object'
       OR NULLIF(v_item ->> 'source_event_id','') IS NULL
       OR NULLIF(v_item ->> 'item_key','') IS NULL
       OR NULLIF(v_item ->> 'description','') IS NULL
       OR NULLIF(v_item ->> 'quantity','') IS NULL
       OR NULLIF(v_item ->> 'unit','') IS NULL
       OR NULLIF(v_item ->> 'unit_rate_minor','') IS NULL
       OR NULLIF(v_item ->> 'amount_minor','') IS NULL THEN
      RAISE EXCEPTION 'Each obligation item requires complete normalized fields' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.financial_source_events e WHERE e.id = (v_item ->> 'source_event_id')::uuid) THEN
      RAISE EXCEPTION 'Obligation item references an unknown source event' USING ERRCODE = '23503';
    END IF;
    v_total := v_total + (v_item ->> 'amount_minor')::bigint;
  END LOOP;

  IF v_total <> p_amount_minor THEN
    RAISE EXCEPTION 'Obligation amount does not equal the sum of its items' USING ERRCODE = '23514';
  END IF;

  v_snapshot := jsonb_build_object(
    'policy_code', v_policy.policy_code,
    'policy_version', v_policy.version,
    'policy_digest', v_policy.policy_digest,
    'calculation_engine_version', v_policy.calculation_engine_version,
    'parameters', v_policy.parameters
  );

  INSERT INTO public.financial_obligations (
    obligation_key, obligation_type, source_domain, debtor_type, debtor_principal_id,
    debtor_external_ref, creditor_type, creditor_principal_id, creditor_external_ref,
    amount_minor, currency, pricing_policy_id, policy_snapshot, calculation_snapshot,
    created_by_service, due_at, correlation_id
  ) VALUES (
    p_obligation_key, p_obligation_type, p_source_domain, p_debtor_type, p_debtor_principal_id,
    p_debtor_external_ref, p_creditor_type, p_creditor_principal_id, p_creditor_external_ref,
    p_amount_minor, p_currency, p_pricing_policy_id, v_snapshot, p_calculation_snapshot,
    p_created_by_service, p_due_at, COALESCE(p_correlation_id, gen_random_uuid())
  )
  ON CONFLICT (obligation_key) DO NOTHING
  RETURNING * INTO v_obligation;

  IF v_obligation.id IS NULL THEN
    SELECT * INTO v_obligation FROM public.financial_obligations
     WHERE obligation_key = p_obligation_key FOR SHARE;
    IF v_obligation.id IS NULL
       OR v_obligation.amount_minor <> p_amount_minor
       OR v_obligation.currency <> p_currency
       OR v_obligation.pricing_policy_id <> p_pricing_policy_id
       OR v_obligation.calculation_snapshot <> p_calculation_snapshot THEN
      RAISE EXCEPTION 'Obligation idempotency conflict' USING ERRCODE = '23505';
    END IF;
    RETURN QUERY SELECT v_obligation.id, v_obligation.status, true;
    RETURN;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    INSERT INTO public.financial_obligation_items (
      obligation_id, source_event_id, item_key, description, quantity, unit,
      unit_rate_minor, amount_minor, currency, calculation_snapshot
    ) VALUES (
      v_obligation.id, (v_item ->> 'source_event_id')::uuid, v_item ->> 'item_key',
      v_item ->> 'description', (v_item ->> 'quantity')::numeric, v_item ->> 'unit',
      (v_item ->> 'unit_rate_minor')::bigint, (v_item ->> 'amount_minor')::bigint,
      p_currency, COALESCE(v_item -> 'calculation_snapshot', '{}'::jsonb)
    );
  END LOOP;

  INSERT INTO public.financial_obligation_events (
    obligation_id, event_type, previous_status, next_status, actor_service, event_payload, correlation_id
  ) VALUES (
    v_obligation.id, 'created', NULL, 'open', p_created_by_service,
    jsonb_build_object('item_count', jsonb_array_length(p_items), 'amount_minor', p_amount_minor, 'currency', p_currency),
    v_obligation.correlation_id
  );

  RETURN QUERY SELECT v_obligation.id, v_obligation.status, false;
END;
$$;

REVOKE ALL ON FUNCTION public.create_financial_obligation(
  text,text,text,text,uuid,text,text,uuid,text,bigint,text,uuid,jsonb,jsonb,text,timestamptz,uuid
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_financial_obligation(
  text,text,text,text,uuid,text,text,uuid,text,bigint,text,uuid,jsonb,jsonb,text,timestamptz,uuid
) TO service_role;

CREATE OR REPLACE FUNCTION public.begin_financial_obligation_settlement(
  p_obligation_id uuid,
  p_settlement_key text,
  p_settlement_method text,
  p_amount_minor bigint
)
RETURNS TABLE(settlement_id uuid, settlement_status text, replayed boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_obligation public.financial_obligations%ROWTYPE;
  v_existing public.financial_obligation_settlements%ROWTYPE;
  v_settled bigint;
  v_principal_state text;
  v_id uuid;
BEGIN
  SELECT * INTO v_obligation FROM public.financial_obligations
   WHERE id = p_obligation_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Financial obligation was not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_existing FROM public.financial_obligation_settlements
   WHERE obligation_id = p_obligation_id AND settlement_key = p_settlement_key;
  IF FOUND THEN
    IF v_existing.amount_minor <> p_amount_minor OR v_existing.settlement_method <> p_settlement_method THEN
      RAISE EXCEPTION 'Settlement idempotency conflict' USING ERRCODE = '23505';
    END IF;
    RETURN QUERY SELECT v_existing.id, v_existing.status, true;
    RETURN;
  END IF;

  IF v_obligation.status NOT IN ('open','partially_settled') THEN
    RAISE EXCEPTION 'Obligation is not available for settlement' USING ERRCODE = '55000';
  END IF;
  IF v_obligation.currency <> 'RUB' OR p_amount_minor <= 0 OR p_amount_minor > 2147483647 THEN
    RAISE EXCEPTION 'Settlement amount or currency is not supported by the current wallet contract' USING ERRCODE = '22023';
  END IF;
  IF p_settlement_method NOT IN ('wallet_debit','wallet_credit') THEN
    RAISE EXCEPTION 'Only internal wallet settlement intents are supported in this foundation' USING ERRCODE = '22023';
  END IF;
  IF NOT (
    (p_settlement_method = 'wallet_debit' AND v_obligation.debtor_type = 'principal'
      AND v_obligation.creditor_type = 'platform')
    OR
    (p_settlement_method = 'wallet_credit' AND v_obligation.debtor_type = 'platform'
      AND v_obligation.creditor_type = 'principal')
  ) THEN
    RAISE EXCEPTION 'Settlement method does not match obligation parties' USING ERRCODE = '23514';
  END IF;

  SELECT COALESCE(sum(s.amount_minor),0) INTO v_settled
    FROM public.financial_obligation_settlements s
   WHERE s.obligation_id = p_obligation_id AND s.status = 'succeeded';
  IF v_settled + p_amount_minor > v_obligation.amount_minor THEN
    RAISE EXCEPTION 'Settlement exceeds the outstanding obligation amount' USING ERRCODE = '23514';
  END IF;

  IF p_settlement_method = 'wallet_debit' THEN
    SELECT lifecycle.state INTO v_principal_state
      FROM public.principal_lifecycle lifecycle
     WHERE lifecycle.principal_id = v_obligation.debtor_principal_id
     FOR SHARE;
    IF v_principal_state IS DISTINCT FROM 'active' THEN
      RAISE EXCEPTION 'Principal lifecycle blocks a new wallet debit' USING ERRCODE = '55000';
    END IF;
  END IF;

  INSERT INTO public.financial_obligation_settlements (
    obligation_id, settlement_key, settlement_method, amount_minor, currency
  ) VALUES (
    p_obligation_id, p_settlement_key, p_settlement_method, p_amount_minor, v_obligation.currency
  ) RETURNING id INTO v_id;

  INSERT INTO public.financial_obligation_events (
    obligation_id, event_type, previous_status, next_status, actor_service, event_payload, correlation_id
  ) VALUES (
    p_obligation_id, 'settlement_started', v_obligation.status, v_obligation.status,
    'financial_ledger', jsonb_build_object('settlement_id', v_id, 'amount_minor', p_amount_minor, 'currency', v_obligation.currency),
    v_obligation.correlation_id
  );

  RETURN QUERY SELECT v_id, 'pending'::text, false;
END;
$$;

REVOKE ALL ON FUNCTION public.begin_financial_obligation_settlement(uuid,text,text,bigint)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_financial_obligation_settlement(uuid,text,text,bigint)
  TO service_role;

COMMENT ON TABLE public.financial_obligations IS
  'Shared StartTechPro obligation register. Not a wallet or monetary transaction ledger; Finance remains the source of truth for money movement.';
COMMENT ON TABLE public.financial_source_events IS
  'Immutable normalized source evidence for financial obligations; excludes raw prompts, secrets, IP and user-agent data.';
COMMENT ON TABLE public.financial_obligation_settlements IS
  'Settlement attempts and references to canonical Finance records. This table never moves money.';
