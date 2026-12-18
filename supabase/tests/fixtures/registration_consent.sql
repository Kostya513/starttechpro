-- CI-only legal fixtures for tests that exercise the real Auth registration trigger.
-- This file is executed only by the disposable PostgreSQL smoke-test database.
-- It deliberately creates no production legal documents or registration policy.

INSERT INTO public.legal_documents (
  id, document_key, version, locale, title, source_uri, content_sha256, status
) VALUES
  ('06000000-0000-4000-8000-000000000001', 'offer', 'ci-fixture-1', 'ru',
   'CI offer fixture', 'https://example.test/ci/offer', repeat('a', 64), 'draft'),
  ('06000000-0000-4000-8000-000000000002', 'privacy', 'ci-fixture-1', 'ru',
   'CI privacy notice fixture', 'https://example.test/ci/privacy', repeat('b', 64), 'draft'),
  ('06000000-0000-4000-8000-000000000003', 'newsletter', 'ci-fixture-1', 'ru',
   'CI newsletter fixture', 'https://example.test/ci/newsletter', repeat('c', 64), 'draft');

UPDATE public.legal_documents
   SET status = 'approved',
       effective_at = now() - interval '1 day',
       approved_at = now() - interval '1 day',
       approval_reference = 'ci-only-test-fixture'
 WHERE id IN (
   '06000000-0000-4000-8000-000000000001',
   '06000000-0000-4000-8000-000000000002',
   '06000000-0000-4000-8000-000000000003'
 );

INSERT INTO public.consent_purpose_policies (
  flow_key, purpose, document_key, policy_version, required, required_decision
) VALUES
  ('registration', 'offer_acceptance', 'offer', 'ci-fixture-policy-v1', true, 'accepted'),
  ('registration', 'privacy_notice_acknowledgement', 'privacy', 'ci-fixture-policy-v1', true, 'acknowledged'),
  ('registration', 'newsletter_opt_in', 'newsletter', 'ci-fixture-policy-v1', false, NULL);

-- Each financial-test principal receives a separate, email-bound, single-use
-- server-issued intent with exact policy/document snapshots.
INSERT INTO public.consent_intents (
  id, token_hash, email_normalized, locale, flow_key, expires_at
) VALUES
  ('06100000-0000-4000-8000-000000000001',
   digest('ci-payment-partner-consent-token-v1', 'sha256'),
   'ci-partner@example.test', 'ru', 'registration', now() + interval '10 minutes'),
  ('06100000-0000-4000-8000-000000000002',
   digest('ci-payment-payer-consent-token-v1', 'sha256'),
   'ci-payer@example.test', 'ru', 'registration', now() + interval '10 minutes'),
  ('06100000-0000-4000-8000-000000000003',
   digest('ci-payment-concurrency-consent-token-v1', 'sha256'),
   'ci-concurrency@example.test', 'ru', 'registration', now() + interval '10 minutes');

INSERT INTO public.consent_intent_items (
  intent_id, purpose, decision, required_snapshot, policy_version_snapshot,
  legal_document_id, document_key_snapshot, document_version_snapshot,
  document_locale_snapshot, document_sha256_snapshot
)
SELECT
  i.id, p.purpose, p.decision, p.required, 'ci-fixture-policy-v1',
  d.id, d.document_key, d.version, d.locale, d.content_sha256
FROM public.consent_intents i
CROSS JOIN (
  VALUES
    ('offer_acceptance', 'accepted', true, 'offer'),
    ('privacy_notice_acknowledgement', 'acknowledged', true, 'privacy'),
    ('newsletter_opt_in', 'not_selected', false, 'newsletter')
) AS p(purpose, decision, required, document_key)
JOIN public.legal_documents d
  ON d.document_key = p.document_key
 AND d.version = 'ci-fixture-1'
 AND d.locale = 'ru'
WHERE i.id IN (
  '06100000-0000-4000-8000-000000000001',
  '06100000-0000-4000-8000-000000000002',
  '06100000-0000-4000-8000-000000000003'
);
