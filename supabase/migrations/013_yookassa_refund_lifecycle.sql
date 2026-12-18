-- Durable YooKassa refund lifecycle and balanced wallet reversals.
-- Provider refunds are reserved locally before the external request and settled
-- only after retrieving the canonical YooKassa refund object.

ALTER TABLE public.user_wallets
  ADD COLUMN IF NOT EXISTS refund_debt integer NOT NULL DEFAULT 0
  CHECK (refund_debt >= 0);

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS refunded_amount integer NOT NULL DEFAULT 0
  CHECK (refunded_amount >= 0 AND refunded_amount <= amount);

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS last_payment_id uuid
  REFERENCES public.payments(id) ON DELETE SET NULL;

-- Existing completed payments were settled only after the payment webhook had
-- retrieved and verified the canonical succeeded object. Preserve that evidence
-- when introducing the explicit provider_status column.
UPDATE public.payments
SET provider_status = 'succeeded'
WHERE status = 'completed'
  AND provider_status IS NULL;

-- Link legacy active subscriptions to their latest matching completed payment.
WITH latest_paid_subscription AS (
  SELECT DISTINCT ON (user_id)
    id, user_id, plan_id
  FROM public.payments
  WHERE status = 'completed'
    AND metadata ->> 'payment_type' = 'subscription'
  ORDER BY user_id, created_at DESC, id DESC
)
UPDATE public.subscriptions AS subscription
SET last_payment_id = latest.id
FROM latest_paid_subscription AS latest
WHERE subscription.user_id = latest.user_id
  AND subscription.plan_id = latest.plan_id
  AND subscription.last_payment_id IS NULL;

