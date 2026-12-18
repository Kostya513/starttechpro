BEGIN;

-- Create an isolated CI Principal using the same trusted registration path as production.
INSERT INTO public.consent_intents (
  id, token_hash, email_normalized, locale, flow_key, expires_at
) VALUES
  ('07100000-0000-4000-8000-000000000001',
   digest('wp13a-primary-consent-token-ci', 'sha256'),
   'wp13a-primary@example.test', 'ru', 'registration', now() + interval '10 minutes'),
  ('07100000-0000-4000-8000-000000000002',
   digest('wp13a-other-consent-token-ci', 'sha256'),
   'wp13a-other@example.test', 'ru', 'registration', now() + interval '10 minutes');

INSERT INTO public.consent_intent_items (
  intent_id, purpose, decision, required_snapshot, policy_version_snapshot,
  legal_document_id, document_key_snapshot, document_version_snapshot,
  document_locale_snapshot, document_sha256_snapshot
)
SELECT
  i.id, p.purpose, p.decision, p.required, 'ci-fixture-policy-v1',
  d.id, d.document_key, d.version, d.locale, d.content_sha256
FROM public.consent_intents AS i
CROSS JOIN (
  VALUES
    ('offer_acceptance', 'accepted', true, 'offer'),
    ('privacy_notice_acknowledgement', 'acknowledged', true, 'privacy'),
    ('newsletter_opt_in', 'not_selected', false, 'newsletter')
) AS p(purpose, decision, required, document_key)
JOIN public.legal_documents AS d
  ON d.document_key = p.document_key
 AND d.version = 'ci-fixture-1'
 AND d.locale = 'ru'
WHERE i.id IN (
  '07100000-0000-4000-8000-000000000001',
  '07100000-0000-4000-8000-000000000002'
);

INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES
 ('07000000-0000-4000-8000-000000000001', 'wp13a-primary@example.test',
  '{"stp_consent_intent":"wp13a-primary-consent-token-ci"}'::jsonb),
 ('07000000-0000-4000-8000-000000000002', 'wp13a-other@example.test',
  '{"stp_consent_intent":"wp13a-other-consent-token-ci"}'::jsonb);

-- The lifecycle trigger must cover both backfilled and newly created Principals.
DO $$
BEGIN
  IF (SELECT count(*) FROM public.principal_lifecycle
       WHERE principal_id IN (
         '07000000-0000-4000-8000-000000000001',
         '07000000-0000-4000-8000-000000000002'
       ) AND state = 'active') <> 2 THEN
    RAISE EXCEPTION 'Auth INSERT did not create one active lifecycle row per Principal';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.user_wallets WHERE user_id = '07000000-0000-4000-8000-000000000001')
     OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = '07000000-0000-4000-8000-000000000001')
     OR (SELECT count(*) FROM public.consent_events WHERE principal_id = '07000000-0000-4000-8000-000000000001') <> 3 THEN
    RAISE EXCEPTION 'Lifecycle trigger interfered with existing wallet/profile/consent registration triggers';
  END IF;
END;
$$;

UPDATE public.user_wallets SET balance = 12500 WHERE user_id = '07000000-0000-4000-8000-000000000001';
INSERT INTO public.wallet_transactions (user_id, type, amount, balance_after, description)
VALUES ('07000000-0000-4000-8000-000000000001', 'topup', 12500, 12500, 'WP-13A preservation fixture');
INSERT INTO public.projects (user_id, name, type, description)
VALUES ('07000000-0000-4000-8000-000000000001', 'WP-13A preservation project', 'website', 'must remain unchanged');

-- Seed a version before closure so privileged UPDATE/DELETE paths can be tested.
INSERT INTO public.project_versions (project_id, version_number, title, author, status)
SELECT id, 0, 'Pre-closure baseline', 'user', 'draft'
  FROM public.projects
 WHERE user_id = '07000000-0000-4000-8000-000000000001'
 LIMIT 1;

-- A missing confirmation or key is rejected by the database boundary.
SET LOCAL "request.jwt.claim.sub" = '07000000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_failed boolean := false;
BEGIN
  BEGIN
    PERFORM * FROM public.request_account_closure(
      '07200000-0000-4000-8000-000000000001', false
    );
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Closure request accepted without explicit confirmation';
  END IF;
