-- WP-05A: provider-neutral legal evidence foundation and fail-closed signup.
-- No legal documents or registration policies are seeded here. Registration remains
-- unavailable until counsel-approved documents and an explicitly reviewed policy
-- are installed through a trusted administrative process.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE public.legal_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_key text NOT NULL CHECK (document_key ~ '^[a-z][a-z0-9_.-]{1,99}$'),
  version text NOT NULL CHECK (length(btrim(version)) BETWEEN 1 AND 80),
  locale text NOT NULL CHECK (length(btrim(locale)) BETWEEN 2 AND 20),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 300),
  source_uri text NOT NULL CHECK (length(btrim(source_uri)) BETWEEN 1 AND 2048),
  content_sha256 text NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'retired')),
  effective_at timestamptz,
  approved_at timestamptz,
  approval_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_key, version, locale),
  CHECK (
    (status = 'draft' AND approved_at IS NULL AND approval_reference IS NULL)
    OR
    (status IN ('approved', 'retired') AND approved_at IS NOT NULL
      AND length(btrim(COALESCE(approval_reference, ''))) > 0)
  ),
  CHECK (status = 'draft' OR effective_at IS NOT NULL)
);

COMMENT ON TABLE public.legal_documents IS
  'Immutable registry of exact legal-document revisions. Drafts are not usable for registration.';
COMMENT ON COLUMN public.legal_documents.content_sha256 IS
  'Lowercase SHA-256 digest of the exact approved document bytes; document content is stored/retrieved separately.';

CREATE TABLE public.consent_purpose_policies (
  flow_key text NOT NULL CHECK (length(btrim(flow_key)) BETWEEN 1 AND 80),
  purpose text NOT NULL CHECK (purpose IN (
    'offer_acceptance',
    'personal_data_consent',
    'privacy_notice_acknowledgement',
    'newsletter_opt_in'
  )),
  document_key text NOT NULL,
  policy_version text NOT NULL CHECK (length(btrim(policy_version)) BETWEEN 1 AND 80),
  required boolean NOT NULL,
  required_decision text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (flow_key, purpose),
  CHECK (
    (required = true AND required_decision IS NOT NULL AND required_decision IN ('accepted', 'acknowledged'))
    OR
    (required = false AND required_decision IS NULL)
  )
);

COMMENT ON TABLE public.consent_purpose_policies IS
  'Trusted, versioned purpose requirements for a flow. Intentionally empty until legal review approves the registration policy.';

CREATE TABLE public.consent_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
  email_normalized text NOT NULL CHECK (
    email_normalized = lower(btrim(email_normalized))
    AND length(email_normalized) BETWEEN 3 AND 320
  ),
  locale text NOT NULL CHECK (length(btrim(locale)) BETWEEN 2 AND 20),
  flow_key text NOT NULL DEFAULT 'registration',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'consumed', 'expired', 'revoked')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  consumed_at timestamptz,
  consumed_by uuid,
  request_id uuid,
  CHECK (
    (status = 'consumed' AND consumed_at IS NOT NULL AND consumed_by IS NOT NULL)
    OR
    (status <> 'consumed' AND consumed_at IS NULL AND consumed_by IS NULL)
  )
);

COMMENT ON TABLE public.consent_intents IS
  'Short-lived, single-use registration intent. Only a SHA-256 token hash is stored; the raw token is delivered once by a trusted server endpoint.';

CREATE INDEX consent_intents_expiry_idx
  ON public.consent_intents (expires_at)
  WHERE status = 'pending';

CREATE TABLE public.consent_intent_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  intent_id uuid NOT NULL REFERENCES public.consent_intents(id) ON DELETE RESTRICT,
  purpose text NOT NULL CHECK (purpose IN (
    'offer_acceptance',
    'personal_data_consent',
    'privacy_notice_acknowledgement',
    'newsletter_opt_in'
  )),
  decision text NOT NULL CHECK (decision IN ('accepted', 'acknowledged', 'declined', 'not_selected')),
  required_snapshot boolean NOT NULL,
  policy_version_snapshot text NOT NULL,
  legal_document_id uuid NOT NULL REFERENCES public.legal_documents(id) ON DELETE RESTRICT,
  document_key_snapshot text NOT NULL,
  document_version_snapshot text NOT NULL,
  document_locale_snapshot text NOT NULL,
  document_sha256_snapshot text NOT NULL CHECK (document_sha256_snapshot ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (intent_id, purpose)
);

COMMENT ON TABLE public.consent_intent_items IS
  'Server-generated snapshot of each purpose decision and exact legal-document revision for a consent intent.';

