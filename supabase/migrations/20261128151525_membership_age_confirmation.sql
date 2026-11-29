begin;

-- A true value marks the first signup receipt. Its policy_id and server-generated
-- consented_at identify the policy and time of the assertion. Old receipts stay null.
alter table public.membership_consents
  add column age_19_confirmed boolean check (age_19_confirmed is not false);
create unique index membership_first_age_confirmation on public.membership_consents(owner_id)
  where age_19_confirmed is true;

drop function public.accept_membership(uuid,text,boolean,boolean,uuid);
create function public.accept_membership(
  p_owner uuid, p_policy_id text, p_terms boolean, p_privacy boolean,
  p_request_id uuid, p_age_confirmed boolean default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  receipt public.membership_consents;
  member public.memberships;
  policy public.membership_policies;
  first_signup boolean;
begin
  if actor is null or actor is distinct from p_owner or not public.personal_account_active() then
    raise exception 'Account unavailable' using errcode='42501';
  end if;
  if p_terms is distinct from true or p_privacy is distinct from true
     or p_request_id is null or p_policy_id is null then
    raise exception 'Required consent missing' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('membership/' || actor::text, 0));
  select * into receipt from public.membership_consents where owner_id=actor and request_id=p_request_id;
  if found then
    if receipt.policy_id is distinct from p_policy_id then
      raise exception 'Request mismatch' using errcode='22023';
    end if;
    return public.get_membership(actor);
  end if;
  select * into policy from public.membership_policies where active and published_at<=now() for share;
  if not found or policy.id is distinct from p_policy_id then
    raise exception 'Policy changed or unavailable' using errcode='22023';
  end if;
  select * into member from public.memberships where owner_id=actor for update;
  first_signup := member.completed_at is null;
  if first_signup and p_age_confirmed is distinct from true then
    raise exception 'Age confirmation required' using errcode='22023';
  end if;
  if member.policy_id = policy.id and not first_signup then
    -- Two devices may submit the same signup with different request IDs.
    return public.get_membership(actor);
  end if;
  insert into public.membership_consents(owner_id,request_id,policy_id,age_19_confirmed)
    values(actor,p_request_id,policy.id,case when first_signup then true end);
  insert into public.memberships(owner_id,policy_id,completed_at,consented_at)
    values(actor,policy.id,now(),now())
    on conflict(owner_id) do update set policy_id=excluded.policy_id,
      completed_at=coalesce(public.memberships.completed_at,excluded.completed_at),consented_at=excluded.consented_at;
  return public.get_membership(actor);
end;
$$;
revoke all on function public.accept_membership(uuid,text,boolean,boolean,uuid,boolean) from public,anon,authenticated;
grant execute on function public.accept_membership(uuid,text,boolean,boolean,uuid,boolean) to authenticated;
commit;
