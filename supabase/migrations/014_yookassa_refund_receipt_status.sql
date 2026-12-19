-- Preserve fiscal receipt registration state separately from the money movement state.
-- A successful refund can still have a pending or failed receipt registration.

ALTER TABLE public.payment_refunds
  ADD COLUMN IF NOT EXISTS receipt_registration_status text
  CHECK (
    receipt_registration_status IS NULL
    OR receipt_registration_status IN ('pending', 'succeeded', 'canceled')
  );

COMMENT ON COLUMN public.payment_refunds.receipt_registration_status IS
  'YooKassa fiscal receipt registration state; tracked independently from the refund money-transfer status.';
