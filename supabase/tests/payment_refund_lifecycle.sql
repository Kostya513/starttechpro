\set ON_ERROR_STOP on

-- Auth triggers create each user's profile, wallet and starter subscription.
-- The CI fixture script issues email-bound server-side consent intents first.
-- These inserts still pass through the production Auth trigger and consume each
-- one-time token atomically; no trigger or security check is bypassed.
INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES
  ('10000000-0000-4000-8000-000000000001', 'ci-partner@example.test',
   jsonb_build_object('full_name', 'CI Partner', 'stp_consent_intent', 'ci-payment-partner-consent-token-v1')),
  ('10000000-0000-4000-8000-000000000002', 'ci-payer@example.test',
   jsonb_build_object('full_name', 'CI Payer', 'stp_consent_intent', 'ci-payment-payer-consent-token-v1'));

DO $$
DECLARE
  v_payer uuid := '10000000-0000-4000-8000-000000000002';
  v_partner uuid := '10000000-0000-4000-8000-000000000001';
  v_wallet_payment uuid;
  v_full_wallet_payment uuid;
  v_subscription_payment uuid;
  v_refund_id uuid;
  v_duplicate_refund_id uuid;
  v_success boolean;
  v_balance integer;
  v_debt integer;
  v_blocked boolean;
  v_repaid integer;
  v_refund_ledger integer;
  v_partner_balance integer;
  v_partner_earnings integer;
  v_subscription_status public.subscription_status;
  v_tier public.subscription_tier;
  v_payment_status public.payment_status;
  v_refunded_amount integer;
  v_full_refund boolean;
  v_cumulative_full_refund boolean;
  v_rejected boolean;
