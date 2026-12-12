begin;

-- Never replace the public expiry wrapper. Preserve existing per-owner credits.
alter table public.usage_generation_credits add column if not exists extra_saves integer not null default 0
  check(extra_saves between 0 and 1000000);

alter table public.billing_purchase_receipts
  add column test_purchase boolean not null default true,
  add column refund_held boolean not null default false,
  add column refunded_krw integer not null default 0 check(refunded_krw between 0 and coalesce(price_krw,0)),
  add column currency text check(currency='KRW');
create unique index billing_live_order on public.billing_purchase_receipts(order_id)
  where not test_purchase and order_id is not null;

-- A project has exactly one kind of ledger. Only the DBA can select production.
create table public.billing_environment (
  singleton boolean primary key default true check(singleton),
  production boolean not null unique
);
insert into public.billing_environment(production) values(false);
alter table public.billing_environment enable row level security;
revoke all on public.billing_environment from public,anon,authenticated,service_role;
grant select on public.billing_environment to service_role;
create policy billing_server_only on public.billing_environment for select to service_role using(true);

create function public.billing_is_production() returns boolean
language sql stable security invoker set search_path='' as $$
  select production from public.billing_environment;
$$;
revoke all on function public.billing_is_production() from public,anon,authenticated;
grant execute on function public.billing_is_production() to service_role;

create function public.billing_set_environment() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  select not production into strict new.test_purchase from public.billing_environment;
  return new;
end $$;
revoke all on function public.billing_set_environment() from public,anon,authenticated;
create trigger billing_environment_before_insert before insert on public.billing_purchase_receipts
for each row execute function public.billing_set_environment();

create or replace function public.billing_receipt_json(p_receipt public.billing_purchase_receipts) returns jsonb
language sql immutable security invoker set search_path='' as $$
  select jsonb_build_object('purchaseId',p_receipt.id,'productId',p_receipt.product_id,'packId',p_receipt.pack_id,
    'state',p_receipt.state,'purchasedAt',p_receipt.purchased_at,'orderId',p_receipt.order_id,'testPurchase',p_receipt.test_purchase,'refundHeld',p_receipt.refund_held)
    || case when p_receipt.granted_at is null then jsonb_build_object('deliveryState','not_granted')
       else jsonb_build_object('deliveryState','granted','grant',jsonb_build_object(
         'priceKrw',p_receipt.price_krw,'generation',p_receipt.generation_granted,'save',p_receipt.save_granted,
         'remainingGeneration',p_receipt.generation_granted-p_receipt.generation_spent,
         'remainingSave',p_receipt.save_granted-p_receipt.save_spent)) end;
$$;

create function public.billing_deliver_live(p_owner uuid,p_token_hash text,p_account_id text,p_product_id text,
  p_pack_id text,p_state text,p_purchased_at timestamptz,p_order_id text,p_consumed boolean,p_box text,p_price integer) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare receipt public.billing_purchase_receipts;
begin
  if public.billing_is_production() is not true or
     (p_state='verified' and (p_price is null or p_price<=0 or p_order_id is null)) then
    raise exception 'invalid_receipt';
  end if;
  -- The existing recorder authenticates membership, enforces ownership/identity and locks the token row.
  perform public.billing_record_receipt(p_owner,p_token_hash,p_account_id,p_product_id,p_pack_id,p_state,p_purchased_at,p_order_id,p_consumed);
  select * into strict receipt from public.billing_purchase_receipts where token_hash=p_token_hash for update;
  if receipt.test_purchase or (receipt.price_krw is not null and p_price is not null and receipt.price_krw<>p_price) then
    raise exception 'purchase_mismatch';
  end if;
  if receipt.granted_at is null and receipt.state='verified' and p_state='verified' then
    if p_consumed then raise exception 'consumed_purchase_unknown'; end if;
    if p_box is null or length(p_box) not between 32 and 8192 then raise exception 'invalid_receipt'; end if;
    update public.billing_purchase_receipts set granted_at=now(),
      generation_granted=case pack_id when 'basic' then 10 when 'plus' then 30 when 'expanded' then 60 end,
      save_granted=case pack_id when 'basic' then 20 when 'plus' then 60 when 'expanded' then 120 end,
      price_krw=p_price,currency='KRW',
      consume_box=p_box, consume_after=now() where id=receipt.id returning * into receipt;
  end if;
  if p_consumed and receipt.granted_at is not null then
    update public.billing_purchase_receipts set consume_box=null,consume_after=null,consumed_at=coalesce(consumed_at,now())
    where id=receipt.id returning * into receipt;
  end if;
  return public.billing_receipt_json(receipt);
