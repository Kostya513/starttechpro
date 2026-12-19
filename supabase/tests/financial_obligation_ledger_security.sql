-- WP-15B: Financial Obligation Ledger schema, security and idempotency tests.
BEGIN;

INSERT INTO public.consent_intents (
  id, token_hash, email_normalized, locale, flow_key, expires_at
) VALUES
 ('08100000-0000-4000-8000-000000000001', digest('wp15b-principal-one-token', 'sha256'),
  'wp15b-one@example.test', 'ru', 'registration', now() + interval '10 minutes'),
 ('08100000-0000-4000-8000-000000000002', digest('wp15b-principal-two-token', 'sha256'),
  'wp15b-two@example.test', 'ru', 'registration', now() + interval '10 minutes');

INSERT INTO public.consent_intent_items (
  intent_id, purpose, decision, required_snapshot, policy_version_snapshot,
  legal_document_id, document_key_snapshot, document_version_snapshot,
  document_locale_snapshot, document_sha256_snapshot
)
SELECT i.id, p.purpose, p.decision, p.required, 'ci-fixture-policy-v1',
       d.id, d.document_key, d.version, d.locale, d.content_sha256
FROM public.consent_intents i
CROSS JOIN (VALUES
  ('offer_acceptance', 'accepted', true, 'offer'),
  ('privacy_notice_acknowledgement', 'acknowledged', true, 'privacy'),
  ('newsletter_opt_in', 'not_selected', false, 'newsletter')
) AS p(purpose, decision, required, document_key)
JOIN public.legal_documents d
  ON d.document_key = p.document_key AND d.version = 'ci-fixture-1' AND d.locale = 'ru'
WHERE i.id IN ('08100000-0000-4000-8000-000000000001','08100000-0000-4000-8000-000000000002');

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
 ('08000000-0000-4000-8000-000000000001', 'wp15b-one@example.test',
  '{"stp_consent_intent":"wp15b-principal-one-token"}'::jsonb),
 ('08000000-0000-4000-8000-000000000002', 'wp15b-two@example.test',
  '{"stp_consent_intent":"wp15b-principal-two-token"}'::jsonb);

INSERT INTO public.projects (id, user_id, name, type)
VALUES ('08400000-0000-4000-8000-000000000001',
        '08000000-0000-4000-8000-000000000001',
        'WP-15B retained source project', 'website');

INSERT INTO public.financial_pricing_policies (
  id, policy_code, version, source_domain, obligation_type, currency,
  effective_from, status, calculation_engine_version, parameters,
  policy_digest, approval_reference, approved_at
) VALUES (
  '08200000-0000-4000-8000-000000000001', 'ci.test.fixed', 1, 'ci_test',
  'test_charge', 'RUB', now() - interval '1 day', 'approved', 'ci-test-v1',
  '{"unit_rate_minor":100}'::jsonb,
  encode(digest('ci-test-policy-v1', 'sha256'), 'hex'),
  'ci-only-fixture', now()
);

SET LOCAL ROLE service_role;

DO $$
DECLARE
  v_source uuid;
  v_digest text;
  v_replayed boolean;
  v_obligation uuid;
  v_status text;
  v_settlement uuid;
  v_failed boolean;
  v_items jsonb;
  v_conflicting_items jsonb;
