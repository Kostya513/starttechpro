-- WP-12: atomic project-version creation and request idempotency.
-- The existing project row is the serialization point for all version inserts.

CREATE TABLE public.project_version_creation_receipts (
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  idempotency_key uuid NOT NULL,
  request_payload jsonb NOT NULL,
  project_version_id uuid NOT NULL REFERENCES public.project_versions(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, idempotency_key),
  UNIQUE (project_version_id)
);

ALTER TABLE public.project_version_creation_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.project_version_creation_receipts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.project_version_creation_receipts TO service_role;

-- A narrowly scoped trigger definer is required because legacy authenticated
-- INSERT policies on project_versions do not grant UPDATE on projects, which
-- PostgreSQL requires for SELECT ... FOR UPDATE. The function only serializes
-- inserts and assigns a number; it has no caller-controlled object names.
CREATE OR REPLACE FUNCTION public.assign_project_version_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_project_id uuid;
BEGIN
  SELECT p.id INTO v_project_id
    FROM public.projects AS p
   WHERE p.id = NEW.project_id
   FOR UPDATE;

  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'Project does not exist' USING ERRCODE = '23503';
  END IF;

  SELECT COALESCE(MAX(pv.version_number), 0) + 1
    INTO NEW.version_number
    FROM public.project_versions AS pv
   WHERE pv.project_id = NEW.project_id;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_project_version_number()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS assign_project_version_number_before_insert ON public.project_versions;
CREATE TRIGGER assign_project_version_number_before_insert
BEFORE INSERT ON public.project_versions
FOR EACH ROW EXECUTE FUNCTION public.assign_project_version_number();

CREATE OR REPLACE FUNCTION public.create_project_version(
  p_project_id uuid,
  p_idempotency_key uuid,
  p_parent_version_id uuid,
  p_branch text,
  p_title text,
  p_description text,
  p_author public.commit_author,
  p_agent_name text,
  p_status public.commit_status,
  p_files jsonb,
  p_rag_context jsonb
)
RETURNS SETOF public.project_versions
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_request_payload jsonb;
  v_existing public.project_version_creation_receipts%ROWTYPE;
  v_version public.project_versions%ROWTYPE;
BEGIN
  IF p_project_id IS NULL OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Project ID and idempotency key are required' USING ERRCODE = '22023';
  END IF;

  IF p_title IS NULL OR btrim(p_title) = '' THEN
    RAISE EXCEPTION 'Version title is required' USING ERRCODE = '22023';
  END IF;

  v_request_payload := jsonb_build_object(
    'parent_version_id', p_parent_version_id,
    'branch', COALESCE(p_branch, 'main'),
    'title', p_title,
    'description', p_description,
    'author', COALESCE(p_author, 'user'::public.commit_author),
    'agent_name', p_agent_name,
    'status', COALESCE(p_status, 'draft'::public.commit_status),
    'files', COALESCE(p_files, '[]'::jsonb),
    'rag_context', COALESCE(p_rag_context, '{}'::jsonb)
  );

  -- The project row lock serializes all create calls and direct version inserts.
  PERFORM p.id FROM public.projects AS p
   WHERE p.id = p_project_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Project does not exist' USING ERRCODE = '23503';
  END IF;

  IF p_parent_version_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.project_versions AS parent
     WHERE parent.id = p_parent_version_id
       AND parent.project_id = p_project_id
  ) THEN
    RAISE EXCEPTION 'Parent version does not belong to the requested project'
      USING ERRCODE = '23503';
  END IF;

  SELECT * INTO v_existing
    FROM public.project_version_creation_receipts AS receipt
   WHERE receipt.project_id = p_project_id
     AND receipt.idempotency_key = p_idempotency_key
   FOR UPDATE;

  IF FOUND THEN
    IF v_existing.request_payload IS DISTINCT FROM v_request_payload THEN
      RAISE EXCEPTION 'Idempotency key was already used with a different request'
        USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_version
      FROM public.project_versions AS version
     WHERE version.id = v_existing.project_version_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Idempotency receipt references a missing project version'
        USING ERRCODE = '23503';
    END IF;

    RETURN NEXT v_version;
    RETURN;
  END IF;

  INSERT INTO public.project_versions (
    project_id, version_number, parent_version_id, branch, title, description,
    author, agent_name, status, files, rag_context
  ) VALUES (
    p_project_id, 0, p_parent_version_id, COALESCE(p_branch, 'main'), p_title,
    p_description, COALESCE(p_author, 'user'::public.commit_author), p_agent_name,
    COALESCE(p_status, 'draft'::public.commit_status),
    COALESCE(p_files, '[]'::jsonb), COALESCE(p_rag_context, '{}'::jsonb)
  )
  RETURNING * INTO v_version;

  INSERT INTO public.project_version_creation_receipts (
    project_id, idempotency_key, request_payload, project_version_id
  ) VALUES (
    p_project_id, p_idempotency_key, v_request_payload, v_version.id
  );

  RETURN NEXT v_version;
END;
$$;

REVOKE ALL ON FUNCTION public.create_project_version(
  uuid, uuid, uuid, text, text, text, public.commit_author, text,
  public.commit_status, jsonb, jsonb
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_project_version(
  uuid, uuid, uuid, text, text, text, public.commit_author, text,
  public.commit_status, jsonb, jsonb
) TO service_role;

COMMENT ON FUNCTION public.get_next_version_number(uuid)
IS 'Deprecated advisory helper. Do not use for writes; use create_project_version.';
