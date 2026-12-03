import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const hash = value => createHash('sha256').update(value).digest('hex');
const db = new PGlite();
const query = async (sql, args = []) => (await db.query(sql, args)).rows;
const value = async (sql, args) => (await query(sql, args))[0].value;
const migrate = async name => db.exec(await readFile(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8'));

async function member() {
  const owner = randomUUID();
  await query('insert into auth.users values($1)', [owner]);
  await query("insert into memberships values($1,'qa',now())", [owner]);
  const subject = await value('select bind_usage_subject($1,$2) value', [owner, [hash(owner)]]);
  return { owner, subject };
}
function order(pack = 'basic', date = '2026-11-28T01:00:00Z') {
  return { token: hash(randomUUID()), product: 'qa_' + pack, pack, date, state: 'verified', consumed: false, box: 'synthetic-sealed:' + randomUUID() };
}
function deliver(owner, receipt) {
  return value('select billing_deliver_test($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) value',
    [owner, receipt.token, hash(owner), receipt.product, receipt.pack, receipt.state, receipt.date, null, receipt.consumed, receipt.box]);
}
function usage(owner, action, op = {}) {
  return value('select usage_command($1,$2,$3,$4,$5,$6,$7) value',
    [owner, action, op.id ?? null, op.kind ?? null, op.fingerprint ?? null, op.result ?? null, op.courseId ?? null]);
}
function operation(kind) {
  const id = randomUUID();
  return { id, kind, fingerprint: hash(id), courseId: id.replaceAll('-', '') };
}
async function spend(owner, kind) {
  const op = operation(kind);
  assert.equal((await usage(owner, 'reserve', op)).state, 'reserved');
  if (kind === 'generation') {
    const result = { result: { candidates: [{ id: 'one' }, { id: 'two' }] } };
    assert.equal((await usage(owner, 'ready', { ...op, result })).state, 'ready');
  }
  assert.equal((await usage(owner, 'commit', op)).state, 'committed');
  return op;
}
const history = owner => value('select billing_purchase_history($1) value', [owner]);
const proof = async (owner, id) => (await history(owner)).purchases.find(p => p.purchaseId === id);
let legacy, legacyOp;
before(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    create table account_deletions(owner_id uuid primary key references auth.users(id) on delete cascade);
    create table membership_policies(id text primary key,active boolean,published_at timestamptz);
    create table memberships(owner_id uuid primary key references auth.users(id) on delete cascade,policy_id text,completed_at timestamptz);
    grant select on account_deletions,memberships,membership_policies to service_role;
    insert into membership_policies values('qa',true,now());`);
  for (const file of ['20261024120000_usage_allowances.sql', '20261107020000_account_generation_credits.sql',
    '20261121075848_save_limit_ten.sql', '20261122070123_billing_receipt_foundation.sql']) await migrate(file);
  legacy = await member();
  await query('update usage_subjects set save_used=12,generation_used=4 where id=$1', [legacy.subject]);
  legacyOp = operation('generation');
  assert.equal((await usage(legacy.owner, 'reserve', legacyOp)).state, 'reserved');
  await migrate('20261128151549_play_test_grants.sql');
  await migrate('20261202113300_generation_result_expiry.sql');
});
after(() => db.close());

test('test purchase delivery is atomic, recoverable by history, and repeatable per distinct token', async () => {
  const { owner } = await member(), original = order();
  const pending = await deliver(owner, { ...original, state: 'pending', date: null });
  assert.equal(pending.deliveryState, 'not_granted');
  await assert.rejects(deliver(owner, { ...original, box: null }), /invalid_receipt/);
  assert.equal((await proof(owner, pending.purchaseId)).state, 'pending', 'failed grant rolls back verification too');
  await deliver(owner, original); // Caller lost the response after commit.
  const retries = await Promise.all(Array.from({ length: 8 }, () => deliver(owner, original)));
  assert.ok(retries.every(r => r.purchaseId === pending.purchaseId));
  const restored = await proof(owner, pending.purchaseId);
  assert.deepEqual(restored.grant, { priceKrw: 1900, generation: 10, save: 20, remainingGeneration: 10, remainingSave: 20 });
  assert.equal((await history(owner)).purchases.length, 1);
  const another = await deliver(owner, order());
  assert.notEqual(another.purchaseId, pending.purchaseId);
  assert.equal((await history(owner)).purchases.length, 2);
  assert.deepEqual((await usage(owner, 'status')).generation, { used: 0, total: 25, available: true });
  const foreign = await member();
  await assert.rejects(deliver(foreign.owner, original), /purchase_owner/);
  assert.equal((await history(foreign.owner)).purchases.length, 0);
  const alreadyConsumed = { ...order(), consumed: true };
  await assert.rejects(deliver(owner, alreadyConsumed), /consumed_purchase_unknown/);
  const beforePurchase = order();
  await deliver(owner, { ...beforePurchase, state: 'cancelled', date: null });
  assert.equal((await deliver(owner, beforePurchase)).deliveryState, 'not_granted');
});

test('store consumption is leased after delivery and retries can reconcile an already consumed order', async () => {
  const { owner } = await member(), original = order('expanded');
  const granted = await deliver(owner, original);
  assert.deepEqual([granted.grant.generation, granted.grant.save, granted.grant.priceKrw], [60, 120, 4900]);
  const claim = () => query('select * from billing_claim_consumption($1)', [granted.purchaseId]);
  assert.equal((await claim())[0].token_box, original.box);
  assert.deepEqual(await claim(), [], 'leased job must not be immediately redelivered');
  await query("update billing_purchase_receipts set consume_after=now()-interval '1 second' where id=$1", [granted.purchaseId]);
  assert.equal((await claim()).length, 1, 'interrupted worker can recover');
  assert.deepEqual(await deliver(owner, { ...original, consumed: true }), granted);
  await query('select billing_finish_consumption($1,false)', [granted.purchaseId]);
  assert.deepEqual(await claim(), []);
  const [stored] = await query('select consume_box,consume_after,consumed_at is not null as finished from billing_purchase_receipts where id=$1', [granted.purchaseId]);
  assert.deepEqual(stored, { consume_box: null, consume_after: null, finished: true });
  assert.ok(!JSON.stringify(await history(owner)).includes(original.box));
  assert.ok(!JSON.stringify(await history(owner)).includes(original.token));
});

test('a retry and history keep the original grant price and quantities when the current catalogue differs', async () => {
  const { owner } = await member(), original = order('plus');
  const paid = await deliver(owner, original);
  // Model a purchase that was already granted under an earlier catalogue.
  await query('update billing_purchase_receipts set price_krw=2500,generation_granted=25,save_granted=55 where id=$1', [paid.purchaseId]);
  const previous = { priceKrw: 2500, generation: 25, save: 55, remainingGeneration: 25, remainingSave: 55 };
  assert.deepEqual((await deliver(owner, original)).grant, previous);
  assert.deepEqual((await proof(owner, paid.purchaseId)).grant, previous);
  const current = await deliver(owner, order('plus'));
  assert.deepEqual(current.grant, { priceKrw: 2900, generation: 30, save: 60, remainingGeneration: 30, remainingSave: 60 });
});

test('free and administrative allowances precede purchases; generation and save charge their own oldest purchase once', async () => {
  const { owner, subject } = await member();
  await query("insert into usage_generation_credits(owner_id,extra_generations,reason) values($1,1,'QA')", [owner]);
  const later = await deliver(owner, order('plus', '2026-11-28T02:00:00Z'));
  const earlier = await deliver(owner, order());
  for (let i = 0; i < 6; i++) await spend(owner, 'generation');
  for (let i = 0; i < 10; i++) await spend(owner, 'save');
  assert.deepEqual((await proof(owner, earlier.purchaseId)).grant, earlier.grant);
  for (let i = 0; i < 10; i++) await spend(owner, 'generation');
  const last = await spend(owner, 'generation');
  assert.equal((await usage(owner, 'read', last)).state, 'committed');
  assert.equal((await usage(owner, 'commit', last)).state, 'committed');
  assert.equal((await proof(owner, earlier.purchaseId)).grant.remainingGeneration, 0);
  assert.equal((await proof(owner, later.purchaseId)).grant.remainingGeneration, 29);
  const saved = await spend(owner, 'save');
  assert.equal((await usage(owner, 'reserve', { ...saved, id: randomUUID() })).state, 'existing');
  assert.equal((await usage(owner, 'commit', saved)).courseId, saved.courseId);
  assert.equal((await proof(owner, earlier.purchaseId)).grant.remainingSave, 19);
  const parallelSave = operation('save');
  const sameSnapshot = { ...operation('save'), fingerprint: parallelSave.fingerprint };
  assert.equal((await usage(owner, 'reserve', parallelSave)).state, 'reserved');
  assert.equal((await usage(owner, 'reserve', sameSnapshot)).state, 'reserved');
  assert.equal((await usage(owner, 'commit', parallelSave)).state, 'committed');
  assert.equal((await usage(owner, 'commit', sameSnapshot)).courseId, parallelSave.courseId);
  assert.equal((await proof(owner, earlier.purchaseId)).grant.remainingSave, 18);
  assert.equal((await proof(owner, later.purchaseId)).grant.remainingSave, 60);
  assert.deepEqual((await query('select generation_used,save_used from usage_subjects where id=$1', [subject]))[0],
    { generation_used: 6, save_used: 10 }, 'paid spending cannot change the lifetime free counters');
});

test('last grant credit survives cancellation and expiry; only one outstanding reservation can spend it', async () => {
  const { owner, subject } = await member();
  await query('update usage_subjects set generation_used=5 where id=$1', [subject]);
  const paid = await deliver(owner, order());
  for (let i = 0; i < 9; i++) await spend(owner, 'generation');
  const [first, second] = [operation('generation'), operation('generation')];
  const [a,b] = await Promise.all([usage(owner, 'reserve', first), usage(owner, 'reserve', second)]);
  const winner = a.state === 'reserved' ? first : second;
  assert.deepEqual([a.state, b.state].sort(), ['exhausted', 'reserved']);
  await assert.rejects(usage(owner, 'ready', { ...winner, result: { result: { candidates: [] } } }), /empty_result/);
  assert.equal((await usage(owner, 'cancel', winner)).state, 'cancelled');
  const expired = operation('generation');
  assert.equal((await usage(owner, 'reserve', expired)).state, 'reserved');
  await query("update usage_operations set expires_at=now()-interval '1 second' where id=$1", [expired.id]);
  assert.equal((await usage(owner, 'commit', expired)).state, 'cancelled');
  assert.equal((await proof(owner, paid.purchaseId)).grant.remainingGeneration, 1);
  await spend(owner, 'generation');
  assert.equal((await usage(owner, 'reserve', operation('generation'))).state, 'exhausted');
  assert.equal((await proof(owner, paid.purchaseId)).grant.remainingGeneration, 0);
});

test('pre-migration counters and reservations stay free, including over-limit save histories', async () => {
  const { owner } = legacy;
  const before = await usage(owner, 'status');
  assert.deepEqual(before.save, { used: 12, total: 10, available: false });
  assert.equal((await usage(owner, 'read', legacyOp)).state, 'reserved');
  const paid = await deliver(owner, order());
  assert.deepEqual((await usage(owner, 'status')).save, { used: 12, total: 32, available: true });
  await usage(owner, 'ready', { ...legacyOp, result: { result: { candidates: [1] } } });
  await usage(owner, 'commit', legacyOp);
  assert.equal((await proof(owner, paid.purchaseId)).grant.remainingGeneration, 10);
  await spend(owner, 'save');
  assert.equal((await proof(owner, paid.purchaseId)).grant.remainingSave, 19);
});

test('a store cancellation discovered by the consume worker invalidates reserved rights', async () => {
  const { owner, subject } = await member();
  await query('update usage_subjects set save_used=10 where id=$1', [subject]);
  const original = order(), paid = await deliver(owner, original), op = operation('save');
  assert.equal((await usage(owner, 'reserve', op)).state, 'reserved');
  await query('select billing_finish_consumption($1,true)', [paid.purchaseId]);
  assert.equal((await proof(owner, paid.purchaseId)).state, 'cancelled');
  assert.deepEqual((await usage(owner, 'status')).save, { used: 10, total: 10, available: false });
  assert.equal((await usage(owner, 'commit', op)).state, 'cancelled');
  assert.equal((await deliver(owner, original)).state, 'cancelled', 'stale store response cannot restore rights');
  assert.equal((await usage(owner, 'reserve', operation('save'))).state, 'exhausted');
  assert.deepEqual(await query('select * from billing_claim_consumption($1)', [paid.purchaseId]), []);
});

test('generation result expires before cleanup while paid usage, retry receipts and saved courses survive', async () => {
  const { owner, subject } = await member();
  const purchase = await deliver(owner, order());
  const initialUsage = (await usage(owner, 'status')).generation.used;
  await query('update usage_subjects set generation_used=5 where id=$1', [subject]);
  assert.equal(initialUsage, 0);
  const { owner: other } = await member();
  const expired = await spend(owner, 'generation');
  const fresh = await spend(owner, 'generation');
  const saved = await spend(owner, 'save');
  const foreign = await spend(other, 'generation');
  const savedBefore = await usage(owner, 'read', saved);
  assert.ok((await usage(owner, 'read', expired)).result);
  assert.ok(await value(`select expires_at between now() + interval '23 hours 59 minutes'
    and now() + interval '24 hours' as value from usage_operations where id=$1`, [expired.id]));

  await query('update usage_operations set expires_at=now() where id in ($1,$2)', [expired.id, saved.id]);
  assert.ok(await value('select result is not null as value from usage_operations where id=$1', [expired.id]));
  for (const action of ['read', 'reserve', 'ready', 'commit', 'cancel']) {
    const op = await usage(owner, action, expired);
    assert.equal(op.state, 'committed');
    assert.equal(op.result, null);
    assert.equal(op.resultExpired, true);
  }
  await assert.rejects(usage(other, 'read', expired), /operation_owner/);
  assert.equal(await value('select purge_expired_generation_results() as value'), 1);
  assert.equal(await value('select purge_expired_generation_results() as value'), 0);
  assert.equal(await value('select result as value from usage_operations where id=$1', [expired.id]), null);
  assert.ok((await usage(owner, 'read', fresh)).result);
  assert.ok((await usage(other, 'read', foreign)).result);
  assert.equal((await usage(owner, 'read', saved)).courseId, savedBefore.courseId);
  assert.equal((await usage(owner, 'status')).generation.used, 7);
  assert.equal((await usage(owner, 'status')).save.used, 1);
  assert.equal((await proof(owner, purchase.purchaseId)).grant.remainingGeneration, 8);
  assert.equal((await usage(owner, 'reserve', expired)).resultExpired, true);

  for (const role of ['anon', 'authenticated', 'service_role']) {
    assert.equal(await value(`select has_function_privilege($1,
      'public.purge_expired_generation_results()', 'EXECUTE') as value`, [role]), false);
    assert.equal(await value(`select has_function_privilege($1,
      'public.usage_command_unchecked_result_expiry(uuid,text,uuid,text,text,jsonb,text)', 'EXECUTE') as value`, [role]), false);
  }
});
