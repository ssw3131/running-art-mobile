begin;

create index usage_operations_generation_result_expiry
  on public.usage_operations(expires_at, id)
  where kind = 'generation' and state = 'committed' and result is not null;

create function public.purge_expired_generation_results() returns integer
language plpgsql security definer set search_path = '' as $$
declare removed integer;
begin
  with expired as (
    select id from public.usage_operations
    where kind = 'generation' and state = 'committed'
      and result is not null and expires_at <= statement_timestamp()
    order by expires_at, id
    limit 500
    for update skip locked
  )
  update public.usage_operations op set result = null
   from expired where op.id = expired.id;
  get diagnostics removed = row_count;
  return removed;
end;
$$;

-- Gate all responses (including reserve/commit retries) even before cron runs.
-- Keep the operation receipt so an expired operation cannot debit twice.
alter function public.usage_command(uuid,text,uuid,text,text,jsonb,text)
  rename to usage_command_unchecked_result_expiry;

create function public.usage_command(
  p_owner uuid, p_action text, p_id uuid default null, p_kind text default null,
  p_fingerprint text default null, p_result jsonb default null, p_course_id text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare response jsonb;
begin
  response := public.usage_command_unchecked_result_expiry(
    p_owner, p_action, p_id, p_kind, p_fingerprint, p_result, p_course_id);
  if response->>'kind' = 'generation' and response->>'state' = 'committed'
     and (response->>'expires_at')::timestamptz <= clock_timestamp() then
    return response || jsonb_build_object('result', null, 'resultExpired', true);
  end if;
  return response;
end;
$$;

revoke all on function public.usage_command_unchecked_result_expiry(uuid,text,uuid,text,text,jsonb,text),
  public.purge_expired_generation_results(), public.usage_command(uuid,text,uuid,text,text,jsonb,text)
  from public, anon, authenticated, service_role;
grant execute on function public.usage_command(uuid,text,uuid,text,text,jsonb,text) to service_role;

notify pgrst, 'reload schema';
commit;
