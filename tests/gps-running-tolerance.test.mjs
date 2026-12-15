import test from 'node:test';
import assert from 'node:assert/strict';
import {createLoopGuidance} from '../src/modules/guidance/loop-engine.ts';
import {prepareRoute,positionAt,offset} from '../src/modules/guidance/geometry.ts';
import {trackingTolerance} from '../src/modules/guidance/tracking-tolerance.ts';
const origin=[127,37],coords=[[0,0],[200,0],[200,200],[0,200],[0,0]].map(([x,y])=>offset(origin,x,y));
const route=prepareRoute(coords);
function runner(){let engine=createLoopGuidance(coords),time=0;return {get:()=>engine,fix(p,accuracy=5,dt=1000){const state=engine.ingest({position:p,accuracy,timestamp:time+=dt});engine=createLoopGuidance(coords,engine.checkpoint());return state;}};}
test('an 18m parallel sidewalk with mild GPS jitter advances and finishes, retaining raw positions across restoration',()=>{
 const s=runner(),inputs=[],p=m=>{const value=offset(positionAt(route,m),18,Math.sin(m/30));inputs.push(value);return value;};
 for(let i=0;i<5;i++)s.fix(p(0));
 for(let m=3;m<route.totalMeters;m+=3)s.fix(p(m));
 for(let i=0;i<6;i++)s.fix(p(route.totalMeters));
 assert.equal(s.get().snapshot().status,'arrived');assert.ok(!s.get().snapshot().events.some(e=>e.kind==='off-route'));
 assert.ok(inputs.some(p=>JSON.stringify(p)===JSON.stringify(s.get().snapshot().position)));
});
test('a sustained true departure alerts once only after eight seconds; brief excursions do not alert',()=>{
 const s=runner();for(let i=0;i<5;i++)s.fix(origin);for(let m=3;m<=90;m+=3)s.fix(positionAt(route,m));
 for(let d=3;d<=48;d+=3)s.fix(offset(positionAt(route,90),0,-d));
 assert.notEqual(s.get().snapshot().phase,'return');
 for(let i=0;i<9;i++)s.fix(offset(positionAt(route,90),0,-48));
 assert.equal(s.get().snapshot().phase,'return');assert.equal(s.get().snapshot().events.filter(e=>e.kind==='off-route').length,0); // events reset on restore
 assert.equal(s.get().checkpoint().emitted.filter(id=>id.startsWith('off-')).length,1);
});
test('weak accuracy neither grants progress nor arrival and same-place recovery does not falsely announce departure',()=>{
 const s=runner();for(let i=0;i<5;i++)s.fix(origin);for(let m=3;m<=90;m+=3)s.fix(positionAt(route,m));
 const progress=s.get().snapshot().progressM,at=positionAt(route,90);
 for(let i=0;i<8;i++)s.fix(origin,80);
 assert.equal(s.get().snapshot().status,'weak');assert.equal(s.get().snapshot().progressM,progress);
 s.fix(at);assert.equal(s.get().snapshot().phase,'lap');assert.equal(s.get().snapshot().progressM,progress);
 assert.ok(!s.get().checkpoint().emitted.some(id=>id.startsWith('off-')));
});
test('crossing the finish between fixes and continuing past it still finishes after an ordered lap',()=>{
 const s=runner();for(let i=0;i<5;i++)s.fix(origin);
 for(let m=3;m<route.totalMeters-6;m+=3)s.fix(positionAt(route,m));
 for(const x of [2,5,8,11,14])s.fix(offset(origin,x,0));
 assert.equal(s.get().snapshot().status,'arrived');
});
test('cutting across the interior to the finish cannot replace the unseen route',()=>{
 const s=runner();for(let i=0;i<5;i++)s.fix(origin);for(let m=3;m<=90;m+=3)s.fix(positionAt(route,m));
 for(let x=90;x>=0;x-=3)s.fix(offset(origin,x,0));for(let i=0;i<8;i++)s.fix(origin);
 assert.notEqual(s.get().snapshot().status,'arrived');assert.ok(s.get().snapshot().progressM<120);
});
test('uncertainty never turns into an unlimited corridor',()=>{
 assert.ok(trackingTolerance(5).match>20);assert.equal(trackingTolerance(30).match,30);
 assert.equal(trackingTolerance(300).match,30);assert.ok(trackingTolerance(30).exit<=45);
});

