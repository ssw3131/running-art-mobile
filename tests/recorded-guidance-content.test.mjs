import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { recordedCues, maleRecordedCues } from '../src/modules/guidance/recorded-cues.ts';
const normalize=text=>text.normalize('NFKC').replace(/200\s*m\b/gi,'200미터').replace(/[\s.!?。]/g,'');
for(const [gender,cues,file] of [['female',recordedCues,'recordings-verified.json'],['male',maleRecordedCues,'recordings-male-verified.json']]){
const verification=JSON.parse(readFileSync(new URL('../modules/guidance-native/'+file,import.meta.url),'utf8'));
for(const cue of cues)test(`${cue.file} contains the independently transcribed instruction, not another cue`,()=>{
 const verified=verification.clips.find(c=>c.file===cue.file);assert.ok(verified);
 assert.equal(normalize(verified.recognizedText),normalize(cue.text));
 const bytes=readFileSync(new URL('../modules/guidance-native/android/src/main/res/raw/'+cue.file,import.meta.url));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),verified.sha256);
 assert.equal(cue.durationMs,verified.durationMs);
});
test(gender+' verification has exactly the nine unique runtime recordings',()=>{
 assert.equal(verification.clips.length,9);assert.equal(new Set(verification.clips.map(c=>c.file)).size,9);
 assert.equal(cues.length,9);
});

}
