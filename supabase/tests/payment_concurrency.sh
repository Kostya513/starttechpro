#!/usr/bin/env bash
set -euo pipefail

: "${PGHOST:=localhost}"
: "${PGPORT:=5432}"
: "${PGUSER:=postgres}"
: "${PGDATABASE:=starttechpro_test}"

PSQL=(psql -X -q -A -t -v ON_ERROR_STOP=1)
USER_ID="20000000-0000-4000-8000-000000000001"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

"${PSQL[@]}" <<SQL
INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES ('$USER_ID', 'ci-concurrency@example.test', jsonb_build_object('full_name', 'CI Concurrency', 'stp_consent_intent', 'ci-payment-concurrency-consent-token-v1'));

UPDATE public.user_wallets
SET balance = 10000,
    refund_debt = 0,
    is_blocked = false,
    blocked_at = NULL,
    block_reason = NULL,
    read_only_since = NULL
WHERE user_id = '$USER_ID';
SQL

# Two independent debits of 70 RUB against a 100 RUB balance must not both win.
"${PSQL[@]}" -c "SELECT success FROM public.deduct_wallet_atomic(
  '$USER_ID', 7000, 'RUB', 'infrastructure_purchase'::public.transaction_type,
  'Concurrent debit A', jsonb_build_object('idempotency_key', 'ci-concurrent-debit-a')
)" >"$TMP_DIR/debit-a.out" 2>"$TMP_DIR/debit-a.err" &
DEBIT_A_PID=$!

"${PSQL[@]}" -c "SELECT success FROM public.deduct_wallet_atomic(
  '$USER_ID', 7000, 'RUB', 'infrastructure_purchase'::public.transaction_type,
  'Concurrent debit B', jsonb_build_object('idempotency_key', 'ci-concurrent-debit-b')
)" >"$TMP_DIR/debit-b.out" 2>"$TMP_DIR/debit-b.err" &
DEBIT_B_PID=$!

wait "$DEBIT_A_PID"
wait "$DEBIT_B_PID"

DEBIT_A="$(tr -d '[:space:]' <"$TMP_DIR/debit-a.out")"
DEBIT_B="$(tr -d '[:space:]' <"$TMP_DIR/debit-b.out")"
if ! { [[ "$DEBIT_A" == "t" && "$DEBIT_B" == "f" ]] || [[ "$DEBIT_A" == "f" && "$DEBIT_B" == "t" ]]; }; then
  echo "Expected exactly one concurrent debit to succeed; got A=$DEBIT_A B=$DEBIT_B" >&2
  exit 1
fi

BALANCE="$("${PSQL[@]}" -c "SELECT balance FROM public.user_wallets WHERE user_id = '$USER_ID'")"
DEBIT_COUNT="$("${PSQL[@]}" -c "SELECT count(*) FROM public.wallet_transactions WHERE user_id = '$USER_ID' AND metadata ->> 'idempotency_key' IN ('ci-concurrent-debit-a', 'ci-concurrent-debit-b')")"
if [[ "$BALANCE" != "3000" || "$DEBIT_COUNT" != "1" ]]; then
  echo "Concurrent debit invariant failed: balance=$BALANCE ledger_count=$DEBIT_COUNT" >&2
  exit 1
fi

# Two concurrent retries with the same client key must both resolve successfully,
# while applying only one debit and writing only one ledger row.
"${PSQL[@]}" -c "SELECT success FROM public.deduct_wallet_atomic(
  '$USER_ID', 1000, 'RUB', 'infrastructure_purchase'::public.transaction_type,
  'Concurrent idempotent debit', jsonb_build_object('idempotency_key', 'ci-concurrent-same-key')
)" >"$TMP_DIR/same-a.out" 2>"$TMP_DIR/same-a.err" &
SAME_A_PID=$!

"${PSQL[@]}" -c "SELECT success FROM public.deduct_wallet_atomic(
  '$USER_ID', 1000, 'RUB', 'infrastructure_purchase'::public.transaction_type,
  'Concurrent idempotent debit', jsonb_build_object('idempotency_key', 'ci-concurrent-same-key')
)" >"$TMP_DIR/same-b.out" 2>"$TMP_DIR/same-b.err" &
SAME_B_PID=$!

