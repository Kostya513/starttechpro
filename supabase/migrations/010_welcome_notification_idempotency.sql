-- Idempotent welcome notification delivery
-- A user can trigger the welcome flow only once; this prevents authenticated API spam.

CREATE TABLE IF NOT EXISTS public.welcome_notification_deliveries (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'partial', 'failed')),
  email_sent_at timestamptz,
  admin_notified_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.welcome_notification_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.welcome_notification_deliveries FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.welcome_notification_deliveries TO service_role;
