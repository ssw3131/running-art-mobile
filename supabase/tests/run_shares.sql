-- The same invariant applies to fresh local installations and migrated databases.
begin;
do $$
begin
  assert to_regclass('public.run_shares') is null, 'public snapshot relation must be removed';
  assert not exists (
    select from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in
      ('publish_run_share', 'get_run_share', 'read_run_share', 'revoke_run_share',
       'validate_run_share_snapshot', 'remove_run_share_on_record_change')
  ), 'legacy share routines or overloads remain';
  assert not exists (
    select from pg_catalog.pg_trigger where tgrelid = 'public.personal_records'::regclass
    and tgname = 'personal_run_share_cleanup'
  ), 'private record mutations must not depend on public snapshots';
end;
$$;

set local role anon;
do $$
begin
  begin perform public.read_run_share(repeat('a', 64));
    raise exception 'anonymous legacy link resolved'; exception when undefined_function then null; end;
  begin perform token from public.run_shares;
    raise exception 'anonymous snapshot table resolved'; exception when undefined_table then null; end;
end;
$$;
reset role;
set local role authenticated;
do $$
begin
  begin perform public.publish_run_share(repeat('b', 32), '{}'::jsonb);
    raise exception 'legacy publisher resolved'; exception when undefined_function then null; end;
  begin perform public.get_run_share(repeat('b', 32));
    raise exception 'legacy lookup resolved'; exception when undefined_function then null; end;
  begin perform public.read_run_share(repeat('a', 64));
    raise exception 'signed-in legacy link resolved'; exception when undefined_function then null; end;
  begin perform public.revoke_run_share(repeat('b', 32));
    raise exception 'legacy revoke resolved'; exception when undefined_function then null; end;
end;
$$;
reset role;
select 'PASS: legacy publication, lookup, token reads, direct table access and cleanup trigger retired' as run_sharing_verification;
rollback;
