import test from 'node:test';
import assert from 'node:assert/strict';
import { offset, prepareRoute, turnsFor, positionAt } from '../src/modules/guidance/geometry.ts';
import { straightAnnouncements } from '../src/modules/guidance/straight-announcements.ts';
import { createGuidance } from '../src/modules/guidance/engine.ts';
const origin = [127, 37];
const route = length => prepareRoute([origin, offset(origin, 0, length), offset(origin, 100, length)]);
const read = (r,m,seen,prefix='') => { const cues=straightAnnouncements(r,m,seen,prefix);cues.forEach(c=>seen.add(c.id));return cues.filter(c=>c.text); };
for (const length of [199,200,399,400,550,600]) {
 test(`${length}m entrance uses only the recorded short or 200m sentence`,()=>{
  const r=route(length),seen=new Set(),cue=read(r,0,seen);
  assert.equal(cue.length,1);
  assert.equal(cue[0].text,length<200?'다음 안내까지 직진하세요.':'200미터 직진하세요.');
  assert.deepEqual(read(r,1,seen),[]);
  assert.deepEqual(read(r,turnsFor(r)[0].meters-25,seen),[]);
 });
}
test('550m straight uses 200m, 200m more, short tail without repeated cues',()=>{
 const r=route(550),seen=new Set();
 assert.equal(read(r,0,seen)[0].text,'200미터 직진하세요.');
 assert.equal(read(r,200,seen)[0].text,'200미터 더 직진하세요.');
 assert.deepEqual(read(r,202,seen),[]);
 assert.equal(read(r,400,seen)[0].text,'다음 안내까지 직진하세요.');
 assert.deepEqual(read(r,399,seen),[]); // GPS retreats across boundary.
 assert.deepEqual(read(r,410,seen),[]);
});
test('late fixes skip past blocks and never announce 200m with only 190m remaining',()=>{
 const r=route(600),seen=new Set();read(r,0,seen);
 assert.equal(read(r,410,seen)[0].text,'다음 안내까지 직진하세요.');
 assert.deepEqual(read(r,200,seen),[]);
 assert.deepEqual(read(r,450,seen),[]);
 assert.equal(read(r,410,seen,'nav-2-')[0].text,'다음 안내까지 직진하세요.');
});
test('final straight without a subsequent turn is announced',()=>{
 const r=prepareRoute([origin,offset(origin,0,550)]),seen=new Set();
 assert.equal(read(r,0,seen)[0].text,'200미터 직진하세요.');
 assert.equal(read(r,200,seen)[0].text,'200미터 더 직진하세요.');
 assert.equal(read(r,400,seen)[0].text,'다음 안내까지 직진하세요.');
});
test('real engine checkpoints preserve block IDs and turns still trigger within 30m',()=>{
 const r=route(550),engine=createGuidance(r.points);
 for(let m=0;m<=220;m+=10)engine.ingest({position:positionAt(r,m),timestamp:m*100+1,accuracy:3});
 assert.equal(engine.snapshot().events.filter(e=>e.kind==='straight').length,2);
 const restored=createGuidance(r.points,engine.checkpoint());
 for(let m=230;m<=530;m+=10)restored.ingest({position:positionAt(r,m),timestamp:m*100+1,accuracy:3});
 const cues=restored.snapshot().events;
 assert.equal(cues.filter(e=>e.kind==='straight').length,1);
 assert.equal(cues.find(e=>e.kind==='turn').text,'잠시 후 우회전하세요.');
});
test('production simulation emits multiple 200m blocks with unique IDs',async()=>{
 const {createRunningSimulation}=await import('../src/modules/running/simulation.ts');
 const points=[origin,offset(origin,0,600),offset(origin,600,600),offset(origin,600,0),origin];
 const sim=createRunningSimulation(points);sim.play(0);
 for(let t=100;t<=7000;t+=100)sim.update(t);
 const cues=sim.snapshot().events.filter(e=>e.kind==='straight');
 assert.ok(cues.some(e=>e.id.endsWith('-straight')));
 assert.ok(cues.some(e=>e.id.endsWith('-straight-200')));
 assert.equal(new Set(cues.map(e=>e.id)).size,cues.length);
 assert.ok(cues.every(e=>['200미터 직진하세요.','200미터 더 직진하세요.','다음 안내까지 직진하세요.'].includes(e.text)));
});
