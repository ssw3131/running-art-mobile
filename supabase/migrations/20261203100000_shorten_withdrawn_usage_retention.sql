begin;

-- Serialize the policy change with identity binding and the withdrawal trigger.
select pg_advisory_xact_lock(hashtextextended('usage/identities', 0));

create or replace function public.mark_withdrawn_usage_subject() returns trigger
language plpgsql security definer set search_path = '' set timezone = 'Asia/Seoul' as $$
declare withdrawn_at timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('usage/identities', 0));
  withdrawn_at := clock_timestamp();
  update public.usage_subjects s
     set purge_after = withdrawn_at + interval '2160 hours',
         rejoin_after = withdrawn_at + interval '168 hours'
   where s.id = old.subject_id
     and not exists (select 1 from public.usage_owners o where o.subject_id = s.id);
  return old;
end;
$$;

-- The old trigger recorded rejoin_after exactly 168 hours after withdrawal.
-- Shorten existing deadlines without extending already earlier expiries.
update public.usage_subjects s
set purge_after = s.rejoin_after - interval '168 hours' + interval '2160 hours'
where s.rejoin_after is not null
  and s.purge_after > s.rejoin_after - interval '168 hours' + interval '2160 hours'
  and not exists (select 1 from public.usage_owners o where o.subject_id = s.id);

commit;
