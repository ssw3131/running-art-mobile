import assert from 'node:assert/strict';
import test from 'node:test';
import { createRunController } from '../src/modules/running/controller.ts';
import { A, cloud, completedRun, device, sync } from './helpers/sync-fixture.mjs';

test('GPS persistence and private backup across pause, permission loss and finish', async t => {
  const phone = await device(t);
  const server = cloud();
  let permission = true;
  const controller = createRunController(async () => phone.runs, {
    async prepare() { assert.ok(permission); },
    async start() {},
    async stop() {},
    async healthy() { return permission; },
  });
  await phone.sync.enable(A, false);
  const run = await controller.start();
  const start = run.startedAt;
  async function fix(offset) {
    phone.time(start + offset);
    await controller.ingest([{ timestamp: start + offset, latitude: 0, longitude: offset / 100000000, accuracy: 4 }]);
  }
  async function observe(state, offsets, pending) {
    assert.equal((await phone.runs.get(run.id)).status, state);
    const points = await phone.runs.points(run.id);
    assert.deepEqual(points.map(point => point.timestamp - start), offsets);
    assert.equal((await phone.sync.status(A)).pending, pending);
    assert.deepEqual((await phone.sync.pending(A)).map(item => item.id), pending ? [run.id] : []);
  }
  async function verifyNoUpload() {
    assert.equal((await sync(phone, server)).uploaded, 0);
    assert.equal(server.files.size, 0);
    assert.equal(server.records.size, 0);
  }
  await fix(1000);
  await controller.pause(run.id);
  await fix(2000); // A late background callback arrives after pause.
  await observe('paused', [1000], 0);
  await verifyNoUpload();

  await controller.resume(run.id);
  await fix(3000);
  permission = false;
  await controller.monitor(); // Native health result signals loss of permission.
  await fix(4000);
  await observe('interrupted', [1000, 3000], 0);
  await verifyNoUpload();

  await controller.finish(run.id);
  await fix(5000);
  await observe('completed', [1000, 3000], 1);
  assert.equal((await sync(phone, server)).uploaded, 1);
  assert.equal(server.files.size, 1);
  const [payload] = server.files.values();
  assert.deepEqual(JSON.parse(payload).map(point => point.timestamp - start), [1000, 3000]);
  await observe('completed', [1000, 3000], 0);
  assert.equal((await sync(phone, server)).uploaded, 0);
});

test('pausing a run does not cancel a previously completed private backup', async t => {
  const phone = await device(t);
  const server = cloud();
  const previous = await completedRun(phone);
  await phone.sync.enable(A, false);
  const current = await phone.runs.start();
  await phone.runs.transition(current.id, 'paused');
  assert.deepEqual((await phone.sync.pending(A)).map(item => item.id), [previous]);
  assert.equal((await sync(phone, server)).uploaded, 1);
  assert.deepEqual([...server.records.values()].map(row => row.record_id), [previous]);
  assert.equal((await phone.runs.get(current.id)).status, 'paused');
});