CREATE TABLE public.consent_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  principal_id uuid NOT NULL,
  scope_type text NOT NULL DEFAULT 'principal' CHECK (scope_type IN ('principal', 'account', 'organization', 'workspace')),
  scope_id uuid NOT NULL,
  intent_id uuid NOT NULL REFERENCES public.consent_intents(id) ON DELETE RESTRICT,
  legal_document_id uuid NOT NULL REFERENCES public.legal_documents(id) ON DELETE RESTRICT,
  purpose text NOT NULL CHECK (purpose IN (
    'offer_acceptance',
    'personal_data_consent',
    'privacy_notice_acknowledgement',
    'newsletter_opt_in'
  )),
  policy_version text NOT NULL,
  required boolean NOT NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'accepted', 'acknowledged', 'declined', 'not_selected', 'withdrawn'
  )),
  document_key text NOT NULL,
  document_version text NOT NULL,
  document_locale text NOT NULL,
  document_sha256 text NOT NULL CHECK (document_sha256 ~ '^[0-9a-f]{64}$'),
  occurred_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'registration' CHECK (source IN ('registration', 'account_settings', 'administrative')),
  request_id uuid,
  CHECK (scope_type = 'principal' OR scope_id IS NOT NULL)
);

COMMENT ON TABLE public.consent_events IS
  'Append-only legal decision evidence. principal_id is the current identity-provider subject mapped by the Auth adapter; it is not a provider-specific legal model.';

CREATE INDEX consent_events_principal_time_idx
  ON public.consent_events (principal_id, occurred_at DESC);
CREATE INDEX consent_events_scope_time_idx
  ON public.consent_events (scope_type, scope_id, occurred_at DESC);

ALTER TABLE public.legal_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_purpose_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_intent_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.legal_documents,
  public.consent_purpose_policies,
  public.consent_intents,
  public.consent_intent_items,
  public.consent_events
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE ON TABLE
  public.legal_documents,
  public.consent_purpose_policies,
  public.consent_intents
TO service_role;

GRANT SELECT, INSERT ON TABLE public.consent_intent_items TO service_role;
GRANT SELECT ON TABLE public.consent_events TO service_role;

CREATE OR REPLACE FUNCTION public.guard_legal_document_revision()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' OR NEW.approved_at IS NOT NULL OR NEW.approval_reference IS NOT NULL THEN
      RAISE EXCEPTION 'Legal document revisions must be created as drafts and approved through an explicit transition';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Legal document revisions cannot be deleted';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.document_key IS DISTINCT FROM OLD.document_key
     OR NEW.version IS DISTINCT FROM OLD.version
     OR NEW.locale IS DISTINCT FROM OLD.locale
     OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.source_uri IS DISTINCT FROM OLD.source_uri
     OR NEW.content_sha256 IS DISTINCT FROM OLD.content_sha256
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Legal document revision content is immutable; create a new revision';
  END IF;

  IF OLD.status <> 'draft' AND (
       NEW.approved_at IS DISTINCT FROM OLD.approved_at
       OR NEW.approval_reference IS DISTINCT FROM OLD.approval_reference
       OR NEW.effective_at IS DISTINCT FROM OLD.effective_at
     ) THEN
    RAISE EXCEPTION 'Legal approval evidence and effective date are immutable after approval';
  END IF;

  IF OLD.status = 'draft' AND NEW.status = 'draft' AND (
       NEW.approved_at IS DISTINCT FROM OLD.approved_at
       OR NEW.approval_reference IS DISTINCT FROM OLD.approval_reference
     ) THEN
    RAISE EXCEPTION 'Draft documents cannot contain legal approval evidence';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status = 'draft' AND NEW.status = 'approved'
        AND NEW.approved_at IS NOT NULL
        AND length(btrim(COALESCE(NEW.approval_reference, ''))) > 0
        AND NEW.effective_at IS NOT NULL)
      OR
      (OLD.status = 'approved' AND NEW.status = 'retired')
    ) THEN
      RAISE EXCEPTION 'Invalid legal document status transition: % -> %', OLD.status, NEW.status;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER legal_documents_revision_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.legal_documents
  FOR EACH ROW EXECUTE FUNCTION public.guard_legal_document_revision();

CREATE OR REPLACE FUNCTION public.guard_consent_intent_item_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_status text;
BEGIN
  SELECT status INTO v_status
    FROM public.consent_intents
   WHERE id = NEW.intent_id
   FOR UPDATE;

  IF NOT FOUND OR v_status <> 'pending' THEN
    RAISE EXCEPTION 'Consent intent items can only be added to a pending intent';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER consent_intent_items_pending_insert
  BEFORE INSERT ON public.consent_intent_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_consent_intent_item_insert();