BEGIN
  SELECT source_event_id, evidence_digest, replayed
    INTO v_source, v_digest, v_replayed
    FROM public.record_financial_source_event(
      'ci_test','usage_recorded','wp15b-source-001',
      '08000000-0000-4000-8000-000000000001','08400000-0000-4000-8000-000000000001',NULL,NULL,now(),
      'internal_transaction',1,'{"units":1,"category":"test"}'::jsonb,NULL
    );
  IF v_source IS NULL OR v_replayed OR length(v_digest) <> 64 THEN
    RAISE EXCEPTION 'Source event creation did not return a new SHA-256 evidence record';
  END IF;

  SELECT source_event_id, evidence_digest, replayed
    INTO v_source, v_digest, v_replayed
    FROM public.record_financial_source_event(
      'ci_test','usage_recorded','wp15b-source-001',
      '08000000-0000-4000-8000-000000000001','08400000-0000-4000-8000-000000000001',NULL,NULL,now(),
      'internal_transaction',1,'{"category":"test","units":1}'::jsonb,NULL
    );
  IF NOT v_replayed THEN
    RAISE EXCEPTION 'Equivalent source event retry was not idempotent';
  END IF;

  v_failed := false;
  BEGIN
    PERFORM * FROM public.record_financial_source_event(
      'ci_test','usage_recorded','wp15b-source-001',
      '08000000-0000-4000-8000-000000000001','08400000-0000-4000-8000-000000000001',NULL,NULL,now(),
      'internal_transaction',1,'{"units":2}'::jsonb,NULL
    );
  EXCEPTION WHEN unique_violation THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Source event key accepted a different evidence digest';
  END IF;

  v_items := jsonb_build_array(jsonb_build_object(
    'source_event_id',v_source,'item_key','base-unit','description','CI test unit',
    'quantity',1,'unit','unit','unit_rate_minor',100,'amount_minor',100,
    'calculation_snapshot',jsonb_build_object('source','fixture')
  ));
  v_conflicting_items := jsonb_set(v_items, '{0,amount_minor}', '101'::jsonb);

  SELECT obligation_id, obligation_status, replayed
    INTO v_obligation, v_status, v_replayed
    FROM public.create_financial_obligation(
      'wp15b-obligation-001','test_charge','ci_test',
      'principal','08000000-0000-4000-8000-000000000001',NULL,
      'platform',NULL,NULL,100,'RUB',
      '08200000-0000-4000-8000-000000000001',
      '{"engine":"ci-test-v1"}'::jsonb,v_items,'ci_test_service',NULL,NULL
    );
  IF v_obligation IS NULL OR v_status <> 'open' OR v_replayed THEN
    RAISE EXCEPTION 'Obligation creation did not return a new open obligation';
  END IF;

  SELECT obligation_id, obligation_status, replayed
    INTO v_obligation, v_status, v_replayed
    FROM public.create_financial_obligation(
      'wp15b-obligation-001','test_charge','ci_test',
      'principal','08000000-0000-4000-8000-000000000001',NULL,
      'platform',NULL,NULL,100,'RUB',
      '08200000-0000-4000-8000-000000000001',
      '{"engine":"ci-test-v1"}'::jsonb,v_items,'ci_test_service',NULL,NULL
    );
  IF NOT v_replayed THEN
    RAISE EXCEPTION 'Obligation replay did not return the original obligation';
  END IF;

  v_failed := false;
  BEGIN
    PERFORM * FROM public.create_financial_obligation(
      'wp15b-obligation-001','test_charge','ci_test',
      'principal','08000000-0000-4000-8000-000000000001',NULL,
      'platform',NULL,NULL,101,'RUB',
      '08200000-0000-4000-8000-000000000001',
      '{"engine":"ci-test-v1"}'::jsonb,v_conflicting_items,'ci_test_service',NULL,NULL
    );
  EXCEPTION WHEN unique_violation THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Obligation key accepted a conflicting request';
  END IF;

  v_failed := false;
  BEGIN
    PERFORM * FROM public.create_financial_obligation(
      'wp15b-obligation-bad-sum','test_charge','ci_test',
      'principal','08000000-0000-4000-8000-000000000001',NULL,
      'platform',NULL,NULL,101,'RUB',
      '08200000-0000-4000-8000-000000000001',
      '{"engine":"ci-test-v1"}'::jsonb,v_items,'ci_test_service',NULL,NULL
    );
  EXCEPTION WHEN check_violation THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Obligation amount mismatch was accepted';
  END IF;

  SELECT settlement_id, settlement_status, replayed
    INTO v_settlement, v_status, v_replayed
    FROM public.begin_financial_obligation_settlement(
      v_obligation,'wp15b-settlement-001','wallet_debit',60
    );
  IF v_settlement IS NULL OR v_status <> 'pending' OR v_replayed THEN
    RAISE EXCEPTION 'Settlement intent was not created as pending';
  END IF;

  SELECT settlement_id, settlement_status, replayed
    INTO v_settlement, v_status, v_replayed
    FROM public.begin_financial_obligation_settlement(
      v_obligation,'wp15b-settlement-001','wallet_debit',60
    );
  IF NOT v_replayed OR v_status <> 'pending' THEN
    RAISE EXCEPTION 'Settlement intent retry was not idempotent';
  END IF;

  v_failed := false;
  BEGIN
    PERFORM * FROM public.begin_financial_obligation_settlement(
      v_obligation,'wp15b-settlement-002','wallet_debit',50
    );
  EXCEPTION WHEN check_violation THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Pending settlement reservations allowed over-allocation';
  END IF;

END;
$$;

RESET ROLE;

DO $$
BEGIN
  IF has_table_privilege('anon','public.financial_obligations','SELECT')
     OR has_table_privilege('authenticated','public.financial_obligations','SELECT')
     OR has_table_privilege('authenticated','public.financial_obligations','INSERT')
     OR has_table_privilege('service_role','public.financial_obligations','INSERT')
     OR has_table_privilege('service_role','public.financial_obligations','UPDATE')
     OR has_table_privilege('service_role','public.financial_obligations','DELETE') THEN
    RAISE EXCEPTION 'Direct Financial Obligation Ledger table writes or browser reads are enabled';
  END IF;
  IF has_function_privilege('anon','public.record_financial_source_event(text,text,text,uuid,uuid,text,text,timestamptz,text,integer,jsonb,uuid)','EXECUTE')
     OR has_function_privilege('authenticated','public.create_financial_obligation(text,text,text,text,uuid,text,text,uuid,text,bigint,text,uuid,jsonb,jsonb,text,timestamptz,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Untrusted roles can invoke Financial Obligation Ledger write RPCs';
  END IF;
  IF NOT has_function_privilege('service_role','public.begin_financial_obligation_settlement(uuid,text,text,bigint)','EXECUTE') THEN
    RAISE EXCEPTION 'Service role cannot create a controlled settlement intent';
  END IF;
END;
$$;

DO $$
DECLARE
  v_failed boolean := false;
BEGIN
  BEGIN
    DELETE FROM public.principal_lifecycle
     WHERE principal_id = '08000000-0000-4000-8000-000000000001';
  EXCEPTION WHEN foreign_key_violation THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Principal with financial evidence was not protected from deletion';
  END IF;

  v_failed := false;
  BEGIN
    UPDATE public.financial_source_events SET source_event_type = 'tampered'
     WHERE source_event_key = 'wp15b-source-001';
  EXCEPTION WHEN SQLSTATE '55000' THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Immutable source evidence was modified';
  END IF;

  v_failed := false;
  BEGIN
    DELETE FROM public.projects
     WHERE id = '08400000-0000-4000-8000-000000000001';
  EXCEPTION WHEN foreign_key_violation THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Project with financial source evidence was not protected from deletion';
  END IF;

  v_failed := false;
  BEGIN
    UPDATE public.financial_pricing_policies
       SET parameters = '{"unit_rate_minor":200}'::jsonb
     WHERE id = '08200000-0000-4000-8000-000000000001';
  EXCEPTION WHEN SQLSTATE '55000' THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Approved pricing policy was mutable';
  END IF;
END;
$$;

ROLLBACK;