wait "$SAME_A_PID"
wait "$SAME_B_PID"

SAME_A="$(tr -d '[:space:]' <"$TMP_DIR/same-a.out")"
SAME_B="$(tr -d '[:space:]' <"$TMP_DIR/same-b.out")"
BALANCE="$("${PSQL[@]}" -c "SELECT balance FROM public.user_wallets WHERE user_id = '$USER_ID'")"
SAME_COUNT="$("${PSQL[@]}" -c "SELECT count(*) FROM public.wallet_transactions WHERE user_id = '$USER_ID' AND metadata ->> 'idempotency_key' = 'ci-concurrent-same-key'")"
if [[ "$SAME_A" != "t" || "$SAME_B" != "t" || "$BALANCE" != "2000" || "$SAME_COUNT" != "1" ]]; then
  echo "Concurrent same-key idempotency failed: A=$SAME_A B=$SAME_B balance=$BALANCE ledger_count=$SAME_COUNT" >&2
  exit 1
fi

# Two different refund intents may race, but the payment row lock must reserve
# no more than the original captured amount.
"${PSQL[@]}" <<SQL
INSERT INTO public.payments (user_id, yookassa_id, amount, currency, status, metadata)
VALUES (
  '$USER_ID',
  'ci-concurrent-refund-payment',
  10000,
  'RUB',
  'pending',
  jsonb_build_object('payment_type', 'wallet_topup')
);

SELECT public.process_yookassa_payment(
  'ci-concurrent-refund-payment', '$USER_ID', 10000, 'RUB', 'wallet_topup', NULL, NULL
);

UPDATE public.payments
SET provider_status = 'succeeded'
WHERE yookassa_id = 'ci-concurrent-refund-payment';
SQL

"${PSQL[@]}" -c "SELECT public.create_yookassa_refund_intent(
  (SELECT id FROM public.payments WHERE yookassa_id = 'ci-concurrent-refund-payment'),
  7000, 'ci-refund-concurrent-a', repeat('f', 64), 'Concurrent refund A'
)" >"$TMP_DIR/refund-a.out" 2>"$TMP_DIR/refund-a.err" &
REFUND_A_PID=$!

"${PSQL[@]}" -c "SELECT public.create_yookassa_refund_intent(
  (SELECT id FROM public.payments WHERE yookassa_id = 'ci-concurrent-refund-payment'),
  7000, 'ci-refund-concurrent-b', repeat('g', 64), 'Concurrent refund B'
)" >"$TMP_DIR/refund-b.out" 2>"$TMP_DIR/refund-b.err" &
REFUND_B_PID=$!

set +e
wait "$REFUND_A_PID"
REFUND_A_STATUS=$?
wait "$REFUND_B_PID"
REFUND_B_STATUS=$?
set -e

if [[ "$REFUND_A_STATUS" -eq "$REFUND_B_STATUS" ]]; then
  echo "Expected exactly one concurrent refund reservation to succeed; statuses A=$REFUND_A_STATUS B=$REFUND_B_STATUS" >&2
  exit 1
fi

if [[ "$REFUND_A_STATUS" -ne 0 ]]; then
  grep -q "Refund amount exceeds the unrefunded payment remainder" "$TMP_DIR/refund-a.err"
else
  grep -q "Refund amount exceeds the unrefunded payment remainder" "$TMP_DIR/refund-b.err"
fi

RESERVED="$("${PSQL[@]}" -c "SELECT count(*)::text || ':' || COALESCE(sum(amount), 0)::text FROM public.payment_refunds WHERE payment_id = (SELECT id FROM public.payments WHERE yookassa_id = 'ci-concurrent-refund-payment') AND status = 'pending'")"
if [[ "$RESERVED" != "1:7000" ]]; then
  echo "Concurrent refund reservation exceeded the original payment: $RESERVED" >&2
  exit 1
fi

echo "concurrent wallet debit, idempotency and refund reservation tests passed"
