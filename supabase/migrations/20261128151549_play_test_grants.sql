begin;

-- The purchase row is the immutable grant identity. Free lifetime counters stay on usage_subjects.
alter table public.billing_purchase_receipts
  add column granted_at timestamptz,
  add column generation_granted integer not null default 0,
  add column save_granted integer not null default 0,
  add column generation_spent integer not null default 0,
  add column save_spent integer not null default 0,
  add column price_krw integer,
  add column consume_box text,
  add column consume_after timestamptz,
  add column consumed_at timestamptz,
  add check (generation_spent between 0 and generation_granted and save_spent between 0 and save_granted),
  add check (granted_at is null or (price_krw > 0 and generation_granted > 0 and save_granted > 0));

create index billing_consume_due on public.billing_purchase_receipts(consume_after) where consume_box is not null;
create index billing_owner_fifo on public.billing_purchase_receipts(owner_id,purchased_at,id) where granted_at is not null;
alter table public.usage_operations add column paid_purchase_id uuid references public.billing_purchase_receipts(id);
create index usage_paid_reservations on public.usage_operations(paid_purchase_id,kind)
  where paid_purchase_id is not null and state in ('reserved','ready');

create or replace function public.billing_receipt_json(p_receipt public.billing_purchase_receipts) returns jsonb
language sql immutable security invoker set search_path='' as $$
  select jsonb_build_object('purchaseId',p_receipt.id,'productId',p_receipt.product_id,'packId',p_receipt.pack_id,
    'state',p_receipt.state,'purchasedAt',p_receipt.purchased_at,'orderId',p_receipt.order_id,'testPurchase',true)
    || case when p_receipt.granted_at is null then jsonb_build_object('deliveryState','not_granted')
       else jsonb_build_object('deliveryState','granted','grant',jsonb_build_object(
         'priceKrw',p_receipt.price_krw,'generation',p_receipt.generation_granted,'save',p_receipt.save_granted,
         'remainingGeneration',p_receipt.generation_granted-p_receipt.generation_spent,
         'remainingSave',p_receipt.save_granted-p_receipt.save_spent)) end;
$$;

create function public.billing_deliver_test(p_owner uuid,p_token_hash text,p_account_id text,p_product_id text,
  p_pack_id text,p_state text,p_purchased_at timestamptz,p_order_id text,p_consumed boolean,p_box text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare receipt public.billing_purchase_receipts;
begin
  -- The existing recorder authenticates membership, enforces ownership/identity and locks the token row.
  perform public.billing_record_receipt(p_owner,p_token_hash,p_account_id,p_product_id,p_pack_id,p_state,p_purchased_at,p_order_id,p_consumed);
  select * into strict receipt from public.billing_purchase_receipts where token_hash=p_token_hash for update;
  if receipt.granted_at is null and receipt.state='verified' and p_state='verified' then
    if p_consumed then raise exception 'consumed_purchase_unknown'; end if;
    if p_box is null or length(p_box) not between 32 and 8192 then raise exception 'invalid_receipt'; end if;
    update public.billing_purchase_receipts set granted_at=now(),
      generation_granted=case pack_id when 'basic' then 10 when 'plus' then 30 when 'expanded' then 60 end,
      save_granted=case pack_id when 'basic' then 20 when 'plus' then 60 when 'expanded' then 120 end,
      price_krw=case pack_id when 'basic' then 1900 when 'plus' then 2900 when 'expanded' then 4900 end,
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
create function public.billing_claim_consumption(p_purchase uuid default null) returns table
  (purchase_id uuid, product_id text, token_hash text, token_box text, account_id text, pack_id text)
language sql volatile security invoker set search_path='' as $$
  with pending as (select id from public.billing_purchase_receipts
    where consume_box is not null and consume_after<=now() and (p_purchase is null or id=p_purchase)
    order by consume_after,id limit 10 for update skip locked)
  update public.billing_purchase_receipts r set consume_after=now()+interval '30 seconds'
  from pending where r.id=pending.id
  returning r.id,r.product_id,r.token_hash,r.consume_box,r.account_id,r.pack_id;
$$;
create function public.billing_finish_consumption(p_purchase uuid,p_cancelled boolean) returns void
language sql volatile security invoker set search_path='' as $$
  update public.billing_purchase_receipts set consume_box=null,consume_after=null,
    state=case when p_cancelled then 'cancelled' else state end,
    consumed_at=case when p_cancelled then consumed_at else coalesce(consumed_at,now()) end
  where id=p_purchase and consume_box is not null;
$$;

revoke all on function public.billing_deliver_test(uuid,text,text,text,text,text,timestamptz,text,boolean,text),
 public.billing_claim_consumption(uuid), public.billing_finish_consumption(uuid,boolean) from public,anon,authenticated;
grant execute on function public.billing_deliver_test(uuid,text,text,text,text,text,timestamptz,text,boolean,text),
 public.billing_claim_consumption(uuid), public.billing_finish_consumption(uuid,boolean) to service_role;

create or replace function public.usage_command(p_owner uuid,p_action text,p_id uuid default null,p_kind text default null,p_fingerprint text default null,p_result jsonb default null,p_course_id text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare sid uuid; policy public.usage_policy; subject public.usage_subjects; op public.usage_operations; pending bigint; used bigint; maximum integer; existing text;
  paid_id uuid; paid public.billing_purchase_receipts; grants_g bigint; grants_s bigint; spent_g bigint; spent_s bigint;
begin
 select subject_id into sid from public.usage_owners where owner_id=p_owner;
 if sid is null or exists(select 1 from public.account_deletions where owner_id=p_owner) then raise exception 'account_unavailable' using errcode='42501'; end if;
 select * into subject from public.usage_subjects where id=sid for update;
 select * into policy from public.usage_policy where id for share;
 if not policy.active then raise exception 'usage_policy_unavailable'; end if;
 -- Bonus belongs to this authenticated owner only; lifetime counters are unchanged.
 policy.generation_limit:=policy.generation_limit+coalesce((select extra_generations from public.usage_generation_credits where owner_id=p_owner for share),0);
 if not exists(select 1 from public.memberships m join public.membership_policies p on p.id=m.policy_id where m.owner_id=p_owner and m.completed_at is not null and p.active and p.published_at<=now()) then raise exception 'membership_required' using errcode='42501'; end if;
 update public.usage_operations set state='cancelled',result=null where subject_id=sid and state in('reserved','ready') and expires_at<=now();
 if p_action='status' then
   select coalesce(sum(generation_granted),0),coalesce(sum(save_granted),0),
          coalesce(sum(generation_spent),0),coalesce(sum(save_spent),0)
     into grants_g,grants_s,spent_g,spent_s from public.billing_purchase_receipts
     where owner_id=p_owner and granted_at is not null and state='verified';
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
       where r.owner_id=p_owner and r.state='verified' and r.granted_at is not null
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
       if paid.owner_id is distinct from p_owner or paid.state<>'verified' or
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

commit;
