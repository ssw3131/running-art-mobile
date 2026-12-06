import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { digest, recentSocialOwner, webWithdrawalHandler } from '../supabase/functions/web-withdrawal/handler.ts';
import { processRequest, quoteForOrders } from '../scripts/support/web-withdrawal.mjs';

const token = () => randomBytes(32).toString('hex');
const origin = 'https://policy.example.invalid';
test('use only the Auth-validated subject and fresh, matching social login', async () => {
  const id = randomUUID(), now = Math.floor(Date.now()/1000);
  const google = {provider:'google',last_sign_in_at:new Date(now*1000).toISOString()};
  const kakao = {provider:'kakao',last_sign_in_at:new Date((now-90)*1000).toISOString()};
  let member = {id,identities:[google,kakao]};
  let accepted = true;
  async function check(sub,method,timestamp,provider='google') {
    const bearer = 'fixture.'+Buffer.from(JSON.stringify({sub,amr:[{method,timestamp}]})).toString('base64url')+'.fixture';
    const auth = {getUser:async token => {
      assert.equal(token,bearer);
      return accepted ? {data:{user:member},error:null} : {data:{user:null},error:{status:401}};
    }};
    return recentSocialOwner(auth,bearer,provider);
  }
  assert.equal(await check(id,'oauth',now),id);
  assert.equal(await check(id,'oauth',now,'kakao'),null);
  assert.equal(await check(randomUUID(),'oauth',now),null);
  assert.equal(await check(id,'password',now),null);
  assert.equal(await check(id,'oauth',now-901),null);
  member = {id,identities:[google,{...kakao,last_sign_in_at:google.last_sign_in_at}]};
  assert.equal(await check(id,'oauth',now),null);
  member = {id,identities:[{provider:'custom:naver'}]};
  assert.equal(await check(id,'oauth',now,'custom:naver'),id);
  accepted=false;assert.equal(await check(id,'oauth',now,'custom:naver'),null);
});

