begin;
select cron.schedule('runpen-purge-location-use-evidence', '* * * * *', 'select public.purge_expired_location_use_evidence()');
commit;
