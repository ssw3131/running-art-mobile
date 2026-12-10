import test from 'node:test';
import assert from 'node:assert/strict';
import { offset, prepareRoute, turnsFor, positionAt } from '../src/modules/guidance/geometry.ts';
import { straightAnnouncements } from '../src/modules/guidance/straight-announcements.ts';
import { createGuidance } from '../src/modules/guidance/engine.ts';
const origin = [127, 37];
const route = length => prepareRoute([origin, offset(origin, 0, length), offset(origin, 100, length)]);
for (const length of [199, 200, 399, 400, 600]) {
 test(`${length}m segment entrance and 200m threshold are announced only as specified`, () => {
  const r = route(length), end = turnsFor(r)[0].meters, seen = new Set();
  const entrance = straightAnnouncements(r, 0, seen);
  assert.equal(entrance.length, length < 200 ? 0 : 1);
  entrance.forEach(e => seen.add(e.id));
  assert.deepEqual(straightAnnouncements(r, 1, seen), []);
  const middle = straightAnnouncements(r, end - 190, seen);
  assert.equal(middle.length, length >= 400 ? 1 : 0);
  if (middle.length) assert.equal(middle[0].text, '약 190미터 더 직진하세요.');
  middle.forEach(e => seen.add(e.id));
  assert.deepEqual(straightAnnouncements(r, end - 199, seen), []);
  assert.deepEqual(straightAnnouncements(r, end - 180, seen), []);
  assert.deepEqual(straightAnnouncements(r, end - 25, seen), []);
 });
}
test('gentle curves use route distance and follow-this-road wording', () => {
 const points = [origin];
 for (let i = 1; i <= 8; i++) points.push(offset(points.at(-1), Math.sin(i * .06) * 60, Math.cos(i * .06) * 60));
 points.push(offset(points.at(-1), 100, 0));
 const r = prepareRoute(points), cue = straightAnnouncements(r, 0, new Set())[0];
 assert.match(cue.text, /^이 길을 따라/);
 assert.ok(turnsFor(r)[0].meters > 450);
});
test('real engine persists distance cues across restoration while retaining the 30m turn cue', () => {
 const r = route(410), engine = createGuidance(r.points);
 for (let m = 0; m <= 220; m += 10) engine.ingest({position: positionAt(r, m), timestamp: m * 100 + 1, accuracy: 3});
 const before = engine.snapshot().events.filter(e => e.kind === 'straight');
 assert.equal(before.length, 2);
 const restored = createGuidance(r.points, engine.checkpoint());
 for (let m = 230; m <= 390; m += 10) restored.ingest({position: positionAt(r, m), timestamp: m * 100 + 1, accuracy: 3});
 assert.equal(restored.snapshot().events.filter(e => e.kind === 'straight').length, 0);
 assert.equal(restored.snapshot().events.filter(e => e.kind === 'turn').length, 1);
});
test('joining late does not queue two identical distance cues; return-route IDs stay separate', () => {
 const r = route(450), end = turnsFor(r)[0].meters, seen = new Set();
 const cues = straightAnnouncements(r, end - 190, seen);
 assert.equal(cues.filter(e => e.text).length, 1);
 cues.forEach(e => seen.add(e.id));
 assert.deepEqual(straightAnnouncements(r, end - 180, seen), []);
 assert.equal(straightAnnouncements(r, end - 180, seen, 'nav-1-').filter(e => e.text).length, 1);
});

test('production loop simulation emits entrance and intermediate distance cues before its turn', async () => {
 const { createRunningSimulation } = await import('../src/modules/running/simulation.ts');
 const points = [origin, offset(origin, 0, 600), offset(origin, 600, 600), offset(origin, 600, 0), origin];
 const simulation = createRunningSimulation(points);
 simulation.play(0);
 for (let time = 100; time <= 7000; time += 100) simulation.update(time);
 const cues = simulation.snapshot().events.filter(e => e.kind === 'straight');
 assert.ok(cues.some(e => e.id.endsWith('-straight')));
 assert.ok(cues.some(e => e.id.endsWith('-straight-200')));
 assert.equal(new Set(cues.map(e => e.id)).size, cues.length);
});

test('final entrance wording includes approximate distance', () => {
 assert.equal(straightAnnouncements(route(250),0,new Set())[0].text,'앞으로 약 250미터 직진하세요.');
 assert.equal(straightAnnouncements(route(400),0,new Set())[0].text,'앞으로 약 400미터 직진하세요.');
});
