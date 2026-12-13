import test from 'node:test';
import assert from 'node:assert/strict';
import { createGuidance } from '../src/modules/guidance/engine.ts';
import { currentInstruction, readAnnouncement, rememberAnnouncement } from '../src/modules/guidance/current-instruction.ts';
import { offset, prepareRoute, positionAt } from '../src/modules/guidance/geometry.ts';
import { createRunningSimulation } from '../src/modules/running/simulation.ts';
import { eligibleVoiceEvents, selectVoiceCue } from '../src/modules/guidance/voice-events.ts';
const origin=[127,37],route=prepareRoute([origin,offset(origin,0,550),offset(origin,100,550)]);
test('GPS spoken blocks and banner agree while route matching still exposes the upcoming right turn',()=>{
 const engine=createGuidance(route.points),seen=new Set();let count=0;
 for(let m=0;m<=540;m+=5){
  const state=engine.ingest({position:positionAt(route,m),timestamp:m*300+1,accuracy:3});
  const fresh=state.events.filter(e=>!seen.has(e.id));fresh.forEach(e=>seen.add(e.id));
  const cue=selectVoiceCue(eligibleVoiceEvents(fresh,state)),banner=currentInstruction(state);
  if(cue){count++;assert.equal(banner.text,cue.text);assert.equal(banner.direction,cue.kind==='straight'?'straight':'right');}
  if(m>=30&&m<520){assert.equal(state.direction,'right');assert.equal(banner.direction,'straight');assert.equal(banner.turnDistanceM,undefined);}
 }
 assert.equal(count,4);
});
test('the spoken block survives checkpoint reload and a legacy checkpoint safely falls back to straight',()=>{
 const engine=createGuidance(route.points);
 for(let m=0;m<=230;m+=5)engine.ingest({position:positionAt(route,m),timestamp:m*300+1,accuracy:3});
 const saved=engine.checkpoint();assert.equal(saved.announcement.text,'200미터 더 직진하세요.');
 const restored=createGuidance(route.points,saved);assert.deepEqual(restored.snapshot().events,[]);
 assert.equal(currentInstruction(restored.snapshot()).text,'200미터 더 직진하세요.');
 restored.ingest({position:positionAt(route,235),timestamp:235*300+1,accuracy:3});assert.deepEqual(restored.snapshot().events,[]);
 const legacy={...saved};delete legacy.announcement;assert.equal(currentInstruction(createGuidance(route.points,legacy).snapshot()).direction,'straight');
});
test('production loop simulation persists the same straight or turn cue that speech selects',()=>{
 const points=[origin,offset(origin,0,550),offset(origin,550,550),offset(origin,550,0),origin];
 const player=createRunningSimulation(points),seen=new Set();player.play(0);let straight=0,turn=0;
 for(let clock=100;clock<22000;clock+=100){
  const state=player.update(clock),fresh=state.events.filter(e=>!seen.has(e.id));fresh.forEach(e=>seen.add(e.id));
  const cue=selectVoiceCue(eligibleVoiceEvents(fresh,state));
  if(cue?.kind==='straight'||cue?.kind==='turn'){
   assert.equal(currentInstruction(state).text,cue.text);assert.equal(player.checkpoint().announcement.text,cue.text);
   if(cue.kind==='straight'){straight++;assert.equal(currentInstruction(state).direction,'straight');}else turn++;
  }
 }
 assert.ok(straight>=3&&turn>=2);
});
test('weak GPS and joining states do not retain a stale spoken arrow; pause/resume keeps de-duplication',()=>{
 const engine=createGuidance(route.points);for(let m=0;m<=100;m+=5)engine.ingest({position:positionAt(route,m),timestamp:m*300+1,accuracy:3});
 let state=engine.tick(50000);assert.equal(currentInstruction(state).direction,'unknown');
 const emitted=engine.checkpoint().emitted;engine.resume();assert.equal(engine.checkpoint().announcement,undefined);assert.deepEqual(engine.checkpoint().emitted,emitted);
});
test('safety cues share same-tick speech priority and completion uses its recorded wording',()=>{
 const straight={id:'turn-1-straight',kind:'straight',text:'200미터 직진하세요.',timestamp:1000,vibrate:false};
 const returned={id:'returned-1',kind:'returned',text:'코스로 돌아왔어요. 남은 코스를 이어가세요.',timestamp:1000,vibrate:false};
 const base={status:'normal',phase:'lap',direction:'right',instruction:'우회전하세요',instructionId:'turn-1',instructionM:250,elapsedMs:2000};
 assert.equal(rememberAnnouncement(returned,straight).kind,'returned');
 assert.equal(currentInstruction({...base,announcement:returned}).text,returned.text);
 assert.equal(currentInstruction({...base,elapsedMs:10000,announcement:returned}).direction,'straight');
 assert.equal(currentInstruction({...base,status:'arrived',announcement:{...returned,kind:'arrival',text:'코스를 완주했어요. 축하합니다!'}}).text,'코스를 완주했어요. 축하합니다!');
 assert.equal(readAnnouncement({id:'x',timestamp:-1}),undefined);
});
