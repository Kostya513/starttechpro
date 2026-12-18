-- WP-11 regression tests: RPC ACLs, invoker security and trusted execution.
BEGIN;

DO $$
DECLARE
  v_track_signature text := 'public.track_event(uuid,uuid,public.analytics_event_type,text,jsonb,text,text,text)';
  v_version_signature text := 'public.get_next_version_number(uuid)';
  v_track_oid oid := to_regprocedure(v_track_signature);
  v_version_oid oid := to_regprocedure(v_version_signature);
  v_config text;
  v_definition text;
BEGIN
  IF v_track_oid IS NULL OR v_version_oid IS NULL THEN
    RAISE EXCEPTION 'WP-11 RPC function signature is missing';
  END IF;

  IF has_function_privilege('anon', v_track_oid, 'EXECUTE')
     OR has_function_privilege('authenticated', v_track_oid, 'EXECUTE') THEN
    RAISE EXCEPTION 'client roles must not execute track_event';
  END IF;

  IF has_function_privilege('anon', v_version_oid, 'EXECUTE')
     OR has_function_privilege('authenticated', v_version_oid, 'EXECUTE') THEN
    RAISE EXCEPTION 'client roles must not execute get_next_version_number';
  END IF;

  IF has_function_privilege('service_role', v_track_oid, 'EXECUTE') IS NOT TRUE
     OR has_function_privilege('service_role', v_version_oid, 'EXECUTE') IS NOT TRUE THEN
    RAISE EXCEPTION 'service_role must execute both RPC functions';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_proc p,
           LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
     WHERE p.oid IN (v_track_oid, v_version_oid)
       AND a.grantee = 0
       AND a.privilege_type = 'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'PUBLIC must not retain EXECUTE on either RPC';
  END IF;

  IF (SELECT prosecdef FROM pg_proc WHERE oid = v_track_oid)
     OR (SELECT prosecdef FROM pg_proc WHERE oid = v_version_oid) THEN
    RAISE EXCEPTION 'WP-11 RPC functions must use SECURITY INVOKER';
  END IF;

  SELECT array_to_string(proconfig, ',')
    INTO v_config
    FROM pg_proc
   WHERE oid = v_track_oid;
  IF v_config IS NULL OR position('search_path=pg_catalog, pg_temp' IN v_config) = 0 THEN
    RAISE EXCEPTION 'track_event must pin search_path; found: %', v_config;
  END IF;

  SELECT array_to_string(proconfig, ',')
    INTO v_config
    FROM pg_proc
   WHERE oid = v_version_oid;
  IF v_config IS NULL OR position('search_path=pg_catalog, pg_temp' IN v_config) = 0 THEN
    RAISE EXCEPTION 'get_next_version_number must pin search_path; found: %', v_config;
  END IF;

  v_definition := pg_get_functiondef(v_track_oid);
  IF position('public.analytics_events' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'track_event must reference public.analytics_events explicitly';
  END IF;

  v_definition := pg_get_functiondef(v_version_oid);
  IF position('public.project_versions' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'get_next_version_number must reference public.project_versions explicitly';
  END IF;
END;
$$;

SET ROLE service_role;

DO $$
DECLARE
  v_event_id uuid;
  v_next_version integer;
  v_project_id uuid := '11111111-1111-4111-8111-111111111911';
BEGIN
  v_event_id := public.track_event(
    NULL,
    NULL,
    'page_view'::public.analytics_event_type,
    'wp11_rpc_security_test',
    '{"source":"wp11-ci"}'::jsonb,
    NULL,
    NULL,
    NULL
  );

  IF v_event_id IS NULL OR NOT EXISTS (
    SELECT 1
      FROM public.analytics_events
     WHERE id = v_event_id
       AND event_name = 'wp11_rpc_security_test'
       AND metadata ->> 'source' = 'wp11-ci'
  ) THEN
    RAISE EXCEPTION 'service_role track_event execution did not persist the expected event';
  END IF;

  v_next_version := public.get_next_version_number(v_project_id);
  IF v_next_version <> 1 THEN
    RAISE EXCEPTION 'expected initial version number 1, received %', v_next_version;
  END IF;
END;
$$;

RESET ROLE;
ROLLBACK;
