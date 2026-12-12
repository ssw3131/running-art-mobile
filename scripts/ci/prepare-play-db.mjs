// Render one atomic transition for a hosted database that skipped test billing.
// Never install the old usage_command over the production expiry wrapper.
import { readFileSync } from 'node:fs';
const migration = name => readFileSync(new URL('../../supabase/migrations/'+name,import.meta.url),'utf8').trim();
function body(name) {
  const sql=migration(name).replace(/^--.*$/gm,'').trim();
  if (!sql.startsWith('begin;') || !sql.endsWith('commit;')) throw Error('Unexpected migration boundaries');
  return sql.slice(6,-7);
}
export function productionTransition() {
  const grants=body('20261128151549_play_test_grants.sql').split('create or replace function public.usage_command(');
  if(grants.length!==2) throw Error('Unexpected usage migration');
  return [
    'begin;',
    `do $$ begin
      if to_regclass('public.billing_purchase_receipts') is not null
        or to_regprocedure('public.usage_command_unchecked_result_expiry(uuid,text,uuid,text,text,jsonb,text)') is null
        or position('resultExpired' in pg_get_functiondef('public.usage_command(uuid,text,uuid,text,text,jsonb,text)'::regprocedure))=0
      then raise exception 'unexpected_billing_baseline'; end if;
    end $$;`,
    body('20261122070123_billing_receipt_foundation.sql'), grants[0],
    body('20261212132500_play_production.sql'),
    'update public.billing_environment set production=true;',
    'revoke execute on function public.billing_deliver_test(uuid,text,text,text,text,text,timestamptz,text,boolean,text) from service_role;',
    'commit;',
  ].join('\n');
}
if(import.meta.main) console.log(productionTransition());
