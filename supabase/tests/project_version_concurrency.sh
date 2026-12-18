#!/usr/bin/env bash
set -euo pipefail
: "${PGHOST:=localhost}"
: "${PGPORT:=5432}"
: "${PGUSER:=postgres}"
: "${PGDATABASE:=starttechpro_test}"
PSQL=(psql -X -q -A -t -v ON_ERROR_STOP=1)
PROJECT_ID="33100000-0000-4000-8000-000000000001"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

# payment_concurrency.sh has already created this CI-only user using its
# trusted consent fixture. Reuse it rather than bypassing the Auth trigger.
"${PSQL[@]}" <<SQL
INSERT INTO public.projects (id, user_id, name, type)
VALUES ('$PROJECT_ID', '20000000-0000-4000-8000-000000000001', 'WP12 concurrency project', 'website');
SQL

create_version() {
  local key="$1" title="$2"
  "${PSQL[@]}" -c "SET ROLE service_role; SELECT id::text || ':' || version_number::text FROM public.create_project_version(
    '$PROJECT_ID', '$key', NULL, 'main', '$title', 'concurrency test',
    'user', NULL, 'draft', '[]'::jsonb, '{}'::jsonb
  )"
}
create_version "33200000-0000-4000-8000-000000000001" "Concurrent A" >"$TMP_DIR/a.out" &
A_PID=$!
create_version "33200000-0000-4000-8000-000000000002" "Concurrent B" >"$TMP_DIR/b.out" &
B_PID=$!
wait "$A_PID"; wait "$B_PID"
A="$(tr -d '[:space:]' <"$TMP_DIR/a.out" | tail -n 1)"
B="$(tr -d '[:space:]' <"$TMP_DIR/b.out" | tail -n 1)"
if [[ -z "$A" || -z "$B" || "$A" == "$B" ]]; then
  echo "Concurrent distinct-key creates returned invalid rows: A=$A B=$B" >&2; exit 1
fi
COUNT="$("${PSQL[@]}" -c "SELECT count(*) FROM public.project_versions WHERE project_id = '$PROJECT_ID'")"
SEQUENCE="$("${PSQL[@]}" -c "SELECT string_agg(version_number::text, ',' ORDER BY version_number) FROM public.project_versions WHERE project_id = '$PROJECT_ID'")"
if [[ "$COUNT" != "2" || "$SEQUENCE" != "1,2" ]]; then
  echo "Concurrent allocation invariant failed: count=$COUNT sequence=$SEQUENCE" >&2; exit 1
fi

same_key_create() {
  "${PSQL[@]}" -c "SET ROLE service_role; SELECT id FROM public.create_project_version(
    '$PROJECT_ID', '33200000-0000-4000-8000-000000000003', NULL, 'main',
    'Idempotent retry', 'same request', 'user', NULL, 'draft',
    '[]'::jsonb, '{}'::jsonb
  )"
}
same_key_create >"$TMP_DIR/retry-a.out" & RA=$!
same_key_create >"$TMP_DIR/retry-b.out" & RB=$!
wait "$RA"; wait "$RB"
RA_ID="$(tr -d '[:space:]' <"$TMP_DIR/retry-a.out" | tail -n 1)"
RB_ID="$(tr -d '[:space:]' <"$TMP_DIR/retry-b.out" | tail -n 1)"
if [[ -z "$RA_ID" || "$RA_ID" != "$RB_ID" ]]; then
  echo "Same-key concurrent retries returned different IDs: A=$RA_ID B=$RB_ID" >&2; exit 1
fi
COUNT="$("${PSQL[@]}" -c "SELECT count(*) FROM public.project_versions WHERE project_id = '$PROJECT_ID'")"
if [[ "$COUNT" != "3" ]]; then
  echo "Same-key retry created duplicate rows: count=$COUNT" >&2; exit 1
fi
echo "atomic project-version allocation and idempotency concurrency tests passed"
