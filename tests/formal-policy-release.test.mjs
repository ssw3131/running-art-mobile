import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { prepareFormalRelease, version } from '../scripts/policies/prepare-formal-release.mjs';

const prior = 'runpen-test-20261024-v2';
const notice = { change: 'ordinary', noticeAt: '2026-12-25T00:00:00+09:00', noticeReference: 'isolated notice fixture' };
test('a formal release requires dated evidence for the applicable notice period', async () => {
  await assert.rejects(prepareFormalRelease({ ...notice, noticeAt: '2026-12-25T00:00:01+09:00' }), /advance/);
  await assert.rejects(prepareFormalRelease({ ...notice, noticeReference: '' }), /reference/);
  await assert.rejects(prepareFormalRelease({ ...notice, noticeAt: '2026-11-31T00:00:00Z' }), /calendar/);
  const adverse = { ...notice, change: 'adverse', noticeAt: '2026-12-02T00:00:00+09:00' };
  await assert.rejects(prepareFormalRelease(adverse), /reference/);
  await assert.rejects(prepareFormalRelease({ ...adverse, individualNoticeAt: notice.noticeAt, individualReference: 'fixture' }), /advance/);
  await prepareFormalRelease({ ...adverse, individualNoticeAt: adverse.noticeAt, individualReference: 'fixture' });
});
test('effective boundary, visible documents, existing receipts, stale submissions and retries', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select current_setting('test.actor')::uuid$$;
    create function public.personal_account_active() returns boolean language sql stable as $$select true$$;
    create or replace function pg_catalog.now() returns timestamptz language sql stable as
    $$select current_setting('fixture.time')::timestamptz$$;
    set fixture.time='2026-12-31T23:59:59+09:00';`);
  for (const file of ['20261013003500_membership_consent', '20261014003000_service_support', '20261128151525_membership_age_confirmation']) {
    await db.exec(await readFile(new URL('../supabase/migrations/' + file + '.sql', import.meta.url), 'utf8'));
  }
  const scalar = async (sql, params = []) => (await db.query(sql, params)).rows[0].v;
  const member = randomUUID(), newcomer = randomUUID(), oldRequest = randomUUID();
  await db.query('insert into auth.users(id) values ($1),($2)', [member, newcomer]);
  await db.query("insert into membership_policies values ($1,'Prior terms','Prior collection',now(),true)", [prior]);
  const actor = id => db.query("select set_config('test.actor',$1,false)", [id]);
  const current = () => scalar('select get_membership_policy() as v');
  const receipts = () => scalar('select count(*)::int as v from membership_consents');
  const submit = (id, policy, request, age) => scalar('select accept_membership($1,$2,true,true,$3,$4) as v', [id, policy, request, age]);
  const sql = await prepareFormalRelease(notice);
  await actor(member);
  const oldPolicy = await current();
  await submit(member, oldPolicy.id, oldRequest, true);
  const oldReceipt = () => scalar('select to_jsonb(r) as v from membership_consents r where request_id=$1', [oldRequest]);
  const saved = await oldReceipt();
  await assert.rejects(db.exec(sql), /Not yet effective/);
  await db.exec('rollback');
  assert.deepEqual(await current(), oldPolicy);
  await db.exec("set fixture.time='2027-01-01T00:00:00+09:00'");
  // Force a collision on the last insert after the active membership row switches.
  await db.query("insert into service_policies values ($1,'location','unpublished fixture',now(),false)", [version + '-location']);
  await assert.rejects(db.exec(sql), /duplicate key/);
  await db.exec('rollback');
  assert.deepEqual(await current(), oldPolicy);
  assert.equal(await receipts(), 1);
  await db.query('delete from service_policies where id=$1', [version + '-location']);
  await db.exec(sql);
  const shown = await current();
  assert.equal(shown.id, version);
  assert.match(shown.terms, /공고일 2026년 12월 25일 · 시행일 2027년 1월 1일/);
  assert.match(shown.terms, /^2\. 일반 변경은 시행 최소 7일 전/m);
  assert.match(shown.privacy, /가입에 필요한 개인정보/);
  for (const kind of ['terms','privacy','location']) {
    const document = await scalar('select get_service_policy($1) as v', [kind]);
    assert.match(document.body, /시행일 2027년 1월 1일/);
    if (kind === 'privacy') assert.notEqual(document.body, shown.privacy);
  }
  assert.equal(await receipts(), 1);
  await assert.rejects(submit(member, prior, randomUUID(), null), /Policy changed/);
  const request = randomUUID();
  await submit(member, shown.id, request, null);
  await actor(newcomer);
  await assert.rejects(scalar('select accept_membership($1,$2,true,true,$3) as v', [newcomer, shown.id, randomUUID()]), /Age confirmation/);
  const signup = randomUUID();
  await submit(newcomer, shown.id, signup, true);
  await submit(newcomer, shown.id, signup, true);
  await submit(newcomer, shown.id, randomUUID(), true);
  await actor(member);
  assert.equal((await submit(member, prior, oldRequest, null)).policyId, shown.id);
  assert.equal(await receipts(), 3);
  assert.deepEqual(await oldReceipt(), saved);
  assert.deepEqual((await db.query('select terms_body,privacy_body from membership_policies where id=$1', [prior])).rows,
    [{terms_body: oldPolicy.terms, privacy_body: oldPolicy.privacy}]);
  await assert.rejects(db.exec(sql), /Previous active policy mismatch/);
  await db.exec('rollback');
  assert.deepEqual(await current(), shown);
});