CREATE OR REPLACE FUNCTION public.reject_immutable_evidence_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION '% rows are immutable; append a new event or revision', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER consent_intent_items_immutable
  BEFORE UPDATE OR DELETE ON public.consent_intent_items
  FOR EACH ROW EXECUTE FUNCTION public.reject_immutable_evidence_mutation();

CREATE TRIGGER consent_events_immutable
  BEFORE UPDATE OR DELETE ON public.consent_events
  FOR EACH ROW EXECUTE FUNCTION public.reject_immutable_evidence_mutation();

CREATE OR REPLACE FUNCTION public.guard_consent_intent_transition()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.consumed_at IS NOT NULL OR NEW.consumed_by IS NOT NULL THEN
      RAISE EXCEPTION 'Consent intents must be created in pending state';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Consent intents cannot be deleted';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.token_hash IS DISTINCT FROM OLD.token_hash
     OR NEW.email_normalized IS DISTINCT FROM OLD.email_normalized
     OR NEW.locale IS DISTINCT FROM OLD.locale
     OR NEW.flow_key IS DISTINCT FROM OLD.flow_key
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.request_id IS DISTINCT FROM OLD.request_id THEN
    RAISE EXCEPTION 'Consent intent identity and binding are immutable';
  END IF;

  IF OLD.status <> 'pending'
     OR NEW.status NOT IN ('consumed', 'expired', 'revoked') THEN
    RAISE EXCEPTION 'Invalid consent intent transition: % -> %', OLD.status, NEW.status;
  END IF;

  IF NEW.status = 'consumed' AND (NEW.consumed_at IS NULL OR NEW.consumed_by IS NULL) THEN
    RAISE EXCEPTION 'Consumed consent intent requires server consumption evidence';
  END IF;

  IF NEW.status <> 'consumed' AND (NEW.consumed_at IS NOT NULL OR NEW.consumed_by IS NOT NULL) THEN
    RAISE EXCEPTION 'Non-consumed intent cannot contain consumption evidence';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER consent_intents_transition_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.consent_intents
  FOR EACH ROW EXECUTE FUNCTION public.guard_consent_intent_transition();

CREATE OR REPLACE FUNCTION public.handle_new_user_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
  v_token text;
  v_intent public.consent_intents%ROWTYPE;
  v_policy_count integer;
  v_required_count integer;
  v_now timestamptz := clock_timestamp();