end;
$$;

-- The caller leases small batches. A dead worker automatically releases its work after 30 seconds.

revoke all on function public.billing_deliver_live(uuid,text,text,text,text,text,timestamptz,text,boolean,text,integer)
  from public,anon,authenticated;
grant execute on function public.billing_deliver_live(uuid,text,text,text,text,text,timestamptz,text,boolean,text,integer) to service_role;

create or replace function public.usage_command_unchecked_result_expiry(p_owner uuid,p_action text,p_id uuid default null,p_kind text default null,p_fingerprint text default null,p_result jsonb default null,p_course_id text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare sid uuid; policy public.usage_policy; subject public.usage_subjects; op public.usage_operations; pending bigint; used bigint; maximum integer; existing text;
  paid_id uuid; paid public.billing_purchase_receipts; grants_g bigint; grants_s bigint; spent_g bigint; spent_s bigint;
begin
 perform pg_advisory_xact_lock_shared(hashtextextended('account/'||p_owner::text,0));
 select subject_id into sid from public.usage_owners where owner_id=p_owner;
 if sid is null or exists(select 1 from public.account_deletions where owner_id=p_owner) then raise exception 'account_unavailable' using errcode='42501'; end if;
 select * into subject from public.usage_subjects where id=sid for update;
 select * into policy from public.usage_policy where id for share;
 if not policy.active then raise exception 'usage_policy_unavailable'; end if;
 -- Bonus belongs to this authenticated owner only; lifetime counters are unchanged.
 policy.generation_limit:=policy.generation_limit+coalesce((select extra_generations from public.usage_generation_credits where owner_id=p_owner for share),0);
 policy.save_limit:=policy.save_limit+coalesce((select extra_saves from public.usage_generation_credits where owner_id=p_owner for share),0);
 if not exists(select 1 from public.memberships m join public.membership_policies p on p.id=m.policy_id where m.owner_id=p_owner and m.completed_at is not null and p.active and p.published_at<=now()) then raise exception 'membership_required' using errcode='42501'; end if;
 update public.usage_operations set state='cancelled',result=null where subject_id=sid and state in('reserved','ready') and expires_at<=now();
 if p_action='status' then
   select coalesce(sum(generation_granted),0),coalesce(sum(save_granted),0),
          coalesce(sum(generation_spent),0),coalesce(sum(save_spent),0)
     into grants_g,grants_s,spent_g,spent_s from public.billing_purchase_receipts
     where owner_id=p_owner and granted_at is not null and state='verified' and not refund_held;
   return jsonb_build_object('version',policy.version,
     'generation',jsonb_build_object('used',subject.generation_used+spent_g,
       'total',(case when grants_g>0 then greatest(policy.generation_limit,subject.generation_used) else policy.generation_limit end)+grants_g,
       'available',subject.generation_used<policy.generation_limit or grants_g>spent_g),
     'save',jsonb_build_object('used',subject.save_used+spent_s,
       'total',(case when grants_s>0 then greatest(policy.save_limit,subject.save_used) else policy.save_limit end)+grants_s,
       'available',subject.save_used<policy.save_limit or grants_s>spent_s));
 end if;
 if p_action='delete_course' then
   update public.usage_saved_courses set deleted=true where subject_id=sid and course_id=p_course_id;
   return jsonb_build_object('state','deleted');
 end if;
 if p_id is null then raise exception 'invalid_operation'; end if;
 select * into op from public.usage_operations where id=p_id;
 if found and (op.subject_id<>sid or op.owner_id<>p_owner) then raise exception 'operation_owner' using errcode='42501'; end if;
 if p_action='read' then
   if op.id is null then return 'null'::jsonb; end if;
   return (to_jsonb(op)-'paid_purchase_id')||jsonb_build_object('courseId',coalesce(op.result->>'courseId',(select course_id from public.usage_saved_courses where operation_id=op.id)));
 end if;
 if p_action='reserve' then
   if p_kind not in('generation','save') or p_kind is null or p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$' then raise exception 'invalid_operation'; end if;
   if op.id is not null then
     if op.kind<>p_kind or op.fingerprint<>p_fingerprint then raise exception 'operation_mismatch'; end if;
     return (to_jsonb(op)-'paid_purchase_id')||jsonb_build_object('courseId',coalesce(op.result->>'courseId',(select course_id from public.usage_saved_courses where operation_id=op.id)));
   end if;
   if p_kind='save' then
     select course_id into existing from public.usage_saved_courses where subject_id=sid and snapshot_hash=p_fingerprint and not deleted;
     if existing is not null then return jsonb_build_object('state','existing','courseId',existing); end if;
   end if;
   select count(*) into pending from public.usage_operations where subject_id=sid and kind=p_kind and paid_purchase_id is null and state in('reserved','ready');
   used:=case when p_kind='generation' then subject.generation_used else subject.save_used end;
   maximum:=case when p_kind='generation' then policy.generation_limit else policy.save_limit end;
   if used+pending>=maximum then
     select r.id into paid_id from public.billing_purchase_receipts r
       where r.owner_id=p_owner and not r.refund_held and r.state='verified' and r.granted_at is not null
       and (case p_kind when 'generation' then r.generation_granted-r.generation_spent else r.save_granted-r.save_spent end)
         > (select count(*) from public.usage_operations u where u.paid_purchase_id=r.id and u.kind=p_kind and u.state in ('reserved','ready'))
       order by r.purchased_at,r.id limit 1 for update of r;
     if paid_id is null then return jsonb_build_object('state','exhausted'); end if;
   end if;
   insert into public.usage_operations(id,owner_id,subject_id,kind,fingerprint,state,paid_purchase_id) values(p_id,p_owner,sid,p_kind,p_fingerprint,'reserved',paid_id) returning * into op;
 elsif p_action='ready' then
   if op.id is null or op.kind<>'generation' then raise exception 'invalid_operation'; end if;
   if op.state='reserved' then
     if p_result is null or jsonb_typeof(p_result->'result'->'candidates') is distinct from 'array' or jsonb_array_length(p_result->'result'->'candidates')=0 then raise exception 'empty_result'; end if;
     update public.usage_operations set state='ready',result=p_result where id=p_id returning * into op;
   end if;
 elsif p_action='commit' then
   if op.id is null then raise exception 'invalid_operation'; end if;
   if (op.kind='generation' and op.state='ready') or (op.kind='save' and op.state='reserved') then
     used:=case when op.kind='generation' then subject.generation_used else subject.save_used end;
     maximum:=case when op.kind='generation' then policy.generation_limit else policy.save_limit end;

     if op.kind='save' then
       if p_course_id is null or p_course_id !~ '^[a-f0-9]{32}$' then raise exception 'invalid_course'; end if;
       select course_id into existing from public.usage_saved_courses where subject_id=sid and snapshot_hash=op.fingerprint and not deleted;
       if existing is not null then
         update public.usage_operations set state='committed',result=jsonb_build_object('courseId',existing) where id=p_id;
         return jsonb_build_object('state','existing','courseId',existing);
       end if;
     end if;
     if op.paid_purchase_id is not null then
       select * into strict paid from public.billing_purchase_receipts where id=op.paid_purchase_id for update;
       if paid.owner_id is distinct from p_owner or paid.refund_held or paid.state<>'verified' or
         (case op.kind when 'generation' then paid.generation_granted-paid.generation_spent else paid.save_granted-paid.save_spent end)<=0 then
         update public.usage_operations set state='cancelled',result=null where id=p_id;
         return jsonb_build_object('state','cancelled');
       end if;
       update public.billing_purchase_receipts set
         generation_spent=generation_spent+case when op.kind='generation' then 1 else 0 end,
         save_spent=save_spent+case when op.kind='save' then 1 else 0 end where id=paid.id;
     elsif used>=maximum then return jsonb_build_object('state','exhausted');
     end if;
     if op.kind='save' then
       insert into public.usage_saved_courses values(sid,p_owner,op.fingerprint,p_course_id,p_id,false);
     end if;
     update public.usage_subjects set generation_used=generation_used+case when op.kind='generation' then 1 else 0 end,save_used=save_used+case when op.kind='save' then 1 else 0 end where id=sid and op.paid_purchase_id is null;
     update public.usage_operations set state='committed',result=case when kind='save' then jsonb_build_object('courseId',p_course_id) else result end,expires_at=now()+interval '24 hours' where id=p_id returning * into op;
   end if;
 elsif p_action='cancel' then
   if op.id is not null and op.state in('reserved','ready') then update public.usage_operations set state='cancelled',result=null where id=p_id returning * into op; end if;
 else raise exception 'invalid_action';
 end if;
 if op.id is null then return 'null'::jsonb; end if;
 return (to_jsonb(op)-'paid_purchase_id')||jsonb_build_object('courseId',coalesce(op.result->>'courseId',(select course_id from public.usage_saved_courses where operation_id=op.id)));
end; $$;

-- Operator actions record an opaque case reference, never email or payment credentials.
create schema if not exists billing_private;
revoke all on schema billing_private from public,anon,authenticated,service_role;
create table billing_private.adjustments(
  reference uuid primary key, purchase uuid not null references public.billing_purchase_receipts on delete cascade,
  action text not null check(action in ('hold','release','settle')), amount integer not null,
  recorded_at timestamptz not null default now()
);
create function billing_private.adjust(p_purchase uuid,p_reference uuid,p_action text,p_amount integer default 0)
returns void language plpgsql set search_path='' as $$
declare r public.billing_purchase_receipts; a billing_private.adjustments; owner uuid; expected integer;
begin
  select owner_id into strict owner from public.billing_purchase_receipts where id=p_purchase;
  perform pg_advisory_xact_lock(hashtextextended('account/'||owner::text,0));
  select * into strict r from public.billing_purchase_receipts where id=p_purchase for update;
  select * into a from billing_private.adjustments where reference=p_reference;
  if found then
    if (a.purchase,a.action,a.amount) is distinct from (p_purchase,p_action,p_amount) then raise exception 'reference_mismatch'; end if;
    return;
  end if;
  if r.test_purchase or r.granted_at is null or r.state<>'verified' or
     (p_action='hold')=r.refund_held or (p_action<>'settle' and p_amount<>0) then
    raise exception 'invalid_adjustment';
  end if;
  expected:=least(r.price_krw-r.refunded_krw,ceil(r.price_krw::numeric *
    (2*(r.generation_granted-r.generation_spent)+r.save_granted-r.save_spent) /
    (2*r.generation_granted+r.save_granted))::int);
  if p_action='settle' and (p_amount<>expected or expected<=0) then raise exception 'refund_amount_mismatch'; end if;
  insert into billing_private.adjustments(reference,purchase,action,amount) values(p_reference,p_purchase,p_action,p_amount);
  update public.billing_purchase_receipts set refund_held=p_action='hold',
    state=case when p_action='settle' then 'cancelled' else state end,
    refunded_krw=refunded_krw+p_amount,updated_at=now() where id=p_purchase;
end $$;

-- Invalidate a previously reviewed web quote when either balances or holds change.
create or replace function withdrawal_private.paid_lots(p_owner uuid) returns jsonb
language sql set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_array(id,order_id,price_krw,generation_granted,save_granted,
    generation_spent,save_spent,state,refund_held,refunded_krw) order by id),'[]'::jsonb)
    from public.billing_purchase_receipts where owner_id=p_owner and granted_at is not null
    and state='verified' and not test_purchase;
