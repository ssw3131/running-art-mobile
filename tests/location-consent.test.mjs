import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStorageClient} from '../src/modules/storage/client.ts';
import {openSqlite} from './helpers/sqlite.mjs';
import {createLocationConsentController} from '../src/modules/location-consent/controller.ts';
import {createLocationErasureHandler} from '../supabase/functions/location-erasure/handler.ts';
const owner='11111111-1111-4111-8111-111111111111';
const policy={id:'location-v1',body:'Synthetic policy'};
function fixture(){let account=owner;const database=openSqlite();const get=createStorageClient(async()=>database,()=>account);let state={owner,policy,scopes:[]};let fail=false,eraseFail=false,answer=true,stopFail=false,prompted=0,changes=0,stopped=0;
 const remote={async status(){if(fail)throw Error('offline');return structuredClone(state);},async change(scope,action,policyId,id,revision){if(fail)throw Error('offline');let s=state.scopes.find(s=>s.scope===scope);if(!s){s={scope,policy_id:null,state:'revoked',revision:0,erase_before:0,erasing:false};state.scopes.push(s);}assert.equal(s.revision,revision);changes++;s.revision++;s.policy_id=policyId;s.state=action==='pause'?'paused':action==='revoke'?'revoked':'active';if(action==='revoke'&&scope==='running'){s.erase_before=Date.now()+1;s.erasing=true;}return structuredClone(state);},async erase(){if(eraseFail)throw Error('file removal failed');state.scopes.find(s=>s.scope==='running').erasing=false;return structuredClone(state);}};
 const controller=createLocationConsentController({owner:()=>account,remote:async()=>remote,repository:async()=>(await get()).locationConsent,uuid:randomUUID,stop:async()=>{stopped++;if(stopFail)throw Error('stop failed');},prompt:async()=>{prompted++;return answer;}});
 return {get,database,controller,remote,stats:()=>({prompted,changes,stopped}),answer:v=>answer=v,stopFail:v=>stopFail=v,offline:v=>fail=v,eraseFail:v=>eraseFail=v,account:v=>account=v};
}
test('first explicit consent saved, existing valid scope skips prompt, running/current separated',async()=>{const f=fixture();try{
 assert.equal(await f.controller.request('current'),true);assert.equal(await f.controller.request('current'),true);assert.equal(f.stats().prompted,1);assert.equal(f.stats().changes,1);
 await f.controller.request('running');assert.equal(f.stats().prompted,2);
 await f.controller.change('current','pause');assert.equal((await f.get()).locationConsent.allowed instanceof Function,true);
 assert.equal(await (await f.get()).locationConsent.allowed(owner,'current'),false);
 assert.equal(await (await f.get()).locationConsent.allowed(owner,'running'),true);
 }finally{await f.database.closeAsync();}});
test('offline withdrawal persists local block, restart retries and file failure never marks complete',async()=>{const f=fixture();try{
 await f.controller.request('running');f.offline(true);await assert.rejects(()=>f.controller.change('running','revoke'));
 const repo=(await f.get()).locationConsent;assert.equal(await repo.allowed(owner,'running'),false);assert.equal((await repo.pending(owner)).action,'revoke');
 f.offline(false);f.eraseFail(true);await assert.rejects(()=>f.controller.refresh());assert.equal(f.controller.snapshot().scopes.find(s=>s.scope==='running').erasing,true); // Erasure remains visible and retryable after Storage failure
 f.eraseFail(false);await f.controller.refresh();assert.equal(f.controller.snapshot().scopes.find(s=>s.scope==='running').erasing,false);assert.equal(await repo.pending(owner),null);
 assert.equal(await repo.allowed(owner,'running'),false);
 }finally{await f.database.closeAsync();}});