BEGIN
  -- Fail closed: legacy browser-supplied booleans are never legal evidence.
  v_token := NULLIF(btrim(NEW.raw_user_meta_data ->> 'stp_consent_intent'), '');
  IF v_token IS NULL THEN
    RAISE EXCEPTION 'Registration requires a valid server-issued consent intent';
  END IF;

  IF NEW.email IS NULL OR length(btrim(NEW.email)) = 0 THEN
    RAISE EXCEPTION 'Registration email is required for consent-intent binding';
  END IF;

  SELECT *
    INTO v_intent
    FROM public.consent_intents
   WHERE token_hash = digest(v_token, 'sha256')
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Consent intent is invalid or has already been consumed';
  END IF;

  IF v_intent.status <> 'pending' OR v_intent.expires_at <= v_now THEN
    RAISE EXCEPTION 'Consent intent is expired, revoked, or already consumed';
  END IF;

  IF v_intent.email_normalized <> lower(btrim(NEW.email)) THEN
    RAISE EXCEPTION 'Consent intent email does not match registration email';
  END IF;

  SELECT count(*), count(*) FILTER (WHERE required)
    INTO v_policy_count, v_required_count
    FROM public.consent_purpose_policies
   WHERE flow_key = v_intent.flow_key;

  IF v_policy_count = 0 OR v_required_count = 0 THEN
    RAISE EXCEPTION 'Registration legal policy is not configured and approved';
  END IF;

  -- Every policy purpose must have one matching immutable item, and every item
  -- must still match the current policy and an approved, effective document.
  IF EXISTS (
    SELECT 1
      FROM public.consent_purpose_policies p
      LEFT JOIN public.consent_intent_items i
        ON i.intent_id = v_intent.id AND i.purpose = p.purpose
      LEFT JOIN public.legal_documents d
        ON d.id = i.legal_document_id
     WHERE p.flow_key = v_intent.flow_key
       AND (
         i.id IS NULL
         OR i.required_snapshot IS DISTINCT FROM p.required
         OR i.policy_version_snapshot IS DISTINCT FROM p.policy_version
         OR i.document_key_snapshot IS DISTINCT FROM p.document_key
         OR i.document_key_snapshot IS DISTINCT FROM d.document_key
         OR i.document_version_snapshot IS DISTINCT FROM d.version
         OR i.document_locale_snapshot IS DISTINCT FROM d.locale
         OR i.document_sha256_snapshot IS DISTINCT FROM d.content_sha256
         OR d.status <> 'approved'
         OR d.effective_at IS NULL
         OR d.effective_at > v_now
         OR d.locale <> v_intent.locale
         OR (p.required AND i.decision <> p.required_decision)
         OR (NOT p.required AND i.decision NOT IN ('accepted', 'acknowledged', 'declined', 'not_selected'))
       )
  ) THEN
    RAISE EXCEPTION 'Consent intent does not satisfy the approved legal policy or document snapshot';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.consent_intent_items i
     WHERE i.intent_id = v_intent.id
       AND NOT EXISTS (
         SELECT 1
           FROM public.consent_purpose_policies p
          WHERE p.flow_key = v_intent.flow_key
            AND p.purpose = i.purpose
       )
  ) THEN
    RAISE EXCEPTION 'Consent intent contains a purpose not allowed by the registration policy';
  END IF;

  INSERT INTO public.profiles (
    id, full_name, email, created_at, updated_at
  ) VALUES (
    NEW.id,
    NEW.raw_user_meta_data ->> 'full_name',
    NEW.email,
    v_now,
    v_now
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
    email = EXCLUDED.email,
    updated_at = v_now;

  INSERT INTO public.consent_events (
    principal_id, scope_type, scope_id, intent_id, legal_document_id,
    purpose, policy_version, required, event_type, document_key, document_version, document_locale,
    document_sha256, occurred_at, recorded_at, source, request_id
  )
  SELECT
    NEW.id,
    'principal',
    NEW.id,
    v_intent.id,
    i.legal_document_id,
    i.purpose,
    i.policy_version_snapshot,
    i.required_snapshot,
    i.decision,
    i.document_key_snapshot,
    i.document_version_snapshot,
    i.document_locale_snapshot,
    i.document_sha256_snapshot,
    v_now,
    v_now,
    'registration',
    v_intent.request_id
  FROM public.consent_intent_items i
  WHERE i.intent_id = v_intent.id;

  -- Maintain legacy profile projections without conflating a privacy-notice
  -- acknowledgement with consent to personal-data processing.
  UPDATE public.profiles p
     SET accepted_offer_at = COALESCE(
           p.accepted_offer_at,
           (SELECT min(e.occurred_at) FROM public.consent_events e
             WHERE e.intent_id = v_intent.id AND e.purpose = 'offer_acceptance'
               AND e.event_type = 'accepted')
         ),
         accepted_offer_version = COALESCE(
           p.accepted_offer_version,
           (SELECT max(e.document_version) FROM public.consent_events e
             WHERE e.intent_id = v_intent.id AND e.purpose = 'offer_acceptance'
               AND e.event_type = 'accepted')
         ),
         accepted_privacy_at = COALESCE(
           p.accepted_privacy_at,
           (SELECT min(e.occurred_at) FROM public.consent_events e
             WHERE e.intent_id = v_intent.id AND e.purpose = 'personal_data_consent'
               AND e.event_type = 'accepted')
         ),
         accepted_privacy_version = COALESCE(
           p.accepted_privacy_version,
           (SELECT max(e.document_version) FROM public.consent_events e
             WHERE e.intent_id = v_intent.id AND e.purpose = 'personal_data_consent'
               AND e.event_type = 'accepted')
         ),
         accepted_newsletter_at = COALESCE(
           p.accepted_newsletter_at,
           (SELECT min(e.occurred_at) FROM public.consent_events e
             WHERE e.intent_id = v_intent.id AND e.purpose = 'newsletter_opt_in'
               AND e.event_type = 'accepted')
         ),
         accepted_newsletter_version = COALESCE(
           p.accepted_newsletter_version,
           (SELECT max(e.document_version) FROM public.consent_events e
             WHERE e.intent_id = v_intent.id AND e.purpose = 'newsletter_opt_in'
               AND e.event_type = 'accepted')
         )
   WHERE p.id = NEW.id;

  UPDATE public.consent_intents
     SET status = 'consumed',
         consumed_at = v_now,
         consumed_by = NEW.id
   WHERE id = v_intent.id;

  -- Remove the one-time bearer token and all legacy client claims immediately.
  -- The Auth INSERT trigger runs in the same transaction: any failure above
  -- aborts user creation and all evidence writes together.
  UPDATE auth.users
     SET raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb)
       - 'stp_consent_intent'
       - 'accepted_offer'
       - 'accepted_privacy'
       - 'accepted_newsletter'
       - 'consent_version'
   WHERE id = NEW.id;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user_profile() FROM PUBLIC, anon, authenticated;

-- Preserve the existing trigger name and Auth integration point. Only the
-- trusted trigger implementation changes; no parallel registration system is added.
DROP TRIGGER IF EXISTS on_auth_user_created_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user_profile();
