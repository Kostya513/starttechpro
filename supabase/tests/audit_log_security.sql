-- WP-02 regression tests: audit writer ACL and trusted server execution.
BEGIN;

DO $$
DECLARE
  v_signature text := 'public.log_audit_event(uuid,public.audit_action,text,text,jsonb,text,text)';
  v_config text;
BEGIN
  IF has_function_privilege('anon', v_signature, 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must not execute log_audit_event';
  END IF;

  IF has_function_privilege('authenticated', v_signature, 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must not execute log_audit_event';
  END IF;

  IF has_function_privilege('service_role', v_signature, 'EXECUTE') IS NOT TRUE THEN
    RAISE EXCEPTION 'service_role must execute log_audit_event';
  END IF;

  SELECT array_to_string(proconfig, ',')
    INTO v_config
    FROM pg_proc
   WHERE oid = to_regprocedure(v_signature);

  IF v_config IS NULL OR position('search_path=pg_catalog, pg_temp' IN v_config) = 0 THEN
    RAISE EXCEPTION 'log_audit_event must pin a safe search_path; found: %', v_config;
  END IF;

  IF position('public.audit_logs' IN pg_get_functiondef(to_regprocedure(v_signature))) = 0 THEN
    RAISE EXCEPTION 'log_audit_event must use a schema-qualified audit table';
  END IF;
END;
$$;

SET ROLE service_role;
SELECT public.log_audit_event(
  NULL,
  'api_call'::public.audit_action,
  'wp02_security_test',
  'wp02-ci',
  '{"source":"wp02-ci"}'::jsonb,
  NULL,
  NULL
);
RESET ROLE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM public.audit_logs
     WHERE resource_type = 'wp02_security_test'
       AND resource_id = 'wp02-ci'
       AND details ->> 'source' = 'wp02-ci'
  ) THEN
    RAISE EXCEPTION 'trusted service_role audit write did not persist';
  END IF;
END;
$$;

ROLLBACK;
