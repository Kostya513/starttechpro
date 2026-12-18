-- WP-14A: enforce Principal lifecycle at privileged project and wallet mutation boundaries.
-- Existing financial settlement/credits remain available; new user debits are gated.

-- Project-version inserts are guarded even when issued through service_role.
CREATE OR REPLACE FUNCTION public.assign_project_version_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_owner uuid;
  v_lifecycle_state text;
BEGIN
  SELECT p.user_id INTO v_owner
    FROM public.projects AS p
   WHERE p.id = NEW.project_id
   FOR UPDATE;

  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Project does not exist' USING ERRCODE = '23503';
  END IF;

  v_lifecycle_state := public.lock_principal_lifecycle_state(v_owner);

  IF v_lifecycle_state IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Project owner Principal is not active'
      USING ERRCODE = '55000';
  END IF;

  SELECT COALESCE(MAX(pv.version_number), 0) + 1
    INTO NEW.version_number
    FROM public.project_versions AS pv
   WHERE pv.project_id = NEW.project_id;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_project_version_number()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_project_version_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_owner uuid;
  v_lifecycle_state text;
BEGIN
  SELECT p.user_id INTO v_owner
    FROM public.projects AS p
   WHERE p.id = OLD.project_id
   FOR KEY SHARE;

  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Project owner could not be resolved'
      USING ERRCODE = '55000';
  END IF;

  SELECT lifecycle.state INTO v_lifecycle_state
    FROM public.principal_lifecycle AS lifecycle
   WHERE lifecycle.principal_id = v_owner
   FOR SHARE;

  IF v_lifecycle_state IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Project owner Principal is not active'
      USING ERRCODE = '55000';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF NEW.project_id IS DISTINCT FROM OLD.project_id THEN
    RAISE EXCEPTION 'Project version ownership cannot be changed'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_project_version_lifecycle()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS project_version_lifecycle_before_update_delete
  ON public.project_versions;
CREATE TRIGGER project_version_lifecycle_before_update_delete
BEFORE UPDATE OR DELETE ON public.project_versions
FOR EACH ROW EXECUTE FUNCTION public.guard_project_version_lifecycle();