BEGIN
  -- Wallet top-up: spend most of the funds, then refund more than the remainder.
  INSERT INTO public.payments (
    user_id, yookassa_id, amount, currency, status, metadata
  ) VALUES (
    v_payer, 'ci-wallet-payment', 10000, 'RUB', 'pending',
    jsonb_build_object('payment_type', 'wallet_topup')
  )
  RETURNING id INTO v_wallet_payment;

  v_success := public.process_yookassa_payment(
    'ci-wallet-payment', v_payer, 10000, 'RUB', 'wallet_topup', NULL, NULL
  );
  IF NOT v_success THEN
    RAISE EXCEPTION 'Initial wallet payment did not settle';
  END IF;

  UPDATE public.payments
  SET provider_status = 'succeeded'
  WHERE id = v_wallet_payment;

  SELECT success INTO v_success
  FROM public.deduct_wallet_atomic(
    v_payer, 8000, 'RUB', 'infrastructure_purchase'::public.transaction_type,
    'CI test spend', jsonb_build_object('idempotency_key', 'ci-debit-key-001')
  );
  IF NOT v_success THEN
    RAISE EXCEPTION 'Wallet debit failed';
  END IF;

  SELECT (public.create_yookassa_refund_intent(
    v_wallet_payment, 5000, 'wallet-refund-key-001', repeat('a', 64), 'CI partial top-up refund'
  ) ->> 'id')::uuid INTO v_refund_id;

  UPDATE public.payment_refunds
  SET yookassa_refund_id = 'ci-wallet-refund',
      provider_status = 'succeeded'
  WHERE id = v_refund_id;

  v_success := public.process_yookassa_refund(
    v_refund_id, 'ci-wallet-refund', 'ci-wallet-payment', 5000, 'RUB'
  );
  IF NOT v_success THEN
    RAISE EXCEPTION 'Wallet refund did not settle';
  END IF;

  SELECT balance, refund_debt, is_blocked
  INTO v_balance, v_debt, v_blocked
  FROM public.user_wallets
  WHERE user_id = v_payer;

  IF v_balance <> 0 OR v_debt <> 3000 OR NOT v_blocked THEN
    RAISE EXCEPTION 'Insufficient-wallet refund did not create the expected debt: balance %, debt %, blocked %',
      v_balance, v_debt, v_blocked;
  END IF;

  -- Repeated successful refund notifications must be idempotent.
  v_success := public.process_yookassa_refund(
    v_refund_id, 'ci-wallet-refund', 'ci-wallet-payment', 5000, 'RUB'
  );
  IF v_success THEN
    RAISE EXCEPTION 'Duplicate refund settlement was processed twice';
  END IF;

  -- A partial refund smaller than one ruble must be rejected before reservation.
  v_rejected := false;
  BEGIN
    PERFORM public.create_yookassa_refund_intent(
      v_wallet_payment, 50, 'wallet-refund-small-001', repeat('d', 64), 'Below minimum partial refund'
    );
  EXCEPTION WHEN raise_exception THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'Sub-ruble partial refund was not rejected';
  END IF;

  -- Future credits repay refund debt before becoming spendable.
  SELECT success, new_balance INTO v_success, v_balance
  FROM public.credit_wallet_atomic(
    v_payer, 2000, 'RUB', 'CI debt repayment', 'ci-credit-key-001', '{}'::jsonb
  );
  IF NOT v_success OR v_balance <> 0 THEN
    RAISE EXCEPTION 'First debt repayment did not consume the credit';
  END IF;

  SELECT success, new_balance INTO v_success, v_balance
  FROM public.credit_wallet_atomic(
    v_payer, 1500, 'RUB', 'CI debt repayment completion', 'ci-credit-key-002', '{}'::jsonb
  );
  IF NOT v_success OR v_balance <> 500 THEN
    RAISE EXCEPTION 'Final debt repayment did not restore only the excess credit';
  END IF;

  SELECT refund_debt, is_blocked INTO v_debt, v_blocked
  FROM public.user_wallets
  WHERE user_id = v_payer;

  IF v_debt <> 0 OR v_blocked THEN
    RAISE EXCEPTION 'Wallet was not restored after refund debt repayment';
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_repaid
  FROM public.wallet_transactions
  WHERE user_id = v_payer
    AND type = 'refund_debt_repayment'
    AND metadata ->> 'refund_debt_repayment' = 'true';

  IF v_repaid <> 3000 THEN
    RAISE EXCEPTION 'Refund debt repayment ledger does not balance: %', v_repaid;
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_refund_ledger
  FROM public.wallet_transactions
  WHERE user_id = v_payer
    AND type = 'refund'
    AND metadata ->> 'payment_id' = 'ci-wallet-payment';

  IF v_refund_ledger <> 5000 THEN
    RAISE EXCEPTION 'Refund ledger double-counted debt repayments: %', v_refund_ledger;
  END IF;

  -- Paying refund debt must never clear an unrelated administrative restriction.
  UPDATE public.user_wallets
  SET refund_debt = 100,
      is_blocked = true,
      blocked_at = now(),
      block_reason = 'Administrative fraud review'
  WHERE user_id = v_payer;

  UPDATE public.user_wallets
  SET balance = balance + 200
  WHERE user_id = v_payer;

  SELECT balance, refund_debt, is_blocked INTO v_balance, v_debt, v_blocked
  FROM public.user_wallets
  WHERE user_id = v_payer;

  IF v_balance <> 600 OR v_debt <> 0 OR NOT v_blocked
     OR (SELECT block_reason FROM public.user_wallets WHERE user_id = v_payer) <> 'Administrative fraud review' THEN
    RAISE EXCEPTION 'Refund debt repayment cleared or altered an independent administrative restriction';
  END IF;

  -- Restore the test account before exercising subscription settlement.
  UPDATE public.user_wallets
  SET is_blocked = false, blocked_at = NULL, block_reason = NULL
  WHERE user_id = v_payer;

  -- A repeated client idempotency key resolves to the original refund intent.
  SELECT (public.create_yookassa_refund_intent(
    v_wallet_payment, 5000, 'wallet-refund-key-001', repeat('a', 64), 'CI partial top-up refund'
  ) ->> 'id')::uuid INTO v_duplicate_refund_id;

  IF v_duplicate_refund_id <> v_refund_id THEN
    RAISE EXCEPTION 'Refund intent idempotency did not return the original intent';
  END IF;

  v_rejected := false;
  BEGIN
    PERFORM public.create_yookassa_refund_intent(
      v_wallet_payment, 4000, 'wallet-refund-key-001', repeat('a', 64), 'Conflicting amount under same key'
    );
  EXCEPTION WHEN raise_exception THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'A refund idempotency key was reused with a different amount';
  END IF;

  -- Subscription payment with a partner commission: partial refunds reverse
  -- commission proportionally; the final refund cancels only this paid period.
  INSERT INTO public.partner_referrals (
    partner_id, referred_user_id, commission_rate, lifetime_earnings, status, referral_code
  ) VALUES (
    v_partner, v_payer, 20.00, 0, 'active', 'CI-REFERRAL-0001'
  );

  INSERT INTO public.payments (
    user_id, yookassa_id, amount, currency, status, plan_id, metadata
  ) VALUES (
    v_payer, 'ci-subscription-payment', 990000, 'RUB', 'pending', 'starter',
    jsonb_build_object('payment_type', 'subscription')
  )
  RETURNING id INTO v_subscription_payment;

  v_success := public.process_yookassa_payment(
    'ci-subscription-payment', v_payer, 990000, 'RUB', 'subscription', 'starter', NULL
  );
  IF NOT v_success THEN
    RAISE EXCEPTION 'Subscription payment did not settle';
  END IF;

  UPDATE public.payments
  SET provider_status = 'succeeded'
  WHERE id = v_subscription_payment;

  SELECT (public.create_yookassa_refund_intent(
    v_subscription_payment, 495000, 'subscription-refund-key-001', repeat('b', 64), 'CI first partial subscription refund'
  ) ->> 'id')::uuid INTO v_refund_id;

  SELECT
    (metadata ->> 'full_refund')::boolean,
    (metadata ->> 'cumulative_full_refund')::boolean
  INTO v_full_refund, v_cumulative_full_refund
  FROM public.payment_refunds
  WHERE id = v_refund_id;

  IF v_full_refund OR v_cumulative_full_refund THEN
    RAISE EXCEPTION 'First partial refund was incorrectly marked as a full refund';
  END IF;

  UPDATE public.payment_refunds
  SET yookassa_refund_id = 'ci-subscription-refund-1',
      provider_status = 'succeeded'
  WHERE id = v_refund_id;

  v_success := public.process_yookassa_refund(
    v_refund_id, 'ci-subscription-refund-1', 'ci-subscription-payment', 495000, 'RUB'
  );
  IF NOT v_success THEN
    RAISE EXCEPTION 'First partial subscription refund did not settle';
  END IF;

  SELECT balance INTO v_partner_balance
  FROM public.user_wallets
  WHERE user_id = v_partner;

  SELECT lifetime_earnings INTO v_partner_earnings
  FROM public.partner_referrals
  WHERE partner_id = v_partner AND referred_user_id = v_payer;

  SELECT status INTO v_subscription_status
  FROM public.subscriptions
  WHERE user_id = v_payer;

  IF v_partner_balance <> 99000 OR v_partner_earnings <> 99000 OR v_subscription_status <> 'active' THEN
    RAISE EXCEPTION 'Partial subscription refund did not reverse commission proportionally or preserve access';
  END IF;

  SELECT (public.create_yookassa_refund_intent(
    v_subscription_payment, 495000, 'subscription-refund-key-002', repeat('c', 64), 'CI final subscription refund'
  ) ->> 'id')::uuid INTO v_refund_id;

  SELECT
    (metadata ->> 'full_refund')::boolean,
    (metadata ->> 'cumulative_full_refund')::boolean
  INTO v_full_refund, v_cumulative_full_refund
  FROM public.payment_refunds
  WHERE id = v_refund_id;

  IF v_full_refund OR NOT v_cumulative_full_refund THEN
    RAISE EXCEPTION 'Final partial refund must remain partial while completing the cumulative refund';
  END IF;

  UPDATE public.payment_refunds
  SET yookassa_refund_id = 'ci-subscription-refund-2',
      provider_status = 'succeeded'
  WHERE id = v_refund_id;

  v_success := public.process_yookassa_refund(
    v_refund_id, 'ci-subscription-refund-2', 'ci-subscription-payment', 495000, 'RUB'
  );
  IF NOT v_success THEN
    RAISE EXCEPTION 'Final subscription refund did not settle';
  END IF;

  SELECT balance INTO v_partner_balance
  FROM public.user_wallets
  WHERE user_id = v_partner;

  SELECT lifetime_earnings INTO v_partner_earnings
  FROM public.partner_referrals
  WHERE partner_id = v_partner AND referred_user_id = v_payer;

  SELECT status INTO v_subscription_status
  FROM public.subscriptions
  WHERE user_id = v_payer;

  SELECT subscription_tier INTO v_tier
  FROM public.user_wallets
  WHERE user_id = v_payer;

  SELECT status, refunded_amount INTO v_payment_status, v_refunded_amount
  FROM public.payments
  WHERE id = v_subscription_payment;

  IF v_partner_balance <> 0
     OR v_partner_earnings <> 0
     OR v_subscription_status <> 'cancelled'
     OR v_tier <> 'starter'
     OR v_payment_status <> 'refunded'
     OR v_refunded_amount <> 990000 THEN
    RAISE EXCEPTION 'Full subscription refund did not fully reverse the payment, commission and subscription';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.subscription_history
    WHERE user_id = v_payer AND status = 'refunded'
  ) THEN
    RAISE EXCEPTION 'Subscription history was not marked refunded';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'payment_refunds'
      AND column_name = 'receipt_registration_status'
  ) THEN
    RAISE EXCEPTION 'Refund receipt registration status column is missing';
  END IF;

  UPDATE public.payment_refunds
  SET receipt_registration_status = 'canceled'
  WHERE id = v_refund_id;

  IF NOT EXISTS (
    SELECT 1 FROM public.payment_refunds
    WHERE id = v_refund_id
      AND status = 'succeeded'
      AND receipt_registration_status = 'canceled'
  ) THEN
    RAISE EXCEPTION 'Fiscal receipt status must remain independently auditable after refund settlement';
  END IF;

  -- Duplicate notification after full settlement is harmless.
  v_success := public.process_yookassa_refund(
    v_refund_id, 'ci-subscription-refund-2', 'ci-subscription-payment', 495000, 'RUB'
  );
  IF v_success THEN
    RAISE EXCEPTION 'Duplicate full subscription refund was processed twice';
  END IF;

  -- A single operation returning the entire original payment is a full refund.
  INSERT INTO public.payments (
    user_id, yookassa_id, amount, currency, status, metadata
  ) VALUES (
    v_payer, 'ci-one-shot-full-payment', 5000, 'RUB', 'pending',
    jsonb_build_object('payment_type', 'wallet_topup')
  )
  RETURNING id INTO v_full_wallet_payment;

  v_success := public.process_yookassa_payment(
    'ci-one-shot-full-payment', v_payer, 5000, 'RUB', 'wallet_topup', NULL, NULL
  );
  IF NOT v_success THEN
    RAISE EXCEPTION 'One-shot full-refund source payment did not settle';
  END IF;

  UPDATE public.payments
  SET provider_status = 'succeeded'
  WHERE id = v_full_wallet_payment;

  SELECT (public.create_yookassa_refund_intent(
    v_full_wallet_payment, 5000, 'one-shot-full-refund-001', repeat('e', 64), 'CI one-shot full refund'
  ) ->> 'id')::uuid INTO v_refund_id;

  SELECT
    (metadata ->> 'full_refund')::boolean,
    (metadata ->> 'cumulative_full_refund')::boolean
  INTO v_full_refund, v_cumulative_full_refund
  FROM public.payment_refunds
  WHERE id = v_refund_id;

  IF NOT v_full_refund OR NOT v_cumulative_full_refund THEN
    RAISE EXCEPTION 'One-shot full refund must be marked as full and cumulative';
  END IF;

  UPDATE public.payment_refunds
  SET yookassa_refund_id = 'ci-one-shot-full-refund',
      provider_status = 'succeeded'
  WHERE id = v_refund_id;

  v_success := public.process_yookassa_refund(
    v_refund_id, 'ci-one-shot-full-refund', 'ci-one-shot-full-payment', 5000, 'RUB'
  );
  IF NOT v_success THEN
    RAISE EXCEPTION 'One-shot full wallet refund did not settle';
  END IF;

  SELECT balance, refund_debt INTO v_balance, v_debt
  FROM public.user_wallets
  WHERE user_id = v_payer;

  IF v_balance <> 600 OR v_debt <> 0 THEN
    RAISE EXCEPTION 'One-shot full refund did not preserve the correct wallet balance';
  END IF;
