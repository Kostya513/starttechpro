-- P0 security and payment integrity hardening
-- New migration; preserves historical financial records.

-- Users must never be able to mutate wallet balances or administrative lock flags.
DROP POLICY IF EXISTS "Users update own wallet" ON public.user_wallets;

-- Consent evidence and document versions are populated by the auth.users trigger,
-- not by a browser service-role client or a client-supplied timestamp.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS accepted_offer_version text,
  ADD COLUMN IF NOT EXISTS accepted_privacy_version text,
  ADD COLUMN IF NOT EXISTS accepted_newsletter_version text;

CREATE OR REPLACE FUNCTION public.handle_new_user_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (
    id, full_name, email, accepted_offer_at, accepted_privacy_at,
    accepted_newsletter_at, accepted_offer_version, accepted_privacy_version,
    accepted_newsletter_version, created_at, updated_at
  ) VALUES (
    NEW.id,
    NEW.raw_user_meta_data ->> 'full_name',
    NEW.email,
    CASE WHEN NEW.raw_user_meta_data ->> 'accepted_offer' = 'true' THEN now() END,
    CASE WHEN NEW.raw_user_meta_data ->> 'accepted_privacy' = 'true' THEN now() END,
    CASE WHEN NEW.raw_user_meta_data ->> 'accepted_newsletter' = 'true' THEN now() END,
    CASE WHEN NEW.raw_user_meta_data ->> 'accepted_offer' = 'true' THEN NEW.raw_user_meta_data ->> 'consent_version' END,
    CASE WHEN NEW.raw_user_meta_data ->> 'accepted_privacy' = 'true' THEN NEW.raw_user_meta_data ->> 'consent_version' END,
    CASE WHEN NEW.raw_user_meta_data ->> 'accepted_newsletter' = 'true' THEN NEW.raw_user_meta_data ->> 'consent_version' END,
    now(), now()
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    email = EXCLUDED.email,
    accepted_offer_at = COALESCE(public.profiles.accepted_offer_at, EXCLUDED.accepted_offer_at),
    accepted_privacy_at = COALESCE(public.profiles.accepted_privacy_at, EXCLUDED.accepted_privacy_at),
    accepted_newsletter_at = COALESCE(public.profiles.accepted_newsletter_at, EXCLUDED.accepted_newsletter_at),
    accepted_offer_version = COALESCE(public.profiles.accepted_offer_version, EXCLUDED.accepted_offer_version),
    accepted_privacy_version = COALESCE(public.profiles.accepted_privacy_version, EXCLUDED.accepted_privacy_version),
    accepted_newsletter_version = COALESCE(public.profiles.accepted_newsletter_version, EXCLUDED.accepted_newsletter_version),
    updated_at = now();

  RETURN NEW;
END;
$$;

-- Record payment purpose in metadata and enforce one ledger entry per provider payment.
-- Payment processing is serialized by locking the canonical payments row.
-- No ledger uniqueness index is added here because historical duplicate metadata
-- must be reconciled explicitly before enforcing a new uniqueness constraint.

CREATE OR REPLACE FUNCTION public.process_yookassa_payment(
  p_payment_id text,
  p_user_id uuid,
  p_amount integer,
  p_currency text,
  p_payment_type text,
  p_plan_id text DEFAULT NULL,
  p_payment_method text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment public.payments%ROWTYPE;
  v_wallet public.user_wallets%ROWTYPE;
  v_balance integer;
  v_now timestamptz := now();
  v_period_end timestamptz;
  v_transaction_id uuid;
  v_referral record;
  v_commission integer;
  v_partner_wallet public.user_wallets%ROWTYPE;
  v_partner_balance integer;
BEGIN
  IF p_payment_id IS NULL OR p_user_id IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_currency IS NULL OR p_currency <> 'RUB' THEN
    RAISE EXCEPTION 'Invalid payment parameters';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE yookassa_id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment is not registered';
  END IF;

  IF v_payment.user_id <> p_user_id
     OR v_payment.amount <> p_amount
     OR v_payment.currency <> p_currency
     OR COALESCE(v_payment.metadata ->> 'payment_type', '') <> p_payment_type
     OR COALESCE(v_payment.plan_id, '') <> COALESCE(p_plan_id, '') THEN
    RAISE EXCEPTION 'Payment data mismatch';
  END IF;

  IF v_payment.status = 'completed' THEN
    RETURN false;
  END IF;

  IF v_payment.status <> 'pending' THEN
    RAISE EXCEPTION 'Payment is not pending';
  END IF;

  IF p_payment_type = 'wallet_topup' THEN
    SELECT * INTO v_wallet FROM public.user_wallets WHERE user_id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Wallet not found'; END IF;

    v_balance := v_wallet.balance + p_amount;
    -- A payment adds funds only. It must never silently lift an administrative
    -- restriction or restore access to an account that was blocked for another reason.
    UPDATE public.user_wallets
    SET balance = v_balance,
        is_blocked = CASE WHEN block_reason = 'Нулевой баланс' THEN false ELSE is_blocked END,
        blocked_at = CASE WHEN block_reason = 'Нулевой баланс' THEN NULL ELSE blocked_at END,
        block_reason = CASE WHEN block_reason = 'Нулевой баланс' THEN NULL ELSE block_reason END,
        read_only_since = CASE WHEN NOT is_blocked OR block_reason = 'Нулевой баланс' THEN NULL ELSE read_only_since END,
        updated_at = v_now
    WHERE user_id = p_user_id;

    INSERT INTO public.wallet_transactions (
      user_id, type, amount, currency, balance_after, description, metadata
    ) VALUES (
      p_user_id, 'topup', p_amount, p_currency, v_balance,
      'Пополнение кошелька',
      jsonb_build_object('payment_id', p_payment_id, 'payment_method', COALESCE(p_payment_method, 'unknown'))
    );

  ELSIF p_payment_type = 'subscription' THEN
    IF p_plan_id IS NULL OR p_plan_id NOT IN ('starter', 'pro', 'enterprise') THEN
      RAISE EXCEPTION 'Invalid subscription plan';
    END IF;

    v_period_end := v_now + interval '1 month';
    INSERT INTO public.subscriptions (
      user_id, plan_id, status, current_period_start, current_period_end
    ) VALUES (p_user_id, p_plan_id, 'active', v_now, v_period_end)
    ON CONFLICT (user_id) DO UPDATE SET
      plan_id = EXCLUDED.plan_id,
      status = 'active',
      current_period_start = EXCLUDED.current_period_start,
      current_period_end = EXCLUDED.current_period_end,
      updated_at = v_now;

    UPDATE public.user_wallets
    SET subscription_tier = p_plan_id::subscription_tier,
        subscription_next_billing_date = v_period_end,
        is_blocked = CASE WHEN block_reason = 'Нулевой баланс' THEN false ELSE is_blocked END,
        blocked_at = CASE WHEN block_reason = 'Нулевой баланс' THEN NULL ELSE blocked_at END,
        block_reason = CASE WHEN block_reason = 'Нулевой баланс' THEN NULL ELSE block_reason END,
        read_only_since = CASE WHEN NOT is_blocked OR block_reason = 'Нулевой баланс' THEN NULL ELSE read_only_since END,
        updated_at = v_now
    WHERE user_id = p_user_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Wallet not found';
    END IF;

    SELECT balance INTO v_balance FROM public.user_wallets WHERE user_id = p_user_id;
    INSERT INTO public.wallet_transactions (
      user_id, type, amount, currency, balance_after, description, metadata
    ) VALUES (
      p_user_id, 'subscription_deduction', p_amount, p_currency, COALESCE(v_balance, 0),
      'Оплата подписки ' || p_plan_id,
      jsonb_build_object('payment_id', p_payment_id, 'plan_id', p_plan_id)
    ) RETURNING id INTO v_transaction_id;

    INSERT INTO public.subscription_history (
      user_id, tier, amount, period_start, period_end, status, transaction_id
    ) VALUES (
      p_user_id, p_plan_id::subscription_tier, p_amount, v_now, v_period_end, 'active', v_transaction_id
    );

    -- Partner reward is settled in the same transaction as the subscription payment.
    -- The payments row lock makes duplicate webhook deliveries harmless.
    SELECT partner_id, commission_rate
      INTO v_referral
    FROM public.partner_referrals
    WHERE referred_user_id = p_user_id
      AND status = 'active'
      AND partner_id <> p_user_id
    ORDER BY created_at ASC
    LIMIT 1
    FOR UPDATE;

    IF FOUND THEN
      v_commission := round(p_amount * v_referral.commission_rate / 100.0)::integer;
      IF v_commission > 0 THEN
        SELECT * INTO v_partner_wallet
        FROM public.user_wallets
        WHERE user_id = v_referral.partner_id
        FOR UPDATE;

        IF NOT FOUND THEN
          RAISE EXCEPTION 'Partner wallet not found';
        END IF;

        v_partner_balance := v_partner_wallet.balance + v_commission;
        UPDATE public.user_wallets
        SET balance = v_partner_balance,
            is_blocked = CASE WHEN block_reason = 'Нулевой баланс' THEN false ELSE is_blocked END,
            blocked_at = CASE WHEN block_reason = 'Нулевой баланс' THEN NULL ELSE blocked_at END,
            block_reason = CASE WHEN block_reason = 'Нулевой баланс' THEN NULL ELSE block_reason END,
            read_only_since = CASE WHEN NOT is_blocked OR block_reason = 'Нулевой баланс' THEN NULL ELSE read_only_since END,
            updated_at = v_now
        WHERE user_id = v_referral.partner_id;

        INSERT INTO public.wallet_transactions (
          user_id, type, amount, currency, balance_after, description, metadata
        ) VALUES (
          v_referral.partner_id, 'partner_commission', v_commission, p_currency,
          v_partner_balance, 'Партнёрская комиссия за оплату подписки',
          jsonb_build_object(
            'payment_id', p_payment_id,
            'referred_user_id', p_user_id,
            'commission_rate', v_referral.commission_rate
          )
        );

        UPDATE public.partner_referrals
        SET lifetime_earnings = lifetime_earnings + v_commission
        WHERE partner_id = v_referral.partner_id
          AND referred_user_id = p_user_id;
      END IF;
    END IF;
  ELSE
    RAISE EXCEPTION 'Unsupported payment type';
  END IF;

  UPDATE public.payments
  SET status = 'completed',
      payment_method = p_payment_method,
      metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('processed_at', v_now)
  WHERE yookassa_id = p_payment_id;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.process_yookassa_payment(text, uuid, integer, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_yookassa_payment(text, uuid, integer, text, text, text, text) TO service_role;

-- Users may edit ordinary profile fields, but never consent evidence.
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (full_name, phone) ON public.profiles TO authenticated;


-- Project rows are created by the customer API, but lifecycle, deployment,
-- billing and moderation fields are server-managed and must not be client-writable.
DROP POLICY IF EXISTS "Users update own projects" ON public.projects;
REVOKE INSERT, UPDATE ON public.projects FROM authenticated;
GRANT INSERT (user_id, name, type, description) ON public.projects TO authenticated;


-- Atomic wallet debit: lock, validate, update balance and append ledger in one transaction.
CREATE OR REPLACE FUNCTION public.deduct_wallet_atomic(
  p_user_id uuid,
  p_amount integer,
  p_currency text,
  p_type public.transaction_type,
  p_description text,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS TABLE(success boolean, new_balance integer, transaction_id uuid, error_message text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wallet public.user_wallets%ROWTYPE;
  v_new_balance integer;
  v_transaction_id uuid;
  v_existing public.wallet_transactions%ROWTYPE;
  v_idempotency_key text;
  v_metadata jsonb;
BEGIN
  IF p_user_id IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_currency IS NULL OR p_currency <> 'RUB' THEN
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
        RETURN QUERY SELECT false, v_wallet.balance, v_existing.id, 'Idempotency key conflicts with a different debit';
      ELSE
        RETURN QUERY SELECT true, v_wallet.balance, v_existing.id, NULL::text;
      END IF;
      RETURN;
    END IF;
    v_metadata := COALESCE(p_metadata, '{}'::jsonb) || jsonb_build_object('idempotency_key', v_idempotency_key);
  ELSE
    v_metadata := COALESCE(p_metadata, '{}'::jsonb);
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

REVOKE ALL ON FUNCTION public.deduct_wallet_atomic(uuid, integer, text, public.transaction_type, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deduct_wallet_atomic(uuid, integer, text, public.transaction_type, text, jsonb) TO service_role;

-- Atomic wallet credit with idempotency for partner and internal credits.
CREATE OR REPLACE FUNCTION public.credit_wallet_atomic(
  p_user_id uuid,
  p_amount integer,
  p_currency text,
  p_description text,
  p_idempotency_key text,
  p_metadata jsonb DEFAULT '{}'::jsonb,
  p_type public.transaction_type DEFAULT 'topup'
)
RETURNS TABLE(success boolean, new_balance integer, transaction_id uuid, error_message text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wallet public.user_wallets%ROWTYPE;
  v_existing public.wallet_transactions%ROWTYPE;
  v_new_balance integer;
  v_transaction_id uuid;
  v_metadata jsonb;
BEGIN
  IF p_user_id IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_currency IS NULL OR p_currency <> 'RUB'
     OR p_idempotency_key IS NULL OR length(p_idempotency_key) < 8 THEN
    RETURN QUERY SELECT false, 0, NULL::uuid, 'Invalid credit parameters';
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

  SELECT * INTO v_existing
  FROM public.wallet_transactions
  WHERE user_id = p_user_id
    AND metadata ->> 'idempotency_key' = p_idempotency_key
  LIMIT 1;

  IF FOUND THEN
    IF v_existing.amount <> p_amount
       OR v_existing.currency <> p_currency
       OR v_existing.type <> p_type THEN
      RETURN QUERY SELECT false, v_wallet.balance, v_existing.id, 'Idempotency key conflicts with a different credit';
    ELSE
      RETURN QUERY SELECT true, v_wallet.balance, v_existing.id, NULL::text;
    END IF;
    RETURN;
  END IF;

  v_new_balance := v_wallet.balance + p_amount;
  v_metadata := COALESCE(p_metadata, '{}'::jsonb) || jsonb_build_object('idempotency_key', p_idempotency_key);

  UPDATE public.user_wallets
  SET balance = v_new_balance,
      is_blocked = CASE WHEN block_reason = 'Нулевой баланс' THEN false ELSE is_blocked END,
      blocked_at = CASE WHEN block_reason = 'Нулевой баланс' THEN NULL ELSE blocked_at END,
      block_reason = CASE WHEN block_reason = 'Нулевой баланс' THEN NULL ELSE block_reason END,
      read_only_since = CASE WHEN NOT is_blocked OR block_reason = 'Нулевой баланс' THEN NULL ELSE read_only_since END,
      updated_at = now()
  WHERE user_id = p_user_id;

  INSERT INTO public.wallet_transactions (
    user_id, type, amount, currency, balance_after, description, metadata
  ) VALUES (
    p_user_id, p_type, p_amount, p_currency, v_new_balance,
    p_description, v_metadata
  ) RETURNING id INTO v_transaction_id;

  IF p_type = 'partner_commission' THEN
    IF NULLIF(p_metadata ->> 'referredUserId', '') IS NULL THEN
      RAISE EXCEPTION 'Partner commission requires referred user ID';
    END IF;

    UPDATE public.partner_referrals
    SET lifetime_earnings = lifetime_earnings + p_amount
    WHERE partner_id = p_user_id
      AND referred_user_id = (p_metadata ->> 'referredUserId')::uuid;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Partner referral record not found for commission';
    END IF;
  END IF;

  RETURN QUERY SELECT true, v_new_balance, v_transaction_id, NULL::text;
END;
$$;

REVOKE ALL ON FUNCTION public.credit_wallet_atomic(uuid, integer, text, text, text, jsonb, public.transaction_type) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_wallet_atomic(uuid, integer, text, text, text, jsonb, public.transaction_type) TO service_role;

-- The server payment APIs use service_role; browsers must not forge payment rows.
DROP POLICY IF EXISTS "Users insert own payments" ON public.payments;
REVOKE INSERT, UPDATE ON public.payments FROM authenticated;

-- Ticket creation may set content only. Status and priority remain server-controlled.
REVOKE INSERT, UPDATE ON public.support_tickets FROM authenticated;
GRANT INSERT (user_id, subject, message, category) ON public.support_tickets TO authenticated;