test('email-free receipt, social ownership, operator settlement, interruption and 30-day expiry', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role; create schema auth; create schema cron;
    create schema storage; create table storage.objects(bucket_id text,name text);
    create table auth.users(id uuid primary key);
    create table auth.identities(user_id uuid,provider text);
    create table public.memberships(owner_id uuid, completed_at timestamptz);
    create table public.deletion_barrier(owner_id uuid primary key);
    create function public.begin_account_deletion(uuid) returns void language sql as
      'insert into public.deletion_barrier values ($1) on conflict do nothing';
    create table cron.jobs(name text, spec text, command text);
    create function cron.schedule(text,text,text) returns void language sql as 'insert into cron.jobs values ($1,$2,$3)';
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/20261206041000_web_withdrawal_requests.sql',import.meta.url),'utf8'));
  const one = async (sql,values = []) => Object.values((await db.query(sql,values)).rows[0])[0];
  const rpc = (name,args) => one('select public.' + name + '(' + Object.keys(args).map((_,i) => '$'+(i+1)).join(',') + ')',Object.values(args));
  const operate = (ticket,action,details) => rpc('web_withdraw_operator',{ticket,action,details});
  const owner = randomUUID(), other = randomUUID(), nonmember = randomUUID();
  for (const id of [owner,other,nonmember]) {
    await db.query('insert into auth.users values($1)',[id]);
    await db.query("insert into auth.identities values($1,'google')",[id]);
    if (id !== nonmember) await db.query('insert into public.memberships values($1,now())',[id]);
  }
  const handler = webWithdrawalHandler({rpc,rateBucket:async () => 'local',
    socialOwner:async (bearer,provider) => provider === 'google' && [owner,other,nonmember].includes(bearer) ? bearer : null},origin);
  const post = async (body,bearer,expected=200) => {
    const result = await handler(new Request(origin,{method:'POST',headers:{'content-type':'application/json',origin,
      ...(bearer ? {authorization:'Bearer '+bearer} : {})},body:JSON.stringify(body)}));
    const json = await result.json();
    assert.equal(result.status,expected,JSON.stringify(json));
    return json;
  };
  const lookup = token(), proof = token();
  const form = {action:'submit',provider:'google',confirm:true,email:'',reason:'비공개 메모',lookup,proof};
  const {ticket} = await post(form);
  assert.equal((await post(form)).ticket,ticket);
  assert.equal(await one('select count(*)::int from withdrawal_private.requests'),1);
  const status = () => post({action:'status',lookup});
  const verify = {action:'verify',provider:'google',ticket,proof};
  assert.deepEqual(await status(),{state:'received',provider:'google',ticket,acknowledged:false,awaitingChoice:false});
  await operate(ticket,'acknowledge',{});
  assert.equal((await status()).acknowledged,true);
  await post({action:'status',lookup:ticket},null,400);
  await post({action:'status',lookup:token()},null,404);
  await post({action:'process',lookup},null,400);
  await post({...verify,proof:lookup},owner,403);
  await post(verify,undefined,401);
  await post({...verify,provider:'kakao'},owner,401);
  await post(verify,nonmember,403);
  await assert.rejects(operate(ticket,'start',{}),/verification_required/);
  await post(verify,owner);
  await post(verify,other,403);
  await assert.rejects(operate(ticket,'recover',{owner:other,reference:'case'}),/identity_mismatch/);
  assert.equal((await status()).state,'verified');
  assert.equal(await one('select count(*)::int from public.deletion_barrier'),0);
  assert.equal(await one('select owner_id from withdrawal_private.requests'),owner);
  const order = {id:'order-1',paidKrw:1900,refundedKrw:0,granted:{generation:10,save:20},remaining:{generation:1,save:1}};
  const quote = quoteForOrders([order]);
  assert.deepEqual(quote,{generation:1,save:1,refundKrw:143,items:[{generation:1,save:1,refundKrw:143}]});
  assert.throws(() => quoteForOrders([order,order]));
  await operate(ticket,'review',{quote});
  const initial = await post(verify,owner);
  await assert.rejects(operate(ticket,'start',{}),/applicant_choice_required/);
  await operate(ticket,'review',{quote:quoteForOrders([{...order,remaining:{generation:1,save:2}}])});
  await post({...verify,action:'choose',quoteId:initial.quoteId,choice:'refund'},owner,409);
  const current = await post(verify,owner);
  await post({...verify,action:'choose',quoteId:current.quoteId,choice:'refund'},owner);
  await assert.rejects(operate(ticket,'start',{}),/refund_handoff_required/);
  let files = [owner+'/run/'+'a'.repeat(32)+'/'+'b'.repeat(64)+'.json'];
  let interrupt = true, lostResponse = true;
  const backend = {
    accountExists:id => one('select exists(select 1 from auth.users where id=$1)',[id]),
    begin:async id => assert.equal(id,owner),files:async () => files,
    remove:async () => { if (interrupt) { interrupt=false; throw Error('interrupted'); } files=[]; },
    deleteUser:async id => { await db.query('delete from auth.users where id=$1',[id]); if (lostResponse) { lostResponse=false; throw Error('response lost'); } },
  };
  await assert.rejects(processRequest(ticket,'refund-test-case',operate,backend),/interrupted/);
  assert.equal((await status()).state,'processing');
  await assert.rejects(operate(ticket,'finish',{}),/invalid_transition/);
  await assert.rejects(processRequest(ticket,null,operate,backend),/response lost/);
  assert.equal((await status()).state,'processing');
  await db.query("insert into storage.objects values('profile-photos',$1)",[owner+'/orphan.jpg']);
  await assert.rejects(processRequest(ticket,null,operate,backend),/invalid_transition/);
  await db.exec('delete from storage.objects');
  assert.equal(await processRequest(ticket,null,operate,backend),'completed');
  assert.equal(await processRequest(ticket,null,operate,backend),'completed');
  assert.equal((await status()).state,'completed');
  assert.equal(await backend.accountExists(other),true);
  await db.exec("update withdrawal_private.requests set created_at=now()-interval '90 days', completed_at=now()-interval '29 days 23 hours'");
  assert.equal((await status()).state,'completed');
  await db.exec("update withdrawal_private.requests set completed_at=now()-interval '30 days'");
  await post({action:'status',lookup},null,404);
  await db.exec(await one('select command from cron.jobs'));
  assert.equal(await one('select count(*)::int from withdrawal_private.requests'),0);
  for (const role of ['anon','authenticated']) {
    assert.equal(await one("select has_function_privilege($1,'public.web_withdraw_operator(uuid,text,jsonb)','execute')",[role]),false);
    assert.equal(await one("select has_table_privilege($1,'withdrawal_private.operator_queue','select')",[role]),false);
  }
  const retry = await post({...form,proof:token(),lookup:token(),email:'reply@example.invalid'});
  await operate(retry.ticket,'recover',{owner:other,reference:'independent-proof'});
  await operate(retry.ticket,'review',{quote:quoteForOrders([])});
  assert.equal(await operate(retry.ticket,'start',{}),other);
  assert.notEqual(await digest(lookup),lookup);
});
