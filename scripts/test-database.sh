#!/usr/bin/env bash
# Fresh PostgreSQL scratch instance, no published ports or persistent volume.
set -euo pipefail
export POSTGRES_PASSWORD="$(openssl rand -hex 32)"
db=$(docker run --rm -d --network none --tmpfs /var/lib/postgresql/data -e POSTGRES_PASSWORD postgres:17-alpine)
trap 'docker rm -f "$db" >/dev/null' EXIT
unset POSTGRES_PASSWORD
for _ in {1..60}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
sql() { docker exec -i "$db" psql -v ON_ERROR_STOP=1 -U postgres; }
sql <<'SQL'
create role anon;
create role authenticated;
create role service_role bypassrls;
SQL
sql <supabase/schema.sql
sql <supabase/service-only.sql
sql <<'SQL'
set role service_role;
insert into api_keys (key_hash, key_prefix, owner_email) values (gen_random_uuid()::text, 'fixture', 'fixture@example.invalid');
update api_keys set last_used_at = now();
insert into demo_hits (ip_hash) values (gen_random_uuid()::text);
insert into scans (api_key_id, direction, verdict, signals, latency_ms, input_tokens, output_tokens)
  select id, 'input', 'allow', '{}', 2, 7, 3 from api_keys;
reset role;
do $$
begin
  if (select count(*) from pg_class where relname in ('api_keys', 'demo_hits', 'scans') and relrowsecurity) <> 3 then
    raise exception 'Expected RLS on all three tables';
  end if;
  if exists (
    select from information_schema.table_privileges
    where grantee in ('PUBLIC', 'anon', 'authenticated') and table_schema = 'public'
    and table_name in ('api_keys', 'demo_hits', 'scans')
  ) then raise exception 'Unexpected client grants'; end if;
end $$;
SQL
