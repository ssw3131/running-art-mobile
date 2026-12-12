import { createBillingHandler } from '../supabase/functions/_shared/billing-handler.ts';
import { billingAccountId } from '../supabase/functions/_shared/billing-model.ts';
import { quoteForOrders } from '../scripts/support/web-withdrawal.mjs';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { productionTransition } from '../scripts/ci/prepare-play-db.mjs';
import { verifyOrder,verifyGoogleReceipt } from '../supabase/functions/_shared/billing-google.ts';
import { parsePurchaseHistory } from '../src/modules/packs/purchases.ts';

const hash = value => createHash('sha256').update(value).digest('hex');
const db = new PGlite();
const query = async (sql, args = []) => (await db.query(sql, args)).rows;
const value = async (sql, args) => (await query(sql, args))[0].value;
const migrate = async name => db.exec(await readFile(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8'));

async function member() {
  const owner = randomUUID();
  await query('insert into auth.users values($1)', [owner]);
  await query("insert into memberships values($1,'qa',now())", [owner]);
  const subject = await value('select bind_usage_subject($1,$2) value', [owner, [hash(owner)]]);
  return { owner, subject };
}
function usage(owner, action, op = {}) {
  return value('select usage_command($1,$2,$3,$4,$5,$6,$7) value',
    [owner, action, op.id ?? null, op.kind ?? null, op.fingerprint ?? null, op.result ?? null, op.courseId ?? null]);
}
function operation(kind) {
  const id = randomUUID();
  return { id, kind, fingerprint: hash(id), courseId: id.replaceAll('-', '') };
}
async function spend(owner, kind) {
  const op = operation(kind);
  assert.equal((await usage(owner, 'reserve', op)).state, 'reserved');
  if (kind === 'generation') {
    const result = { result: { candidates: [{ id: 'one' }, { id: 'two' }] } };
    assert.equal((await usage(owner, 'ready', { ...op, result })).state, 'ready');
  }
  assert.equal((await usage(owner, 'commit', op)).state, 'committed');
  return op;
}
const history = owner => value('select billing_purchase_history($1) value', [owner]);
before(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    create table account_deletions(owner_id uuid primary key references auth.users(id) on delete cascade);
    create table membership_policies(id text primary key,active boolean,published_at timestamptz);
    create table memberships(owner_id uuid primary key references auth.users(id) on delete cascade,policy_id text,completed_at timestamptz);
    grant select on account_deletions,memberships,membership_policies to service_role;
    insert into membership_policies values('qa',true,now());`);
  for (const f of ['20261024120000_usage_allowances.sql','20261107020000_account_generation_credits.sql',
    '20261121075848_save_limit_ten.sql','20261202113300_generation_result_expiry.sql']) await migrate(f);
  await db.exec('create schema withdrawal_private; create table withdrawal_private.requests(ticket uuid,owner_id uuid,state text); alter table usage_generation_credits add column extra_saves integer default 0;');
  await db.exec(productionTransition());
});
after(()=>db.close());

test('production grants use the customer total and preserve bonus saves, expiry, history and manual holds',async()=>{
  const {owner,subject}=await member();
  const token=hash(randomUUID()),orderId=randomUUID();
  await query("insert into usage_generation_credits(owner_id,extra_generations,extra_saves,reason) values($1,1,2,'qa')",[owner]);
  await query("update usage_subjects set generation_used=6, save_used=12 where id=$1",[subject]);
  const grant=()=>value("select billing_deliver_live($1,$2,$3,'app_basic','basic','verified','2026-12-12',$4,false,repeat('a',48),1750) value",
    [owner,token,hash(owner),orderId]);
  await db.exec('set role service_role');
  const first=await grant();
  assert.equal((await grant()).purchaseId,first.purchaseId);
  const page=await history(owner);
  assert.equal(parsePurchaseHistory(page,false).purchases[0].grant.priceKrw,1750);
  assert.throws(()=>parsePurchaseHistory(page,true));
  await assert.rejects(query("select billing_private.purge()"),/permission denied/);
  await db.exec('reset role');
  assert.equal((await usage(owner,'status')).save.total,32);
  const op=await spend(owner,'generation');
  await query("update usage_operations set expires_at=now()-interval '1 second' where id=$1",[op.id]);
  assert.equal((await usage(owner,'commit',op)).resultExpired,true);
  const ticket=randomUUID();
  await query("insert into withdrawal_private.requests values($1,$2,'verified')",[ticket,owner]);
  const web=await value('select billing_private.withdrawal_orders($1) value',[ticket]);
  assert.equal(quoteForOrders(web.orders).refundKrw,1663);
  const adjust=(action,amount=0,ref=randomUUID())=>query('select billing_private.adjust($1,$2,$3,$4)',[first.purchaseId,ref,action,amount]);
  await adjust('hold');
  assert.equal((await usage(owner,'status')).save.available,false);
  await adjust('release');
  assert.equal((await usage(owner,'status')).save.available,true);
  await adjust('hold');
  await assert.rejects(adjust('settle',1750),/refund_amount_mismatch/);
  const ref=randomUUID();
  await adjust('settle',1663,ref);
  await adjust('settle',1663,ref);
  assert.equal((await grant()).state,'cancelled');
  assert.deepEqual(await value('select withdrawal_private.paid_lots($1) value',[owner]),[]);
  assert.equal(await value('select billing_private.purge() value'),0);
  await query("update billing_purchase_receipts set granted_at=now()-interval '6 years', purchased_at=now()-interval '6 years', updated_at=now()-interval '6 years',consume_box=null where id=$1",[first.purchaseId]);
  assert.equal(await value('select billing_private.purge() value'),1);
  assert.equal((await usage(owner,'commit',op)).resultExpired,true);
  await assert.rejects(db.exec(productionTransition()),/unexpected_billing_baseline/);
  await db.exec('rollback');
});
test('live receipts reject test context and mismatched orders',async()=>{
  const account=hash('qa'),product={productId:'a',packId:'basic'};
  const raw={obfuscatedExternalAccountId:account,regionCode:'KR',purchaseStateContext:{purchaseState:'PURCHASED'},
    purchaseCompletionTime:'2026-12-12T00:00:00Z',orderId:'GPA.1',productLineItem:[{productId:'a',
      productOfferDetails:{quantity:1,consumptionState:'CONSUMPTION_STATE_YET_TO_BE_CONSUMED'}}]};
  const receipt=await verifyGoogleReceipt(raw,'token',account,[product],true);
  await assert.rejects(verifyGoogleReceipt({...raw,testPurchaseContext:{fopType:'TEST'}},'token',account,[product],true));
  const order={orderId:'GPA.1',purchaseToken:'token',lineItems:[product],total:{units:'1750',currencyCode:'KRW'},state:'PROCESSED'};
  assert.equal(verifyOrder(order,receipt,'token').priceKrw,1750);
  for(const patch of [{state:'PENDING'},{purchaseToken:'other'},{orderId:'other'},{total:{units:'100',currencyCode:'USD'}}])
    assert.throws(()=>verifyOrder({...order,...patch},receipt,'token'));
});

test('sales pause leaves verified recovery available for an ordinary eligible member',async()=>{
  const owner=randomUUID(),accountKey='x'.repeat(40),account=await billingAccountId(owner,accountKey);
  const products=['basic','plus','expanded'].map(packId=>({packId,productId:'app_'+packId}));
  const token='production-token', orderId='GPA.1234';
  const options={mode:'production',accountKey,products,testOwners:[],
    backend:{authenticate:async()=>owner,assertEligible:async id=>assert.equal(id,owner)},
    readGoogle:async()=>({orderId,obfuscatedExternalAccountId:account,regionCode:'KR',
      purchaseStateContext:{purchaseState:'PURCHASED'},purchaseCompletionTime:'2026-12-12T12:00:00Z',
      productLineItem:[{productId:'app_basic',productOfferDetails:{quantity:1,consumptionState:'CONSUMPTION_STATE_YET_TO_BE_CONSUMED'}}]}),
    readOrder:async()=>({orderId,purchaseToken:token,state:'PROCESSED',lineItems:[products[0]],total:{currencyCode:'KRW',units:'1900'}}),
    deliver:async(id,r)=>({id,amount:r.priceKrw})};
  const call=async(handler,body)=> (await handler(new Request('https://example.invalid/billing',{
    method:'POST',headers:{'content-type':'application/json',authorization:'Bearer member'},body:JSON.stringify(body),
  }))).json();
  const paused=createBillingHandler(options);
  assert.equal((await call(paused,{action:'context'})).checkoutEnabled,false);
  assert.deepEqual(await call(paused,{action:'verify',purchaseToken:token}),{id:owner,amount:1900});
  const live=createBillingHandler({...options,pauseSales:false});
  assert.equal((await call(live,{action:'context'})).checkoutEnabled,true);
  assert.equal((await call(live,{action:'verify',purchaseToken:token,price:1})).error,'invalid_request');
});

test('normal migration order keeps the isolated test ledger closed to real purchases',async t=>{
  const isolated=new PGlite();
  t.after(()=>isolated.close());
  await isolated.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema withdrawal_private;
    create table auth.users(id uuid primary key);
    create table account_deletions(owner_id uuid);
    create table membership_policies(id text primary key,active boolean,published_at timestamptz);
    create table memberships(owner_id uuid,policy_id text,completed_at timestamptz);
    grant select on memberships, membership_policies, account_deletions to service_role;
    insert into membership_policies values('policy',true,now());`);
  for(const file of ['20261024120000_usage_allowances.sql','20261107020000_account_generation_credits.sql',
    '20261121075848_save_limit_ten.sql','20261122070123_billing_receipt_foundation.sql','20261128151549_play_test_grants.sql',
    '20261202113300_generation_result_expiry.sql','20261212132500_play_production.sql']){
    await isolated.exec(await readFile('supabase/migrations/'+file,'utf8'));
  }
  const id=randomUUID();
  await isolated.query('insert into auth.users values($1)',[id]);
  await isolated.query("insert into memberships values($1,'policy',now())",[id]);
  await isolated.exec('set role service_role');
  const args=[id,hash(id),hash(id),'test_a','basic','verified',new Date().toISOString(),'GPA.test',false,'a'.repeat(50)];
  const result=await isolated.query('select billing_deliver_test($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as r',args);
  assert.equal(result.rows[0].r.testPurchase,true);
  await assert.rejects(isolated.query('select billing_deliver_live($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,1900)',args),/invalid_receipt/);
});
