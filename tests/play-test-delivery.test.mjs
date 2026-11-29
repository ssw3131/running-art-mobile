import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { readFileSync,readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { billingAccountId } from '../supabase/functions/_shared/billing-model.ts';
import { createBillingHandler } from '../supabase/functions/_shared/billing-handler.ts';
import { createDelivery } from '../supabase/functions/_shared/billing-consumption.ts';
import { publisherConsumer } from '../supabase/functions/_shared/billing-publisher.ts';
import { parsePurchaseHistory,parsePurchaseReceipt } from '../src/modules/packs/purchases.ts';

test('lost grant and consume responses recover through the HTTP handler, private queue and account history', {timeout:60000},async t=>{
  const db=new PGlite(); t.after(()=>db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key); create table account_deletions(owner_id uuid);
    create table membership_policies(id text primary key,active boolean,published_at timestamptz);
    create table memberships(owner_id uuid,policy_id text,completed_at timestamptz);
    insert into membership_policies values('policy',true,now());`);
  const migrations=readdirSync('supabase/migrations');
  for(const suffix of ['usage_allowances','account_generation_credits','billing_receipt_foundation','play_test_grants']) {
    const name=migrations.find(f=>f.endsWith(suffix+'.sql'));
    await db.exec(readFileSync('supabase/migrations/'+name,'utf8'));
  }
  const owner=randomUUID(), product='test_basic', token='unique-test-token', accountKey='internal-test-identity-key-32-bytes';
  const account=await billingAccountId(owner,accountKey);
  await db.query('insert into auth.users values($1)',[owner]);
  await db.query("insert into memberships values($1,'policy',now())",[owner]);
  const sql=async(query,args)=>(await db.query(query,args)).rows;
  const backend={
    authenticate:async()=>owner,
    assertEligible:async id=>{await sql('select billing_assert_eligible($1)',[id]);},
    history:async(id,cursor)=>(await sql('select billing_purchase_history($1,$2) as value',[id,cursor]))[0].value,
    deliver:async(id,r,box)=>(await sql('select billing_deliver_test($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as value',
      [id,r.tokenHash,r.accountId,r.productId,r.packId,r.state,r.purchasedAt,r.orderId,r.consumed,box]))[0].value,
    claim:async id=>sql('select * from billing_claim_consumption($1)',[id]),
    finish:async(id,cancelled)=>sql('select billing_finish_consumption($1,$2)',[id,cancelled]),
  };
  let consumed=false, attempts=0, storeState='PENDING';
  const read=async value=>{
    assert.equal(value,token);
    return {testPurchaseContext:{fopType:'TEST'},regionCode:'KR',obfuscatedExternalAccountId:account,
      purchaseStateContext:{purchaseState:storeState},...(storeState==='PURCHASED'?{purchaseCompletionTime:'2026-11-28T12:00:00Z'}:{}),
      productLineItem:[{productId:product,productOfferDetails:{quantity:1,refundableQuantity:1,
        consumptionState:consumed?'CONSUMPTION_STATE_CONSUMED':'CONSUMPTION_STATE_YET_TO_BE_CONSUMED'}}]};
  };
  const consume=publisherConsumer(async()=>'fake-publisher',async(url,options)=>{
    assert.ok(url.endsWith('/'+product+'/tokens/'+token+':consume'));assert.equal(options.method,'POST');
    assert.equal(options.body,undefined);attempts++;consumed=true;
    throw new Error('simulated response loss after Google commit');
  });
  const delivery=createDelivery(backend,randomBytes(32).toString('base64'),read,consume);
  const handler=createBillingHandler({mode:'checkout-test-only',readGoogle:read,deliver:delivery.deliver,backend,
    products:[{productId:product,packId:'basic'}],testOwners:[owner],accountKey});
  const call=async body=>{
    const response=await handler(new Request('https://local.invalid/billing',{method:'POST',
      headers:{'content-type':'application/json',authorization:'Bearer test'},body:JSON.stringify(body)}));
    assert.equal(response.status,200);return response.json();
  };
  const verify=()=>call({action:'verify',purchaseToken:token});
  assert.equal((await call({action:'context'})).checkoutEnabled,true);
  assert.equal((await verify()).deliveryState,'not_granted');
  storeState='PURCHASED';
  await verify(); // The device loses this response.
  const queued=(await sql('select consume_box from billing_purchase_receipts',[]))[0];
  assert.ok(queued.consume_box && !queued.consume_box.includes(token));
  assert.equal(attempts,1);
  await db.exec("update billing_purchase_receipts set consume_after=now()");
  assert.deepEqual(await delivery.retry(null),{processed:1,deferred:0,cancelled:[]});
  assert.equal(attempts,1);
  assert.equal((await sql('select consume_box from billing_purchase_receipts',[]))[0].consume_box,null);
  const retry=parsePurchaseReceipt(await verify());
  const history=parsePurchaseHistory(await call({action:'history'}));
  assert.deepEqual(history.purchases,[retry]);
  assert.deepEqual(retry.grant,{priceKrw:1900,generation:10,save:20,remainingGeneration:10,remainingSave:20});
  assert.ok(!JSON.stringify(history).includes(token));
});
