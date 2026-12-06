import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile, mkdtemp, mkdir, cp, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { PGlite } from '@electric-sql/pglite';
import { initializePersonalPolicyFixture } from '../scripts/qa/personal-policy-fixture.mjs';

test('closed restore reconciles later withdrawals, GPS erasure, private bytes and original deadlines', {timeout: 90000}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'runpen-restore-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const live = new PGlite();
  t.after(() => live.close());
  await initializePersonalPolicyFixture(live);
  for (const name of ['20261024120000_usage_allowances','20261202113000_usage_retention',
    '20261202113200_social_rejoin_cooldown','20261203100000_shorten_withdrawn_usage_retention']) {
    await live.exec(await readFile(new URL('../supabase/migrations/' + name + '.sql', import.meta.url), 'utf8'));
  }
  const [withdrawn, revoked, unaffected] = Array.from({length: 3}, () => randomUUID());
  const owners = [withdrawn, revoked, unaffected];
  const record = 'b'.repeat(32), hash = 'e'.repeat(64);
  const object = owner => owner + '/run/' + record + '/' + hash + '.json';
  const gps = JSON.stringify({points: [[1, 2]], fixture: true});
  const started = Date.now() - 5000;
  const scalar = async (db, sql, params = []) => (await db.query(sql, params)).rows[0].v;
  const login = async (db, owner) => {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
    await db.exec('set role authenticated');
  };
  await live.exec("insert into service_policies values ('fixture','location','test',now(),true)");
  for (const owner of owners) {
    await live.query('insert into auth.users(id) values ($1)', [owner]);
    await login(live, owner);
    await live.query("select change_location_consent('running','grant','fixture',$1,0)", [randomUUID()]);
    await live.query('select prepare_location_run_upload($1,$2)', [record, started]);
    await live.query("insert into storage.objects(bucket_id,name) values('personal-records',$1)", [object(owner)]);
    await live.query("select commit_personal_record('run',$1,0,$2,false,$3,$4,$5)",
      [record, 'c'.repeat(32), JSON.stringify({ id: record, status: 'completed', startedAt: started }), object(owner), hash]);
    await live.exec('reset role');
    const file = join(root,'live',object(owner));
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, gps);
  }
  const subject = await scalar(live,'select bind_usage_subject($1,$2) as v', [withdrawn, ['9'.repeat(64)]]);
  const snapshot = await live.dumpDataDir();
  await cp(join(root,'live'), join(root,'backup'), {recursive:true});
  // Files are outside the DB snapshot, just as object bytes are outside pg_dump.
  const eraseFile = async (db, folder, owner) => {
    await rm(join(root,folder,object(owner)), {force:true});
    await db.query("delete from storage.objects where bucket_id='personal-records' and name=$1", [object(owner)]);
  };
  const revokeRequest = randomUUID();
  const erase = async (db, folder) => {
    await db.query('select begin_account_deletion($1)', [withdrawn]);
    await eraseFile(db, folder, withdrawn);
    await db.query('delete from auth.users where id=$1', [withdrawn]);
    await login(db, revoked);
    await db.query("select change_location_consent('running','revoke','fixture',$1,1)", [revokeRequest]);
    await db.exec('reset role');
    await eraseFile(db, folder, revoked);
    await login(db, revoked);
    await db.exec('select finish_location_erasure();reset role');
  };
  const deadlines = db => scalar(db, 'select jsonb_build_array(rejoin_after,purge_after) as v from usage_subjects where id=$1', [subject]);
  await erase(live, 'live');
  const original = await deadlines(live);
  assert.equal(Date.parse(original[1]) - Date.parse(original[0]), 83 * 86400000);
  const restored = new PGlite({ loadDataDir: snapshot });
  t.after(() => restored.close());
  await cp(join(root,'backup'), join(root,'restored'), {recursive:true});
  assert.equal(await scalar(restored,'select count(*)::int as v from auth.users'), 3);
  assert.deepEqual(await deadlines(restored), [null,null]);
  assert.equal(await readFile(join(root,'restored',object(withdrawn)),'utf8'), gps);
  await erase(restored, 'restored');
  assert.notDeepEqual(await deadlines(restored), original);
  // Trusted post-backup evidence, applied while all public access is still closed.
  const result = await restored.query(`update usage_subjects s set rejoin_after=$2, purge_after=$3 where id=$1
    and not exists(select from usage_owners o where o.subject_id=s.id) returning id`, [subject, ...original]);
  assert.equal(result.rows.length, 1);
  assert.deepEqual(await deadlines(restored), original);
  for (const owner of [withdrawn, revoked]) {
    await login(restored, owner);
    assert.equal(await scalar(restored,'select count(*)::int as v from personal_records where not deleted'), 0);
    assert.equal(await scalar(restored,"select count(*)::int as v from storage.objects where bucket_id='personal-records'"), 0);
    await assert.rejects(restored.query('select prepare_location_run_upload($1,$2)', [record,started]));
    await assert.rejects(readFile(join(root,'restored',object(owner))), {code:'ENOENT'});
    await restored.exec('reset role');
  }
  assert.equal(await scalar(restored,'select count(*)::int as v from auth.users where id=$1',[withdrawn]), 0);
  await login(restored, unaffected);
  assert.equal(await scalar(restored,'select count(*)::int as v from personal_records where not deleted'), 1);
  assert.equal(await readFile(join(root,'restored',object(unaffected)),'utf8'), gps);
});
