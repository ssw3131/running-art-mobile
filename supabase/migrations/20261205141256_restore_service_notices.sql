-- Some hosted installations applied only the policy portion of the original support migration.
create table if not exists public.service_notices (
 id text primary key check(id ~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$'),
 title text not null check(char_length(btrim(title)) between 1 and 150),
 body text not null check(char_length(btrim(body)) between 1 and 30000),
 category text not null check(char_length(btrim(category)) between 1 and 30),
 published_at timestamptz not null default now(),
 published boolean not null default false
);
alter table public.service_notices enable row level security;
revoke all on public.service_notices from public,anon,authenticated;
grant all on public.service_notices to service_role;
create or replace function public.get_service_notices() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'body',body,'category',category,'publishedAt',published_at) order by published_at desc,id), '[]'::jsonb)
 from (select * from public.service_notices where published and published_at<=now() order by published_at desc,id limit 100) n;
$$;
revoke all on function public.get_service_notices() from public,anon,authenticated;
grant execute on function public.get_service_notices() to anon,authenticated;
notify pgrst, 'reload schema';
