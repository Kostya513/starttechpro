-- WP-05A regression tests: trusted consent intent, immutable evidence and fail-closed signup.
BEGIN;

DO $$
DECLARE
  v_failed boolean := false;
BEGIN
  -- Legacy client claims must never create an account or profile without a
  -- server-issued, single-use consent intent.
  BEGIN
    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES (
      '05000000-0000-4000-8000-000000000001',
      'legacy-claims@example.test',
      '{"full_name":"Legacy","accepted_offer":true,"accepted_privacy":true,"accepted_newsletter":true,"consent_version":"attacker-controlled"}'::jsonb
    );
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;

  IF NOT v_failed THEN
    RAISE EXCEPTION 'Legacy client-supplied consent claims unexpectedly allowed registration';
  END IF;

  IF EXISTS (SELECT 1 FROM auth.users WHERE id = '05000000-0000-4000-8000-000000000001')
     OR EXISTS (SELECT 1 FROM public.profiles WHERE id = '05000000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'Failed legacy registration left partial Auth/profile state';
  END IF;
END;
$$;

-- A valid-looking token cannot authorize signup while no legal policy is configured.
INSERT INTO public.consent_intents (
  id, token_hash, email_normalized, locale, flow_key, expires_at
) VALUES (
  '05200000-0000-4000-8000-000000000010',
  public.digest('wp05a-token-no-policy-0000000000000000000000000000000000', 'sha256'),
  'no-policy@example.test', 'ru', 'registration', now() + interval '10 minutes'
);

DO $$
DECLARE
  v_failed boolean := false;
BEGIN
  BEGIN
    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES (
      '05000000-0000-4000-8000-000000000010',
      'no-policy@example.test',
      '{"stp_consent_intent":"wp05a-token-no-policy-0000000000000000000000000000000000"}'::jsonb
    );
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;

  IF NOT v_failed OR EXISTS (
    SELECT 1 FROM auth.users WHERE id = '05000000-0000-4000-8000-000000000010'
  ) THEN
    RAISE EXCEPTION 'Signup succeeded without a configured legal policy';
  END IF;
END;
$$;

-- Create legal revisions as drafts, then explicitly approve fixture revisions.
INSERT INTO public.legal_documents (
  id, document_key, version, locale, title, source_uri, content_sha256, status
) VALUES
  ('05100000-0000-4000-8000-000000000001', 'offer', 'test-1', 'ru', 'Test offer', 'https://example.test/offer', repeat('a', 64), 'draft'),
  ('05100000-0000-4000-8000-000000000002', 'privacy', 'test-1', 'ru', 'Test privacy notice', 'https://example.test/privacy', repeat('b', 64), 'draft'),
  ('05100000-0000-4000-8000-000000000003', 'newsletter', 'test-1', 'ru', 'Test newsletter terms', 'https://example.test/newsletter', repeat('c', 64), 'draft');

UPDATE public.legal_documents
   SET status = 'approved',
       effective_at = now() - interval '1 day',
       approved_at = now() - interval '1 day',
       approval_reference = 'legal-review-fixture'
 WHERE id IN (
  '05100000-0000-4000-8000-000000000001',
  '05100000-0000-4000-8000-000000000002',
  '05100000-0000-4000-8000-000000000003'
 );

INSERT INTO public.consent_purpose_policies (
  flow_key, purpose, document_key, policy_version, required, required_decision
) VALUES
  ('registration', 'offer_acceptance', 'offer', 'policy-test-1', true, 'accepted'),
  ('registration', 'privacy_notice_acknowledgement', 'privacy', 'policy-test-1', true, 'acknowledged'),
  ('registration', 'newsletter_opt_in', 'newsletter', 'policy-test-1', false, NULL);

-- Successful registration: exact policy snapshot, matching email and one-time token.
INSERT INTO public.consent_intents (
  id, token_hash, email_normalized, locale, flow_key, status, expires_at, request_id
) VALUES (
  '05200000-0000-4000-8000-000000000001',
  public.digest('wp05a-one-time-token-success-00000000000000000000000000000000', 'sha256'),
  'valid-user@example.test',
  'ru',
  'registration',
  'pending',
  now() + interval '10 minutes',
  '05300000-0000-4000-8000-000000000001'
);

INSERT INTO public.consent_intent_items (
  intent_id, purpose, decision, required_snapshot, policy_version_snapshot,
  legal_document_id, document_key_snapshot, document_version_snapshot,
  document_locale_snapshot, document_sha256_snapshot
) VALUES
  ('05200000-0000-4000-8000-000000000001', 'offer_acceptance', 'accepted', true, 'policy-test-1',
   '05100000-0000-4000-8000-000000000001', 'offer', 'test-1', 'ru', repeat('a', 64)),
  ('05200000-0000-4000-8000-000000000001', 'privacy_notice_acknowledgement', 'acknowledged', true, 'policy-test-1',
   '05100000-0000-4000-8000-000000000002', 'privacy', 'test-1', 'ru', repeat('b', 64)),
  ('05200000-0000-4000-8000-000000000001', 'newsletter_opt_in', 'not_selected', false, 'policy-test-1',
   '05100000-0000-4000-8000-000000000003', 'newsletter', 'test-1', 'ru', repeat('c', 64));

INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES (
  '05000000-0000-4000-8000-000000000002',
  'valid-user@example.test',
  jsonb_build_object(
    'full_name', 'Valid User',
    'stp_consent_intent', 'wp05a-one-time-token-success-00000000000000000000000000000000',
    'accepted_offer', false,
    'accepted_privacy', false,
    'accepted_newsletter', true,
    'consent_version', 'forged-version'
  )
);

DO $$
DECLARE
  v_meta jsonb;
  v_status text;
BEGIN
  SELECT raw_user_meta_data INTO v_meta
    FROM auth.users
   WHERE id = '05000000-0000-4000-8000-000000000002';

  IF v_meta ? 'stp_consent_intent'
     OR v_meta ? 'accepted_offer'
     OR v_meta ? 'accepted_privacy'
     OR v_meta ? 'accepted_newsletter'
     OR v_meta ? 'consent_version' THEN
    RAISE EXCEPTION 'One-time token or legacy consent claims were not scrubbed from Auth metadata';
  END IF;

  SELECT status INTO v_status
    FROM public.consent_intents
   WHERE id = '05200000-0000-4000-8000-000000000001';

  IF v_status <> 'consumed' THEN
    RAISE EXCEPTION 'Consent intent was not consumed atomically';
  END IF;

  IF (SELECT count(*) FROM public.consent_events
       WHERE principal_id = '05000000-0000-4000-8000-000000000002') <> 3 THEN
    RAISE EXCEPTION 'Expected exactly three consent decision evidence events';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.consent_events
     WHERE principal_id = '05000000-0000-4000-8000-000000000002'
       AND purpose = 'offer_acceptance'
       AND policy_version = 'policy-test-1'
       AND required = true
       AND event_type = 'accepted'
       AND document_sha256 = repeat('a', 64)
  ) THEN
    RAISE EXCEPTION 'Consent event did not preserve the policy and exact document snapshot';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
     WHERE id = '05000000-0000-4000-8000-000000000002'
       AND accepted_offer_at IS NOT NULL
       AND accepted_privacy_at IS NULL
       AND accepted_newsletter_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Legacy profile projections are incorrect or privacy acknowledgement was conflated with consent';
  END IF;
