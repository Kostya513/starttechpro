-- Durable payment intents and provider idempotency.
-- The intent is committed before calling YooKassa, so provider-side money movement
-- can always be correlated to a durable local record or recovered by webhook metadata.

ALTER TABLE public.payments
  ALTER COLUMN yookassa_id DROP NOT NULL;

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS provider_idempotence_key text,
  ADD COLUMN IF NOT EXISTS confirmation_url text,
  ADD COLUMN IF NOT EXISTS provider_status text,
  ADD COLUMN IF NOT EXISTS failure_reason text;

-- A client key is unique per account; the provider key is unique for the merchant.
CREATE UNIQUE INDEX IF NOT EXISTS payments_user_idempotency_key_uidx
  ON public.payments(user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS payments_provider_idempotence_key_uidx
  ON public.payments(provider_idempotence_key)
  WHERE provider_idempotence_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS payments_pending_reconciliation_idx
  ON public.payments(created_at)
  WHERE status = 'pending';

COMMENT ON COLUMN public.payments.idempotency_key IS
  'Client-supplied idempotency key, scoped by user_id; reused requests resolve to the same payment intent.';

COMMENT ON COLUMN public.payments.provider_idempotence_key IS
  'Stable SHA-256-derived key sent to YooKassa; retries must reuse this exact key and payload.';

COMMENT ON COLUMN public.payments.confirmation_url IS
  'Provider redirect URL saved with the durable payment intent for safe response recovery.';

COMMENT ON COLUMN public.payments.provider_status IS
  'Last canonical status retrieved from YooKassa; never used alone as settlement proof.';
