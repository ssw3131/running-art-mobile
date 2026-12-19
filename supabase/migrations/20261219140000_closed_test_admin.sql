-- Temporary closed-test operator. Requires the current usage/billing schema.
-- No operator is enabled by migration. Never grant tables or service_role to the web.
begin;
create schema test_admin_private;
revoke all on schema test_admin_private from public, anon, authenticated, service_role;

create table test_admin_private.operator (
 singleton boolean primary key default true check(singleton),
 owner_id uuid not null unique references auth.users(id) on delete cascade,
 expires_at timestamptz not null
);
create table test_admin_private.grants (
 request_id uuid primary key,
 actor_id uuid references auth.users(id) on delete set null,
 owner_id uuid not null references auth.users(id) on delete cascade,
 generation integer not null check(generation between 0 and 1000000),
 saves integer not null check(saves between 0 and 1000000),
 reason text not null check(char_length(btrim(reason)) between 1 and 200),
 recorded_at timestamptz not null default now(),
 check(generation>0 or saves>0)
);
alter table test_admin_private.operator enable row level security;
alter table test_admin_private.grants enable row level security;
revoke all on all tables in schema test_admin_private from public, anon, authenticated, service_role;

-- A live allowlisted Auth session is required, not user-editable metadata.
-- AAL1 is used solely for the login/MFA setup preflight.
create function test_admin_private.allowed() returns boolean
language sql volatile security definer set search_path='' as $$
 select exists(
   select 1 from test_admin_private.operator o
   join auth.users u on u.id=o.owner_id
   join auth.sessions s on s.user_id=u.id and s.id::text=auth.jwt()->>'session_id'
   where o.owner_id=auth.uid() and o.expires_at>clock_timestamp()
     and (s.not_after is null or s.not_after>clock_timestamp())
     and (u.banned_until is null or u.banned_until<=clock_timestamp())
     and not exists(select 1 from public.account_deletions d where d.owner_id=u.id)
 );
$$;
create function test_admin_private.require_operator() returns void
language plpgsql volatile security definer set search_path='' as $$
begin
 -- Lock the single authorization row so revocation cannot race a grant.
 perform 1 from test_admin_private.operator where owner_id=auth.uid() for share;
 if not found or not test_admin_private.allowed()
    or auth.jwt()->>'aal' is distinct from 'aal2' then
   raise exception 'admin_access_denied' using errcode='42501';
 end if;
end $$;
create function public.closed_test_admin_allowed() returns boolean
language sql volatile security definer set search_path='' as $$
 select test_admin_private.allowed();
$$;

create function test_admin_private.mask_email(email text) returns text
language sql immutable set search_path='' as $$
 select case when email is null or position('@' in email)<=1 then null
 else left(split_part(email,'@',1),least(2,char_length(split_part(email,'@',1)))) || '******' end;
$$;

-- Cumulative committed usage: free/bonus counter plus spent receipts (even if later refunded).
-- Remaining: free/bonus remainder + usable paid remainder, never refund-held/cancelled lots.
-- No GPS, receipts, raw email, identity hashes, or operation payloads are returned.
create view test_admin_private.member_usage as
select m.owner_id, test_admin_private.mask_email(u.email) as email,
 m.completed_at as joined_at, u.last_sign_in_at as last_login_at, s.id as subject_id,
 coalesce(s.generation_used,0) as free_generation_used,
 coalesce(s.save_used,0) as free_save_used,
 coalesce(b.generation_used,0) as paid_generation_used,
 coalesce(b.save_used,0) as paid_save_used,
 coalesce(s.generation_used,0)+coalesce(b.generation_used,0) as generation_used,
 coalesce(s.save_used,0)+coalesce(b.save_used,0) as save_used,
 case when s.id is not null and p.active then
   greatest(p.generation_limit+coalesce(c.extra_generations,0)-s.generation_used,0)+coalesce(b.generation_left,0) end as generation_left,
 case when s.id is not null and p.active then
   greatest(p.save_limit+coalesce(c.extra_saves,0)-s.save_used,0)+coalesce(b.save_left,0) end as save_left,
 (s.id is not null and coalesce(p.active,false) and (u.banned_until is null or u.banned_until<=now()) and exists(
    select 1 from public.membership_policies mp where mp.id=m.policy_id and mp.active and mp.published_at<=now()
 )) as grantable
from public.memberships m join auth.users u on u.id=m.owner_id
left join public.usage_owners o on o.owner_id=u.id
left join public.usage_subjects s on s.id=o.subject_id
left join public.usage_generation_credits c on c.owner_id=u.id
left join public.usage_policy p on p.id
left join lateral (
 select sum(r.generation_spent) as generation_used, sum(r.save_spent) as save_used,
 sum(r.generation_granted-r.generation_spent) filter(where r.state='verified' and not r.refund_held) as generation_left,
 sum(r.save_granted-r.save_spent) filter(where r.state='verified' and not r.refund_held) as save_left
 from public.billing_purchase_receipts r where r.owner_id=u.id and r.granted_at is not null
) b on true
where m.completed_at is not null
 and not exists(select 1 from public.account_deletions d where d.owner_id=u.id);

create function public.closed_test_admin_users() returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare result jsonb;
begin
 perform test_admin_private.require_operator();
 with members as materialized (select * from test_admin_private.member_usage),
 totals as (
   select count(*) as users,
   coalesce((select sum(free_generation_used) from (select distinct subject_id,free_generation_used from members where subject_id is not null) s),0)+coalesce(sum(paid_generation_used),0) as generation,
   coalesce((select sum(free_save_used) from (select distinct subject_id,free_save_used from members where subject_id is not null) s),0)+coalesce(sum(paid_save_used),0) as saves
   from members
 )
 select jsonb_build_object(
   'summary',to_jsonb(totals)||jsonb_build_object('inquiries',(select count(*) from public.service_inquiries i
      where not exists(select 1 from public.account_deletions d where d.owner_id=i.owner_id))),
   'users',coalesce((select jsonb_agg(to_jsonb(m)-'subject_id'-'free_generation_used'-'free_save_used'-'paid_generation_used'-'paid_save_used' order by joined_at desc,owner_id)
                  from members m),'[]'::jsonb)
 ) into result from totals;
 return result;