CREATE TABLE IF NOT EXISTS public.payment_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  yookassa_refund_id text UNIQUE,
  idempotency_key text NOT NULL,
  provider_idempotence_key text NOT NULL UNIQUE,
  amount integer NOT NULL CHECK (amount > 0),
  currency text NOT NULL DEFAULT 'RUB' CHECK (currency = 'RUB'),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'succeeded', 'canceled')),
  provider_status text,
  reason text,
  failure_reason text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  CONSTRAINT payment_refunds_payment_idempotency_key_uniq
    UNIQUE (payment_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS payment_refunds_payment_status_idx
  ON public.payment_refunds(payment_id, status);

CREATE INDEX IF NOT EXISTS payment_refunds_pending_idx
  ON public.payment_refunds(created_at)
  WHERE status = 'pending';

ALTER TABLE public.payment_refunds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_refunds FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.payment_refunds TO service_role;

DROP TRIGGER IF EXISTS update_payment_refunds_updated_at ON public.payment_refunds;
CREATE TRIGGER update_payment_refunds_updated_at
  BEFORE UPDATE ON public.payment_refunds
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

COMMENT ON COLUMN public.user_wallets.refund_debt IS
  'Outstanding wallet debit created when a provider refund exceeds the available wallet balance; future credits repay it before becoming spendable.';

COMMENT ON COLUMN public.payments.refunded_amount IS
  'Cumulative amount of provider refunds confirmed and atomically settled, in minor currency units.';

COMMENT ON COLUMN public.subscriptions.last_payment_id IS
  'Most recent successfully settled payment that activated this subscription; prevents an old refund from canceling a newer subscription.';

-- When a subscription payment is atomically settled, retain its identity on the
-- subscription row so a later full refund can revoke only that exact paid period.
CREATE OR REPLACE FUNCTION public.link_subscription_payment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'completed'
     AND OLD.status IS DISTINCT FROM NEW.status
     AND COALESCE(NEW.metadata ->> 'payment_type', '') = 'subscription' THEN
    UPDATE public.subscriptions
    SET last_payment_id = NEW.id,
        updated_at = now()
    WHERE user_id = NEW.user_id
      AND plan_id = NEW.plan_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS link_completed_subscription_payment ON public.payments;
CREATE TRIGGER link_completed_subscription_payment
  AFTER UPDATE OF status ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.link_subscription_payment();

REVOKE ALL ON FUNCTION public.link_subscription_payment() FROM PUBLIC, anon, authenticated;

-- Repay refund debt from all future wallet credits before the credit becomes
-- spendable. Preserve independent administrative restrictions.
CREATE OR REPLACE FUNCTION public.apply_refund_debt_to_wallet_credit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_credit integer;
  v_repaid integer;
BEGIN
  IF NEW.balance > OLD.balance AND OLD.refund_debt > 0 THEN
    v_credit := NEW.balance - OLD.balance;
    v_repaid := LEAST(OLD.refund_debt, v_credit);

    NEW.balance := NEW.balance - v_repaid;
    NEW.refund_debt := OLD.refund_debt - v_repaid;

    IF NEW.refund_debt > 0 THEN
      NEW.is_blocked := true;
      NEW.blocked_at := COALESCE(NEW.blocked_at, now());
      IF NOT OLD.is_blocked
         OR NEW.block_reason = 'Нулевой баланс'
         OR NEW.block_reason = 'Задолженность по возврату платежа' THEN
        NEW.block_reason := 'Задолженность по возврату платежа';
      END IF;
    ELSIF OLD.block_reason = 'Задолженность по возврату платежа' THEN
      IF NEW.balance = 0 THEN
        NEW.is_blocked := true;
        NEW.blocked_at := COALESCE(NEW.blocked_at, now());
        NEW.block_reason := 'Нулевой баланс';
      ELSE
        NEW.is_blocked := false;
        NEW.blocked_at := NULL;
        NEW.block_reason := NULL;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS apply_refund_debt_before_wallet_credit ON public.user_wallets;
CREATE TRIGGER apply_refund_debt_before_wallet_credit
  BEFORE UPDATE OF balance ON public.user_wallets
  FOR EACH ROW EXECUTE FUNCTION public.apply_refund_debt_to_wallet_credit();

REVOKE ALL ON FUNCTION public.apply_refund_debt_to_wallet_credit() FROM PUBLIC, anon, authenticated;

-- Credit functions calculate the gross amount before the wallet trigger repays
-- debt. Keep the ledger's balance_after equal to the actual spendable balance.
CREATE OR REPLACE FUNCTION public.sync_credit_ledger_balance_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance integer;
BEGIN
  IF NEW.type IN ('topup', 'partner_commission', 'investment_dividend') THEN
    SELECT balance INTO v_balance
    FROM public.user_wallets
    WHERE user_id = NEW.user_id;

    IF FOUND THEN
      NEW.balance_after := v_balance;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_credit_ledger_balance_after_insert ON public.wallet_transactions;
CREATE TRIGGER sync_credit_ledger_balance_after_insert
  BEFORE INSERT ON public.wallet_transactions
  FOR EACH ROW EXECUTE FUNCTION public.sync_credit_ledger_balance_after();

REVOKE ALL ON FUNCTION public.sync_credit_ledger_balance_after() FROM PUBLIC, anon, authenticated;

-- Make the debt offset visible in the financial history as a separate debit.
-- This keeps gross credits and debt repayment auditable instead of silently
-- reducing the wallet increase.
CREATE OR REPLACE FUNCTION public.record_refund_debt_repayment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.refund_debt < OLD.refund_debt THEN
    INSERT INTO public.wallet_transactions (
      user_id, type, amount, currency, balance_after, description, metadata, created_at
    ) VALUES (
      NEW.user_id,
      'refund',
      OLD.refund_debt - NEW.refund_debt,
      'RUB',
      NEW.balance,
      'Погашение задолженности по возврату платежа',
      jsonb_build_object(
        'refund_debt_repayment', true,
        'debt_before', OLD.refund_debt,
        'debt_after', NEW.refund_debt
      ),
      clock_timestamp()
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS record_refund_debt_repayment_after_wallet_update ON public.user_wallets;
CREATE TRIGGER record_refund_debt_repayment_after_wallet_update
  AFTER UPDATE ON public.user_wallets
  FOR EACH ROW EXECUTE FUNCTION public.record_refund_debt_repayment();

REVOKE ALL ON FUNCTION public.record_refund_debt_repayment() FROM PUBLIC, anon, authenticated;

-- Create or return a reserved refund intent under a lock on the original payment.
-- Pending refunds count against the refundable remainder to prevent concurrent
-- administrators from reserving more than the original captured amount.
CREATE OR REPLACE FUNCTION public.create_yookassa_refund_intent(
  p_payment_id uuid,
  p_amount integer,
  p_idempotency_key text,
  p_provider_idempotence_key text,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment public.payments%ROWTYPE;
  v_refund public.payment_refunds%ROWTYPE;
  v_reserved integer;
  v_payment_type text;
BEGIN
  IF p_payment_id IS NULL
     OR p_amount IS NULL OR p_amount <= 0
     OR p_idempotency_key IS NULL OR length(p_idempotency_key) < 16 OR length(p_idempotency_key) > 64
     OR p_provider_idempotence_key IS NULL OR length(p_provider_idempotence_key) <> 64 THEN
    RAISE EXCEPTION 'Invalid refund intent parameters';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found';
  END IF;

  v_payment_type := COALESCE(v_payment.metadata ->> 'payment_type', '');
  IF v_payment.status <> 'completed'
     OR v_payment.provider_status IS DISTINCT FROM 'succeeded'
     OR v_payment.yookassa_id IS NULL
     OR v_payment.currency <> 'RUB'
     OR v_payment_type NOT IN ('wallet_topup', 'subscription') THEN
    RAISE EXCEPTION 'Payment is not eligible for refund';
  END IF;

  SELECT * INTO v_refund
  FROM public.payment_refunds
  WHERE payment_id = p_payment_id
    AND idempotency_key = p_idempotency_key
  FOR UPDATE;

  IF FOUND THEN
    IF v_refund.amount <> p_amount
       OR v_refund.currency <> v_payment.currency
       OR v_refund.provider_idempotence_key <> p_provider_idempotence_key THEN
      RAISE EXCEPTION 'Refund idempotency key conflicts with a different request';
    END IF;
    RETURN to_jsonb(v_refund);
  END IF;

  SELECT COALESCE(SUM(amount), 0)
  INTO v_reserved
  FROM public.payment_refunds
  WHERE payment_id = p_payment_id
    AND status IN ('pending', 'succeeded');

  v_reserved := GREATEST(v_reserved, v_payment.refunded_amount);
  IF v_reserved + p_amount < v_payment.amount AND p_amount < 100 THEN
    RAISE EXCEPTION 'Partial refund amount must be at least 1 RUB';
  END IF;
  IF v_reserved + p_amount > v_payment.amount THEN
    RAISE EXCEPTION 'Refund amount exceeds the unrefunded payment remainder';
  END IF;

  INSERT INTO public.payment_refunds (
    payment_id, idempotency_key, provider_idempotence_key,
    amount, currency, reason, metadata
  ) VALUES (
    p_payment_id, p_idempotency_key, p_provider_idempotence_key,
    p_amount, v_payment.currency, NULLIF(trim(p_reason), ''),
    jsonb_build_object(
      'payment_type', v_payment_type,
      'full_refund', (v_reserved + p_amount = v_payment.amount)
    )
  )
  RETURNING * INTO v_refund;

  RETURN to_jsonb(v_refund);
END;
$$;

REVOKE ALL ON FUNCTION public.create_yookassa_refund_intent(uuid, integer, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_yookassa_refund_intent(uuid, integer, text, text, text) TO service_role;

-- Settle a canonical successful YooKassa refund exactly once. Wallet top-ups are
-- reversed against available funds; any shortfall becomes non-spendable refund
-- debt, repaid by future credits. Subscription refunds revoke only the period
-- linked to the refunded payment. Referral commissions are reversed pro-rata.
CREATE OR REPLACE FUNCTION public.process_yookassa_refund(
  p_refund_intent_id uuid,
  p_yookassa_refund_id text,
  p_provider_payment_id text,
  p_amount integer,
  p_currency text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_refund public.payment_refunds%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_wallet public.user_wallets%ROWTYPE;
  v_partner_wallet public.user_wallets%ROWTYPE;
  v_commission_tx public.wallet_transactions%ROWTYPE;
  v_payment_type text;
  v_new_refunded_amount integer;
  v_debit integer;
  v_debt_added integer;
  v_new_balance integer;
  v_new_debt integer;
  v_already_reversed integer;
  v_target_reversed integer;
  v_commission_reversal integer;
  v_subscription_user uuid;
  v_payment_id uuid;
BEGIN
  IF p_refund_intent_id IS NULL
     OR p_yookassa_refund_id IS NULL
     OR p_provider_payment_id IS NULL
     OR p_amount IS NULL OR p_amount <= 0
     OR p_currency IS NULL OR p_currency <> 'RUB' THEN
    RAISE EXCEPTION 'Invalid refund settlement parameters';
  END IF;

  -- Use the same lock order as create_yookassa_refund_intent:
  -- original payment first, refund intent second. This prevents a deadlock
  -- between a retry reserving an intent and a webhook settling that intent.
  SELECT payment_id INTO v_payment_id
  FROM public.payment_refunds
  WHERE id = p_refund_intent_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Refund intent not found';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = v_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original payment not found for refund';
  END IF;

  SELECT * INTO v_refund
  FROM public.payment_refunds
  WHERE id = p_refund_intent_id
  FOR UPDATE;

  IF NOT FOUND OR v_refund.payment_id <> v_payment.id THEN
    RAISE EXCEPTION 'Refund intent payment link changed';
  END IF;

  IF v_refund.status = 'succeeded' THEN
    RETURN false;
  END IF;

  IF v_refund.status <> 'pending'
     OR v_refund.yookassa_refund_id IS DISTINCT FROM p_yookassa_refund_id
     OR v_refund.amount <> p_amount
     OR v_refund.currency <> p_currency THEN
    RAISE EXCEPTION 'Refund data mismatch or refund is not pending';
  END IF;

  IF v_payment.yookassa_id IS DISTINCT FROM p_provider_payment_id
     OR v_payment.currency <> p_currency
     OR v_payment.status NOT IN ('completed', 'refunded')
     OR v_payment.provider_status IS DISTINCT FROM 'succeeded'
     OR v_payment.refunded_amount + p_amount > v_payment.amount THEN
    RAISE EXCEPTION 'Original payment is not eligible for this refund settlement';
  END IF;

  v_payment_type := COALESCE(v_payment.metadata ->> 'payment_type', '');
  v_new_refunded_amount := v_payment.refunded_amount + p_amount;

  IF v_payment_type = 'wallet_topup' THEN
    SELECT * INTO v_wallet
    FROM public.user_wallets
    WHERE user_id = v_payment.user_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Wallet not found for refunded top-up';
    END IF;

    v_debit := LEAST(v_wallet.balance, p_amount);
    v_debt_added := p_amount - v_debit;
    v_new_balance := v_wallet.balance - v_debit;
    v_new_debt := v_wallet.refund_debt + v_debt_added;

    UPDATE public.user_wallets
    SET balance = v_new_balance,
        refund_debt = v_new_debt,
        is_blocked = CASE WHEN v_new_debt > 0 THEN true ELSE is_blocked END,
        blocked_at = CASE WHEN v_new_debt > 0 THEN COALESCE(blocked_at, now()) ELSE blocked_at END,
        block_reason = CASE
          WHEN v_new_debt > 0
            AND (NOT is_blocked OR block_reason = 'Нулевой баланс' OR block_reason = 'Задолженность по возврату платежа')
          THEN 'Задолженность по возврату платежа'
          ELSE block_reason
        END,
        updated_at = now()
    WHERE user_id = v_payment.user_id;

    INSERT INTO public.wallet_transactions (
      user_id, type, amount, currency, balance_after, description, metadata
    ) VALUES (
      v_payment.user_id, 'refund', p_amount, p_currency, v_new_balance,
      'Возврат пополнения кошелька',
      jsonb_build_object(
        'payment_id', v_payment.yookassa_id,
        'refund_id', p_yookassa_refund_id,
        'refund_intent_id', v_refund.id,
        'debited_from_wallet', v_debit,
        'refund_debt_added', v_debt_added
      )
    );

  ELSIF v_payment_type = 'subscription' THEN
    SELECT * INTO v_wallet
    FROM public.user_wallets
    WHERE user_id = v_payment.user_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Wallet not found for refunded subscription';
    END IF;

    INSERT INTO public.wallet_transactions (
      user_id, type, amount, currency, balance_after, description, metadata
    ) VALUES (
      v_payment.user_id, 'refund', p_amount, p_currency, v_wallet.balance,
      'Возврат оплаты подписки',
      jsonb_build_object(
        'payment_id', v_payment.yookassa_id,
        'refund_id', p_yookassa_refund_id,
        'refund_intent_id', v_refund.id,
        'payment_type', 'subscription'
      )
    );

    -- A full refund cancels only the subscription period activated by this payment.
    IF v_new_refunded_amount = v_payment.amount THEN
      UPDATE public.subscriptions
      SET status = 'cancelled',
          cancel_at_period_end = false,
          updated_at = now()
      WHERE user_id = v_payment.user_id
        AND last_payment_id = v_payment.id
        AND status = 'active'
      RETURNING user_id INTO v_subscription_user;

      IF FOUND THEN
        UPDATE public.user_wallets
        SET subscription_tier = 'starter',
            subscription_next_billing_date = NULL,
            updated_at = now()
        WHERE user_id = v_subscription_user;
      END IF;

      UPDATE public.subscription_history
      SET status = 'refunded'
      WHERE transaction_id IN (
        SELECT id
        FROM public.wallet_transactions
        WHERE user_id = v_payment.user_id
          AND type = 'subscription_deduction'
          AND metadata ->> 'payment_id' = v_payment.yookassa_id
      );
    ELSE
      UPDATE public.subscription_history
      SET status = 'partially_refunded'
      WHERE transaction_id IN (
        SELECT id
        FROM public.wallet_transactions
        WHERE user_id = v_payment.user_id
          AND type = 'subscription_deduction'
          AND metadata ->> 'payment_id' = v_payment.yookassa_id
      );
    END IF;

    -- Reverse the earned partner commission proportionally to the cumulative
    -- refunded share. The cumulative target avoids rounding drift across partial refunds.
    FOR v_commission_tx IN
      SELECT *
      FROM public.wallet_transactions
      WHERE type = 'partner_commission'
        AND metadata ->> 'payment_id' = v_payment.yookassa_id
      ORDER BY user_id, id
    LOOP
      SELECT COALESCE(SUM(amount), 0)
      INTO v_already_reversed
      FROM public.wallet_transactions
      WHERE user_id = v_commission_tx.user_id
        AND type = 'refund'
        AND metadata ->> 'commission_reversal_of' = v_commission_tx.id::text;

      v_target_reversed := round(
        v_commission_tx.amount::numeric * v_new_refunded_amount::numeric / v_payment.amount::numeric
      )::integer;
      v_commission_reversal := GREATEST(v_target_reversed - v_already_reversed, 0);

      IF v_commission_reversal > 0 THEN
        SELECT * INTO v_partner_wallet
        FROM public.user_wallets
        WHERE user_id = v_commission_tx.user_id
        FOR UPDATE;

        IF NOT FOUND THEN
          RAISE EXCEPTION 'Partner wallet not found for commission reversal';
        END IF;

        v_debit := LEAST(v_partner_wallet.balance, v_commission_reversal);
        v_debt_added := v_commission_reversal - v_debit;
        v_new_balance := v_partner_wallet.balance - v_debit;
        v_new_debt := v_partner_wallet.refund_debt + v_debt_added;

        UPDATE public.user_wallets
        SET balance = v_new_balance,
            refund_debt = v_new_debt,
            is_blocked = CASE WHEN v_new_debt > 0 THEN true ELSE is_blocked END,
            blocked_at = CASE WHEN v_new_debt > 0 THEN COALESCE(blocked_at, now()) ELSE blocked_at END,
            block_reason = CASE
              WHEN v_new_debt > 0
                AND (NOT is_blocked OR block_reason = 'Нулевой баланс' OR block_reason = 'Задолженность по возврату платежа')
              THEN 'Задолженность по возврату платежа'
              ELSE block_reason
            END,
            updated_at = now()
        WHERE user_id = v_commission_tx.user_id;

        INSERT INTO public.wallet_transactions (
          user_id, type, amount, currency, balance_after, description, metadata
        ) VALUES (
          v_commission_tx.user_id, 'refund', v_commission_reversal, p_currency, v_new_balance,
          'Корректировка партнёрской комиссии после возврата платежа',
          jsonb_build_object(
            'payment_id', v_payment.yookassa_id,
            'refund_id', p_yookassa_refund_id,
            'refund_intent_id', v_refund.id,
            'commission_reversal_of', v_commission_tx.id,
            'refund_debt_added', v_debt_added
          )
        );

        UPDATE public.partner_referrals
        SET lifetime_earnings = GREATEST(lifetime_earnings - v_commission_reversal, 0)
        WHERE partner_id = v_commission_tx.user_id
          AND referred_user_id = NULLIF(v_commission_tx.metadata ->> 'referred_user_id', '')::uuid;
      END IF;
    END LOOP;
  ELSE
    RAISE EXCEPTION 'Unsupported payment type for refund';
  END IF;

  UPDATE public.payments
  SET refunded_amount = v_new_refunded_amount,
      status = CASE
        WHEN v_new_refunded_amount = amount THEN 'refunded'::public.payment_status
        ELSE 'completed'::public.payment_status
      END,
      metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('last_refund_processed_at', now()),
      updated_at = now()
  WHERE id = v_payment.id;

  UPDATE public.payment_refunds
  SET status = 'succeeded',
      provider_status = 'succeeded',
      processed_at = now(),
      updated_at = now()
  WHERE id = v_refund.id;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.process_yookassa_refund(uuid, text, text, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_yookassa_refund(uuid, text, text, integer, text) TO service_role;

-- Keep the return value of atomic credits aligned with the actual balance after
-- any refund-debt repayment performed by the wallet trigger.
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

  SELECT balance INTO v_new_balance
  FROM public.user_wallets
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
