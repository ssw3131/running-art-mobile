import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { openSqlite } from './helpers/sqlite.mjs';
import { migrateDatabase } from '../src/modules/storage/migrations.ts';
import { createRunRepository } from '../src/modules/running/repository.ts';

const owner = '11111111-1111-4111-8111-111111111111';
test('actual SQLite finished run retains pause gaps and remains private to its account',async t=>{
  const db=openSqlite();t.after(()=>db.closeAsync());await migrateDatabase(db);
  let now=1800000000000,currentOwner=owner;
  const repo=createRunRepository(db,()=>now,()=>currentOwner);
  const started=await repo.start();
  const append=async lng=>{await repo.append([{timestamp:now,latitude:37,longitude:lng,accuracy:5}]);now+=5000;};
  await append(127);await append(127.0001);await repo.transition(started.id,'paused');now+=10000;
  await repo.transition(started.id,'running');await append(127.01);await append(127.0101);
  await repo.transition(started.id,'completed');
  const saved=await repo.get(started.id), path=await repo.points(started.id);
  assert.equal(saved.status, 'completed');
  assert.equal(new Set(path.map(point => point.segment)).size, 2);
  currentOwner='22222222-2222-4222-8222-222222222222';
  await assert.rejects(repo.get(started.id));assert.deepEqual(await repo.list(),[]);
});

test('both public share hosts serve a self-contained retirement notice', async () => {
  const base = new URL('../web/run-share/', import.meta.url);
  assert.deepEqual((await readdir(base)).sort(), ['_headers', 'index.html', 'robots.txt']);
  const html = await readFile(new URL('index.html', base), 'utf8');
  assert.match(html, /<h1>러닝 경로 링크 공유가 종료되었어요\.<\/h1>/);
  assert.doesNotMatch(html, /<(script|canvas|form|iframe|svg|img|object|a)\b|\b(src|srcset)=|\burl\s*\(|https?:\/\//i);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  for (const file of ['_headers', '../domains/runpen/_headers']) {
    const headers = await readFile(new URL(file, base), 'utf8');
    assert.match(headers, /default-src 'none'/);
    assert.match(headers, /connect-src 'none'/);
    assert.match(headers, /Cache-Control: no-store/i);
  }
});
