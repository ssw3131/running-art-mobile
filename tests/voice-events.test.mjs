import test from 'node:test';
import assert from 'node:assert/strict';
import { eligibleVoiceEvents, selectVoiceCue } from '../src/modules/guidance/voice-events.ts';
const state = {status:'normal',elapsedMs:10000,instructionId:'turn-2',instructionM:25};
const cue = (kind,id,timestamp=10000) => ({kind,id,timestamp,text:id,vibrate:false});
test('turn wins over a later straight cue in one delayed batch', () => {
 const turn=cue('turn','turn-2-30'), straight=cue('straight','turn-3-straight');
 assert.equal(selectVoiceCue([turn,straight]),turn);
});
test('weak GPS, stale and already passed cues never reach speech', () => {
 const turn=cue('turn','turn-2-30');
 assert.deepEqual(eligibleVoiceEvents([turn],{...state,status:'weak'}),[]);
 assert.deepEqual(eligibleVoiceEvents([cue('turn','turn-2-30',4999)],state),[]);
 assert.deepEqual(eligibleVoiceEvents([turn],{...state,instructionId:'turn-3',instructionM:250}),[]);
 assert.deepEqual(eligibleVoiceEvents([turn],{...state,instructionM:31}),[]);
 assert.deepEqual(eligibleVoiceEvents([cue('turn','turn-2-30',10001)],state),[]);
});
test('straight cues are suppressed in the turn zone but remain valid at delayed 190m', () => {
 const straight=cue('straight','turn-2-straight-200');
 assert.deepEqual(eligibleVoiceEvents([straight],state),[]);
 assert.deepEqual(eligibleVoiceEvents([straight],{...state,instructionM:190}),[straight]);
 assert.deepEqual(eligibleVoiceEvents([straight],{...state,instructionId:'turn-3',instructionM:190}),[]);
});
test('return-route turn IDs retain their episode and safety alerts still pass', () => {
 const turn=cue('turn','nav-3-turn-2-30'), alert=cue('off-route','off-3');
 assert.deepEqual(eligibleVoiceEvents([turn],{...state,status:'off-route',phase:'return',instructionId:'nav-3-turn-2'}),[turn]);
 assert.deepEqual(eligibleVoiceEvents([alert],{...state,status:'off-route'}),[alert]);
});

test('all distance blocks and terminal straight are eligible but marker IDs are not',()=>{
 for(const id of ['turn-2-straight-400','turn-2-straight-1200']){
  const e=cue('straight',id);assert.deepEqual(eligibleVoiceEvents([e],{...state,instructionM:250}),[e]);
 }
 const e=cue('straight','finish-straight-400');assert.deepEqual(eligibleVoiceEvents([e],{...state,instructionId:'finish',instructionM:150}),[e]);
 assert.deepEqual(eligibleVoiceEvents([cue('straight','turn-2-straight-short')],{...state,instructionM:150}),[]);
});
test('safety and arrival recordings take priority over directions',()=>{
 for(const kind of ['off-route','returned','arrival']){
  const event=cue(kind,kind);assert.equal(selectVoiceCue([event,cue('turn','turn-2-30')]),event);
 }
});
