-- Versioned, account-private location consent. No legal text or historical grant is published.
begin;
create table public.location_consents (
 owner_id uuid not null references auth.users(id) on delete cascade,
 scope text not null check(scope in ('current','running')),
 policy_id text references public.service_policies(id),
 state text not null default 'revoked' check(state in ('active','paused','revoked')),
 revision bigint not null default 0, changed_at timestamptz not null default clock_timestamp(),
 erase_before bigint not null default 0, erasing boolean not null default false,
 primary key(owner_id,scope)
);
create table public.location_consent_events (
 owner_id uuid not null references auth.users(id) on delete cascade, request_id uuid not null,
 scope text not null check(scope in ('current','running')), policy_id text references public.service_policies(id),
 action text not null check(action in ('grant','pause','resume','revoke')),
 revision bigint not null, recorded_at timestamptz not null default clock_timestamp(),
 primary key(owner_id,request_id)
);
create table public.location_run_uploads (
 owner_id uuid not null references auth.users(id) on delete cascade, record_id text not null,
 revision bigint not null, started_at bigint not null,
 primary key(owner_id,record_id)
);
alter table public.personal_records add column location_erased boolean not null default false;
alter table public.location_consents enable row level security;
alter table public.location_consent_events enable row level security;
alter table public.location_run_uploads enable row level security;
revoke all on public.location_consents,public.location_consent_events,public.location_run_uploads from public,anon,authenticated;
grant all on public.location_consents,public.location_consent_events,public.location_run_uploads to service_role;
-- Policy bodies referenced by consent receipts are immutable. A revision needs a new ID.
create function public.location_policy_immutable() returns trigger language plpgsql set search_path='' as $$
begin
 if old.kind='location' and exists(select 1 from public.location_consent_events where policy_id=old.id)
 and (new.body is distinct from old.body or new.id is distinct from old.id or new.kind is distinct from old.kind or new.effective_at is distinct from old.effective_at) then
 raise exception 'Publish a new location policy version' using errcode='22023'; end if;
 return new;
end; $$;
create trigger location_policy_immutable before update on public.service_policies for each row execute function public.location_policy_immutable();

create function public.get_location_consent() returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or not public.personal_account_active() then raise exception 'Account unavailable' using errcode='42501'; end if;
 return jsonb_build_object('owner',actor,'policy',public.get_service_policy('location'),
 'scopes',(select coalesce(jsonb_agg(to_jsonb(c)),'[]'::jsonb) from public.location_consents c where owner_id=actor));
end; $$;

create function public.change_location_consent(p_scope text,p_action text,p_policy_id text,p_request_id uuid,p_expected_revision bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); c public.location_consents; e public.location_consent_events; policy jsonb; stamp timestamptz:=clock_timestamp();
begin
 if actor is null or not public.personal_account_active() then raise exception 'Account unavailable' using errcode='42501'; end if;
 if p_scope is null or p_scope not in ('current','running') or p_action is null or p_action not in ('grant','pause','resume','revoke') or p_request_id is null then raise exception 'Invalid request' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('location/'||actor::text,0));
 select * into e from public.location_consent_events where owner_id=actor and request_id=p_request_id;
 if found then
  if e.scope<>p_scope or e.action<>p_action or e.policy_id is distinct from p_policy_id then raise exception 'Request mismatch' using errcode='22023'; end if;
  return public.get_location_consent(); -- replay must never resurrect a revoked consent
 end if;
 insert into public.location_consents(owner_id,scope) values(actor,p_scope) on conflict do nothing;
 select * into c from public.location_consents where owner_id=actor and scope=p_scope for update;
 if p_expected_revision is distinct from c.revision then raise exception 'Consent changed; refresh' using errcode='40001'; end if;
 if p_action in ('grant','resume') then
  policy:=public.get_service_policy('location');
  if policy is null or policy->>'id' is distinct from p_policy_id or c.erasing then raise exception 'Policy unavailable or deletion pending' using errcode='22023'; end if;
  if p_action='resume' and (c.state<>'paused' or c.policy_id is distinct from p_policy_id) then raise exception 'Consent required' using errcode='22023'; end if;
 elsif p_policy_id is distinct from c.policy_id then raise exception 'Consent changed' using errcode='40001'; end if;
 if p_action='pause' and c.state<>'active' then raise exception 'Not active' using errcode='22023'; end if;
 update public.location_consents set state=case when p_action in ('grant','resume') then 'active' when p_action='pause' then 'paused' else 'revoked' end,
 policy_id=case when p_action='grant' then p_policy_id else policy_id end,revision=revision+1,changed_at=stamp,
 erase_before=case when p_action='revoke' and p_scope='running' then greatest(erase_before,ceil(extract(epoch from stamp)*1000)::bigint) else erase_before end,
 erasing=case when p_action='revoke' and p_scope='running' then true else erasing end
 where owner_id=actor and scope=p_scope returning * into c;
 insert into public.location_consent_events(owner_id,request_id,scope,policy_id,action,revision) values(actor,p_request_id,p_scope,p_policy_id,p_action,c.revision);
 if p_action='revoke' and p_scope='running' then
  update public.personal_records set deleted=true,summary=null,location_erased=true,version=version+1,
   mutation_id=replace(gen_random_uuid()::text,'-',''),updated_at=stamp where owner_id=actor and kind='run';
  delete from public.location_run_uploads where owner_id=actor;
 end if;
 return public.get_location_consent();
end; $$;

