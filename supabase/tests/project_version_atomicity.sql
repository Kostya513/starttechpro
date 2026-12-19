-- WP-12: atomic project-version creation, idempotency and privilege tests.
BEGIN;

DO $$
DECLARE
  v_rpc oid := to_regprocedure(
    'public.create_project_version(uuid,uuid,uuid,text,text,text,public.commit_author,text,public.commit_status,jsonb,jsonb)'
  );
  v_trigger oid := to_regprocedure('public.assign_project_version_number()');
  v_definition text;
BEGIN
  IF v_rpc IS NULL OR v_trigger IS NULL THEN
    RAISE EXCEPTION 'WP-12 functions are missing';
  END IF;
  IF has_function_privilege('anon', v_rpc, 'EXECUTE')
     OR has_function_privilege('authenticated', v_rpc, 'EXECUTE')
     OR EXISTS (
       SELECT 1 FROM pg_proc p,
         LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
        WHERE p.oid = v_rpc AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'client and PUBLIC roles must not execute create_project_version';
  END IF;
  IF NOT has_function_privilege('service_role', v_rpc, 'EXECUTE') THEN
    RAISE EXCEPTION 'service_role must execute create_project_version';
  END IF;
  IF (SELECT prosecdef FROM pg_proc WHERE oid = v_rpc) THEN
    RAISE EXCEPTION 'create_project_version must use SECURITY INVOKER';
  END IF;
  SELECT pg_get_functiondef(v_rpc) INTO v_definition;
  IF position('FOR UPDATE' IN v_definition) = 0
     OR position('project_version_creation_receipts' IN v_definition) = 0
     OR position('public.project_versions' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'RPC is missing lock, receipt or qualified table access';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = v_trigger) THEN
    RAISE EXCEPTION 'version-number trigger must use its restricted definer boundary';
  END IF;
  IF has_table_privilege('authenticated', 'public.project_version_creation_receipts', 'SELECT')
     OR has_table_privilege('anon', 'public.project_version_creation_receipts', 'SELECT') THEN
    RAISE EXCEPTION 'client roles must not read idempotency receipts';
  END IF;
END;
$$;

-- The CI financial lifecycle test creates this user before WP-12 is run.
INSERT INTO public.projects (id, user_id, name, type)
VALUES
  ('31000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'WP12 Project A', 'website'),
  ('31000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'WP12 Project B', 'website');

SET ROLE service_role;
DO $$
DECLARE
  v_first public.project_versions%ROWTYPE;
  v_retry public.project_versions%ROWTYPE;
  v_second public.project_versions%ROWTYPE;
  v_other public.project_versions%ROWTYPE;
  v_direct_version_number integer;
  v_key uuid := '32000000-0000-4000-8000-000000000001';
BEGIN
  SELECT * INTO v_first FROM public.create_project_version(
    '31000000-0000-4000-8000-000000000001', v_key, NULL, 'main',
    'WP12 first', 'idempotency test', 'user', NULL, 'draft',
    '[]'::jsonb, '{"source":"wp12"}'::jsonb
  );
  SELECT * INTO v_retry FROM public.create_project_version(
    '31000000-0000-4000-8000-000000000001', v_key, NULL, 'main',
    'WP12 first', 'idempotency test', 'user', NULL, 'draft',
    '[]'::jsonb, '{"source":"wp12"}'::jsonb
  );
  IF v_first.id <> v_retry.id OR v_first.version_number <> 1 THEN
    RAISE EXCEPTION 'same-key retry did not return the original version';
  END IF;

  BEGIN
    PERFORM * FROM public.create_project_version(
      '31000000-0000-4000-8000-000000000001', v_key, NULL, 'main',
      'Different payload', 'idempotency test', 'user', NULL, 'draft',
      '[]'::jsonb, '{"source":"wp12"}'::jsonb
    );
    RAISE EXCEPTION 'same key with different payload must fail';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
  END;

  SELECT * INTO v_second FROM public.create_project_version(
    '31000000-0000-4000-8000-000000000001',
    '32000000-0000-4000-8000-000000000002', v_first.id, 'main',
    'WP12 second', 'sequential test', 'user', NULL, 'draft',
    '[]'::jsonb, '{}'::jsonb
  );
  SELECT * INTO v_other FROM public.create_project_version(
    '31000000-0000-4000-8000-000000000002',
    '32000000-0000-4000-8000-000000000003', NULL, 'main',
    'WP12 other project', 'independent sequence', 'user', NULL, 'draft',
    '[]'::jsonb, '{}'::jsonb
  );
  IF v_second.version_number <> 2 OR v_other.version_number <> 1 THEN
    RAISE EXCEPTION 'project version sequences are not isolated';
  END IF;

  BEGIN
    PERFORM * FROM public.create_project_version(
      '31000000-0000-4000-8000-000000000001',
      '32000000-0000-4000-8000-000000000004', v_other.id,
      'main', 'Invalid parent', NULL, 'user', NULL, 'draft', '[]'::jsonb, '{}'::jsonb
    );
    RAISE EXCEPTION 'cross-project parent must fail';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;

  BEGIN
    PERFORM * FROM public.create_project_version(
      '31999999-0000-4000-8000-000000000099',
      '32000000-0000-4000-8000-000000000005', NULL, 'main',
      'Missing project', NULL, 'user', NULL, 'draft', '[]'::jsonb, '{}'::jsonb
    );
    RAISE EXCEPTION 'missing project must fail';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;

  -- Legacy/direct inserts also pass through the serialization trigger.
  INSERT INTO public.project_versions (
    project_id, version_number, title, description, author, status, files, rag_context
  ) VALUES (
    '31000000-0000-4000-8000-000000000001', 999, 'Direct insert', 'trigger test',
    'user', 'draft', '[]'::jsonb, '{}'::jsonb
  )
  RETURNING version_number INTO v_direct_version_number;

  IF v_direct_version_number <> 3 THEN
    RAISE EXCEPTION 'direct insert trigger did not assign the next version: %', v_direct_version_number;
  END IF;
END;
$$;
RESET ROLE;

DO $$
BEGIN
  IF (SELECT count(*) FROM public.project_versions
       WHERE project_id = '31000000-0000-4000-8000-000000000001') <> 3 THEN
    RAISE EXCEPTION 'unexpected project A version count';
  END IF;
  IF (SELECT count(*) FROM public.project_version_creation_receipts
       WHERE project_id = '31000000-0000-4000-8000-000000000001') <> 2 THEN
    RAISE EXCEPTION 'unexpected project A receipt count';
  END IF;
END;
$$;
ROLLBACK;
