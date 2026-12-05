import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

test('lowering saves to ten preserves over-limit usage, courses and pending operations without refunding', { timeout: 60000 }, async t => {
  const db = new PGlite(); t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    create table account_deletions(owner_id uuid primary key);
    create table membership_policies(id text primary key,active boolean,published_at timestamptz);
    create table memberships(owner_id uuid,policy_id text,completed_at timestamptz);
    insert into membership_policies values('test',true,now());`);
  await db.exec(readFileSync('supabase/migrations/20261024120000_usage_allowances.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/20261107020000_account_generation_credits.sql','utf8'));
  const owner = randomUUID(), hash = n => n.toString(16).padStart(64,'0');
  await db.query('insert into auth.users values($1)', [owner]);
  await db.query("insert into memberships values($1,'test',now())", [owner]);
  await db.query('select bind_usage_subject($1,$2)', [owner,[hash(1)]]);
  const cmd = async (action,args={}) => (await db.query('select usage_command($1,$2,$3,$4,$5,$6,$7) value',
    [owner,action,args.id??null,args.kind??null,args.fingerprint??null,null,args.courseId??null])).rows[0].value;
  for(let i=0;i<12;i++) {
    const id=randomUUID(),args={id,kind:'save',fingerprint:hash(100+i),courseId:id.replaceAll('-','')};
    await cmd('reserve',args);await cmd('commit',args);
  }
  const id=randomUUID(),pending={id,kind:'save',fingerprint:hash(999),courseId:id.replaceAll('-','')};
  await cmd('reserve',pending);
  const snapshot=async()=>Promise.all(['usage_subjects','usage_saved_courses','usage_operations','usage_owners'].map(async table =>
    (await db.query(`select to_jsonb(t) value from ${table} t order by to_jsonb(t)::text`)).rows));
  const before=await snapshot(),migration=readFileSync('supabase/migrations/20261121075848_save_limit_ten.sql','utf8');
  await db.exec(migration);assert.deepEqual(await snapshot(),before);
  const status=await cmd('status');assert.equal(status.save.used,12);assert.equal(status.save.total,10);
  assert.equal(status.save.available,false);assert.equal(status.generation.total,5);
  assert.equal((await cmd('reserve',{...pending,id:randomUUID()})).state,'exhausted');
  assert.equal((await cmd('commit',pending)).state,'exhausted');
  assert.equal((await cmd('status')).save.used,12);
  await db.exec(migration);assert.equal((await cmd('status')).version,2);
  assert.equal((await db.query('select count(*)::int n from usage_policy_history')).rows[0].n,2);
  assert.equal((await db.query("select column_default from information_schema.columns where table_schema='public' and table_name='usage_policy' and column_name='save_limit'")).rows[0].column_default,'10');
});

test('isolated PostgreSQL usage: boundaries, idempotency, cancellation, deletion, policy, identity retention, permissions', { timeout: 60000 }, async t => {
  const db = new PGlite(); t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    create table public.account_deletions(owner_id uuid primary key);
    create table public.membership_policies(id text primary key,active boolean,published_at timestamptz);
    create table public.memberships(owner_id uuid,policy_id text,completed_at timestamptz);
    insert into public.membership_policies values('test',true,now());`);
  await db.exec(readFileSync('supabase/migrations/20261024120000_usage_allowances.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/20261107020000_account_generation_credits.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/20261121075848_save_limit_ten.sql','utf8'));
  const hash = n => n.toString(16).padStart(64,'0');
  const owner = randomUUID(), other = randomUUID();
  const create = async id => { await db.query('insert into auth.users values($1)',[id]); await db.query("insert into memberships values($1,'test',now())",[id]); };
  await create(owner); await create(other);
  const bind = async (id, identities) => (await db.query('select bind_usage_subject($1,$2) id',[id,identities])).rows[0].id;
  const subject = await bind(owner,[hash(1)]); await bind(other,[hash(2)]);
  const cmd = async (action, args={}, user=owner) => (await db.query('select usage_command($1,$2,$3,$4,$5,$6,$7) value',
    [user,action,args.id??null,args.kind??null,args.fingerprint??null,args.result??null,args.courseId??null])).rows[0].value;
  const result = {result:{candidates:[{valid:'synthetic-test'}]}};
  assert.equal(await cmd('read',{id:randomUUID()}),null);
  for (let i=0;i<5;i++) {
    const args={id:randomUUID(),kind:'generation',fingerprint:hash(100+i)};
    assert.equal((await cmd('reserve',args)).state,'reserved');
    await assert.rejects(cmd('read',args,other));
    assert.equal((await cmd('ready',{...args,result})).state,'ready');
    assert.equal((await cmd('commit',args)).state,'committed');
    assert.equal((await cmd('commit',args)).state,'committed');
    assert.equal((await cmd('cancel',args)).state,'committed');
    assert.deepEqual((await cmd('read',args)).result,result);
  }
  assert.equal((await cmd('reserve',{id:randomUUID(),kind:'generation',fingerprint:hash(200)})).state,'exhausted');
  assert.equal((await cmd('status')).generation.used,5);
  const saves=[];
  for(let i=0;i<10;i++) {
    const id=randomUUID(), args={id,kind:'save',fingerprint:hash(300+i),courseId:id.replaceAll('-','')}; saves.push(args);
    assert.equal((await cmd('reserve',args)).state,'reserved');
    assert.equal((await cmd('commit',args)).courseId,args.courseId);
    assert.equal((await cmd('reserve',{...args,id:randomUUID()})).state,'existing');
    assert.equal((await cmd('commit',args)).state,'committed');
  }
  assert.equal((await cmd('status')).save.used,10);
  assert.equal((await cmd('status')).save.total,10);
  await cmd('delete_course',saves[0]);
  assert.equal((await cmd('status')).save.used,10);
  assert.equal((await cmd('reserve',{...saves[0],id:randomUUID()})).state,'exhausted');
  await db.exec('update usage_policy set save_limit=11,generation_limit=6');
  assert.equal((await cmd('status')).version,3);
  const cancelled={id:randomUUID(),kind:'generation',fingerprint:hash(600)};
  await cmd('reserve',cancelled); await cmd('cancel',cancelled);
  assert.equal((await cmd('ready',{...cancelled,result})).state,'cancelled');
  assert.equal((await cmd('commit',cancelled)).state,'cancelled');
  assert.equal((await cmd('status')).generation.used,5);
  const pending={...cancelled,id:randomUUID()}; await cmd('reserve',pending);
  await db.exec('update usage_policy set generation_limit=4');
  await cmd('ready',{...pending,result}); assert.equal((await cmd('commit',pending)).state,'exhausted');
  assert.equal((await cmd('status')).generation.available,false);
  assert.equal((await db.query('select count(*)::int n from usage_policy_history')).rows[0].n,4);
  await db.query('insert into account_deletions values($1)',[owner]);
  await assert.rejects(cmd('commit',pending));
  await db.query('delete from auth.users where id=$1',[owner]);
  assert.equal((await db.query('select count(*)::int n from usage_operations where owner_id=$1',[owner])).rows[0].n,0);
  const rejoined=randomUUID(); await create(rejoined);
  assert.equal(await bind(rejoined,[hash(1)]),subject);
  const retained=await cmd('status',{},rejoined); assert.equal(retained.generation.used,5); assert.equal(retained.save.used,10);
  assert.equal((await cmd('status',{},other)).save.used,0);
  assert.equal(await bind(rejoined,[hash(1),hash(2)]),subject);
  assert.equal((await cmd('status',{},other)).save.used,10);
  await db.exec('set role authenticated');
  await assert.rejects(db.exec('update usage_policy set save_limit=999'));
  await assert.rejects(db.exec('select * from usage_identities'));
  await assert.rejects(cmd('status',{},rejoined));
  await db.exec('reset role');
});

