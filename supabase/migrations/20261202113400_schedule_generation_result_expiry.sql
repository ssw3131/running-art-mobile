begin;

select cron.schedule(
  'runpen-purge-expired-generation-results',
  '* * * * *',
  'select public.purge_expired_generation_results()'
);

commit;