test('revoked cutoff deletes only target account runs and rejects stale restore',async()=>{const f=fixture();try{
 const store=await f.get(),id='a'.repeat(32),other='22222222-2222-4222-8222-222222222222';
 // Seed minimal rows; actual foreign-key point/history cascades are exercised.
 const insert=`INSERT INTO running_sessions(id,status,started_at,checkpoint_at,resumed_at,owner_id) VALUES(?,'completed',1,1,1,?)`;
 await f.database.runAsync(insert,id,owner);await f.database.runAsync(insert,'b'.repeat(32),other);
 await f.database.runAsync('INSERT INTO running_points(run_id,sequence,segment,timestamp,latitude,longitude,accuracy) VALUES(?,1,0,1,0,0,1)',id);
 await store.locationConsent.apply({owner,policy,scopes:[{scope:'running',state:'revoked',policy_id:policy.id,revision:2,erase_before:100,erasing:true}]});
 assert.equal(await f.database.getFirstAsync('SELECT id FROM running_sessions WHERE id=?',id),null);assert.equal(await f.database.getFirstAsync('SELECT run_id FROM running_points WHERE run_id=?',id),null);
 assert.ok(await f.database.getFirstAsync('SELECT id FROM running_sessions WHERE id=?','b'.repeat(32)));
 await assert.rejects(()=>f.database.runAsync(insert,id,owner));
 await store.locationConsent.apply({owner,policy,scopes:[{scope:'running',state:'active',policy_id:policy.id,revision:3,erase_before:100,erasing:false}]});
 await assert.rejects(()=>f.database.runAsync(insert,id,owner),'regrant cannot restore erased epoch');
 }finally{await f.database.closeAsync();}});
test('privileged file removal authenticates and restricts to own run prefix; failures stay pending',async()=>{
 let removed=[];const path=`${owner}/run/${'a'.repeat(32)}/${'b'.repeat(64)}.json`;let pages=[[path],[]];
 const backend={owner:async()=>owner,status:async()=>({owner,scopes:[{scope:'running',erasing:true}]}),files:async()=>pages.shift(),remove:async p=>{removed.push(...p);},finish:async()=>({owner,done:true})};
 const call=()=>createLocationErasureHandler(backend)(new Request('https://example.invalid',{method:'POST',headers:{Authorization:'Bearer test'}}));
 assert.equal((await call()).status,200);assert.deepEqual(removed,[path]);
 pages=[[path.replace(owner,'22222222-2222-4222-8222-222222222222')]];assert.equal((await call()).status,503);assert.equal(removed.length,1);
 pages=[[path]];backend.remove=async()=>{throw Error('Storage unavailable');};assert.equal((await call()).status,503);
 assert.equal((await createLocationErasureHandler(backend)(new Request('https://example.invalid',{method:'POST'}))).status,401);
});

test('declining or failing server confirmation never fabricates a consent receipt',async()=>{const f=fixture();try{
 f.answer(false);assert.equal(await f.controller.request('current'),false);assert.equal(f.stats().changes,0);
 f.offline(true);await assert.rejects(()=>f.controller.request('running'));assert.equal(f.stats().changes,0);
}finally{await f.database.closeAsync();}});
test('native stop failure keeps a durable block and retryable withdrawal',async()=>{const f=fixture();try{
 await f.controller.request('running');f.stopFail(true);await assert.rejects(()=>f.controller.change('running','revoke'));
 const repo=(await f.get()).locationConsent;assert.equal(await repo.allowed(owner,'running'),false);assert.equal((await repo.pending(owner)).action,'revoke');
 f.stopFail(false);await f.controller.refresh();assert.equal(await repo.pending(owner),null);assert.equal(f.controller.snapshot().scopes.find(s=>s.scope==='running').state,'revoked');
}finally{await f.database.closeAsync();}});