-- The invoker RPC cannot take a row lock with SELECT-only grants. A narrow
-- definer helper performs only the lifecycle row lock/read and returns its state.
CREATE OR REPLACE FUNCTION public.lock_principal_lifecycle_state(p_principal_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_state text;
BEGIN
  SELECT lifecycle.state INTO v_state
    FROM public.principal_lifecycle AS lifecycle
   WHERE lifecycle.principal_id = p_principal_id
   FOR SHARE;
  RETURN v_state;
END;
$$;

REVOKE ALL ON FUNCTION public.lock_principal_lifecycle_state(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lock_principal_lifecycle_state(uuid)
  TO service_role;

-- User-initiated service-role intents must also be checked in the database.
-- Provider-originated updates to an existing payment remain permitted.

CREATE OR REPLACE FUNCTION public.guard_payment_principal_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_state text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Payment Principal ownership cannot be changed'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  v_state := public.lock_principal_lifecycle_state(NEW.user_id);
  IF v_state IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Payment intent cannot be created for a non-active Principal'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_payment_principal_lifecycle()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS payment_principal_lifecycle_guard ON public.payments;
CREATE TRIGGER payment_principal_lifecycle_guard
BEFORE INSERT OR UPDATE ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.guard_payment_principal_lifecycle();

CREATE OR REPLACE FUNCTION public.guard_partner_code_principal_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_state text;
BEGIN
  v_state := public.lock_principal_lifecycle_state(NEW.partner_id);
  IF v_state IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Partner code cannot be created for a non-active Principal'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_partner_code_principal_lifecycle()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS partner_code_principal_lifecycle_guard ON public.partner_codes;
CREATE TRIGGER partner_code_principal_lifecycle_guard
BEFORE INSERT ON public.partner_codes
FOR EACH ROW EXECUTE FUNCTION public.guard_partner_code_principal_lifecycle();

CREATE OR REPLACE FUNCTION public.guard_partner_referral_principal_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_partner_state text;
  v_referred_state text;
BEGIN
  -- Stable lock order prevents opposite-direction referral claims from deadlocking.
  IF NEW.partner_id < NEW.referred_user_id THEN
    v_partner_state := public.lock_principal_lifecycle_state(NEW.partner_id);
    v_referred_state := public.lock_principal_lifecycle_state(NEW.referred_user_id);
  ELSE
    v_referred_state := public.lock_principal_lifecycle_state(NEW.referred_user_id);
    v_partner_state := public.lock_principal_lifecycle_state(NEW.partner_id);
  END IF;

  IF v_partner_state IS DISTINCT FROM 'active'
     OR v_referred_state IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Referral cannot be created for a non-active Principal'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_partner_referral_principal_lifecycle()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS partner_referral_principal_lifecycle_guard ON public.partner_referrals;
CREATE TRIGGER partner_referral_principal_lifecycle_guard
BEFORE INSERT ON public.partner_referrals
FOR EACH ROW EXECUTE FUNCTION public.guard_partner_referral_principal_lifecycle();

-- A closed/inactive referrer must not prevent a new account from registering.
-- Referral attribution is optional metadata; if the partner closes concurrently,
-- skip the referral edge while preserving the new user's registration.
CREATE OR REPLACE FUNCTION public.handle_new_user_referral()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_code text;
  v_partner_id uuid;
  v_rate numeric(5,2);
BEGIN
  v_code := NULLIF(btrim(NEW.raw_user_meta_data ->> 'referral_code'), '');
  IF v_code IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT code.partner_id, code.commission_rate
    INTO v_partner_id, v_rate
    FROM public.partner_codes AS code
   WHERE code.referral_code = v_code
     AND code.is_active = true;

  IF v_partner_id IS NULL OR v_partner_id = NEW.id THEN
    RETURN NEW;
  END IF;

  IF public.lock_principal_lifecycle_state(v_partner_id) IS DISTINCT FROM 'active' THEN
    RETURN NEW;
  END IF;

  BEGIN
    INSERT INTO public.partner_referrals (
      partner_id, referred_user_id, commission_rate, referral_code,
      lifetime_earnings, status
    ) VALUES (
      v_partner_id, NEW.id, v_rate, v_code, 0, 'active'
    )
    ON CONFLICT (partner_id, referred_user_id) DO NOTHING;
  EXCEPTION WHEN SQLSTATE '55000' THEN
    -- The partner may have entered closure after the initial lifecycle read.
    NULL;
  END;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user_referral()
  FROM PUBLIC, anon, authenticated, service_role;

-- Recreate the atomic create RPC with a lifecycle row lock. Existing idempotent
-- replays remain readable, but a new version cannot race a closure request.
CREATE OR REPLACE FUNCTION public.create_project_version(
  p_project_id uuid,
  p_idempotency_key uuid,
  p_parent_version_id uuid,
  p_branch text,
  p_title text,
  p_description text,
  p_author public.commit_author,
  p_agent_name text,
  p_status public.commit_status,
  p_files jsonb,
  p_rag_context jsonb
)
RETURNS SETOF public.project_versions
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_request_payload jsonb;
  v_existing public.project_version_creation_receipts%ROWTYPE;
  v_version public.project_versions%ROWTYPE;
  v_owner uuid;
  v_lifecycle_state text;
BEGIN
  IF p_project_id IS NULL OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Project ID and idempotency key are required' USING ERRCODE = '22023';
  END IF;

  IF p_title IS NULL OR btrim(p_title) = '' THEN
    RAISE EXCEPTION 'Version title is required' USING ERRCODE = '22023';
  END IF;

  v_request_payload := jsonb_build_object(
    'parent_version_id', p_parent_version_id,
    'branch', COALESCE(p_branch, 'main'),
    'title', p_title,
    'description', p_description,
    'author', COALESCE(p_author, 'user'::public.commit_author),
    'agent_name', p_agent_name,
    'status', COALESCE(p_status, 'draft'::public.commit_status),
    'files', COALESCE(p_files, '[]'::jsonb),
    'rag_context', COALESCE(p_rag_context, '{}'::jsonb)
  );

  SELECT p.user_id INTO v_owner
    FROM public.projects AS p
   WHERE p.id = p_project_id
   FOR UPDATE;

  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Project does not exist' USING ERRCODE = '23503';
  END IF;

  IF p_parent_version_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.project_versions AS parent
     WHERE parent.id = p_parent_version_id
       AND parent.project_id = p_project_id
  ) THEN
    RAISE EXCEPTION 'Parent version does not belong to the requested project'
      USING ERRCODE = '23503';
  END IF;

  SELECT * INTO v_existing
    FROM public.project_version_creation_receipts AS receipt
   WHERE receipt.project_id = p_project_id
     AND receipt.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing.request_payload IS DISTINCT FROM v_request_payload THEN
      RAISE EXCEPTION 'Idempotency key was already used with a different request'
        USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_version
      FROM public.project_versions AS version
     WHERE version.id = v_existing.project_version_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Idempotency receipt references a missing project version'
        USING ERRCODE = '23503';
    END IF;

    RETURN NEXT v_version;
    RETURN;
  END IF;

  v_lifecycle_state := public.lock_principal_lifecycle_state(v_owner);

  IF v_lifecycle_state IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Project owner Principal is not active'
      USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.project_versions (
    project_id, version_number, parent_version_id, branch, title, description,
    author, agent_name, status, files, rag_context
  ) VALUES (
    p_project_id, 0, p_parent_version_id, COALESCE(p_branch, 'main'), p_title,
    p_description, COALESCE(p_author, 'user'::public.commit_author), p_agent_name,
    COALESCE(p_status, 'draft'::public.commit_status),
    COALESCE(p_files, '[]'::jsonb), COALESCE(p_rag_context, '{}'::jsonb)
  )
  RETURNING * INTO v_version;

  INSERT INTO public.project_version_creation_receipts (
    project_id, idempotency_key, request_payload, project_version_id
  ) VALUES (
    p_project_id, p_idempotency_key, v_request_payload, v_version.id
  );

  RETURN NEXT v_version;
END;
$$;

REVOKE ALL ON FUNCTION public.create_project_version(
  uuid, uuid, uuid, text, text, text, public.commit_author, text,
  public.commit_status, jsonb, jsonb
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_project_version(
  uuid, uuid, uuid, text, text, text, public.commit_author, text,
  public.commit_status, jsonb, jsonb
) TO service_role;

-- One internal implementation keeps wallet debit invariants identical for
-- ordinary debits and the narrow, idempotent White Label royalty exception.
CREATE OR REPLACE FUNCTION public.deduct_wallet_atomic_internal(
  p_user_id uuid,
  p_amount integer,
  p_currency text,
  p_type public.transaction_type,
  p_description text,
  p_metadata jsonb
)
RETURNS TABLE(success boolean, new_balance integer, transaction_id uuid, error_message text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_wallet public.user_wallets%ROWTYPE;
  v_new_balance integer;
  v_transaction_id uuid;
  v_existing public.wallet_transactions%ROWTYPE;
  v_idempotency_key text;
  v_metadata jsonb;
  v_lifecycle_state text;
BEGIN
  IF p_user_id IS NULL OR p_amount IS NULL OR p_amount <= 0
     OR p_currency IS NULL OR p_currency <> 'RUB' THEN
    RETURN QUERY SELECT false, 0, NULL::uuid, 'Invalid debit parameters';
    RETURN;
  END IF;

  SELECT * INTO v_wallet
    FROM public.user_wallets
   WHERE user_id = p_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 0, NULL::uuid, 'Wallet not found';
    RETURN;
  END IF;

  v_idempotency_key := NULLIF(COALESCE(
    p_metadata ->> 'idempotency_key',
    p_metadata ->> 'idempotencyKey'
  ), '');

  IF v_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing
      FROM public.wallet_transactions
     WHERE user_id = p_user_id
       AND COALESCE(metadata ->> 'idempotency_key', metadata ->> 'idempotencyKey') = v_idempotency_key
     LIMIT 1;

    IF FOUND THEN
      IF v_existing.amount <> p_amount
         OR v_existing.currency <> p_currency
         OR v_existing.type <> p_type THEN
        RETURN QUERY SELECT false, v_wallet.balance, v_existing.id,
          'Idempotency key conflicts with a different debit';
      ELSE
        RETURN QUERY SELECT true, v_wallet.balance, v_existing.id, NULL::text;
      END IF;
      RETURN;
    END IF;
    v_metadata := COALESCE(p_metadata, '{}'::jsonb)
      || jsonb_build_object('idempotency_key', v_idempotency_key);
  ELSE
    v_metadata := COALESCE(p_metadata, '{}'::jsonb);
  END IF;

  SELECT lifecycle.state INTO v_lifecycle_state
    FROM public.principal_lifecycle AS lifecycle
   WHERE lifecycle.principal_id = p_user_id
   FOR SHARE;

  IF v_lifecycle_state IS NULL THEN
    RETURN QUERY SELECT false, v_wallet.balance, NULL::uuid, 'Principal lifecycle state unavailable';
    RETURN;
  END IF;

  IF v_lifecycle_state <> 'active' THEN
    RETURN QUERY SELECT false, v_wallet.balance, NULL::uuid, 'Principal is not active';
    RETURN;
  END IF;

  IF v_wallet.is_blocked OR v_wallet.read_only_since IS NOT NULL THEN
    RETURN QUERY SELECT false, v_wallet.balance, NULL::uuid, 'Wallet is restricted';
    RETURN;
  END IF;

  IF v_wallet.balance < p_amount THEN
    RETURN QUERY SELECT false, v_wallet.balance, NULL::uuid, 'Insufficient balance';
    RETURN;
  END IF;

  v_new_balance := v_wallet.balance - p_amount;

  UPDATE public.user_wallets
     SET balance = v_new_balance,
         is_blocked = CASE WHEN v_new_balance = 0 THEN true ELSE is_blocked END,
         blocked_at = CASE WHEN v_new_balance = 0 THEN now() ELSE blocked_at END,
         block_reason = CASE WHEN v_new_balance = 0 THEN 'Нулевой баланс' ELSE block_reason END,
         updated_at = now()
   WHERE user_id = p_user_id;

  INSERT INTO public.wallet_transactions (
    user_id, type, amount, currency, balance_after, description, metadata
  ) VALUES (
    p_user_id, p_type, p_amount, p_currency, v_new_balance,
    p_description, v_metadata
  ) RETURNING id INTO v_transaction_id;

  RETURN QUERY SELECT true, v_new_balance, v_transaction_id, NULL::text;
END;
$$;

REVOKE ALL ON FUNCTION public.deduct_wallet_atomic_internal(
  uuid, integer, text, public.transaction_type, text, jsonb
) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.deduct_wallet_atomic(
  p_user_id uuid,
  p_amount integer,
  p_currency text,
  p_type public.transaction_type,
  p_description text,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS TABLE(success boolean, new_balance integer, transaction_id uuid, error_message text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT * FROM public.deduct_wallet_atomic_internal(
    p_user_id, p_amount, p_currency, p_type, p_description, p_metadata
  );
$$;

REVOKE ALL ON FUNCTION public.deduct_wallet_atomic(
  uuid, integer, text, public.transaction_type, text, jsonb
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deduct_wallet_atomic(
  uuid, integer, text, public.transaction_type, text, jsonb
) TO service_role;

COMMENT ON FUNCTION public.deduct_wallet_atomic(uuid, integer, text, public.transaction_type, text, jsonb)
IS 'User-initiated debit. Locks Principal lifecycle and rejects all new debits unless the Principal is active.';