end $$;

create function public.closed_test_admin_grant(p_request_id uuid,p_owner uuid,p_generation integer,p_saves integer,p_reason text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare prior test_admin_private.grants; current_row test_admin_private.member_usage;
 subject public.usage_subjects; policy public.usage_policy; gap_g bigint; gap_s bigint; cleaned text:=btrim(p_reason);
begin
 perform test_admin_private.require_operator();
 if p_request_id is null or p_owner is null or p_generation is null or p_saves is null
   or p_generation not between 0 and 1000000 or p_saves not between 0 and 1000000
   or (p_generation=0 and p_saves=0) or cleaned is null or char_length(cleaned) not between 1 and 200 then
   raise exception 'invalid_grant' using errcode='22023';
 end if;
 -- Match existing account deletion barrier; serialize retries on request ID.
 perform pg_advisory_xact_lock_shared(hashtextextended('account/'||p_owner::text,0));
 perform pg_advisory_xact_lock(hashtextextended('test-admin-grant/'||p_request_id::text,0));
 select * into prior from test_admin_private.grants where request_id=p_request_id;
 if found then
   if (prior.actor_id,prior.owner_id,prior.generation,prior.saves,prior.reason)
     is distinct from (auth.uid(),p_owner,p_generation,p_saves,cleaned) then
     raise exception 'request_mismatch' using errcode='22023';
   end if;
   return jsonb_build_object('granted',true,'duplicate',true);
 end if;
 select * into current_row from test_admin_private.member_usage where owner_id=p_owner;
 if not found or current_row.grantable is not true then
   raise exception 'account_unavailable' using errcode='42501';
 end if;
 -- Serialize against usage commits for this lifetime subject. Do not reset counters.
 select * into strict subject from public.usage_subjects where id=current_row.subject_id for update;
 select * into strict policy from public.usage_policy where id for share;
 if not policy.active then raise exception 'account_unavailable' using errcode='42501'; end if;
 -- Some early testers used more than the current free limit. Compensate only
 -- the existing negative remainder in the dimension receiving a grant.
 gap_g:=greatest(subject.generation_used-policy.generation_limit,0);
 gap_s:=greatest(subject.save_used-policy.save_limit,0);
 insert into public.usage_generation_credits(owner_id,extra_generations,extra_saves,reason)
 values(p_owner,case when p_generation>0 then gap_g+p_generation else 0 end,
   case when p_saves>0 then gap_s+p_saves else 0 end,'closed-test support')
 on conflict(owner_id) do update set
   extra_generations=case when p_generation>0 then greatest(public.usage_generation_credits.extra_generations,gap_g)+p_generation else public.usage_generation_credits.extra_generations end,
   extra_saves=case when p_saves>0 then greatest(public.usage_generation_credits.extra_saves,gap_s)+p_saves else public.usage_generation_credits.extra_saves end,
   reason=public.usage_generation_credits.reason, updated_at=now();
 insert into test_admin_private.grants(request_id,actor_id,owner_id,generation,saves,reason)
 values(p_request_id,auth.uid(),p_owner,p_generation,p_saves,cleaned);
 return jsonb_build_object('granted',true,'duplicate',false);
end $$;

create function public.closed_test_admin_inquiries() returns jsonb
language plpgsql volatile security definer set search_path='' as $$
begin
 perform test_admin_private.require_operator();
 return coalesce((select jsonb_agg(jsonb_build_object('id',i.request_id,'owner_id',i.owner_id,
    'email',test_admin_private.mask_email(u.email),'category',i.category,'title',i.title,'received_at',i.received_at)
    order by i.received_at desc,i.request_id)
    from public.service_inquiries i join auth.users u on u.id=i.owner_id
    where not exists(select 1 from public.account_deletions d where d.owner_id=i.owner_id)),'[]'::jsonb);
end $$;

create function public.closed_test_admin_inquiry(p_owner uuid,p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare result jsonb;
begin
 perform test_admin_private.require_operator();
 select jsonb_build_object('id',i.request_id,'owner_id',i.owner_id,'email',test_admin_private.mask_email(u.email),
    'category',i.category,'title',i.title,'body',i.body,'received_at',i.received_at)
 into result from public.service_inquiries i join auth.users u on u.id=i.owner_id
 where i.owner_id=p_owner and i.request_id=p_id
 and not exists(select 1 from public.account_deletions d where d.owner_id=i.owner_id);
 if not found then raise exception 'inquiry_not_found' using errcode='P0002'; end if;
 return result;
end $$;
revoke all on all functions in schema test_admin_private from public,anon,authenticated,service_role;
revoke all on all tables in schema test_admin_private from public,anon,authenticated,service_role;
revoke all on function public.closed_test_admin_allowed(),public.closed_test_admin_users(),
 public.closed_test_admin_grant(uuid,uuid,integer,integer,text),
 public.closed_test_admin_inquiries(),public.closed_test_admin_inquiry(uuid,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.closed_test_admin_allowed(),public.closed_test_admin_users(),
 public.closed_test_admin_grant(uuid,uuid,integer,integer,text),
 public.closed_test_admin_inquiries(),public.closed_test_admin_inquiry(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
