begin;

-- Freeze the pre-migration bind/withdrawal paths until backfill and trigger
-- installation are complete, so no orphan falls between them.
select pg_advisory_xact_lock(hashtextextended('usage/identities', 0));
lock table public.usage_owners in share row exclusive mode;

alter table public.usage_subjects add column purge_after timestamptz;
create index usage_subjects_purge_after on public.usage_subjects(purge_after)
 where purge_after is not null;

-- Older orphaned subjects have no trustworthy deletion timestamp. Do not
-- start a new retention period for them.
update public.usage_subjects s set purge_after = now()
 where not exists (select 1 from public.usage_owners o where o.subject_id = s.id);

create function public.mark_withdrawn_usage_subject() returns trigger
language plpgsql security definer set search_path = '' set timezone = 'Asia/Seoul' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('usage/identities', 0));
  update public.usage_subjects s
     set purge_after = statement_timestamp() + interval '1 year'
   where s.id = old.subject_id
     and not exists (select 1 from public.usage_owners o where o.subject_id = s.id);
  return old;
end;
$$;

-- Auth hard deletion cascades to usage_owners only once the account is gone.
create trigger usage_subject_retention after delete on public.usage_owners
for each row execute function public.mark_withdrawn_usage_subject();

create function public.purge_withdrawn_usage_subjects() returns integer
language plpgsql security definer set search_path = '' as $$
declare removed integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('usage/identities', 0));
  delete from public.usage_subjects s
   where s.id in (
     select candidate.id from public.usage_subjects candidate
      where candidate.purge_after <= statement_timestamp()
        and not exists (select 1 from public.usage_owners o where o.subject_id = candidate.id)
      order by candidate.purge_after, candidate.id
      limit 500
   );
  get diagnostics removed = row_count;
  return removed;
end;
$$;

-- Retain the existing binding and merge implementation behind the same API.
alter function public.bind_usage_subject(uuid, text[]) rename to bind_usage_subject_unchecked_retention;

create function public.bind_usage_subject(p_owner uuid, p_hashes text[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare subject_id uuid;
begin
  -- Use the same lock order as Auth deletion: Auth row, then identity lock.
  perform 1 from auth.users where id = p_owner for key share;
  if not found then raise exception 'invalid_identity'; end if;
  perform pg_advisory_xact_lock(hashtextextended('usage/identities', 0));

  -- A delayed cron invocation must not restore expired usage on re-registration.
  delete from public.usage_subjects s
   where s.purge_after <= statement_timestamp()
     and not exists (select 1 from public.usage_owners o where o.subject_id = s.id)
     and exists (select 1 from public.usage_identities i
                  where i.subject_id = s.id and i.identity_hash = any(p_hashes));

  subject_id := public.bind_usage_subject_unchecked_retention(p_owner, p_hashes);
  update public.usage_subjects set purge_after = null
   where id = subject_id and purge_after is not null;
  return subject_id;
end;
$$;

revoke all on function public.mark_withdrawn_usage_subject(),
  public.purge_withdrawn_usage_subjects(), public.bind_usage_subject_unchecked_retention(uuid, text[]),
  public.bind_usage_subject(uuid, text[]) from public, anon, authenticated, service_role;
grant execute on function public.bind_usage_subject(uuid, text[]) to service_role;

notify pgrst, 'reload schema';
commit;
