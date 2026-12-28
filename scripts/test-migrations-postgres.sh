#!/usr/bin/env bash
# GitHub Actions disposable PostgreSQL only; never accepts a remote DB URL.
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
port="${TEST_POSTGRES_PORT:-5432}"
[[ "$port" =~ ^[0-9]+$ ]] || { echo "Invalid local fixture port"; exit 1; }
db_url="postgresql://postgres:vivu_ci_fixture@127.0.0.1:${port}/vivu_ci?sslmode=disable"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/baseline/supabase/migrations" "$tmp/full/supabase"
cp "$repo"/supabase/migrations/00[1-9]_*.sql "$tmp/baseline/supabase/migrations/"
cp -r "$repo/supabase/migrations" "$tmp/full/supabase/"

# Refuse an existing database. The only allowed host/user/password/database
# are the ephemeral local service fixed above; no production secrets.
if [ "$(psql "$db_url" -At -v ON_ERROR_STOP=1 -c "SELECT to_regclass('public.trips') IS NULL AND to_regclass('supabase_migrations.schema_migrations') IS NULL;")" != "t" ]; then
  echo "Expected a clean, disposable PostgreSQL fixture"; exit 1
fi
psql "$db_url" -v ON_ERROR_STOP=1 <<'SQL'
create role anon;
create role authenticated;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as
  $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to anon,authenticated;
grant execute on function auth.uid() to anon,authenticated;
insert into auth.users values ('00000000-0000-4000-8000-000000000201');
create schema storage;
create table storage.buckets(id text primary key,name text not null,public boolean default false,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,unique(bucket_id,name));
alter table storage.objects enable row level security;
grant usage on schema storage to anon,authenticated;
grant select,insert,delete,update on storage.objects to anon,authenticated;
create publication supabase_realtime;
SQL

# Replay the already-applied baseline through the same CLI used for release.
(cd "$tmp/baseline" && supabase init --yes && supabase db push --remote="$db_url" --yes --skip-vault)
psql "$db_url" -v ON_ERROR_STOP=1 <<'SQL'
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000201',false);
select public.travel('create','{"id":"00000000-0000-4000-8000-000000000101","name":"Synthetic baseline trip","place":"Đà Lạt","start":"2026-12-28","end":"2026-12-29","budget":0,"cover":"","members":[{"name":"Fixture User"}]}'::jsonb);
select public.travel('save',public.travel('get','{"id":"00000000-0000-4000-8000-000000000101"}'::jsonb)
  || '{"events":[{"id":"baseline-event","name":"Cafe sáng","date":"2026-12-28","time":"09:00","place":"Địa chỉ cũ","note":"Fixture only"}]}'::jsonb);
reset role;
SQL

psql "$db_url" -At -v ON_ERROR_STOP=1 -c "SELECT doc FROM public.trips;" > "$tmp/before.json"
(cd "$tmp/full" && supabase init --yes)
(cd "$tmp/full" && supabase db query --remote="$db_url" --read-only --agent=no --output csv \
  'SELECT version FROM supabase_migrations.schema_migrations ORDER BY version') > "$tmp/before.csv"
node "$repo/scripts/migration-files.mjs" "$tmp/before.csv" > "$tmp/pending.txt"
echo "Pending migration files on disposable fixture:"
cat "$tmp/pending.txt"
# Active writers must not be held indefinitely waiting for a migration lock.
# Hold a conflicting fixture-only lock in a second connection, prove the
# migration aborts after its local lock timeout, and release the fixture lock.
PGAPPNAME=vivu_ci_lock_holder psql "$db_url" -v ON_ERROR_STOP=1 -c "BEGIN; LOCK TABLE public.trips IN ROW EXCLUSIVE MODE; SELECT pg_sleep(60); ROLLBACK;" > "$tmp/lock-holder.log" 2>&1 &
lock_pid=$!
release_fixture_lock() {
  psql "$db_url" -At -v ON_ERROR_STOP=1 -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=current_database() AND application_name='vivu_ci_lock_holder' AND pid<>pg_backend_pid();" >/dev/null
  wait "$lock_pid" || true
}
locked=false
for _ in {1..30}; do
  if [ "$(psql "$db_url" -At -v ON_ERROR_STOP=1 -c "SELECT EXISTS(SELECT FROM pg_locks WHERE relation='public.trips'::regclass AND mode='RowExclusiveLock' AND granted AND pid<>pg_backend_pid());")" = "t" ]; then
    locked=true; break
  fi
  sleep 0.2
done
if [ "$locked" != true ]; then release_fixture_lock; echo "Fixture lock not acquired"; exit 1; fi
if (cd "$tmp/full" && supabase db push --remote="$db_url" --yes --skip-vault) > "$tmp/lock-timeout.log" 2>&1; then
  release_fixture_lock
  cat "$tmp/lock-timeout.log"
  echo "Expected 010 to time out on a conflicting lock"; exit 1
