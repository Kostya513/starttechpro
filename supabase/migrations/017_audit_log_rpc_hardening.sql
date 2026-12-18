-- WP-02: harden the audit writer trust boundary.
-- The function is retained for trusted server-side compatibility, but cannot
-- be invoked by PUBLIC, anon, or authenticated roles.

CREATE OR REPLACE FUNCTION public.log_audit_event(
  p_user_id uuid,
  p_action public.audit_action,
  p_resource_type text,
  p_resource_id text DEFAULT NULL,
  p_details jsonb DEFAULT '{}'::jsonb,
  p_ip_address text DEFAULT NULL,
  p_user_agent text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_log_id uuid;
BEGIN
  INSERT INTO public.audit_logs (
    user_id,
    action,
    resource_type,
    resource_id,
    details,
    ip_address,
    user_agent
  )
  VALUES (
    p_user_id,
    p_action,
    p_resource_type,
    p_resource_id,
    COALESCE(p_details, '{}'::jsonb),
    p_ip_address,
    p_user_agent
  )
  RETURNING id INTO v_log_id;

  RETURN v_log_id;
END;
$$;

-- PostgreSQL grants EXECUTE to PUBLIC by default for newly created functions.
-- Revoke inherited/public access explicitly, then grant only to the trusted
-- server role. Never expose the service-role credential to a browser/client.
REVOKE ALL ON FUNCTION public.log_audit_event(
  uuid, public.audit_action, text, text, jsonb, text, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.log_audit_event(
  uuid, public.audit_action, text, text, jsonb, text, text
) TO service_role;