test('reported 20m uncertainty permits a bounded 25m sidewalk displacement for a complete lap',()=>{
 const s=runner(),p=m=>offset(positionAt(route,m),25,0);
 for(let i=0;i<5;i++)s.fix(p(0),20);
 for(let m=3;m<route.totalMeters;m+=3)s.fix(p(m),20);
 for(let i=0;i<6;i++)s.fix(p(route.totalMeters),20);
 assert.equal(s.get().snapshot().status,'arrived');
});
test('a brief sideways excursion followed by recovery never creates an off-route episode',()=>{
 const s=runner();for(let i=0;i<5;i++)s.fix(origin);for(let m=3;m<=90;m+=3)s.fix(positionAt(route,m));
 for(let d=5;d<=40;d+=5)s.fix(offset(positionAt(route,90),0,-d));
 for(let d=35;d>=0;d-=5)s.fix(offset(positionAt(route,90),0,-d));
 assert.equal(s.get().snapshot().phase,'lap');assert.ok(!s.get().checkpoint().emitted.some(id=>id.startsWith('off-')));
});

test('a parallel sidewalk bias and a short GPS gap still produce a completed ordered lap',()=>{
 const s=runner();
 for(let i=0;i<5;i++)s.fix(origin);
 for(let m=3;m<route.totalMeters;m+=3){
   if(m>=600&&m<618)continue;
   const shift=m>=480&&m<=720?Math.min(26,(m-480)*0.9,(720-m)*0.9):0;
   s.fix(offset(positionAt(route,m),-shift,0),5,m===618?7000:1000);
 }
 for(let i=0;i<6;i++)s.fix(origin);
 const checkpoint=s.get().checkpoint();
 assert.equal(checkpoint.finished,true);
 assert.ok(checkpoint.artSpans.length>1,'missing GPS interval stays separated in the artwork');
 assert.equal(s.get().snapshot().remainingM,0);
});

test('return advances from a nearby forward occurrence rather than enforcing an exact retrace',()=>{
 const s=runner();for(let i=0;i<5;i++)s.fix(origin);
 for(let m=3;m<=90;m+=3)s.fix(positionAt(route,m));
 const recorded=s.get().checkpoint().cursor;
 s.fix(offset(positionAt(route,120),0,-8),5,9000);
 assert.equal(s.get().checkpoint().phase,'return');
 for(let m=123;m<=138;m+=3)s.fix(offset(positionAt(route,m),0,-8));
 assert.equal(s.get().checkpoint().phase,'lap');
 assert.ok(s.get().checkpoint().cursor>recorded+20);
 assert.ok(s.get().checkpoint().artSpans[1][0]>recorded+20);
 for(let m=141;m<route.totalMeters;m+=3)s.fix(positionAt(route,m));
 for(let i=0;i<6;i++)s.fix(origin);
 assert.equal(s.get().checkpoint().finished,true);
});

test('returning at the start after skipping a major stretch does not award a lap',()=>{
 const s=runner();for(let i=0;i<5;i++)s.fix(origin);
 for(let m=3;m<=240;m+=3)s.fix(positionAt(route,m));
 s.fix(positionAt(route,615),5,80000);
 for(let m=618;m<route.totalMeters;m+=3)s.fix(positionAt(route,m));
 for(let i=0;i<6;i++)s.fix(origin);
 assert.equal(s.get().checkpoint().finished,false);
 assert.ok(s.get().snapshot().remainingM>500);
});
