begin;

create extension if not exists pg_cron;

-- The migration owner invokes the restricted function. There is no public RPC.
select cron.schedule(
  'runpen-purge-withdrawn-usage',
  '17 * * * *',
  'select public.purge_withdrawn_usage_subjects()'
);

commit;