-- This transaction lock also orders Storage uploads/record commits against revocation.
create function public.location_access(p_owner uuid,p_write boolean,p_id text default null) returns boolean
language plpgsql security definer set search_path='' as $$
declare c public.location_consents;
begin
 if auth.uid() is distinct from p_owner or not public.personal_account_active() then return false; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('location/'||p_owner::text,0));
 select * into c from public.location_consents where owner_id=p_owner and scope='running';
 if c.state is distinct from 'active' or c.erasing or c.policy_id is distinct from (public.get_service_policy('location')->>'id') then return false; end if;
 if p_write then return exists(select 1 from public.location_run_uploads u where u.owner_id=p_owner and record_id=p_id and revision=c.revision and started_at>c.erase_before); end if;
 return true;
end; $$;

create function public.prepare_location_run_upload(p_id text,p_started_at bigint) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); c public.location_consents;
begin
 if not public.location_access(actor,false) or p_id is null or p_id!~'^[a-f0-9]{32}$' then raise exception 'Location consent required' using errcode='42501'; end if;
 select * into c from public.location_consents where owner_id=actor and scope='running';
 if p_started_at is null or p_started_at<=c.erase_before or p_started_at>ceil(extract(epoch from clock_timestamp())*1000)::bigint+5000
 or exists(select 1 from public.personal_records where owner_id=actor and kind='run' and record_id=p_id and location_erased) then raise exception 'Revoked run cannot be uploaded' using errcode='42501'; end if;
 insert into public.location_run_uploads(owner_id,record_id,revision,started_at) values(actor,p_id,c.revision,p_started_at)
 on conflict(owner_id,record_id) do update set revision=excluded.revision where public.location_run_uploads.started_at=excluded.started_at;
 if not found then raise exception 'Run identity changed' using errcode='22023'; end if;
end; $$;
create function public.guard_location_record() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.kind='run' and not new.deleted then
  if new.location_erased or (tg_op='UPDATE' and old.location_erased) or not public.location_access(new.owner_id,true,new.record_id)
  or not exists(select 1 from public.location_run_uploads where owner_id=new.owner_id and record_id=new.record_id and started_at=(new.summary->>'startedAt')::bigint)
  then raise exception 'Location consent required or run erased' using errcode='42501'; end if;
 end if; return new;
end; $$;
create trigger guard_location_record before insert or update on public.personal_records for each row execute function public.guard_location_record();
create policy location_record_read on public.personal_records as restrictive for select to authenticated
using(kind<>'run' or deleted or public.location_access(owner_id,false));
create policy location_file_read on storage.objects as restrictive for select to authenticated
using(bucket_id<>'personal-records' or (storage.foldername(name))[2]<>'run' or public.location_access(auth.uid(),false));
create policy location_file_insert on storage.objects as restrictive for insert to authenticated
with check(bucket_id<>'personal-records' or (storage.foldername(name))[2]<>'run' or public.location_access(auth.uid(),true,(storage.foldername(name))[3]));

-- Acquire the location lock before the existing per-record lock to avoid a
-- revoke/commit lock-order inversion. The old entry point is no longer callable.
alter function public.commit_personal_record(text,text,bigint,text,boolean,jsonb,text,text) rename to commit_personal_record_before_location;
revoke all on function public.commit_personal_record_before_location(text,text,bigint,text,boolean,jsonb,text,text) from public,anon,authenticated;
create function public.commit_personal_record(p_kind text,p_id text,p_expected_version bigint,p_mutation_id text,p_deleted boolean,p_summary jsonb,p_payload_path text,p_payload_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.personal_account_active() then raise exception 'Account unavailable' using errcode='42501'; end if;
 if p_kind='run' then perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('location/'||auth.uid()::text,0)); end if;
 return public.commit_personal_record_before_location(p_kind,p_id,p_expected_version,p_mutation_id,p_deleted,p_summary,p_payload_path,p_payload_hash);
end; $$;
revoke all on function public.commit_personal_record(text,text,bigint,text,boolean,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.commit_personal_record(text,text,bigint,text,boolean,jsonb,text,text) to authenticated;

-- Only this owner's run prefix is returned; coordinates never enter the consent ledger.
create function public.location_erasure_files() returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or not public.personal_account_active() then raise exception 'Account unavailable' using errcode='42501'; end if;
 if not exists(select 1 from public.location_consents where owner_id=actor and scope='running' and erasing) then return '[]'::jsonb; end if;
 return (select coalesce(jsonb_agg(name),'[]'::jsonb) from (select name from storage.objects where bucket_id='personal-records' and name like actor::text||'/run/%' order by name limit 100) t);
end; $$;
create function public.finish_location_erasure() returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or not public.personal_account_active() then raise exception 'Account unavailable' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('location/'||actor::text,0));
 if exists(select 1 from storage.objects where bucket_id='personal-records' and name like actor::text||'/run/%') then raise exception 'Deletion pending' using errcode='55000'; end if;
 update public.personal_records set payload_path=null,payload_hash=null where owner_id=actor and kind='run' and location_erased;
 update public.location_consents set erasing=false where owner_id=actor and scope='running' and state='revoked';
 return public.get_location_consent();
end; $$;
revoke all on function public.get_location_consent(),public.change_location_consent(text,text,text,uuid,bigint),public.location_access(uuid,boolean,text),public.prepare_location_run_upload(text,bigint),public.location_erasure_files(),public.finish_location_erasure(),public.guard_location_record(),public.location_policy_immutable() from public,anon,authenticated;
grant execute on function public.get_location_consent(),public.change_location_consent(text,text,text,uuid,bigint),public.location_access(uuid,boolean,text),public.prepare_location_run_upload(text,bigint),public.location_erasure_files(),public.finish_location_erasure() to authenticated;
notify pgrst,'reload schema';
commit;
