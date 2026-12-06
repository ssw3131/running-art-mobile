begin;
create schema if not exists withdrawal_private;
revoke all on schema withdrawal_private from public, anon, authenticated;
create table withdrawal_private.requests (
 ticket uuid primary key default gen_random_uuid(),
 lookup_hash text not null unique check (lookup_hash ~ '^[0-9a-f]{64}$'),
 proof_hash text not null check (proof_hash ~ '^[0-9a-f]{64}$' and proof_hash <> lookup_hash),
 provider text not null check (provider in ('google','kakao','custom:naver')),
 reason text check (length(reason) <= 500),
 reply_email text check (length(reply_email) <= 254),
 rate_bucket text not null,
 created_at timestamptz not null default now(),
 state text not null default 'received' check (state in ('received','verified','processing','completed')),
 -- The bound subject must survive Auth deletion until its completion is confirmed.
 owner_id uuid, verified_via text, quote jsonb, ledger jsonb, quote_id uuid,
 choice_reference text, choice text check (choice in ('refund','without_refund')), handoff text,
 first_reply_at timestamptz, completed_at timestamptz
);
alter table withdrawal_private.requests enable row level security;
create index withdrawal_created on withdrawal_private.requests(created_at);
create unique index withdrawal_owner on withdrawal_private.requests(owner_id) where owner_id is not null;
-- Restricted operations view, usable in the Supabase SQL Editor.
create view withdrawal_private.operator_queue as
 select ticket,created_at,first_reply_at,state,provider,owner_id,verified_via,reason,reply_email,quote_id,quote,choice,choice_reference,handoff,completed_at
 from withdrawal_private.requests;

create function public.web_withdraw_submit(p_lookup text,p_proof text,p_provider text,p_reason text,p_email text,p_bucket text)
returns uuid language plpgsql security definer set search_path='' as $$
declare found_ticket uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended('web-withdraw/submit',0));
 select ticket into found_ticket from withdrawal_private.requests where lookup_hash=p_lookup and proof_hash=p_proof;
 if found then return found_ticket; end if;
 if (select count(*) from withdrawal_private.requests where created_at > now()-interval '1 minute') >= 120
 or (select count(*) from withdrawal_private.requests where rate_bucket=p_bucket and created_at > now()-interval '1 hour') >= 12 then
   raise exception 'rate_limited' using errcode='P0001';
 end if;
 insert into withdrawal_private.requests(lookup_hash,proof_hash,provider,reason,reply_email,rate_bucket)
 values(p_lookup,p_proof,p_provider,p_reason,p_email,p_bucket) returning ticket into found_ticket;
 return found_ticket;
end $$;

