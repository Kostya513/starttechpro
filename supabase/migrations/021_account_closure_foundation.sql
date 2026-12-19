-- WP-13A: shared, non-destructive Principal lifecycle and account-closure requests.
-- This migration never deletes Auth users or business/financial/legal evidence.

CREATE TABLE public.principal_lifecycle (
  principal_id uuid PRIMARY KEY
    REFERENCES auth.users(id) ON DELETE RESTRICT,
  state text NOT NULL DEFAULT 'active'
    CHECK (state IN ('active', 'closure_requested', 'access_restricted', 'closed')),
  state_changed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.principal_lifecycle IS
  'Canonical StartTechPro Principal lifecycle shared by Portal, Internal and CONNECTOR. Not a parallel identity provider or Account table.';

INSERT INTO public.principal_lifecycle (principal_id, state)
SELECT u.id, 'active'
FROM auth.users AS u
ON CONFLICT (principal_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.initialize_principal_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  INSERT INTO public.principal_lifecycle (principal_id, state)
  VALUES (NEW.id, 'active');
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.initialize_principal_lifecycle()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER on_auth_user_created_principal_lifecycle
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.initialize_principal_lifecycle();

CREATE TABLE public.account_closure_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  principal_id uuid NOT NULL
    REFERENCES public.principal_lifecycle(principal_id) ON DELETE RESTRICT,
  idempotency_key uuid NOT NULL,
  status text NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'withdrawn', 'under_review', 'resolved')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz,
  correlation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  UNIQUE (principal_id, idempotency_key),
  CHECK (
    (status = 'withdrawn' AND withdrawn_at IS NOT NULL)
    OR (status <> 'withdrawn' AND withdrawn_at IS NULL)
  )
);

CREATE UNIQUE INDEX account_closure_one_open_request_per_principal
  ON public.account_closure_requests (principal_id)
  WHERE status IN ('requested', 'under_review');

CREATE INDEX account_closure_requests_principal_time_idx
  ON public.account_closure_requests (principal_id, requested_at DESC);

CREATE TABLE public.account_closure_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL
    REFERENCES public.account_closure_requests(id) ON DELETE RESTRICT,
  principal_id uuid NOT NULL
    REFERENCES public.principal_lifecycle(principal_id) ON DELETE RESTRICT,
  actor_principal_id uuid,
  event_type text NOT NULL CHECK (event_type IN ('requested', 'withdrawn')),
  previous_lifecycle_state text NOT NULL,
  next_lifecycle_state text NOT NULL,
  correlation_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX account_closure_events_principal_time_idx
  ON public.account_closure_events (principal_id, occurred_at DESC);

ALTER TABLE public.principal_lifecycle ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_closure_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_closure_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.principal_lifecycle,
  public.account_closure_requests,
  public.account_closure_events
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE
  public.principal_lifecycle,
  public.account_closure_requests,
  public.account_closure_events
TO authenticated;
GRANT SELECT ON TABLE public.principal_lifecycle TO service_role;

CREATE POLICY principal_lifecycle_read_own
  ON public.principal_lifecycle FOR SELECT TO authenticated
  USING (principal_id = (SELECT auth.uid()));

CREATE POLICY account_closure_requests_read_own
  ON public.account_closure_requests FOR SELECT TO authenticated
  USING (principal_id = (SELECT auth.uid()));

CREATE POLICY account_closure_events_read_own
  ON public.account_closure_events FOR SELECT TO authenticated
  USING (principal_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.is_principal_active()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.principal_lifecycle AS lifecycle
     WHERE lifecycle.principal_id = (SELECT auth.uid())
       AND lifecycle.state = 'active'
  );
$$;

REVOKE ALL ON FUNCTION public.is_principal_active() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_principal_active() TO authenticated;

CREATE OR REPLACE FUNCTION public.request_account_closure(
  p_idempotency_key uuid,
  p_confirm boolean
)
RETURNS TABLE (
  request_id uuid,
  request_status text,
  lifecycle_state text,
  correlation_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_principal uuid := auth.uid();
  v_lifecycle public.principal_lifecycle%ROWTYPE;
  v_request public.account_closure_requests%ROWTYPE;
BEGIN
  IF v_principal IS NULL THEN
    RAISE EXCEPTION 'Authentication is required' USING ERRCODE = '28000';
  END IF;
  IF p_confirm IS DISTINCT FROM true OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Explicit confirmation and idempotency key are required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_lifecycle
    FROM public.principal_lifecycle
   WHERE principal_id = v_principal
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Principal lifecycle record is missing' USING ERRCODE = '55000';
  END IF;

  SELECT * INTO v_request
    FROM public.account_closure_requests
   WHERE principal_id = v_principal
     AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN QUERY SELECT v_request.id, v_request.status, v_lifecycle.state, v_request.correlation_id;
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.account_closure_requests AS existing
     WHERE existing.principal_id = v_principal
       AND existing.status IN ('requested', 'under_review')
  ) THEN
    RAISE EXCEPTION 'An open account-closure request already exists' USING ERRCODE = '23505';
  END IF;

  IF v_lifecycle.state <> 'active' THEN
    RAISE EXCEPTION 'Principal is not eligible to request closure in state %', v_lifecycle.state
      USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.account_closure_requests (principal_id, idempotency_key)
  VALUES (v_principal, p_idempotency_key)
  RETURNING * INTO v_request;

  UPDATE public.principal_lifecycle
     SET state = 'closure_requested',
         state_changed_at = now(),
         updated_at = now()
   WHERE principal_id = v_principal;

  INSERT INTO public.account_closure_events (
    request_id, principal_id, actor_principal_id, event_type,
    previous_lifecycle_state, next_lifecycle_state, correlation_id
  ) VALUES (
    v_request.id, v_principal, v_principal, 'requested',
    'active', 'closure_requested', v_request.correlation_id
  );

  RETURN QUERY SELECT v_request.id, v_request.status, 'closure_requested'::text, v_request.correlation_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.withdraw_account_closure(p_request_id uuid)
