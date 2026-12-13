import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRunningSimulation } from '../src/modules/running/simulation.ts';
import { offset } from '../src/modules/guidance/geometry.ts';
import { eligibleVoiceEvents, selectVoiceCue } from '../src/modules/guidance/voice-events.ts';
import { recordedCues, recordedCuePacingMs } from '../src/modules/guidance/recorded-cues.ts';
const origin=[127,37];
const routes={
 right:[[0,0],[0,240],[240,240],[240,0],[0,0]],
 left:[[0,0],[240,0],[240,240],[0,240],[0,0]],
 uturn:[[0,0],[0,240],[15,50],[250,50],[250,0],[0,0]],
};
function firstTurn(name){
 const sim=createRunningSimulation(routes[name].map(([x,y])=>offset(origin,x,y))),seen=new Set();sim.play(0);
 for(let clock=100;clock<20000;clock+=100){
  const state=sim.update(clock),fresh=state.events.filter(e=>!seen.has(e.id));fresh.forEach(e=>seen.add(e.id));
  const cue=selectVoiceCue(eligibleVoiceEvents(fresh,state));
  if(cue?.kind==='turn')return {sim,clock,state,cue};
 }
 throw Error('missing turn '+name);
}
for(const direction of ['left','right','uturn'])test(`${direction} keeps the advertised turn ahead until the full recording has finished`,()=>{
 const {sim,clock,state,cue}=firstTurn(direction);
 assert.equal(state.direction,direction);
 assert.ok(state.instructionM>20&&state.instructionM<=30);
 const duration=recordedCuePacingMs(cue.text);assert.ok(duration>2000);
 sim.paceVoice(duration,clock);
 let v;
 for(let t=clock+100;t<clock+duration;t+=100){
  v=sim.update(t);assert.equal(v.instructionId,state.instructionId);assert.equal(v.direction,direction);
  assert.ok(v.instructionM>10,'turn must remain ahead throughout the spoken sentence');
 }
 assert.ok(v.voicePaced);
 const restored=sim.update(clock+duration+1000);
 assert.equal(restored.voicePaced,false);assert.ok(restored.elapsedMs-v.elapsedMs>25000,'selected 30x resumes after speech');
});
test('ungated 30x reproduces passing the turn while its recording is still speaking',()=>{
 const {sim,clock,state,cue}=firstTurn('right');const after=sim.update(clock+recordedCuePacingMs(cue.text)-750);
 assert.notEqual(after.instructionId,state.instructionId);
});
test('pacing is split at its deadline, pause clears it, and explicit 1x is supported',()=>{
 const sim=createRunningSimulation(routes.right.map(([x,y])=>offset(origin,x,y)));sim.play(0);sim.paceVoice(2500,0);
 const before=sim.snapshot().elapsedMs;const after=sim.update(3500);
 assert.equal(after.elapsedMs-before,32000); // 2.5 seconds at1x +1 second at30x, floored into1s fixes.
 sim.paceVoice(5000,3500);sim.pause(3600);assert.equal(sim.snapshot().voicePaced,false);
 sim.play(5000);const t=sim.snapshot().elapsedMs;sim.update(6000);assert.equal(sim.snapshot().elapsedMs-t,30000);
 sim.speed(1,6000);const slow=sim.snapshot().elapsedMs;sim.update(7000);assert.equal(sim.snapshot().elapsedMs-slow,1000);
});
test('voice off cancels pacing immediately without erasing recorded GPS fixes',()=>{
 const {sim,clock,cue}=firstTurn('left');sim.paceVoice(recordedCuePacingMs(cue.text),clock);
 const count=sim.recording().fixes.length;sim.paceVoice(0,clock);assert.equal(sim.snapshot().voicePaced,false);
 const before=sim.snapshot().elapsedMs;sim.update(clock+1000);assert.equal(sim.snapshot().elapsedMs-before,30000);
 assert.ok(sim.recording().fixes.length>count);
});
test('all pacing lengths match the actual bundled WAV duration plus preparation margin',()=>{
 for(const cue of recordedCues){
  const bytes=readFileSync(new URL('../modules/guidance-native/android/src/main/res/raw/'+cue.file,import.meta.url));
  let rate,align,data;
  for(let p=12;p+8<=bytes.length;){const size=bytes.readUInt32LE(p+4),tag=bytes.toString('ascii',p,p+4);
   if(tag==='fmt '){rate=bytes.readUInt32LE(p+12);align=bytes.readUInt16LE(p+20);}
   if(tag==='data')data=size;p+=8+size+(size%2);
  }
  assert.ok(rate&&align&&data);assert.ok(Math.abs(cue.durationMs-data/align/rate*1000)<1);
  assert.equal(recordedCuePacingMs(cue.text),cue.durationMs+750);
 }
 assert.equal(recordedCuePacingMs('unknown'),0);
});
