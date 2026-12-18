#!/usr/bin/env bash
set -euo pipefail

: "${PGHOST:=localhost}"
: "${PGPORT:=5432}"
: "${PGUSER:=postgres}"
: "${PGDATABASE:=starttechpro_test}"
: "${PGPASSWORD:?PGPASSWORD is required}"

psql -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.financial_pricing_policies (
  id, policy_code, version, source_domain, obligation_type, currency,
  effective_from, status, calculation_engine_version, parameters,
  policy_digest, approval_reference, approved_at
) VALUES (
  '08300000-0000-4000-8000-000000000001', 'ci.concurrent.source', 1,
  'ci_concurrency', 'concurrency_charge', 'RUB', now() - interval '1 day',
  'approved', 'ci-concurrency-v1', '{"unit_rate_minor":100}'::jsonb,
  encode(digest('ci-concurrency-policy-v1','sha256'),'hex'),
  'ci-only-concurrency-fixture', now()
);

SELECT * FROM public.record_financial_source_event(
  'ci_concurrency','usage_recorded','wp15b-concurrency-source-001',
  NULL,NULL,NULL,NULL,now(),'internal_transaction',1,
  '{"units":1,"kind":"concurrency-test"}'::jsonb,NULL
);
SQL

tmp_one="$(mktemp)"
tmp_two="$(mktemp)"
cleanup() { rm -f "$tmp_one" "$tmp_two"; }
trap cleanup EXIT

query="SELECT * FROM public.record_financial_source_event(
  'ci_concurrency','usage_recorded','wp15b-concurrency-source-001',
  NULL,NULL,NULL,NULL,now(),'internal_transaction',1,
  '{\"kind\":\"concurrency-test\",\"units\":1}'::jsonb,NULL
);"

psql -v ON_ERROR_STOP=1 -Atqc "$query" >"$tmp_one" &
pid_one=$!
psql -v ON_ERROR_STOP=1 -Atqc "$query" >"$tmp_two" &
pid_two=$!
wait "$pid_one"
wait "$pid_two"

source_count="$(psql -v ON_ERROR_STOP=1 -Atqc "SELECT count(*) FROM public.financial_source_events WHERE source_domain='ci_concurrency' AND source_event_key='wp15b-concurrency-source-001';")"
if [[ "$source_count" != "1" ]]; then
  echo "Expected exactly one source event after concurrent idempotent requests; got $source_count" >&2
  exit 1
fi

obligation_query="SELECT * FROM public.create_financial_obligation(
  'wp15b-concurrency-obligation-001','concurrency_charge','ci_concurrency',
  'platform',NULL,NULL,'external',NULL,'ci-provider',100,'RUB',
  '08300000-0000-4000-8000-000000000001',
  '{\"engine\":\"ci-concurrency-v1\"}'::jsonb,
  jsonb_build_array(jsonb_build_object(
    'source_event_id',(SELECT id FROM public.financial_source_events WHERE source_domain='ci_concurrency' AND source_event_key='wp15b-concurrency-source-001'),
    'item_key','single-unit','description','Concurrent CI unit','quantity',1,
    'unit','unit','unit_rate_minor',100,'amount_minor',100
  )),
  'ci_concurrency_service',NULL,NULL
);"

psql -v ON_ERROR_STOP=1 -Atqc "$obligation_query" >"$tmp_one" &
pid_one=$!
psql -v ON_ERROR_STOP=1 -Atqc "$obligation_query" >"$tmp_two" &
pid_two=$!
wait "$pid_one"
wait "$pid_two"

obligation_count="$(psql -v ON_ERROR_STOP=1 -Atqc "SELECT count(*) FROM public.financial_obligations WHERE obligation_key='wp15b-concurrency-obligation-001';")"
item_count="$(psql -v ON_ERROR_STOP=1 -Atqc "SELECT count(*) FROM public.financial_obligation_items i JOIN public.financial_obligations o ON o.id=i.obligation_id WHERE o.obligation_key='wp15b-concurrency-obligation-001';")"
event_count="$(psql -v ON_ERROR_STOP=1 -Atqc "SELECT count(*) FROM public.financial_obligation_events e JOIN public.financial_obligations o ON o.id=e.obligation_id WHERE o.obligation_key='wp15b-concurrency-obligation-001';")"

if [[ "$obligation_count" != "1" || "$item_count" != "1" || "$event_count" != "1" ]]; then
  echo "Concurrent obligation creation was not idempotent: obligations=$obligation_count items=$item_count events=$event_count" >&2
  exit 1
fi

echo "Financial Obligation Ledger concurrent idempotency tests passed"
