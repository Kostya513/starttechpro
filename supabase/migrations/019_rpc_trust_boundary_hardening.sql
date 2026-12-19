-- WP-11: harden legacy RPC trust boundaries.
-- Both functions are server-only and execute with caller privileges (service_role).
-- Function signatures and application contracts remain unchanged.

CREATE OR REPLACE FUNCTION public.track_event(
  p_project_id uuid,
  p_user_id uuid,
  p_event_type public.analytics_event_type,
  p_event_name text,
  p_metadata jsonb DEFAULT '{}'::jsonb,
  p_ip_address text DEFAULT NULL,
  p_user_agent text DEFAULT NULL,
  p_session_id text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_event_id uuid;
BEGIN
  INSERT INTO public.analytics_events (
    project_id,
    user_id,
    event_type,
    event_name,
    metadata,
    ip_address,
    user_agent,
    session_id
  )
  VALUES (
    p_project_id,
    p_user_id,
    p_event_type,
    p_event_name,
    p_metadata,
    p_ip_address,
    p_user_agent,
    p_session_id
  )
  RETURNING id INTO v_event_id;

  RETURN v_event_id;
END;
$$;

REVOKE ALL ON FUNCTION public.track_event(
  uuid, uuid, public.analytics_event_type, text, jsonb, text, text, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.track_event(
  uuid, uuid, public.analytics_event_type, text, jsonb, text, text, text
) TO service_role;

CREATE OR REPLACE FUNCTION public.get_next_version_number(p_project_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_next_version integer;
BEGIN
  SELECT COALESCE(MAX(version_number), 0) + 1
    INTO v_next_version
    FROM public.project_versions
   WHERE project_id = p_project_id;

  RETURN v_next_version;
END;
$$;

REVOKE ALL ON FUNCTION public.get_next_version_number(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_next_version_number(uuid)
  TO service_role;
