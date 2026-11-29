begin;
set local lock_timeout = '5s';

-- Take the private record lock in the same order as the old publisher, before
-- removing the public snapshot table. Leave the records and their files intact.
drop trigger if exists personal_run_share_cleanup on public.personal_records restrict;
drop function if exists public.remove_run_share_on_record_change() restrict;
drop function if exists public.publish_run_share(text, jsonb) restrict;
drop function if exists public.get_run_share(text) restrict;
drop function if exists public.read_run_share(text) restrict;
drop function if exists public.revoke_run_share(text) restrict;
drop function if exists public.validate_run_share_snapshot(jsonb) restrict;

-- This relation contains only the separately published copies and their tokens.
-- RESTRICT makes an unexpected dependency abort the whole transaction.
drop table if exists public.run_shares restrict;

notify pgrst, 'reload schema';
commit;