test('a paused scope can finish its interrupted run and reconciliation keeps later ordinary deletion jobs',async()=>{const f=fixture();try{
 const store=await f.get(),id='e'.repeat(32),at=Date.now();await f.controller.request('running');
 await f.database.runAsync("INSERT INTO running_sessions(id,status,started_at,checkpoint_at,resumed_at,owner_id) VALUES(?,'running',?,?,?,?)",id,at,at,at,owner);
 await f.controller.change('running','pause');assert.equal((await store.runs.get(id)).status,'interrupted');
 await assert.rejects(()=>f.database.runAsync('INSERT INTO running_points(run_id,sequence,segment,timestamp,latitude,longitude,accuracy) VALUES(?,1,0,?,0,0,1)',id,at+1));
 await store.runs.transition(id,'completed');assert.equal((await store.runs.get(id)).status,'completed');
 const status={owner,policy,scopes:[{scope:'running',state:'active',policy_id:policy.id,revision:9,erase_before:100,erasing:false}]};
 await store.locationConsent.apply(status);
 await f.database.runAsync("INSERT INTO sync_deletions(owner_id,kind,id,remote_version) VALUES(?,'run',?,1)",owner,'f'.repeat(32));
 await store.locationConsent.apply(status);assert.ok(await f.database.getFirstAsync('SELECT id FROM sync_deletions WHERE id=?','f'.repeat(32)));
}finally{await f.database.closeAsync();}});

test('location evidence uses no GPS values, deduplicates, and expires at six calendar months',async()=>{
 const f=fixture();try{
  await f.controller.request('current');
  await f.controller.request('running');
  const {locationConsent:repo,runs}=await f.get(), lookup='1'.repeat(32), preparation='2'.repeat(32);
  const at=Date.UTC(2026,7,31,12);
  await repo.record(owner,lookup,'lookup',at);
  await repo.record(owner,lookup,'lookup',at);
  await repo.record(owner,preparation,'preparation',Date.now());
  const run=await runs.start();
  const fix={timestamp:Date.now(),latitude:37,longitude:127,accuracy:4};
  await runs.append([fix]);
  await runs.append([fix]);
  const rows=await repo.evidence(owner,at);
  assert.deepEqual(rows.map(x=>x.purpose).sort(),['lookup','preparation','tracking']);
  assert.deepEqual(Object.keys(rows[0]).sort(),['event_id','occurred_at','purpose','revision','scope']);
  await repo.markEvidence(owner,lookup,true);
  assert.ok(!(await repo.evidence(owner,at)).some(x=>x.event_id===lookup));
  const cutoff=Date.UTC(2027,1,28,12);
  await repo.purgeEvidence(cutoff-1);
  assert.ok(await f.database.getFirstAsync('SELECT event_id FROM location_use_evidence WHERE event_id=?',lookup));
  await repo.purgeEvidence(cutoff);
  assert.equal(await f.database.getFirstAsync('SELECT event_id FROM location_use_evidence WHERE event_id=?',lookup),null);
 }finally{await f.database.closeAsync();}
});

test('location withdrawal deletes only the matching scope and never restores a revoked queued event',async()=>{
 const f=fixture();try{
  await f.controller.request('current');await f.controller.request('running');
  const repo=(await f.get()).locationConsent,at=Date.now();
  await repo.record(owner,'3'.repeat(32),'lookup',at);
  await repo.record(owner,'4'.repeat(32),'preparation',at);
  await repo.apply({owner,policy,scopes:[{scope:'current',state:'active',policy_id:policy.id,revision:3,
   erasing:false,erase_before:0,audit_revoked_revision:2}]});
  assert.deepEqual((await repo.evidence(owner,at)).map(x=>x.scope),['running']);
  await repo.record(owner,'5'.repeat(32),'lookup',at);
  await f.controller.change('running','revoke');
  assert.deepEqual((await repo.evidence(owner,at)).map(x=>x.scope),['current']);
  f.account('22222222-2222-4222-8222-222222222222');
  await assert.rejects(repo.evidence(owner,at));
 }finally{await f.database.closeAsync();}
});
