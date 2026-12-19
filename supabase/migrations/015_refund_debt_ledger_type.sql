-- Keep external refund transfers distinct from later internal repayment of refund debt.
-- This prevents customer refund reports from double-counting debt recovery.

ALTER TYPE public.transaction_type
  ADD VALUE IF NOT EXISTS 'refund_debt_repayment';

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
      'refund_debt_repayment',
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

REVOKE ALL ON FUNCTION public.record_refund_debt_repayment() FROM PUBLIC, anon, authenticated;
