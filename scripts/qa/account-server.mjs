// Local PostgreSQL/WASM policy verification. This never contacts hosted Supabase.
// Installed reproducibly by npm ci; no private cache dependency.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
try {
  // Minimal Supabase schema contract. Real Auth, Storage API/bytes and multi-session
  // advisory-lock interleavings remain hosted/disposable-account integration work.
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create schema storage;
    grant usage on schema public,auth,storage to anon,authenticated,service_role;
    create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}'::jsonb,updated_at timestamptz);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid default gen_random_uuid(),bucket_id text references storage.buckets(id),name text,unique(bucket_id,name));
    alter table storage.objects enable row level security;
    grant select,insert,update,delete on storage.objects to anon,authenticated,service_role;
    create function storage.foldername(name text) returns text[] language sql immutable as
      $$ select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
  `);
  for (const migration of ['20261003023000_personal_records.sql', '20261003111300_account_deletion.sql', '20261005040000_profile_photos.sql']) {
    await db.exec(await readFile(new URL(`../../supabase/migrations/${migration}`, import.meta.url), 'utf8'));
  }
  const results = await db.exec(await readFile(new URL('../../supabase/tests/account_deletion.sql', import.meta.url), 'utf8'));
  const report = results.flatMap(r => r.rows).find(r => r.account_deletion_verification)?.account_deletion_verification;
  assert.ok(report?.startsWith('PASS:'));
  assert.equal((await db.query('select count(*)::int as count from auth.users')).rows[0].count, 0, 'fixtures rolled back');
  console.log(report);
  const photoResults = await db.exec(await readFile(new URL('../../supabase/tests/profile_photos.sql', import.meta.url), 'utf8'));
  const photoReport = photoResults.flatMap(r => r.rows).find(r => r.profile_photo_verification)?.profile_photo_verification;
  assert.ok(photoReport?.startsWith('PASS:'));
  assert.equal((await db.query('select count(*)::int as count from auth.users')).rows[0].count, 0, 'photo fixtures rolled back');
  console.log(photoReport);
  // Exercise upgrade from an existing Auth account before adding S1 tables.
  const legacyOwner = '99999999-9999-4999-8999-999999999999';
  await db.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)', [legacyOwner, 'legacy@example.invalid', JSON.stringify({ runpen_nickname: '기존 계정', unrelated: 'keep' })]);
  const before = (await db.query('select * from auth.users where id=$1', [legacyOwner])).rows;
  await db.exec(await readFile(new URL('../../supabase/migrations/20261013003500_membership_consent.sql', import.meta.url), 'utf8'));
  assert.deepEqual((await db.query('select * from auth.users where id=$1', [legacyOwner])).rows, before, 'upgrade preserves Auth identity and metadata');
  assert.equal((await db.query('select completed_at from public.memberships where owner_id=$1', [legacyOwner])).rows[0].completed_at, null, 'legacy account migrates pending, not auto-consented');
  await db.exec("insert into public.membership_policies(id,terms_body,privacy_body,active) values('qa-legacy','QA','QA',true)");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [legacyOwner]);
  const oldArgs = [legacyOwner, 'qa-legacy', true, true, '88888888-8888-4888-8888-888888888888'];
  const acceptLegacy = 'select public.accept_membership($1,$2,$3,$4,$5) as member';
  const legacyReceipt = (await db.query(acceptLegacy, oldArgs)).rows[0].member;
  await db.exec(await readFile(new URL('../../supabase/migrations/20261128151525_membership_age_confirmation.sql', import.meta.url), 'utf8'));
  assert.deepEqual((await db.query(acceptLegacy, oldArgs)).rows[0].member, legacyReceipt, 'pre-upgrade successful request can be replayed');
  assert.equal((await db.query('select age_19_confirmed from public.membership_consents where owner_id=$1', [legacyOwner])).rows[0].age_19_confirmed, null);
  console.log('PASS: existing member retains original signup with unknown age confirmation');
  await db.query('delete from auth.users where id=$1', [legacyOwner]);
  await db.exec("delete from public.membership_policies where id='qa-legacy'");
  for (const migration of ['20261024120000_usage_allowances.sql', '20261202113000_usage_retention.sql', '20261202113200_social_rejoin_cooldown.sql']) {
    await db.exec(await readFile(new URL(`../../supabase/migrations/${migration}`, import.meta.url), 'utf8'));
  }
  const signupResults = await db.exec(await readFile(new URL('../../supabase/tests/membership.sql', import.meta.url), 'utf8'));
  const signupReport = signupResults.flatMap(r => r.rows).find(r => r.membership_verification)?.membership_verification;
  assert.ok(signupReport?.startsWith('PASS:')); console.log(signupReport);
  assert.equal((await db.query('select count(*)::int as count from auth.users')).rows[0].count, 0, 'signup fixtures rolled back');
  console.log('PASS: synthetic fixtures rolled back; no hosted connection');
  await db.exec(await readFile(new URL('../../supabase/migrations/20261014003000_service_support.sql', import.meta.url), 'utf8'));
  const supportResults = await db.exec(await readFile(new URL('../../supabase/tests/service_support.sql', import.meta.url), 'utf8'));
  const supportReport = supportResults.flatMap(r => r.rows).find(r => r.service_support_verification)?.service_support_verification;
  assert.ok(supportReport?.startsWith('PASS:')); console.log(supportReport);
  assert.equal((await db.query('select count(*)::int as count from auth.users')).rows[0].count, 0, 'support fixtures rolled back');
  await db.exec(await readFile(new URL('../../supabase/migrations/20261120234216_private_inquiry_board.sql', import.meta.url), 'utf8'));
  const boardResults = await db.exec(await readFile(new URL('../../supabase/tests/inquiry_board.sql', import.meta.url), 'utf8'));
  const boardReport = boardResults.flatMap(r => r.rows).find(r => r.inquiry_board_verification)?.inquiry_board_verification;
  assert.ok(boardReport?.startsWith('PASS:')); console.log(boardReport);
} finally { await db.close(); }

// Independent location-ledger fixtures run in their own disposable database.
await import('./test_location_consent_server.mjs');