END;
$$;

SELECT * FROM public.request_account_closure(
  '07200000-0000-4000-8000-000000000001', true
);

-- Idempotent replay returns the same request; another key cannot create a second open request.
SELECT * FROM public.request_account_closure(
  '07200000-0000-4000-8000-000000000001', true
);

DO $$
DECLARE
  v_failed boolean := false;
BEGIN
  BEGIN
    PERFORM * FROM public.request_account_closure(
      '07200000-0000-4000-8000-000000000002', true
    );
  EXCEPTION WHEN unique_violation THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Second open closure request was accepted';
  END IF;
END;
$$;

-- Own reads remain available, while new direct business writes are denied.
DO $$
DECLARE
  v_failed boolean := false;
  v_visible integer;
BEGIN
  SELECT count(*) INTO v_visible
    FROM public.projects
   WHERE user_id = auth.uid();
  IF v_visible <> 1 THEN
    RAISE EXCEPTION 'Closure request unexpectedly removed read access to owned projects';
  END IF;

  BEGIN
    INSERT INTO public.projects (user_id, name, type)
    VALUES (auth.uid(), 'Blocked during closure', 'website');
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Authenticated project insert was not blocked during closure';
  END IF;

  v_failed := false;
  BEGIN
    INSERT INTO public.project_versions (project_id, version_number, title, author, status)
    SELECT id, 999, 'Blocked version', 'user', 'draft'
      FROM public.projects
     WHERE user_id = auth.uid()
     LIMIT 1;
  EXCEPTION WHEN insufficient_privilege OR SQLSTATE '55000' THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Authenticated project-version insert was not blocked during closure';
  END IF;

  v_failed := false;
  BEGIN
    INSERT INTO public.analytics_events (project_id, user_id, event_type, event_name)
    SELECT id, auth.uid(), 'page_view', 'blocked-during-closure'
      FROM public.projects
     WHERE user_id = auth.uid()
     LIMIT 1;
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Authenticated analytics insert was not blocked during closure';
  END IF;

  v_failed := false;
  BEGIN
    INSERT INTO public.support_tickets (user_id, subject, message, category)
    VALUES (auth.uid(), 'Blocked ticket', 'Must not be created during closure', 'general');
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Authenticated support-ticket insert was not blocked during closure';
  END IF;

  UPDATE public.profiles SET full_name = 'Blocked update' WHERE id = auth.uid();
  GET DIAGNOSTICS v_visible = ROW_COUNT;
  IF v_visible <> 0 THEN
    RAISE EXCEPTION 'Authenticated profile update was not blocked during closure';
  END IF;

  v_failed := false;
  BEGIN
    INSERT INTO public.principal_lifecycle (principal_id, state)
    VALUES (auth.uid(), 'active');
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Direct lifecycle table write was not denied';
  END IF;
END;
$$;

RESET ROLE;

DO $$
BEGIN
  IF (SELECT state FROM public.principal_lifecycle
       WHERE principal_id = '07000000-0000-4000-8000-000000000001') <> 'closure_requested' THEN
    RAISE EXCEPTION 'Closure request did not atomically transition lifecycle state';
  END IF;
  IF (SELECT count(*) FROM public.account_closure_requests
       WHERE principal_id = '07000000-0000-4000-8000-000000000001'
         AND status = 'requested') <> 1
     OR (SELECT count(*) FROM public.account_closure_events
          WHERE principal_id = '07000000-0000-4000-8000-000000000001'
            AND event_type = 'requested') <> 1 THEN
    RAISE EXCEPTION 'Closure request/idempotency evidence is not unique';
  END IF;
END;
$$;

-- Privileged service-role paths must enforce lifecycle state independently of RLS.
DO $$
DECLARE
  v_failed boolean := false;
  v_success boolean;
  v_balance integer;
  v_count integer;
