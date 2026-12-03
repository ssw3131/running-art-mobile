begin;

create table public.location_use_evidence (
  owner_id uuid not null references auth.users(id) on delete cascade,
  event_id text not null check(event_id ~ '^[a-f0-9]{32}$'),
  scope text not null check(scope in ('current','running')),
  purpose text not null check(purpose in ('lookup','preparation','tracking')),
  revision bigint not null,
  occurred_at timestamptz not null,
  expires_at timestamptz not null,
  primary key(owner_id,event_id)
);
alter table public.location_use_evidence enable row level security;
revoke all on public.location_use_evidence from public, anon, authenticated, service_role;
grant select on public.location_use_evidence to service_role;
create index location_use_evidence_expiry on public.location_use_evidence(expires_at);
create index location_use_evidence_scope on public.location_use_evidence(owner_id,scope);

alter table public.location_consents add column audit_revoked_revision bigint not null default 0;

update public.location_consents c
set audit_revoked_revision = coalesce((select max(e.revision) from public.location_consent_events e
  where e.owner_id=c.owner_id and e.scope=c.scope and e.action='revoke'),0);

create function public.erase_revoked_location_use_evidence() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.state = 'revoked' then
    new.audit_revoked_revision := new.revision;
    delete from public.location_use_evidence where owner_id=new.owner_id and scope=new.scope;
  end if;
  return new;
end; $$;
create trigger erase_revoked_location_use_evidence before update of state on public.location_consents
for each row execute function public.erase_revoked_location_use_evidence();

-- Device receipts can arrive after an offline run. Use the consent revision
-- recorded at collection, and never accept data across a withdrawal.
create function public.record_location_use_evidence(p_event_id text,p_scope text,p_purpose text,p_revision bigint,p_occurred_at bigint)
returns boolean language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare actor uuid := auth.uid(); c public.location_consents; observed timestamptz; cutoff timestamptz;
begin
  if actor is null or not public.personal_account_active() then raise exception 'Account unavailable' using errcode='42501'; end if;
  if p_event_id is null or p_event_id !~ '^[a-f0-9]{32}$'
     or p_scope is null or p_purpose is null
     or not ((p_scope='current' and p_purpose='lookup') or (p_scope='running' and p_purpose in ('preparation','tracking')))
     or p_revision is null or p_revision<1 or p_occurred_at is null or p_occurred_at<0
     or p_occurred_at>extract(epoch from clock_timestamp())*1000+300000
  then raise exception 'Invalid evidence' using errcode='22023'; end if;
  observed := to_timestamp(p_occurred_at / 1000.0);
  cutoff := observed + interval '6 months';
  if cutoff <= clock_timestamp() then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('location/'||actor::text,0));
  if not public.personal_account_active() then raise exception 'Account unavailable' using errcode='42501'; end if;
  select * into c from public.location_consents where owner_id=actor and scope=p_scope;
  if not found or c.state='revoked' or c.erasing or p_revision<=c.audit_revoked_revision or p_revision>c.revision
     or not exists(select 1 from public.location_consent_events e where e.owner_id=actor and e.scope=p_scope
        and e.revision=p_revision and e.action in ('grant','resume') and observed >= e.recorded_at - interval '5 minutes')
  then return false; end if;
  insert into public.location_use_evidence values(actor,p_event_id,p_scope,p_purpose,p_revision,observed,cutoff)
  on conflict(owner_id,event_id) do nothing;
  return true;
end; $$;

create function public.purge_expired_location_use_evidence() returns integer
language plpgsql security definer set search_path='' as $$
declare removed integer;
begin
  delete from public.location_use_evidence where (owner_id,event_id) in (
    select owner_id,event_id from public.location_use_evidence where expires_at<=statement_timestamp()
    order by expires_at limit 500 for update skip locked
  );
  get diagnostics removed = row_count;
  return removed;
end; $$;

revoke all on function public.erase_revoked_location_use_evidence(), public.purge_expired_location_use_evidence(),
  public.record_location_use_evidence(text,text,text,bigint,bigint) from public,anon,authenticated,service_role;
grant execute on function public.record_location_use_evidence(text,text,text,bigint,bigint) to authenticated;
notify pgrst, 'reload schema';
commit;
