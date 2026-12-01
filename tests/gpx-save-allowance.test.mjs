import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createGpxSaver } from '../src/modules/courses/gpx-save.ts';
import { createStorageClient } from '../src/modules/storage/client.ts';
import { openSqlite } from './helpers/sqlite.mjs';
const snapshot={schemaVersion:1,engineVersion:'0.2',source:'osm',shape:'heart',origin:{lat:37,lng:127},targetKm:3,lengthKm:3,score:80,route:[[127,37],[127,37.001],[127.001,37.001],[127,37]],target:[[127,37],[127,37.001],[127.001,37.001],[127,37]]};
function access(){const ops=new Map(),hashes=new Map();let used=0;return {uuid:randomUUID,get used(){return used;},async command(action,args){let op=ops.get(args.id);if(action==='read')return op??null;if(action==='reserve'){if(hashes.has(args.fingerprint))return {state:'existing',courseId:hashes.get(args.fingerprint)};if(!op){op={state:'reserved',hash:args.fingerprint};ops.set(args.id,op);}}if(action==='commit'&&op.state==='reserved'){used++;op.state='committed';op.courseId=args.courseId;hashes.set(op.hash,args.courseId);}return op;}};}
test('GPX, repeated GPX, and archive save of the same course consume exactly one allowance',async t=>{
 const db=openSqlite(':memory:');t.after(()=>db.closeAsync());const server=access(),store=await createStorageClient(async()=>db,()=> 'owner',server)();let writes=0;
 const save=createGpxSaver(async()=>({async write(_name,xml){assert.match(xml,/<gpx/);writes++;}}));
 const authorize=()=>store.courses.save(snapshot,'하트');
 assert.equal(await save(snapshot,'하트',authorize),'saved');assert.equal(server.used,1);assert.equal(await store.courses.count(),1);
 await save(snapshot,'하트',authorize);await authorize();assert.equal(server.used,1);assert.equal(writes,2);
});
test('folder cancellation, aborted selection and quota rejection cannot create a GPX or charge',async()=>{
 let authorized=0,writes=0;const authorize=async()=>{authorized++;};
 assert.equal(await createGpxSaver(async()=>null)(snapshot,'하트',authorize),'cancelled');assert.equal(authorized,0);
 const controller=new AbortController();const cancelled=createGpxSaver(async()=>{controller.abort();return {async write(){writes++;}};});
 assert.equal(await cancelled(snapshot,'하트',authorize,controller.signal),'cancelled');assert.equal(authorized,0);
 await assert.rejects(createGpxSaver(async()=>({async write(){writes++;}}))(snapshot,'하트',async()=>{throw Error('exhausted');}),/exhausted/);assert.equal(writes,0);
});
test('a file write failure keeps the already saved entitlement and a retry does not charge again',async t=>{
 const db=openSqlite(':memory:');t.after(()=>db.closeAsync());const server=access(),store=await createStorageClient(async()=>db,()=> 'owner',server)();let fail=true;
 const save=createGpxSaver(async()=>({async write(){if(fail)throw Error('disk');}}));const authorize=()=>store.courses.save(snapshot,'하트');
 await assert.rejects(save(snapshot,'하트',authorize),/코스는 보관함에 저장/);assert.equal(server.used,1);assert.equal(await store.courses.count(),1);
 fail=false;await save(snapshot,'하트',authorize);assert.equal(server.used,1);
});