create function public.web_withdraw_status(p_lookup text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('ticket',ticket,'state',state,'provider',provider,'acknowledged',first_reply_at is not null,'awaitingChoice',quote_id is not null and choice is null)
 from withdrawal_private.requests where lookup_hash=p_lookup
 and (completed_at is null or completed_at+interval '30 days'>now())
$$;

-- Both browser proof and operator-assisted recovery check an existing membership.
-- A verified request cannot be rebound to a different account.
create function withdrawal_private.bind_owner(p_ticket uuid,p_owner uuid,p_provider text,p_via text)
returns void language plpgsql set search_path='' as $$
declare r withdrawal_private.requests;
begin
 select * into strict r from withdrawal_private.requests where ticket=p_ticket for update;
 if r.provider<>p_provider or p_owner is null or (r.owner_id is not null and r.owner_id<>p_owner)
 or r.state not in ('received','verified')
 or not exists(select 1 from public.memberships where owner_id=p_owner and completed_at is not null)
 or not exists(select 1 from auth.identities where user_id=p_owner and provider=p_provider) then
   raise exception 'identity_mismatch';
 end if;
 update withdrawal_private.requests set owner_id=p_owner,state='verified',verified_via=coalesce(verified_via,p_via) where ticket=p_ticket;
end $$;

create function public.web_withdraw_applicant(p_ticket uuid,p_proof text,p_owner uuid,p_provider text,p_choice text,p_quote_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r withdrawal_private.requests;
begin
 select * into strict r from withdrawal_private.requests where ticket=p_ticket and proof_hash=p_proof for update;
 perform withdrawal_private.bind_owner(p_ticket,p_owner,p_provider,'social');
 if p_choice is not null then
   if r.quote_id is null or r.quote_id is distinct from p_quote_id or p_choice not in ('refund','without_refund') then raise exception 'quote_changed'; end if;
   update withdrawal_private.requests set choice=p_choice,handoff=null,choice_reference='authenticated' where ticket=p_ticket and choice is distinct from p_choice;
 end if;
 return (select jsonb_build_object('quote',quote,'quoteId',quote_id,'choice',choice) from withdrawal_private.requests where ticket=p_ticket);
end $$;

-- Snapshot the paid lots available in this installation. No billing migration is
-- applied here. A separately reviewed operator quote covers external refund records.
create function withdrawal_private.paid_lots(p_owner uuid) returns jsonb
language plpgsql set search_path='' as $$
declare lots jsonb;
begin
 if to_regclass('public.billing_purchase_receipts') is null then return '[]'::jsonb; end if;
 execute 'select coalesce(jsonb_agg(jsonb_build_array(id,order_id,price_krw,generation_granted,save_granted,generation_spent,save_spent,state) order by id), ''[]''::jsonb)
          from public.billing_purchase_receipts where owner_id=$1 and granted_at is not null' into lots using p_owner;
 return lots;
end $$;

create function public.web_withdraw_operator(p_ticket uuid,p_action text,p_args jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare r withdrawal_private.requests; lots jsonb; new_quote jsonb; trace text:=nullif(btrim(p_args->>'reference'),'');
begin
 select * into strict r from withdrawal_private.requests where ticket=p_ticket for update;
 if p_action='acknowledge' and r.state in ('received','verified') then
   update withdrawal_private.requests set first_reply_at=coalesce(first_reply_at,now()) where ticket=p_ticket;
   return '"acknowledged"'::jsonb;
 end if;
 if p_action='recover' then
   if trace is null or length(trace)>160 then raise exception 'evidence_reference_required'; end if;
   perform withdrawal_private.bind_owner(p_ticket,(p_args->>'owner')::uuid,r.provider,'support/'||trace);
   return '"verified"'::jsonb;
 end if;
 if p_action='finish' and r.state='completed' then return '"completed"'::jsonb; end if;
 if p_action='start' and r.state='completed' then return 'null'::jsonb; end if;
 if r.owner_id is null then raise exception 'verification_required'; end if;
 perform pg_advisory_xact_lock(hashtextextended('account/'||r.owner_id::text,0));
 if p_action='review' and r.state='verified' then
   lots:=withdrawal_private.paid_lots(r.owner_id);
   new_quote:=p_args->'quote';
   if new_quote is null or jsonb_typeof(new_quote)<>'object' or not (new_quote ?& array['generation','save','refundKrw','items']) or
     jsonb_typeof(new_quote->'items') is distinct from 'array' or
     exists(select 1 from jsonb_each(new_quote-'items') x where x.key not in ('generation','save','refundKrw') or jsonb_typeof(x.value)<>'number' or x.value::text !~ '^(0|[1-9][0-9]{0,9})$')
     then raise exception 'invalid_quote'; end if;
   if exists (select 1 from jsonb_array_elements(new_quote->'items') item where jsonb_typeof(item)<>'object'
     or not (item ?& array['generation','save','refundKrw']) or exists(select 1 from jsonb_each(item) x
       where x.key not in ('generation','save','refundKrw') or jsonb_typeof(x.value)<>'number' or x.value::text !~ '^(0|[1-9][0-9]{0,9})$')) or
     exists(select 1 from unnest(array['generation','save','refundKrw']) k where (new_quote->>k)::bigint <>
       (select coalesce(sum((item->>k)::bigint),0) from jsonb_array_elements(new_quote->'items') item)) then raise exception 'invalid_quote'; end if;
   if (new_quote->>'generation')::bigint < (select coalesce(sum((a->>3)::bigint-(a->>5)::bigint),0) from jsonb_array_elements(lots) a)
   or (new_quote->>'save')::bigint < (select coalesce(sum((a->>4)::bigint-(a->>6)::bigint),0) from jsonb_array_elements(lots) a) then raise exception 'check_remaining_lots'; end if;
   if new_quote is distinct from r.quote or lots is distinct from r.ledger then
     update withdrawal_private.requests set quote=new_quote,ledger=lots,quote_id=gen_random_uuid(),choice=case when new_quote-'items'=jsonb_build_object('generation',0,'save',0,'refundKrw',0) then 'without_refund' end,choice_reference=null,handoff=null where ticket=p_ticket;
   end if;
   return '"reviewed"'::jsonb;
 end if;
 if p_action='support-choice' and r.state='verified' and r.quote_id=(p_args->>'quoteId')::uuid
 and trace is not null and length(trace)<=160 and p_args->>'choice' in ('refund','without_refund') then
   update withdrawal_private.requests set choice=p_args->>'choice',handoff=null,choice_reference=trace where ticket=p_ticket;
   return '"recorded"'::jsonb;
 end if;
 if p_action='start' and r.state='verified' then
   if r.quote_id is null or r.choice is null then raise exception 'applicant_choice_required'; end if;
   if r.ledger is distinct from withdrawal_private.paid_lots(r.owner_id) then raise exception 'quote_changed'; end if;
   if r.choice='refund' and (trace is null or length(trace)>160) then raise exception 'refund_handoff_required'; end if;
   if exists(select 1 from auth.users where id=r.owner_id) then perform public.begin_account_deletion(r.owner_id); end if;
   update withdrawal_private.requests set state='processing',handoff=case when r.choice='refund' then trace end where ticket=p_ticket;
   return to_jsonb(r.owner_id);
 end if;
 if p_action='start' and r.state='processing' then return to_jsonb(r.owner_id); end if;
 if p_action='finish' and r.state='processing' and not exists(select 1 from auth.users where id=r.owner_id)
 and not exists(select 1 from storage.objects where bucket_id in ('personal-records','profile-photos') and name like r.owner_id::text||'/%') then
   update withdrawal_private.requests set state='completed',completed_at=now(),owner_id=null,reason=null,rate_bucket='',ledger=null,verified_via=null where ticket=p_ticket;
   return '"completed"'::jsonb;
 end if;
 raise exception 'invalid_transition';
end $$;

revoke all on all tables in schema withdrawal_private from public,anon,authenticated,service_role;
revoke all on all functions in schema withdrawal_private from public,anon,authenticated,service_role;
revoke all on function public.web_withdraw_submit(text,text,text,text,text,text),public.web_withdraw_status(text),
 public.web_withdraw_applicant(uuid,text,uuid,text,text,uuid),public.web_withdraw_operator(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.web_withdraw_submit(text,text,text,text,text,text),public.web_withdraw_status(text),
 public.web_withdraw_applicant(uuid,text,uuid,text,text,uuid),public.web_withdraw_operator(uuid,text,jsonb) to service_role;
select cron.schedule('runpen-purge-web-withdrawals','33 * * * *',
 $$delete from withdrawal_private.requests where completed_at<=now()-interval '30 days'$$);
commit;