END;
$$;

-- Reusing the consumed bearer token must fail and must not leave a second user.
DO $$
DECLARE
  v_failed boolean := false;
BEGIN
  BEGIN
    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES (
      '05000000-0000-4000-8000-000000000003',
      'valid-user@example.test',
      '{"stp_consent_intent":"wp05a-one-time-token-success-00000000000000000000000000000000"}'::jsonb
    );
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;

  IF NOT v_failed OR EXISTS (
    SELECT 1 FROM auth.users WHERE id = '05000000-0000-4000-8000-000000000003'
  ) THEN
    RAISE EXCEPTION 'Consumed consent token was replayed successfully';
  END IF;
END;
$$;

-- A valid token bound to another email must fail.
INSERT INTO public.consent_intents (
  id, token_hash, email_normalized, locale, flow_key, expires_at
) VALUES (
  '05200000-0000-4000-8000-000000000002',
  public.digest('wp05a-one-time-token-email-mismatch-000000000000000000000000000', 'sha256'),
  'expected@example.test', 'ru', 'registration', now() + interval '10 minutes'
);

INSERT INTO public.consent_intent_items (
  intent_id, purpose, decision, required_snapshot, policy_version_snapshot,
  legal_document_id, document_key_snapshot, document_version_snapshot,
  document_locale_snapshot, document_sha256_snapshot
) VALUES
  ('05200000-0000-4000-8000-000000000002', 'offer_acceptance', 'accepted', true, 'policy-test-1',
   '05100000-0000-4000-8000-000000000001', 'offer', 'test-1', 'ru', repeat('a', 64)),
  ('05200000-0000-4000-8000-000000000002', 'privacy_notice_acknowledgement', 'acknowledged', true, 'policy-test-1',
   '05100000-0000-4000-8000-000000000002', 'privacy', 'test-1', 'ru', repeat('b', 64)),
  ('05200000-0000-4000-8000-000000000002', 'newsletter_opt_in', 'not_selected', false, 'policy-test-1',
   '05100000-0000-4000-8000-000000000003', 'newsletter', 'test-1', 'ru', repeat('c', 64));

