begin;
create extension if not exists pgtap with schema extensions;
select plan(8);
select has_table('public', 'personal_records', 'personal record migration exists');
select ok((select relrowsecurity from pg_class where oid='public.personal_records'::regclass), 'RLS is enabled');
select ok(not has_table_privilege('anon','public.personal_records','SELECT'), 'anonymous records are denied');
select ok(not has_table_privilege('authenticated','public.personal_records','INSERT'), 'writes require guarded RPC');
select ok((select not public from storage.buckets where id='personal-records'), 'payload bucket is private');
select ok(exists(
  select 1 from cron.job where jobname = 'runpen-purge-withdrawn-usage'
    and active and schedule = '17 * * * *'
    and command = 'select public.purge_withdrawn_usage_subjects()'
), 'the withdrawn usage purge is registered and active');
select ok(exists(
  select 1 from cron.job where jobname = 'runpen-purge-expired-generation-results'
    and active and schedule = '* * * * *'
    and command = 'select public.purge_expired_generation_results()'
), 'the generation result purge is registered and active');
select ok(exists(
  select 1 from cron.job where jobname = 'runpen-purge-location-use-evidence'
    and active and command = 'select public.purge_expired_location_use_evidence()'
), 'the location evidence purge is registered and active');
select * from finish();
rollback;
