import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { isolatedSupabase } from '../../scripts/qa/isolated-supabase.mjs';
import { webWithdrawalHandler } from '../../supabase/functions/web-withdrawal/handler.ts';
import { createDeletionBackend } from '../../supabase/functions/delete-account/backend.ts';
import { processRequest, quoteForOrders } from '../../scripts/support/web-withdrawal.mjs';

test('web withdrawal deletes the verified email-less member and owned Storage on the isolated Supabase stack', async t => {
  const {admin,client,env} = isolatedSupabase();
  const db = new URL(env.DB_URL);
  assert.ok(['127.0.0.1','localhost'].includes(db.hostname) && db.port === '54322');
  const sql = input => execFileSync('psql',['-X','-v','ON_ERROR_STOP=1'],{input,stdio:['pipe','pipe','pipe'],
    env:{...process.env,PGHOST:db.hostname,PGPORT:db.port,PGUSER:db.username,PGPASSWORD:decodeURIComponent(db.password),PGDATABASE:db.pathname.slice(1)}});
  const policy = 'web-withdraw-'+randomUUID();
  const checked = ({data,error}) => { assert.equal(error,null); return data; };
  checked(await admin.from('membership_policies').insert({id:policy,terms_body:'isolated withdrawal',privacy_body:'isolated synthetic account',active:false}));
  t.after(async () => checked(await admin.from('membership_policies').delete().eq('id',policy)));
  const sub = randomUUID();
  const owner = checked(await admin.auth.admin.createUser({email:sub+'@example.invalid',email_confirm:true})).user.id;
  assert.match(owner,/^[0-9a-f-]{36}$/);
  t.after(async () => { const {error} = await admin.auth.admin.deleteUser(owner); assert.ok(!error || error.code==='user_not_found'); });
  // Model an email-less provider without contacting an external OAuth provider.
  sql(`begin; insert into auth.identities(id,user_id,provider_id,provider,identity_data,created_at,updated_at,last_sign_in_at)
    values(gen_random_uuid(),'${owner}','${sub}','google',jsonb_build_object('sub','${sub}'),now(),now(),now());
    delete from auth.identities where user_id='${owner}' and provider='email';
    update auth.users set email=null,raw_app_meta_data=jsonb_build_object('provider','google','providers',jsonb_build_array('google')) where id='${owner}';
    insert into public.memberships(owner_id,policy_id,consented_at,completed_at) values ('${owner}','${policy}',now(),now())
    on conflict(owner_id) do update set policy_id=excluded.policy_id,consented_at=excluded.consented_at,completed_at=excluded.completed_at; commit;`);
  const member = checked(await admin.auth.admin.getUserById(owner)).user;
  assert.ok(!member.email && member.identities.some(i=>i.provider==='google'));
  const path = owner+'/run/'+sub.replaceAll('-','')+'/'+'b'.repeat(64)+'.json';
  checked(await admin.storage.from('personal-records').upload(path,'{}',{contentType:'application/json'}));
  t.after(async () => checked(await admin.storage.from('personal-records').remove([path])));
  const rpc = async (name,args) => checked(await admin.rpc(name,args));
  const operate = (ticket,action,args) => rpc('web_withdraw_operator',{p_ticket:ticket,p_action:action,p_args:args});
  const fixtureProof = randomUUID();
  const handler = webWithdrawalHandler({rpc,rateBucket:async () => sub,
    socialOwner:async (bearer,provider) => bearer===fixtureProof && provider==='google' ? member.id : null},'http://localhost');
  const post = async (form,bearer) => {
    const response = await handler(new Request('http://localhost',{method:'POST',headers:{'content-type':'application/json',
      ...(bearer?{authorization:'Bearer '+bearer}:{})},body:JSON.stringify(form)}));
    assert.equal(response.status,200); return response.json();
  };
  const lookup = randomBytes(32).toString('hex'), proof = randomBytes(32).toString('hex');
  const {ticket} = await post({action:'submit',lookup,proof,confirm:true,provider:'google',reason:'',email:''});
  const status = () => post({action:'status',lookup});
  assert.equal((await status()).state,'received');
  assert.ok((await client().rpc('web_withdraw_operator',{p_ticket:ticket,p_action:'start',p_args:{}})).error);
  await post({action:'verify',ticket,proof,provider:'google'},fixtureProof);
  await operate(ticket,'review',{quote:quoteForOrders([])});
  assert.equal((await status()).state,'verified');
  const backend = createDeletionBackend(admin,'web-withdrawal-isolated-identity-key-for-CI');
  let stop = true;
  const interrupted = {...backend,remove:async paths => {
    if (stop) { stop=false; throw Error('fixture pause'); }
    return backend.remove(paths);
  }};
  await assert.rejects(processRequest(ticket,null,operate,interrupted),/fixture pause/);
  assert.equal((await status()).state,'processing');
  assert.equal(await backend.accountExists(owner),true);
  assert.equal(await processRequest(ticket,null,operate,interrupted),'completed');
  assert.equal((await status()).state,'completed');
  assert.equal(await backend.accountExists(owner),false);
  assert.equal(checked(await admin.storage.from('personal-records').list(path.substring(0,path.lastIndexOf('/')))).length,0);
});
