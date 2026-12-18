-- Database-backed rate limiting for public contact intake.
-- Only a keyed hash of the source IP is stored; raw IP addresses are never persisted.

CREATE TABLE IF NOT EXISTS public.contact_intake_limits (
  ip_hash text PRIMARY KEY CHECK (length(ip_hash) = 64),
  window_started_at timestamptz NOT NULL,
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.contact_intake_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.contact_intake_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_intake_limits TO service_role;

CREATE OR REPLACE FUNCTION public.consume_contact_intake_slot(
  p_ip_hash text,
  p_limit integer DEFAULT 5,
  p_window_minutes integer DEFAULT 10
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  IF p_ip_hash IS NULL OR length(p_ip_hash) <> 64
     OR p_limit IS NULL OR p_limit < 1 OR p_limit > 10
     OR p_window_minutes IS NULL OR p_window_minutes < 1 OR p_window_minutes > 60 THEN
    RETURN false;
  END IF;

  INSERT INTO public.contact_intake_limits (
    ip_hash, window_started_at, request_count, updated_at
  ) VALUES (
    p_ip_hash, now(), 1, now()
  )
  ON CONFLICT (ip_hash) DO UPDATE SET
    window_started_at = CASE
      WHEN public.contact_intake_limits.window_started_at < now() - make_interval(mins => p_window_minutes)
      THEN now()
      ELSE public.contact_intake_limits.window_started_at
    END,
    request_count = CASE
      WHEN public.contact_intake_limits.window_started_at < now() - make_interval(mins => p_window_minutes)
      THEN 1
      ELSE public.contact_intake_limits.request_count + 1
    END,
    updated_at = now()
  RETURNING request_count INTO v_count;

  RETURN v_count <= p_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_contact_intake_slot(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_contact_intake_slot(text, integer, integer) TO service_role;