DO $$
DECLARE
  v_failed boolean := false;
BEGIN
  BEGIN
    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES (
      '05000000-0000-4000-8000-000000000004',
      'different@example.test',
      '{"stp_consent_intent":"wp05a-one-time-token-email-mismatch-000000000000000000000000000"}'::jsonb
    );
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;

  IF NOT v_failed OR EXISTS (
    SELECT 1 FROM auth.users WHERE id = '05000000-0000-4000-8000-000000000004'
  ) THEN
    RAISE EXCEPTION 'Email-mismatched consent intent was accepted';
  END IF;
END;
$$;

-- A document hash/version snapshot that differs from the approved registry must fail.
INSERT INTO public.consent_intents (
  id, token_hash, email_normalized, locale, flow_key, expires_at
) VALUES (
  '05200000-0000-4000-8000-000000000006',
  public.digest('wp05a-token-document-mismatch-000000000000000000000000000000', 'sha256'),
  'document-mismatch@example.test', 'ru', 'registration', now() + interval '10 minutes'
);

INSERT INTO public.consent_intent_items (
  intent_id, purpose, decision, required_snapshot, policy_version_snapshot,
  legal_document_id, document_key_snapshot, document_version_snapshot,
  document_locale_snapshot, document_sha256_snapshot
) VALUES
  ('05200000-0000-4000-8000-000000000006', 'offer_acceptance', 'accepted', true, 'policy-test-1',
   '05100000-0000-4000-8000-000000000001', 'offer', 'test-1', 'ru', repeat('f', 64)),
  ('05200000-0000-4000-8000-000000000006', 'privacy_notice_acknowledgement', 'acknowledged', true, 'policy-test-1',
   '05100000-0000-4000-8000-000000000002', 'privacy', 'test-1', 'ru', repeat('b', 64)),
  ('05200000-0000-4000-8000-000000000006', 'newsletter_opt_in', 'not_selected', false, 'policy-test-1',
   '05100000-0000-4000-8000-000000000003', 'newsletter', 'test-1', 'ru', repeat('c', 64));

DO $$
DECLARE
  v_failed boolean := false;
