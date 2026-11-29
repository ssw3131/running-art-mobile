import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const migrations = new URL('../../supabase/migrations/', import.meta.url);
const retirements = (await readdir(migrations)).filter(name => /^\d+_retire_public_run_links\.sql$/.test(name));
assert.equal(retirements.length, 1, 'Expected one migration retiring public run links');
const retirement = await readFile(new URL(retirements[0], migrations), 'utf8');
const contract = await readFile(new URL('../../supabase/tests/run_shares.sql', import.meta.url), 'utf8');
const db = new PGlite();

async function checkContract() {
  const results = await db.exec(contract);
  assert.ok(results.flatMap(result => result.rows).some(row => row.run_sharing_verification?.startsWith('PASS:')));
}

async function privateData() {
  const rows = async sql => (await db.query(sql)).rows;
  return {
    users: await rows('select * from auth.users order by id'),
    records: await rows('select * from public.personal_records order by owner_id, kind, record_id'),
    files: await rows('select * from storage.objects order by id'),
    buckets: await rows('select * from storage.buckets order by id'),
  };
}

try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage;
    grant usage on schema public,auth,storage to anon,authenticated,service_role;
    create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid default gen_random_uuid(),bucket_id text references storage.buckets(id),name text,unique(bucket_id,name));
    alter table storage.objects enable row level security;
    grant select,insert,update,delete on storage.objects to anon,authenticated,service_role;
    create function storage.foldername(name text) returns text[] language sql immutable as $$select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1]$$;`);
  for (const name of ['20261003023000_personal_records.sql','20261003111300_account_deletion.sql']) {
    await db.exec(await readFile(new URL(name, migrations), 'utf8'));
  }
  const oldSchema = await readFile(new URL('20261004074000_run_shares.sql', migrations), 'utf8');
  await db.exec(oldSchema);
  await db.exec(retirement);
  await checkContract();
  console.log('PASS: fresh database after retirement');

  // Rebuild the historical sharing schema in this disposable database for the upgrade case.
  await db.exec(oldSchema);
  await db.exec(`insert into auth.users(id,email) values
      ('11111111-1111-4111-8111-111111111111','one@example.invalid'),
      ('22222222-2222-4222-8222-222222222222','two@example.invalid');
    insert into public.personal_records(owner_id,kind,record_id,version,mutation_id,summary,payload_path,payload_hash)
    select id, kind, repeat('a',32), 1, repeat('b',32),
           jsonb_build_object('id',repeat('a',32),'status','completed','distanceM',100,'activeMs',10000,'pointCount',2),
           id::text||'/'||kind||'/'||repeat('a',32)||'/'||repeat('c',64)||'.json', repeat('c',64)
    from auth.users cross join (values ('run'),('course')) as kinds(kind);
    insert into storage.objects(bucket_id,name) select 'personal-records',payload_path from public.personal_records;`);
  const before = await privateData();
  assert.equal(before.records.length, 4);
  assert.equal(before.files.length, 4);
  const snapshot = {schemaVersion:1,title:'Synthetic',distanceM:100,activeMs:10000,segments:[[[0,0],[0.001,0]]],planned:null};
  const tokens = [];
  for (const owner of before.users) {
    await db.exec('set role authenticated');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [owner.id]);
    const published = await db.query("select public.publish_run_share(repeat('a',32), $1::jsonb)->>'token' as token", [JSON.stringify(snapshot)]);
    tokens.push(published.rows[0].token);
    await db.exec('reset role');
  }
  assert.equal(new Set(tokens).size, 2);
  await db.exec('set role anon');
  for (const token of tokens) {
    assert.deepEqual((await db.query('select public.read_run_share($1) as snapshot', [token])).rows[0].snapshot, snapshot);
  }
  await db.exec('reset role');

  // A dependency unknown to the migration must roll the whole retirement back.
  await db.exec('create view public.qa_share_dependency as select run_id from public.run_shares');
  await assert.rejects(db.exec(retirement), error => error.code === '2BP01');
  await db.exec('rollback');
  assert.deepEqual((await db.query('select public.read_run_share($1) as snapshot',[tokens[0]])).rows[0].snapshot, snapshot);
  assert.equal((await db.query("select count(*)::int as n from pg_trigger where tgname='personal_run_share_cleanup'")).rows[0].n, 1);
  await db.exec('drop view public.qa_share_dependency');

  for (let attempt = 0; attempt < 2; attempt++) {
    await db.exec(retirement);
    await checkContract();
    for (const token of tokens) {
      await assert.rejects(db.query('select public.read_run_share($1::text)', [token]), error => error.code === '42883');
    }
    assert.deepEqual(await privateData(), before);
  }
  // Existing owners can still back up their own run, using the normal RPC and RLS.
  for (const user of before.users) {
    await db.exec('set role authenticated');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user.id]);
    const own = (await db.query('select * from public.personal_records order by kind')).rows;
    assert.equal(own.length, 2);
    assert.ok(own.every(row => row.owner_id === user.id));
    const files = (await db.query('select name from storage.objects order by name')).rows;
    assert.deepEqual(files.map(file => file.name), own.map(row => row.payload_path));
    const run = own.find(row => row.kind === 'run');
    const updated = await db.query(`select public.commit_personal_record(
      'run',$1,1,repeat('d',32),false,$2::jsonb,$3,$4) as result`,
      [run.record_id, JSON.stringify(run.summary), run.payload_path, run.payload_hash]);
    assert.equal(updated.rows[0].result.record.version, 2);
    await db.exec('reset role');
  }
  console.log('PASS: existing tokens retired, unexpected dependency rolled back, repeat migration safe; private rows, users, bucket and object metadata preserved');
} finally {
  await db.close();
}
