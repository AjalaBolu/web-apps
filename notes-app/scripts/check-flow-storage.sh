#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/.."

flow_socket=$(mktemp -d "${TMPDIR:-/tmp}/notes-flow-db.XXXXXX")
flow_db_port=55438
flow_rest_port=${FLOW_TEST_REST_PORT:-55439}
flow_postgrest=${FLOW_TEST_POSTGREST:-postgrest}
flow_rest_pid=
cleanup() {
  if [[ -n "$flow_rest_pid" ]]; then kill "$flow_rest_pid" 2>/dev/null || true; fi
  if [[ -f "$flow_socket/data/postmaster.pid" ]]; then
    pg_ctl -D "$flow_socket/data" -m fast -w stop >/dev/null
  fi
  rm -rf -- "$flow_socket"
}
trap cleanup EXIT

initdb --locale=C.UTF-8 --auth=trust -D "$flow_socket/data" >/dev/null
pg_ctl -D "$flow_socket/data" -l "$flow_socket/server.log" \
  -o "-k $flow_socket -h '' -p $flow_db_port" -w start
flow_psql=(psql -X -q -v ON_ERROR_STOP=1 -h "$flow_socket" -p "$flow_db_port" -d postgres)

"${flow_psql[@]}" -f supabase/tests/flow_fixture.sql
for flow_migration in supabase/migrations/*.sql; do
  if [[ "$flow_migration" == *_flow_storage.sql ]]; then
    "${flow_psql[@]}" -f supabase/verify_rls.sql
  fi
  "${flow_psql[@]}" -f "$flow_migration"
done
"${flow_psql[@]}" -f supabase/verify_rls.sql

if [[ $("${flow_psql[@]}" -Atc "select count(*) from pg_available_extensions where name = 'plpgsql_check'") == 1 ]]; then
  "${flow_psql[@]}" <<'SQL'
create extension plpgsql_check;
select * from plpgsql_check_function(
  'public.save_note_content(uuid,text,text,text,jsonb,jsonb,text)'::regprocedure);
do $$
begin
  if exists (
    select 1 from plpgsql_check_function_tb(
      'public.save_note_content(uuid,text,text,text,jsonb,jsonb,text)'::regprocedure
    ) where level = 'error'
  ) then
    raise exception 'plpgsql_check reported an error';
  end if;
end;
$$;
SQL
else
  printf '%s\n' 'plpgsql_check is unavailable; executing SQL branches directly.'
fi
FLOW_TEST_SOCKET="$flow_socket" FLOW_TEST_DB_PORT="$flow_db_port" python3 supabase/tests/flow_storage_cases.py

export FLOW_TEST_API_OWNER=10000000-0000-0000-0000-000000000001
export FLOW_TEST_API_VISITOR=10000000-0000-0000-0000-000000000002
"${flow_psql[@]}" -c "insert into auth.users values ('$FLOW_TEST_API_OWNER'), ('$FLOW_TEST_API_VISITOR')"
export PGRST_DB_URI="postgresql://authenticator@/postgres?host=$flow_socket&port=$flow_db_port"
export PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon
export PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT="$flow_rest_port"
export PGRST_JWT_SECRET
PGRST_JWT_SECRET=$(python3 -c 'import secrets; print(secrets.token_hex(32))')
export FLOW_TEST_REST_URL="http://127.0.0.1:$flow_rest_port"

"$flow_postgrest" >"$flow_socket/postgrest.log" 2>&1 &
flow_rest_pid=$!
for ((flow_attempt = 0; flow_attempt < 50; flow_attempt++)); do
  if curl --silent --fail "$FLOW_TEST_REST_URL/" >/dev/null; then break; fi
  if ! kill -0 "$flow_rest_pid" 2>/dev/null; then cat "$flow_socket/postgrest.log"; exit 1; fi
  sleep 0.1
done
if ! curl --silent --fail "$FLOW_TEST_REST_URL/" >/dev/null; then
  cat "$flow_socket/postgrest.log"
  exit 1
fi
node supabase/tests/flow_data_api.mjs