BEGIN
  BEGIN
    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES (
      '05000000-0000-4000-8000-000000000006',
      'document-mismatch@example.test',
      '{"stp_consent_intent":"wp05a-token-document-mismatch-000000000000000000000000000000"}'::jsonb
    );
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;

  IF NOT v_failed OR EXISTS (
    SELECT 1 FROM auth.users WHERE id = '05000000-0000-4000-8000-000000000006'
  ) THEN
    RAISE EXCEPTION 'Document hash mismatch was accepted';
  END IF;
END;
$$;

-- Expired intents cannot authorize registration.
INSERT INTO public.consent_intents (
  id, token_hash, email_normalized, locale, flow_key, expires_at
) VALUES (
  '05200000-0000-4000-8000-000000000003',
  public.digest('wp05a-one-time-token-expired-000000000000000000000000000000000', 'sha256'),
  'expired@example.test', 'ru', 'registration', now() - interval '1 minute'
);

DO $$
DECLARE
  v_failed boolean := false;
BEGIN
  BEGIN
    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES (
      '05000000-0000-4000-8000-000000000005',
      'expired@example.test',
      '{"stp_consent_intent":"wp05a-one-time-token-expired-000000000000000000000000000000000"}'::jsonb
    );
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;

  IF NOT v_failed OR EXISTS (
    SELECT 1 FROM auth.users WHERE id = '05000000-0000-4000-8000-000000000005'
  ) THEN
    RAISE EXCEPTION 'Expired consent intent was accepted';
  END IF;
END;
$$;

-- Legal document bytes/identity and accepted event evidence cannot be rewritten.
DO $$
DECLARE
  v_failed boolean := false;
BEGIN
  BEGIN
    UPDATE public.legal_documents
       SET content_sha256 = repeat('f', 64)
     WHERE id = '05100000-0000-4000-8000-000000000001';
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Approved legal document revision was mutable';
  END IF;

  v_failed := false;
  BEGIN
    UPDATE public.consent_events
       SET event_type = 'withdrawn'
     WHERE intent_id = '05200000-0000-4000-8000-000000000001'
       AND purpose = 'offer_acceptance';
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Consent evidence event was mutable';
  END IF;

  v_failed := false;
  BEGIN
    DELETE FROM public.consent_events
     WHERE intent_id = '05200000-0000-4000-8000-000000000001'
       AND purpose = 'offer_acceptance';
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Consent evidence event was deletable';
  END IF;
END;
$$;

DO $$
BEGIN
  IF has_table_privilege('anon', 'public.consent_events', 'SELECT')
     OR has_table_privilege('authenticated', 'public.consent_events', 'SELECT') THEN
    RAISE EXCEPTION 'Untrusted roles must not read consent evidence';
  END IF;

  IF has_table_privilege('anon', 'public.consent_intents', 'INSERT')
     OR has_table_privilege('authenticated', 'public.consent_intents', 'INSERT') THEN
    RAISE EXCEPTION 'Untrusted roles must not create consent intents';
  END IF;

  IF NOT has_table_privilege('service_role', 'public.consent_intents', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.consent_events', 'SELECT') THEN
    RAISE EXCEPTION 'Trusted server role is missing required consent privileges';
  END IF;

  IF has_table_privilege('service_role', 'public.consent_events', 'INSERT')
     OR has_table_privilege('service_role', 'public.consent_events', 'UPDATE')
     OR has_table_privilege('service_role', 'public.consent_events', 'DELETE')
     OR has_table_privilege('service_role', 'public.consent_intent_items', 'UPDATE')
     OR has_table_privilege('service_role', 'public.consent_intent_items', 'DELETE')
     OR has_table_privilege('service_role', 'public.consent_intents', 'DELETE') THEN
    RAISE EXCEPTION 'Trusted API role must not rewrite or delete consent evidence';
  END IF;

  IF has_function_privilege('anon', 'public.handle_new_user_profile()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.handle_new_user_profile()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Untrusted roles must not execute the Auth trigger function directly';
  END IF;
END;
$$;

ROLLBACK;
