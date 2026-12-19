-- Clarify refund metadata: full_refund describes this individual refund operation,
-- while cumulative_full_refund indicates that the payment has now been fully returned.
-- This distinction is required for correct 54-FZ receipt handling on the final partial tranche.

UPDATE public.payment_refunds AS refund
SET metadata = COALESCE(refund.metadata, '{}'::jsonb) || jsonb_build_object(
  'cumulative_full_refund',
    CASE
      WHEN jsonb_typeof(refund.metadata -> 'full_refund') = 'boolean'
      THEN (refund.metadata ->> 'full_refund')::boolean
      ELSE false
    END,
  'full_refund',
    refund.amount = payment.amount
)
FROM public.payments AS payment
WHERE payment.id = refund.payment_id;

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
      'full_refund', (p_amount = v_payment.amount),
      'cumulative_full_refund', (v_reserved + p_amount = v_payment.amount)
    )
  )
  RETURNING * INTO v_refund;

  RETURN to_jsonb(v_refund);
END;
$$;

REVOKE ALL ON FUNCTION public.create_yookassa_refund_intent(uuid, integer, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_yookassa_refund_intent(uuid, integer, text, text, text) TO service_role;
