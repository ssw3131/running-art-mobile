import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultVoiceGender, recordedCuePacingMs, recordedCues, maleRecordedCues } from '../src/modules/guidance/recorded-cues.ts';
import { validateGuidanceOptions } from '../src/modules/running/guidance.ts';
import { createAccountRepository } from '../src/modules/account/repository.ts';
import { createRunRepository } from '../src/modules/running/repository.ts';
import { createCourseRepository } from '../src/modules/courses/repository.ts';
import { migrateDatabase } from '../src/modules/storage/migrations.ts';
import { openSqlite } from './helpers/sqlite.mjs';
import { offset } from '../src/modules/guidance/geometry.ts';
test('missing legacy voice choice defaults to female, valid choices round trip, invalid choices fail',()=>{
 const legacy={voice:true,background:true,mode:'map'};assert.equal(defaultVoiceGender,'female');assert.deepEqual(validateGuidanceOptions(legacy),legacy);
 for(const voiceGender of ['female','male'])assert.equal(validateGuidanceOptions({...legacy,voiceGender}).voiceGender,voiceGender);
 assert.throws(()=>validateGuidanceOptions({...legacy,voiceGender:'unknown'}));
 for(const female of recordedCues){const male=maleRecordedCues.find(c=>c.text===female.text);assert.ok(male);assert.equal(recordedCuePacingMs(female.text,'male'),male.durationMs+750);assert.equal(recordedCuePacingMs(female.text),female.durationMs+750);}
});
test('account and active run retain male voice through SQLite reload and GPS feedback options',async t=>{
 const db=openSqlite(':memory:');t.after(()=>db.closeAsync());await migrateDatabase(db);const owner='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';let now=1800000000000;
 const account=createAccountRepository(db,()=>owner,()=>now),runs=createRunRepository(db,()=>now,()=>owner),courses=createCourseRepository(db,()=>now,()=>owner);
 const prefs=await account.preferences();assert.equal(prefs.guidance.voiceGender??defaultVoiceGender,'female');
 await account.savePreferences({...prefs,guidance:{...prefs.guidance,voiceGender:'male'}});assert.equal((await account.preferences()).guidance.voiceGender,'male');
 const origin=[127,37],route=[[0,0],[0,240],[240,240],[240,0],[0,0]].map(([x,y])=>offset(origin,x,y));
 const snapshot={schemaVersion:1,engineVersion:'0.2',source:'osm',shape:'heart',origin:{lat:37,lng:127},targetKm:1,lengthKm:1,score:80,route,target:route};
 const course=await courses.save(snapshot,'voice choice');const run=await runs.start(course.id,{timestamp:now,latitude:37,longitude:127,accuracy:5});
 assert.equal((await runs.guidance(run.id)).options.voiceGender,'male','new run inherits saved male default');
 await runs.setGuidanceOptions(run.id,{...prefs.guidance,voiceGender:'male'});
 assert.equal((await runs.guidance(run.id)).options.voiceGender,'male');now+=1000;
 const appended=await runs.append([{timestamp:now,latitude:37.00002,longitude:127,accuracy:5}]);assert.equal(appended.voiceGender,'male');
 await runs.setGuidanceOptions(run.id,{...prefs.guidance,voice:false,voiceGender:'male'});assert.equal((await runs.guidance(run.id)).options.voiceGender,'male');
});
