import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { createAdminServer, validateConfig } from '../web/test-admin/server.mjs';

test('closed-test admin DB: AAL2 + live allowlist, masked data, bonus grants, retry, deletion, expiry', {timeout:60000}, async t=>{
  const db=new PGlite();t.after(()=>db.close());
  const q=async(sql,args=[]) => (await db.query(sql,args)).rows;
  const value=async(sql,args=[]) => (await q(sql,args))[0].value;
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key,email text,last_sign_in_at timestamptz,banned_until timestamptz);
    create table auth.sessions(id uuid primary key,user_id uuid references auth.users on delete cascade,not_after timestamptz);
    create function auth.jwt() returns jsonb language sql as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
    create function auth.uid() returns uuid language sql as $$select (auth.jwt()->>'sub')::uuid$$;
    create table account_deletions(owner_id uuid primary key references auth.users on delete cascade);
    create table membership_policies(id text primary key,active boolean,published_at timestamptz);
    create table memberships(owner_id uuid primary key references auth.users on delete cascade,policy_id text,completed_at timestamptz);
    create table service_inquiries(owner_id uuid references auth.users on delete cascade,request_id uuid,category text,title text,body text,received_at timestamptz,primary key(owner_id,request_id));
    grant select on account_deletions,memberships,membership_policies to service_role;
    insert into membership_policies values('qa',true,now());
    create schema withdrawal_private; create table withdrawal_private.requests(ticket uuid,owner_id uuid,state text);`);
  for(const name of ['20261024120000_usage_allowances','20261107020000_account_generation_credits',
    '20261121075848_save_limit_ten','20261122070123_billing_receipt_foundation','20261128151549_play_test_grants',
    '20261202113300_generation_result_expiry','20261212132500_play_production','20261219140000_closed_test_admin']){
    await db.exec(readFileSync(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8'));
  }
  const admin=randomUUID(),member=randomUUID(),other=randomUUID(),provisional=randomUUID(),session=randomUUID(),otherSession=randomUUID(),inquiry=randomUUID();
  const hash=s=>createHash('sha256').update(s).digest('hex');
  for(const [id,email] of [[admin,'admin@example.invalid'],[member,'runner@example.invalid'],[other,'x@example.invalid'],[provisional,'hidden@example.invalid']]){
    await q('insert into auth.users values($1,$2,now(),null)',[id,email]);
  }
  for(const id of [member,other]){
    await q("insert into memberships values($1,'qa',now())",[id]);
    await q('select bind_usage_subject($1,$2)',[id,[hash(id)]]);
  }
  await q('insert into auth.sessions values($1,$2,null),($3,$4,null)',[session,admin,otherSession,other]);
  await q("insert into service_inquiries values($1,$2,'오류 신고','테스트 제목','<script>body</script>',now())",[member,inquiry]);
  await q("update usage_subjects set generation_used=3,save_used=12 where id=(select subject_id from usage_owners where owner_id=$1)",[member]);
  await q("insert into usage_generation_credits(owner_id,extra_generations,extra_saves,reason) values($1,1,0,'prior')",[member]);
  const receipt=await value("select billing_deliver_test($1,$2,$3,'app_basic','basic','verified','2026-12-01','order',false,repeat('a',48)) value",[member,hash('token'),hash(member)]);
  await q('update billing_purchase_receipts set generation_spent=2,save_spent=3 where id=$1',[receipt.purchaseId]);
  const jwt=async(id, sid, aal)=>{await db.exec('reset role');await q("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:id,session_id:sid,aal})]);await db.exec('set role authenticated');};
  const users=()=> value('select closed_test_admin_users() value');
  const request=randomUUID(),grant=(id=request,g=2,s=4,owner=member)=>value('select closed_test_admin_grant($1,$2,$3,$4,$5) value',[id,owner,g,s,'test support']);
  await db.exec('set role anon');await assert.rejects(users(),/permission denied/);await db.exec('reset role');
  await jwt(admin,session,'aal2');assert.equal(await value('select closed_test_admin_allowed() value'),false);await assert.rejects(users(),/admin_access_denied/);
  await db.exec('reset role');
  await q("insert into test_admin_private.operator(owner_id,expires_at) values($1,now()+interval '1 day')",[admin]);
  await jwt(admin,session,'aal1');assert.equal(await value('select closed_test_admin_allowed() value'),true);
  await assert.rejects(users(),/admin_access_denied/);await assert.rejects(grant(),/admin_access_denied/);
  await jwt(other,otherSession,'aal2');await assert.rejects(users(),/admin_access_denied/);
  await assert.rejects(value('select closed_test_admin_inquiries() value'),/admin_access_denied/);
  await jwt(admin,session,'aal2');
  await assert.rejects(q('select * from test_admin_private.grants'),/permission denied/);
  const initial=await users(), row=initial.users.find(u=>u.owner_id===member);
  assert.equal(initial.summary.users,2);assert.deepEqual(initial.summary,{users:2,generation:5,saves:15,inquiries:1});
  assert.equal(row.email,'ru******');assert.equal(initial.users.find(u=>u.owner_id===other).email,'x******');
  assert.ok(!JSON.stringify(initial).includes('@example.invalid'));assert.equal(row.generation_left,11);assert.equal(row.save_left,17);
  const list=await value('select closed_test_admin_inquiries() value');assert.equal(list.length,1);assert.ok(!('body' in list[0]));
  const detail=await value('select closed_test_admin_inquiry($1,$2) value',[member,inquiry]);assert.equal(detail.body,'<script>body</script>');
  await assert.rejects(value('select closed_test_admin_inquiry($1,$2) value',[other,inquiry]),/inquiry_not_found/);
  assert.deepEqual(await grant(),{granted:true,duplicate:false});
  assert.deepEqual(await grant(),{granted:true,duplicate:true});
  await assert.rejects(grant(request,3,4),/request_mismatch/);
  await assert.rejects(grant(randomUUID(),0,0),/invalid_grant/);
  await assert.rejects(grant(randomUUID(),-1,2),/invalid_grant/);
  await assert.rejects(grant(randomUUID(),1,2,provisional),/account_unavailable/);
  const updated=(await users()).users.find(u=>u.owner_id===member);
  assert.equal(updated.generation_left,row.generation_left+2);assert.equal(updated.save_left,row.save_left+4);
  assert.equal(updated.generation_used,row.generation_used);assert.equal(updated.save_used,row.save_used);
  await db.exec('reset role');
  const status=await value("select usage_command($1,'status') value",[member]);
  assert.equal(status.generation.total-status.generation.used,updated.generation_left);
  assert.equal(status.save.total-status.save.used,updated.save_left);
  assert.equal((await q('select count(*)::int count from test_admin_private.grants'))[0].count,1);
  assert.equal((await q('select reason from usage_generation_credits where owner_id=$1',[member]))[0].reason,'prior');
  assert.equal((await q('select generation_granted,save_granted,generation_spent,save_spent from billing_purchase_receipts'))[0].generation_spent,2);
  await q('insert into account_deletions(owner_id) values($1)',[member]);
  await jwt(admin,session,'aal2');assert.equal((await users()).summary.users,1);
  assert.equal((await value('select closed_test_admin_inquiries() value')).length,0);
  await assert.rejects(grant(randomUUID()),/account_unavailable/);
  await db.exec('reset role');await q("update test_admin_private.operator set expires_at=now()-interval '1 second'");
  await jwt(admin,session,'aal2');await assert.rejects(users(),/admin_access_denied/);
  await db.exec('reset role');await q("update test_admin_private.operator set expires_at=now()+interval '1 day'");await q('delete from auth.sessions where id=$1',[session]);
  await jwt(admin,session,'aal2');await assert.rejects(users(),/admin_access_denied/);
  await db.exec('reset role');await q('delete from auth.users where id=$1',[member]);assert.equal((await q('select count(*)::int count from test_admin_private.grants'))[0].count,0);
});

test('loopback admin: no data without MFA, no cross-origin requests, no privileged keys, logout', async t=>{
  assert.throws(()=>validateConfig('https://example.invalid','sb_secret_never'));
  assert.throws(()=>validateConfig('http://example.invalid','sb_publishable_qa'));
  const calls=[];
  const sdk=()=>{
    let allowed=false,verified=false;
    return {
      auth:{
        signInWithPassword:async({email})=>{allowed=email==='operator@example.invalid';return {data:{},error:null};},
        signOut:async()=>({data:{},error:null}),
        mfa:{
          listFactors:async()=>({data:{totp:[{id:'verified-factor',status:'verified'}]},error:null}),
          challengeAndVerify:async({code})=>{verified=code==='123456';return {data:{},error:verified?null:{message:'invalid'}};},
          getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:verified?'aal2':'aal1'},error:null}),
        }
      },
      rpc:async(name,args)=>{calls.push({name,args});return {data:name==='closed_test_admin_allowed'?allowed:{users:[],summary:{}},error:null};},
    };
  };
  const server=createAdminServer({createClient:sdk,url:'https://example.invalid',key:'sb_publishable_qa'});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url='http://127.0.0.1:'+server.address().port;
  let session='';
  async function api(path,data={},origin=url){
    const r=await fetch(url+'/api/'+path,{method:'POST',headers:{origin,'content-type':'application/json',cookie:session},body:JSON.stringify(data)});
    if(r.headers.has('set-cookie'))session=r.headers.get('set-cookie').split(';')[0];
    return r;
  }
  const page=await fetch(url);assert.equal(page.status,200);assert.equal(page.headers.get('cache-control'),'no-store');
  assert.match(await page.text(),/비공개 테스트/);
  assert.equal((await api('users')).status,401);
  assert.equal((await api('login',{email:'other@example.invalid',password:'example'})).status,403);
  const login=await api('login',{email:'operator@example.invalid',password:'example'});
  assert.equal(login.status,200);assert.match(login.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);
  assert.equal((await api('users')).status,401);
  assert.equal((await api('verify',{code:'000000'})).status,403);
  assert.equal((await api('verify',{code:'123456'})).status,200);
  assert.equal((await api('users',{},'https://foreign.invalid')).status,403);
  const browserPost=async(site,referer)=>fetch(url+'/api/users',{method:'POST',headers:{'sec-fetch-site':site,referer,'content-type':'application/json',cookie:session},body:'{}'});
  assert.equal((await browserPost('cross-site','https://foreign.invalid/')).status,403);
  assert.equal((await browserPost('same-origin',url+'/')).status,200);
  assert.equal((await api('users')).status,200);
  assert.equal((await api('grant',{generation:-1})).status,400);
  assert.ok(!calls.some(c=>c.name==='closed_test_admin_grant'));
  assert.equal((await api('logout')).status,200);
  assert.equal((await api('users')).status,401);
});