BEGIN
  BEGIN
    PERFORM * FROM public.create_project_version(
      (SELECT id FROM public.projects
        WHERE user_id = '07000000-0000-4000-8000-000000000001'
        ORDER BY created_at ASC LIMIT 1),
      '07300000-0000-4000-8000-000000000001',
      NULL, 'main', 'Blocked privileged version', 'must fail',
      'user', NULL, 'draft', '[]'::jsonb, '{}'::jsonb
    );
  EXCEPTION WHEN SQLSTATE '55000' THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Privileged atomic version creation bypassed Principal lifecycle';
  END IF;

  v_failed := false;
  BEGIN
    INSERT INTO public.project_versions (project_id, version_number, title, author, status)
    SELECT id, 999, 'Blocked privileged insert', 'user', 'draft'
      FROM public.projects
     WHERE user_id = '07000000-0000-4000-8000-000000000001'
     ORDER BY created_at ASC LIMIT 1;
  EXCEPTION WHEN SQLSTATE '55000' THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Privileged direct version insert bypassed Principal lifecycle';
  END IF;

  v_failed := false;
  BEGIN
    UPDATE public.project_versions
       SET title = 'Tampered while closing'
     WHERE title = 'Pre-closure baseline';
  EXCEPTION WHEN SQLSTATE '55000' THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Privileged version update bypassed Principal lifecycle';
  END IF;

  v_failed := false;
  BEGIN
    DELETE FROM public.project_versions
     WHERE title = 'Pre-closure baseline';
  EXCEPTION WHEN SQLSTATE '55000' THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Privileged version delete bypassed Principal lifecycle';
  END IF;

  SELECT success INTO v_success
    FROM public.deduct_wallet_atomic(
      '07000000-0000-4000-8000-000000000001', 100, 'RUB',
      'infrastructure_purchase'::public.transaction_type,
      'Blocked new user debit',
      jsonb_build_object('idempotency_key', 'wp14a-blocked-debit-001')
    );
  IF v_success IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'New privileged user debit was not blocked during closure';
  END IF;

  SELECT success, new_balance INTO v_success, v_balance
    FROM public.deduct_wallet_obligation_atomic(
      '07000000-0000-4000-8000-000000000001', 500, 'RUB',
      'royalty_deduction'::public.transaction_type,
      'Accrued White Label royalty',
      jsonb_build_object('idempotency_key', 'wp14a-royalty-invoice-001')
    );
  IF v_success IS DISTINCT FROM true OR v_balance <> 12000 THEN
    RAISE EXCEPTION 'Idempotent accrued royalty obligation did not settle: success %, balance %',
      v_success, v_balance;
  END IF;

  -- A retry must return the original transaction and must not debit twice.
  SELECT success, new_balance INTO v_success, v_balance
    FROM public.deduct_wallet_obligation_atomic(
      '07000000-0000-4000-8000-000000000001', 500, 'RUB',
      'royalty_deduction'::public.transaction_type,
      'Accrued White Label royalty',
      jsonb_build_object('idempotency_key', 'wp14a-royalty-invoice-001')
    );
  IF v_success IS DISTINCT FROM true OR v_balance <> 12000 THEN
    RAISE EXCEPTION 'Royalty obligation replay was not idempotent';
  END IF;

  v_failed := false;
  BEGIN
    PERFORM * FROM public.deduct_wallet_obligation_atomic(
      '07000000-0000-4000-8000-000000000001', 100, 'RUB',
      'subscription_deduction'::public.transaction_type,
      'Unsupported obligation',
      jsonb_build_object('idempotency_key', 'wp14a-invalid-obligation-001')
    );
  EXCEPTION WHEN SQLSTATE '22023' THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Obligation RPC accepted a non-royalty debit type';
  END IF;

  SELECT count(*) INTO v_count FROM public.project_versions
   WHERE title = 'Pre-closure baseline';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Privileged version operations changed preserved version history';
  END IF;
END;
$$;

-- A different Principal cannot withdraw another user's request.
SET LOCAL "request.jwt.claim.sub" = '07000000-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;
DO $$
DECLARE
  v_failed boolean := false;
BEGIN
  BEGIN
    PERFORM * FROM public.withdraw_account_closure(
      (SELECT id FROM public.account_closure_requests
        WHERE principal_id = '07000000-0000-4000-8000-000000000001')
    );
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'A different Principal withdrew another user request';
  END IF;
END;
$$;
RESET ROLE;

