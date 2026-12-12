import test from 'node:test';
import assert from 'node:assert/strict';
import { cardContent, cardPath, cardSize, defaultCardOptions } from '../src/modules/achievements/card.ts';

const run = {status:'completed', startedAt:new Date(2026,9,14,12).getTime(), distanceM:3000, activeMs:1800000, courseOutcome:'stopped'};

test('export projects only result statistics and the two selected identity fields', () => {
  const privateRun = {...run, courseName:'집 주소', reason:'주소가 포함된 메모', origin:[127.12345,37.23456], route:[[127,37],[128,38]]};
  const expected = {title:'러닝 기록',nickname:'별 러너',date:'2026.10.14',distance:'3.00 km',duration:'00:30:00',pace:'10:00 /km'};
  assert.deepEqual(cardContent(privateRun,'별 러너',defaultCardOptions),expected);
  for (const format of ['square','story','feed','card']) {
    assert.deepEqual(cardContent(privateRun,'별 러너',{format,nickname:false,date:false}),{...expected, nickname:null,date:null});
  }
  assert.deepEqual(cardSize('square'),{width:1080,height:1080});
  assert.deepEqual(cardSize('story'),{width:1080,height:1920});
  assert.deepEqual(cardSize('feed'),{width:1080,height:1350});
  assert.throws(()=>cardContent({...run,status:'running'},'',defaultCardOptions),/completed/);
});

test('completed and simulated records cannot leak free text into the image title', () => {
  assert.equal(cardContent({...run,courseOutcome:'finished',reason:'[시뮬레이션] 집 주소'},'',defaultCardOptions).title,'시뮬레이션 · 코스 완주');
});

test('handles long durations, zero distance and display name limits', () => {
  const extended = {...run,activeMs:(123*3600+45*60+6)*1000,distanceM:1};
  for (const name of ['한글러너'.repeat(8),'VeryLongEnglishRunnerName']) {
    const card = cardContent(extended,name,defaultCardOptions);
    assert.equal([...card.nickname].length,20);
    assert.equal(card.duration,'123:45:06'); assert.equal(card.distance,'0.00 km'); assert.equal(card.pace,'—');
  }
  const empty = cardContent({...run,activeMs:0,distanceM:0},'\n\u200b',defaultCardOptions);
  assert.equal(empty.nickname,'러너'); assert.equal(empty.duration,'00:00:00'); assert.equal(empty.pace,'—');
});


test('course card uses the owned course outline and never raw geographic coordinates or notes',()=>{
 const course={name:'하트 코스',snapshot:{shape:'heart',route:[[127,37],[127.001,37],[127,37.001],[127,37]]}};
 const card=cardContent({...run,courseOutcome:'finished'},'러너',defaultCardOptions,{course,badgeId:'heart'});
 assert.equal(card.title,'하트 코스 완주');assert.equal(card.badgeId,'heart');
 const svg=Buffer.from(card.pathUri.split(',')[1],'base64').toString();
 assert.match(svg,/stroke="white"/);assert.doesNotMatch(svg,/127\.001/);assert.doesNotMatch(svg,/집 주소/);
 assert.equal(cardPath([]),null);assert.equal(cardPath([[[NaN,Infinity]]]),null);
});
test('unfinished record keeps segment breaks and cannot display an earned badge',()=>{
 const card=cardContent(run,'러너',defaultCardOptions,{badgeId:'heart',points:[
  {longitude:127,latitude:37,segment:0},{longitude:127.001,latitude:37,segment:0},
  {longitude:128,latitude:38,segment:1},{longitude:128.001,latitude:38,segment:1}]});
 assert.equal(card.badgeId,undefined);
 const svg=Buffer.from(card.pathUri.split(',')[1],'base64').toString();
 assert.equal((svg.match(/<polyline/g)||[]).length,2);
});
