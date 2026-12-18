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
BEGIN
  IF p_payment_id IS NULL OR p_user_id IS NULL OR p_amount <= 0 OR p_currency <> 'RUB' THEN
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
     OR COALESCE(v_payment.metadata ->> 'payment_type', '') <> p_payment_type THEN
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
    IF p_plan_id NOT IN ('starter', 'pro', 'enterprise') THEN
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
        updated_at = v_now
    WHERE user_id = p_user_id;

    SELECT balance INTO v_balance FROM public.user_wallets WHERE user_id = p_user_id;
    INSERT INTO public.wallet_transactions (
      user_id, type, amount, currency, balance_after, description, metadata
    ) VALUES (
      p_user_id, 'subscription_deduction', p_amount, p_currency, COALESCE(v_balance, 0),
      'Оплата подписки ' || p_plan_id,
      jsonb_build_object('payment_id', p_payment_id, 'plan_id', p_plan_id)
    );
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