RETURNS TABLE (
  request_id uuid,
  request_status text,
  lifecycle_state text,
  correlation_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_principal uuid := auth.uid();
  v_request public.account_closure_requests%ROWTYPE;
  v_lifecycle public.principal_lifecycle%ROWTYPE;
BEGIN
  IF v_principal IS NULL THEN
    RAISE EXCEPTION 'Authentication is required' USING ERRCODE = '28000';
  END IF;
  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'Request ID is required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_lifecycle
    FROM public.principal_lifecycle
   WHERE principal_id = v_principal
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Principal lifecycle record is missing' USING ERRCODE = '55000';
  END IF;

  SELECT * INTO v_request
    FROM public.account_closure_requests
   WHERE id = p_request_id
     AND principal_id = v_principal
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Closure request was not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_request.status = 'withdrawn' AND v_lifecycle.state = 'active' THEN
    RETURN QUERY SELECT v_request.id, v_request.status, v_lifecycle.state, v_request.correlation_id;
    RETURN;
  END IF;

  IF v_request.status <> 'requested' OR v_lifecycle.state <> 'closure_requested' THEN
    RAISE EXCEPTION 'Only a pending closure request can be withdrawn'
      USING ERRCODE = '55000';
  END IF;

  UPDATE public.account_closure_requests
     SET status = 'withdrawn',
         withdrawn_at = now(),
         updated_at = now()
   WHERE id = v_request.id
  RETURNING * INTO v_request;

  UPDATE public.principal_lifecycle
     SET state = 'active',
         state_changed_at = now(),
         updated_at = now()
   WHERE principal_id = v_principal;

  INSERT INTO public.account_closure_events (
    request_id, principal_id, actor_principal_id, event_type,
    previous_lifecycle_state, next_lifecycle_state, correlation_id
  ) VALUES (
    v_request.id, v_principal, v_principal, 'withdrawn',
    'closure_requested', 'active', v_request.correlation_id
  );

  RETURN QUERY SELECT v_request.id, v_request.status, 'active'::text, v_request.correlation_id;
END;
$$;

REVOKE ALL ON FUNCTION public.request_account_closure(uuid, boolean)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.request_account_closure(uuid, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.withdraw_account_closure(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.withdraw_account_closure(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_account_closure_request_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Account-closure requests are retained; deletion is not supported';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'requested' OR NEW.withdrawn_at IS NOT NULL THEN
      RAISE EXCEPTION 'Closure requests must begin in requested state';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.principal_id IS DISTINCT FROM OLD.principal_id
     OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
     OR NEW.requested_at IS DISTINCT FROM OLD.requested_at
     OR NEW.correlation_id IS DISTINCT FROM OLD.correlation_id THEN
    RAISE EXCEPTION 'Closure request identity is immutable';
  END IF;

  IF OLD.status <> 'requested'
     OR NEW.status <> 'withdrawn'
     OR NEW.withdrawn_at IS NULL THEN
    RAISE EXCEPTION 'Invalid closure request transition';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER account_closure_request_mutation_guard
BEFORE INSERT OR UPDATE OR DELETE ON public.account_closure_requests
FOR EACH ROW EXECUTE FUNCTION public.guard_account_closure_request_mutation();

CREATE OR REPLACE FUNCTION public.reject_account_closure_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Account-closure events are append-only';
END;
$$;

CREATE TRIGGER account_closure_events_immutable
BEFORE UPDATE OR DELETE ON public.account_closure_events
FOR EACH ROW EXECUTE FUNCTION public.reject_account_closure_event_mutation();

-- Restrictive policies gate direct authenticated business writes while preserving reads.
CREATE POLICY principal_active_projects_insert
  ON public.projects AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.is_principal_active());
CREATE POLICY principal_active_projects_update
  ON public.projects AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.is_principal_active()) WITH CHECK (public.is_principal_active());
CREATE POLICY principal_active_projects_delete
  ON public.projects AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.is_principal_active());

CREATE POLICY principal_active_project_versions_insert
  ON public.project_versions AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.is_principal_active());
CREATE POLICY principal_active_project_versions_update
  ON public.project_versions AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.is_principal_active()) WITH CHECK (public.is_principal_active());
CREATE POLICY principal_active_project_versions_delete
  ON public.project_versions AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.is_principal_active());

CREATE POLICY principal_active_analytics_events_insert
  ON public.analytics_events AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.is_principal_active());
CREATE POLICY principal_active_analytics_events_update
  ON public.analytics_events AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.is_principal_active()) WITH CHECK (public.is_principal_active());
CREATE POLICY principal_active_analytics_events_delete
  ON public.analytics_events AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.is_principal_active());

CREATE POLICY principal_active_support_tickets_insert
  ON public.support_tickets AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.is_principal_active());
CREATE POLICY principal_active_support_tickets_update
  ON public.support_tickets AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.is_principal_active()) WITH CHECK (public.is_principal_active());
CREATE POLICY principal_active_support_tickets_delete
  ON public.support_tickets AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.is_principal_active());

CREATE POLICY principal_active_profiles_update
  ON public.profiles AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.is_principal_active()) WITH CHECK (public.is_principal_active());

COMMENT ON FUNCTION public.request_account_closure(uuid, boolean) IS
  'Authenticated, self-bound, idempotent non-destructive closure request. Does not erase data or revoke sessions.';
COMMENT ON FUNCTION public.withdraw_account_closure(uuid) IS
  'Authenticated self-service withdrawal of a pending closure request. Preserves request and event evidence.';