fi
release_fixture_lock
cat "$tmp/lock-timeout.log"
grep -Eqi "lock timeout|55P03" "$tmp/lock-timeout.log" || { echo "Expected PostgreSQL lock-timeout error"; exit 1; }
if [ "$(psql "$db_url" -At -v ON_ERROR_STOP=1 -c "SELECT NOT EXISTS(SELECT FROM information_schema.columns WHERE table_schema='vivu' AND table_name='activities' AND column_name='place_name') AND NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='010');")" != "t" ]; then
  echo "010 left schema/history after lock timeout"; exit 1
fi
# Simulate the history INSERT failing after otherwise valid SQL. The CLI must
# roll back each NEW migration with its history record (no manual COMMIT).
psql "$db_url" -v ON_ERROR_STOP=1 -c "ALTER TABLE supabase_migrations.schema_migrations ADD CONSTRAINT fixture_block_010 CHECK (version <> '010');"
if (cd "$tmp/full" && supabase db push --remote="$db_url" --yes --skip-vault); then
  echo "Expected history insert to reject 010"; exit 1
fi
if [ "$(psql "$db_url" -At -v ON_ERROR_STOP=1 -c "SELECT NOT EXISTS(SELECT FROM information_schema.columns WHERE table_schema='vivu' AND table_name='activities' AND column_name='place_name') AND NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='010');")" != "t" ]; then
  echo "010 left partial schema/history after failed history insert"; exit 1
fi
psql "$db_url" -v ON_ERROR_STOP=1 -c "ALTER TABLE supabase_migrations.schema_migrations DROP CONSTRAINT fixture_block_010; ALTER TABLE supabase_migrations.schema_migrations ADD CONSTRAINT fixture_block_011 CHECK (version <> '011');"
if (cd "$tmp/full" && supabase db push --remote="$db_url" --yes --skip-vault); then
  echo "Expected history insert to reject 011"; exit 1
fi
if [ "$(psql "$db_url" -At -v ON_ERROR_STOP=1 -c "SELECT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='010') AND NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='011') AND to_regprocedure('vivu.guard_trip_document()') IS NULL;")" != "t" ]; then
  echo "011 left partial schema/history after failed history insert"; exit 1
fi
psql "$db_url" -v ON_ERROR_STOP=1 -c "ALTER TABLE supabase_migrations.schema_migrations DROP CONSTRAINT fixture_block_011;"
# Same dry-run, actual apply, and history verification as production.
(cd "$tmp/full" && supabase db push --remote="$db_url" --dry-run --skip-vault && supabase db push --remote="$db_url" --yes --skip-vault)
(cd "$tmp/full" && supabase db query --remote="$db_url" --read-only --agent=no --output csv \
  'SELECT version FROM supabase_migrations.schema_migrations ORDER BY version') > "$tmp/after.csv"
node "$repo/scripts/migration-files.mjs" "$tmp/after.csv" > "$tmp/pending-after.txt"
test ! -s "$tmp/pending-after.txt"
psql "$db_url" -At -v ON_ERROR_STOP=1 -c "SELECT doc FROM public.trips;" > "$tmp/after.json"
cmp "$tmp/before.json" "$tmp/after.json" || { echo "Existing source trip JSON changed"; exit 1; }
# Smoke check the new indexed RPC as the actual application role.
psql "$db_url" -v ON_ERROR_STOP=1 <<'SQL'
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000201',false);
do $$ begin
  if jsonb_array_length(public.travel('list','{}'::jsonb)) <> 1 then
    raise exception 'Owner cannot list its fixture trip';
  end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000777',false);
do $$ begin
  if jsonb_array_length(public.travel('list','{}'::jsonb)) <> 0 then
    raise exception 'Outsider saw another fixture trip';
  end if;
end $$;
reset role;
SQL

# Verify a failing additional migration rolls back its SQL and is not recorded.
# This intentionally invalid file exists only in the temporary fixture folder.
next_version="$(printf '%03d' "$(( $(find "$tmp/full/supabase/migrations" -maxdepth 1 -name '*.sql' | wc -l) + 1 ))")"
failure="$tmp/full/supabase/migrations/${next_version}_fixture_failure.sql"
cat > "$failure" <<'SQL'
create table public.vivu_ci_partial_failure (id int);
select 1 / 0;
SQL
if (cd "$tmp/full" && supabase db push --remote="$db_url" --yes --skip-vault); then
  echo "Expected the disposable migration to fail."; exit 1
fi
rm "$failure"
if [ "$(psql "$db_url" -At -v ON_ERROR_STOP=1 -c "SELECT to_regclass('public.vivu_ci_partial_failure') IS NULL AND NOT EXISTS (SELECT FROM supabase_migrations.schema_migrations WHERE version='$next_version');")" != "t" ]; then
  echo "A failed migration left partial schema/history changes."; exit 1
fi
# The second dry-run must see all versions recorded, with no pending SQL.
(cd "$tmp/full" && supabase db push --remote="$db_url" --dry-run --skip-vault)
echo "Real PostgreSQL CLI upgrade passed: existing trip preserved; no pending migration."
