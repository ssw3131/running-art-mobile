begin;

alter table public.usage_subjects add column rejoin_after timestamptz;

create or replace function public.mark_withdrawn_usage_subject() returns trigger
language plpgsql security definer set search_path = '' set timezone = 'Asia/Seoul' as $$
declare withdrawn_at timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('usage/identities', 0));
  withdrawn_at := clock_timestamp();
  update public.usage_subjects s
     set purge_after = withdrawn_at + interval '1 year',
         rejoin_after = withdrawn_at + interval '168 hours'
   where s.id = old.subject_id
     and not exists (select 1 from public.usage_owners o where o.subject_id = s.id);
  return old;
end;
$$;

create or replace function public.bind_usage_subject(p_owner uuid, p_hashes text[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  subject_id uuid;
  available_at timestamptz;
  checked_at timestamptz;
begin
  perform 1 from auth.users where id = p_owner for key share;
  if not found then raise exception 'invalid_identity'; end if;
  perform pg_advisory_xact_lock(hashtextextended('usage/identities', 0));
  checked_at := clock_timestamp();

  select max(s.rejoin_after) into available_at
    from public.usage_subjects s
   where s.rejoin_after > checked_at and s.purge_after > checked_at
     and exists (select 1 from public.usage_identities i
                  where i.subject_id = s.id and i.identity_hash = any(p_hashes));
  if available_at is not null then
    raise exception 'rejoin_cooldown' using errcode = 'PT409',
      detail = to_char(available_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"');
  end if;

  delete from public.usage_subjects s
   where s.purge_after <= checked_at
     and not exists (select 1 from public.usage_owners o where o.subject_id = s.id)
     and exists (select 1 from public.usage_identities i
                  where i.subject_id = s.id and i.identity_hash = any(p_hashes));

  subject_id := public.bind_usage_subject_unchecked_retention(p_owner, p_hashes);
  update public.usage_subjects set purge_after = null, rejoin_after = null
   where id = subject_id and purge_after is not null;
  return subject_id;
end;
$$;

-- Auth may create a provisional user during OAuth. Completing a RunPen
-- membership requires a successful, server-authenticated identity bind.
create function public.require_signup_identity_binding() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.memberships m where m.owner_id = new.owner_id
                and m.completed_at is not null) then
    return new;
  end if;
  if not exists (select 1 from public.usage_owners o where o.owner_id = new.owner_id) then
    raise exception 'signup_identity_required' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger membership_signup_identity before insert on public.membership_consents
for each row execute function public.require_signup_identity_binding();
revoke all on function public.require_signup_identity_binding() from public, anon, authenticated, service_role;

notify pgrst, 'reload schema';
commit;