$$;

-- Operator-only input for the existing quoteForOrders workflow.
create function billing_private.withdrawal_orders(p_ticket uuid) returns jsonb
language plpgsql set search_path='' as $$
declare owner uuid;
begin
  select owner_id into strict owner from withdrawal_private.requests
    where ticket=p_ticket and state='verified' and owner_id is not null;
  return jsonb_build_object('orders',coalesce((select jsonb_agg(jsonb_build_object(
    'id',order_id,'paidKrw',price_krw,'refundedKrw',refunded_krw,
    'granted',jsonb_build_object('generation',generation_granted,'save',save_granted),
    'remaining',jsonb_build_object('generation',generation_granted-generation_spent,'save',save_granted-save_spent))
    order by id) from public.billing_purchase_receipts
    where owner_id=owner and not test_purchase and state='verified' and granted_at is not null),'[]'::jsonb));
end $$;

-- Keep unresolved credits even after account erasure. Never reset usage counters.
create function billing_private.purge() returns integer language plpgsql set search_path='' as $$
declare n integer;
begin
  with due as (
    select id from public.billing_purchase_receipts r
    where not r.refund_held and r.consume_box is null
      and (r.state='cancelled' or (r.generation_spent=r.generation_granted and r.save_spent=r.save_granted and r.granted_at is not null))
      and greatest(r.updated_at,r.purchased_at,r.consumed_at)<now()-interval '5 years'
      and not exists(select 1 from public.usage_operations o where o.paid_purchase_id=r.id and o.state in ('ready','reserved'))
    order by id limit 500 for update skip locked
  ), detached as (
    update public.usage_operations set paid_purchase_id=null where paid_purchase_id in(select id from due)
  )
  delete from public.billing_purchase_receipts where id in(select id from due);
  get diagnostics n=row_count;
  return n;
end $$;
revoke all on all functions in schema billing_private from public,anon,authenticated,service_role;
commit;