-- The owner can withdraw the pending request. The request and both events remain.
SET LOCAL "request.jwt.claim.sub" = '07000000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SELECT * FROM public.withdraw_account_closure(
  (SELECT id FROM public.account_closure_requests
    WHERE principal_id = '07000000-0000-4000-8000-000000000001')
);
RESET ROLE;

-- Active state permits normal project creation again.
SET LOCAL "request.jwt.claim.sub" = '07000000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
INSERT INTO public.projects (user_id, name, type)
VALUES ('07000000-0000-4000-8000-000000000001', 'After withdrawal', 'website');
RESET ROLE;

DO $$
DECLARE
  v_failed boolean := false;
BEGIN
  IF (SELECT state FROM public.principal_lifecycle
       WHERE principal_id = '07000000-0000-4000-8000-000000000001') <> 'active' THEN
    RAISE EXCEPTION 'Withdrawal did not restore active lifecycle state';
  END IF;
  IF (SELECT count(*) FROM public.account_closure_requests
       WHERE principal_id = '07000000-0000-4000-8000-000000000001'
         AND status = 'withdrawn') <> 1
     OR (SELECT count(*) FROM public.account_closure_events
          WHERE principal_id = '07000000-0000-4000-8000-000000000001') <> 2 THEN
    RAISE EXCEPTION 'Withdrawal did not preserve append-only request history';
  END IF;

  BEGIN
    DELETE FROM auth.users WHERE id = '07000000-0000-4000-8000-000000000001';
  EXCEPTION WHEN foreign_key_violation THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    RAISE EXCEPTION 'Auth Principal deletion was not blocked by lifecycle FK RESTRICT';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.user_wallets
                  WHERE user_id = '07000000-0000-4000-8000-000000000001' AND balance = 12000)
     OR (SELECT count(*) FROM public.wallet_transactions
          WHERE user_id = '07000000-0000-4000-8000-000000000001') <> 2
     OR (SELECT count(*) FROM public.projects
          WHERE user_id = '07000000-0000-4000-8000-000000000001') <> 2
     OR (SELECT count(*) FROM public.consent_events
          WHERE principal_id = '07000000-0000-4000-8000-000000000001') <> 3 THEN
    RAISE EXCEPTION 'Closure lifecycle changed financial, project or consent evidence';
  END IF;
END;
$$;

DO $$
BEGIN
  IF has_table_privilege('anon', 'public.principal_lifecycle', 'SELECT')
     OR has_table_privilege('authenticated', 'public.principal_lifecycle', 'INSERT')
     OR has_table_privilege('authenticated', 'public.principal_lifecycle', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.account_closure_requests', 'INSERT')
     OR has_table_privilege('authenticated', 'public.account_closure_events', 'INSERT') THEN
    RAISE EXCEPTION 'Lifecycle and closure tables expose forbidden direct privileges';
  END IF;

  IF NOT has_table_privilege('service_role', 'public.principal_lifecycle', 'SELECT') THEN
    RAISE EXCEPTION 'Trusted server role cannot inspect lifecycle state';
  END IF;

  IF has_function_privilege('service_role',
       'public.deduct_wallet_atomic_internal(uuid,integer,text,public.transaction_type,text,jsonb,boolean)',
       'EXECUTE')
     OR has_function_privilege('anon',
       'public.deduct_wallet_obligation_atomic(uuid,integer,text,public.transaction_type,text,jsonb)',
       'EXECUTE')
     OR has_function_privilege('authenticated',
       'public.deduct_wallet_obligation_atomic(uuid,integer,text,public.transaction_type,text,jsonb)',
       'EXECUTE')
     OR NOT has_function_privilege('service_role',
       'public.deduct_wallet_obligation_atomic(uuid,integer,text,public.transaction_type,text,jsonb)',
       'EXECUTE') THEN
    RAISE EXCEPTION 'Wallet debit wrappers expose an unsafe privilege boundary';
  END IF;

  IF has_function_privilege('anon', 'public.request_account_closure(uuid,boolean)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.request_account_closure(uuid,boolean)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.withdraw_account_closure(uuid)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.withdraw_account_closure(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Closure RPC grants are broader than authenticated self-service';
  END IF;
END;
$$;

ROLLBACK;