test('withdrawal retention expires orphaned identity hashes and counters, without affecting active owners', { timeout: 60000 }, async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    create table public.account_deletions(owner_id uuid primary key);
    create table public.membership_policies(id text primary key, active boolean, published_at timestamptz);
    create table public.memberships(owner_id uuid, policy_id text, completed_at timestamptz);`);
  const migration = name => db.exec(readFileSync(`supabase/migrations/${name}.sql`, 'utf8'));
  await migration('20261024120000_usage_allowances');

  const hash = n => n.toString(16).padStart(64, '0');
  const owner = async () => {
    const id = randomUUID();
    await db.query('insert into auth.users values ($1)', [id]);
    return id;
  };
  const bind = async (id, ...hashes) => (await db.query(
    'select public.bind_usage_subject($1, $2) as id', [id, hashes])).rows[0].id;
  const withdraw = id => db.query('delete from auth.users where id = $1', [id]);
  const subject = async id => (await db.query(
    'select generation_used::int, save_used::int, purge_after from public.usage_subjects where id = $1', [id])).rows[0];
  const purge = async () => (await db.query('select public.purge_withdrawn_usage_subjects() as count')).rows[0].count;
  await db.exec('create table public.membership_consents(owner_id uuid not null)');
  const legacyOwner = await owner();
  const legacy = await bind(legacyOwner, hash(1));
  await withdraw(legacyOwner);
  await migration('20261202113000_usage_retention');
  await migration('20261202113200_social_rejoin_cooldown');

  const first = await owner();
  const second = await owner();
  const retained = await bind(first, hash(2), hash(3));
  assert.equal(await bind(second, hash(2)), retained);
  await db.query('update public.usage_subjects set generation_used = 3, save_used = 4 where id = $1', [retained]);
  await withdraw(first);
  assert.equal((await subject(retained)).purge_after, null, 'an active linked owner prevents the retention clock');
  await withdraw(second);
  const window = await db.query(`select purge_after between now() + interval '364 days'
    and now() + interval '367 days' as expires_in_one_year from public.usage_subjects where id = $1`, [retained]);
  assert.equal(window.rows[0].expires_in_one_year, true);
  await migration('20261203100000_shorten_withdrawn_usage_retention');
  const retention = async id => (await db.query(`select
    extract(epoch from purge_after - rejoin_after) / 86400 = 83 as expires_after_ninety_days,
    rejoin_after > now() + interval '6 days' as cooldown_unchanged
    from public.usage_subjects where id = $1`, [id])).rows[0];
  assert.deepEqual(await retention(retained), {
    expires_after_ninety_days: true, cooldown_unchanged: true,
  }, 'existing withdrawal is shortened using the original withdrawal time');

  assert.equal(await purge(), 1, 'preexisting orphan with no deletion date is eligible');
  assert.equal(await subject(legacy), undefined);
  const returning = await owner();
  await assert.rejects(bind(returning, hash(3)), error =>
    error.code === 'PT409' && error.message === 'rejoin_cooldown' &&
    Date.parse(error.detail) > Date.now() + 6 * 86400000);
  await assert.rejects(db.query('insert into public.membership_consents values ($1)', [returning]),
    /signup_identity_required/);
  const independent = await owner();
  await bind(independent, hash(5));
  await db.query('insert into public.membership_consents values ($1)', [independent]);
  await db.query('update public.usage_subjects set rejoin_after = now() where id = $1', [retained]);
  assert.equal(await bind(returning, hash(3)), retained);
  await db.query('insert into public.membership_consents values ($1)', [returning]);
  assert.deepEqual(await subject(retained), { generation_used: 3, save_used: 4, purge_after: null });
  await withdraw(returning);

  const other = await owner();
  const otherSubject = await bind(other, hash(4));
  await withdraw(other);
  assert.deepEqual(await retention(otherSubject), {
    expires_after_ninety_days: true, cooldown_unchanged: true,
  }, 'new withdrawals retain usage for 90 days and still block rejoining for 7 days');
  await db.query("update public.usage_subjects set purge_after = now() where id in ($1, $2)", [retained, otherSubject]);
  const newOwner = await owner();
  const renewed = await bind(newOwner, hash(2));
  assert.notEqual(renewed, retained, 'expired history cannot be rebound even before cron');
  assert.deepEqual(await subject(renewed), { generation_used: 0, save_used: 0, purge_after: null });
  assert.equal(await purge(), 1);
  assert.equal(await purge(), 0, 'repeated purge is safe');
  assert.equal(await subject(otherSubject), undefined);
  assert.deepEqual((await db.query('select identity_hash from public.usage_identities order by identity_hash')).rows,
    [{ identity_hash: hash(2) }, { identity_hash: hash(5) }]);

  for (const role of ['anon', 'authenticated', 'service_role']) {
    const rights = (await db.query(`select
      has_function_privilege($1, 'public.purge_withdrawn_usage_subjects()', 'EXECUTE') as purge,
      has_function_privilege($1, 'public.bind_usage_subject_unchecked_retention(uuid,text[])', 'EXECUTE') as bypass,
      has_function_privilege($1, 'public.bind_usage_subject(uuid,text[])', 'EXECUTE') as bind`, [role])).rows[0];
    assert.deepEqual(rights, { purge: false, bypass: false, bind: role === 'service_role' });
  }
});