END;
$$;

-- The authenticated role may read its own wallet but must not mutate balance.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}',
  true
);
DO $$
DECLARE
  v_rows integer;
BEGIN
  UPDATE public.user_wallets
  SET balance = 999999
  WHERE user_id = '10000000-0000-4000-8000-000000000002';

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'Authenticated user unexpectedly updated wallet balance';
  END IF;
END;
$$;
ROLLBACK;

DO $$
BEGIN
  IF has_function_privilege('anon', 'public.process_yookassa_refund(uuid,text,text,integer,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Anonymous role can execute refund settlement';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.process_yookassa_refund(uuid,text,text,integer,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Service role cannot execute refund settlement';
  END IF;
  IF has_function_privilege('anon', 'public.create_yookassa_refund_intent(uuid,integer,text,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.create_yookassa_refund_intent(uuid,integer,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Untrusted roles can reserve YooKassa refunds';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.create_yookassa_refund_intent(uuid,integer,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Service role cannot reserve YooKassa refunds';
  END IF;
  IF has_table_privilege('authenticated', 'public.payment_refunds', 'SELECT')
     OR has_table_privilege('anon', 'public.payment_refunds', 'SELECT') THEN
    RAISE EXCEPTION 'Untrusted roles can read private refund records';
  END IF;
END;
$$;

SELECT 'payment/refund lifecycle smoke tests passed' AS result;
