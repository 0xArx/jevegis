-- For a NEW dedicated Supabase project after schema.sql. The dashboard talks to
-- the server. Browser clients only need Supabase Auth, never these tables.
begin;
alter table public.api_keys enable row level security;
alter table public.scans enable row level security;
alter table public.demo_hits enable row level security;
revoke all on public.api_keys, public.scans, public.demo_hits from public, anon, authenticated;
revoke all on sequence public.demo_hits_id_seq from public, anon, authenticated;
grant select, insert, update on public.api_keys to service_role;
grant select, insert on public.scans, public.demo_hits to service_role;
grant usage on sequence public.demo_hits_id_seq to service_role;
commit;
