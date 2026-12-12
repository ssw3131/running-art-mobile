-- Install in the production billing project once its two Vault entries exist.
-- invoke via psql with -v ON_ERROR_STOP=1 and -v billing_production_url=the-production-project-url
begin;
select set_config('runpen.billing_production_url', :'billing_production_url', true);
do $$
declare configured_url text;
begin
  select decrypted_secret into strict configured_url from vault.decrypted_secrets where name='runpen_billing_production_url';
  if configured_url is distinct from current_setting('runpen.billing_production_url') or configured_url !~ '^https://[a-z0-9-]+\.supabase\.co$'
    or not exists(select 1 from vault.decrypted_secrets where name='runpen_billing_worker_key' and length(decrypted_secret)>=32) then
    raise exception 'Missing production billing worker configuration';
  end if;
end;
$$;
do $$ begin if public.billing_is_production() is not true then raise exception 'wrong project'; end if; end $$;
select cron.schedule('runpen-purge-billing','17 18 * * *','select billing_private.purge()');
select cron.schedule('runpen-live-play-consumption','* * * * *',$worker$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name='runpen_billing_production_url') || '/functions/v1/billing/consume',
    headers := jsonb_build_object('Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='runpen_billing_worker_key')),
    body := '{}'::jsonb, timeout_milliseconds := 40000);
$worker$);
commit;
