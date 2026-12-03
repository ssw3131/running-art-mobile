import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isolatedSupabase } from '../../scripts/qa/isolated-supabase.mjs';
import { createMembershipRemote } from '../../src/modules/membership/remote.ts';
import { billingIntegration } from '../helpers/billing-integration.mjs';
import { purchaseTokenHash, billingAccountId } from '../../supabase/functions/_shared/billing-model.ts';

const { admin, client: createIsolatedClient } = isolatedSupabase();

// Sequential in this file: both scenarios temporarily activate their own membership policy.
test('DB-BILLING-01: real PostgreSQL concurrent receipts, cancellation and deletion barrier', billingIntegration);

test('DB-SIGNUP-01: real Auth pending state, concurrent RPC receipt, account isolation and cascade', async t => {
  const users = [], clients = [], policyId = `qa-${randomUUID()}`;
  t.after(async () => {
    for (const client of clients) await client.auth.signOut();
    for (const id of users) { const result = await admin.auth.admin.deleteUser(id); assert.equal(result.error, null); }
    assert.equal((await admin.from('membership_policies').delete().eq('id', policyId)).error, null);
  });
  assert.equal((await admin.from('membership_policies').insert({ id: policyId, terms_body: 'QA only — not published product terms', privacy_body: 'QA only — synthetic accounts', active: true })).error, null);
  for (let i = 0; i < 2; i++) {
    const email = `qa-signup-${randomUUID()}@example.invalid`, password = randomUUID() + 'Aa!9';
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { runpen_nickname: '보존할 이름', unrelated: 'keep' } });
    assert.equal(error, null); users.push(data.user.id);
    const client = createIsolatedClient();
    assert.equal((await client.auth.signInWithPassword({ email, password })).error, null); clients.push(client);
  }
  const remote = createMembershipRemote(clients[0]), other = createMembershipRemote(clients[1]);
  assert.equal((await remote.policy()).id, policyId);
  assert.equal((await remote.membership(users[0])).completedAt, null);
  const request = { owner: users[0], policyId, terms: true, privacy: true, ageConfirmed: true, requestId: randomUUID() };
  await assert.rejects(remote.accept({ ...request, privacy: false }));
  await assert.rejects(remote.accept({ ...request, ageConfirmed: false }));
  const legacy = await clients[0].rpc('accept_membership', {
    p_owner: users[0], p_policy_id: policyId, p_terms: true, p_privacy: true, p_request_id: request.requestId,
  });
  assert.equal(legacy.error?.message, 'Age confirmation required');
  await assert.rejects(remote.accept(request), error => error.message === 'signup_identity_required');
  assert.equal((await admin.rpc('bind_usage_subject', { p_owner: users[0], p_hashes: [await purchaseTokenHash(users[0])] })).error, null);
  const results = await Promise.all([remote.accept(request), remote.accept(request), remote.accept({ ...request, requestId: randomUUID() })]);
  assert.deepEqual(results[0], results[1], 'concurrent requests return one receipt');
  assert.deepEqual(results[0], results[2], 'two devices receive the same signup time');
  // Drop the first successful response, then replay the same persisted request.
  assert.deepEqual(await remote.accept(request), results[0]);
  const receipts = await clients[0].from('membership_consents').select('*');
  assert.equal(receipts.error, null); assert.equal(receipts.data.length, 1);
  assert.equal(receipts.data[0].age_19_confirmed, true);
  assert.equal(receipts.data[0].policy_id, policyId);
  assert.equal(Date.parse(receipts.data[0].consented_at), Date.parse(results[0].completedAt));
  assert.equal((await clients[1].from('membership_consents').select('*')).data.length, 0);
  await assert.rejects(other.membership(users[0])); await assert.rejects(other.accept(request));
  assert.ok((await clients[0].from('memberships').update({ completed_at: null }).eq('owner_id', users[0])).error);
  const account = await admin.auth.admin.getUserById(users[0]);
  assert.equal(account.data.user.user_metadata.runpen_nickname, '보존할 이름'); assert.equal(account.data.user.user_metadata.unrelated, 'keep');
  const anonymous = createMembershipRemote(createIsolatedClient());
  await assert.rejects(anonymous.accept(request));
  const id = users.shift();
  assert.equal((await admin.auth.admin.deleteUser(id)).error, null);
  assert.equal((await admin.from('membership_consents').select('*').eq('owner_id', id)).data.length, 0);
  assert.equal((await admin.from('memberships').select('*').eq('owner_id', id)).data.length, 0);
});

test('DB-BILLING-02: concurrent test grants and last-credit reservations use independent PostgreSQL transactions', async t => {
  const policyId = 'grant-qa-' + randomUUID();
  const rpc = async (name, args) => {
    const { data, error } = await admin.rpc(name, args);
    assert.equal(error, null, name + ': ' + (error?.message ?? ''));
    return data;
  };
  assert.equal((await admin.from('membership_policies').insert({
    id: policyId, terms_body: 'QA only', privacy_body: 'Synthetic accounts', active: true,
  })).error, null);
  let owner;
  const client = createIsolatedClient();
  t.after(async () => {
    await client.auth.signOut();
    if (owner) assert.equal((await admin.auth.admin.deleteUser(owner)).error, null);
    assert.equal((await admin.from('membership_policies').delete().eq('id', policyId)).error, null);
  });
  const email = 'qa-grant-' + randomUUID() + '@example.invalid', password = randomUUID() + 'Aa!9';
  const { data: account, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(error, null);
  owner = account.user.id;
  assert.equal((await client.auth.signInWithPassword({ email, password })).error, null);
  const subject = await rpc('bind_usage_subject', { p_owner: owner, p_hashes: [await purchaseTokenHash(owner)] });
  await createMembershipRemote(client).accept({ owner, policyId, terms: true, privacy: true, ageConfirmed: true, requestId: randomUUID() });
  const fingerprint = await purchaseTokenHash(randomUUID());
  const purchase = {
    p_owner: owner, p_token_hash: fingerprint, p_account_id: await billingAccountId(owner, 'isolated-concurrent-test-purchase-key'),
    p_product_id: 'qa_basic', p_pack_id: 'basic', p_state: 'verified', p_purchased_at: '2026-11-28T01:00:00Z',
    p_order_id: null, p_consumed: false, p_box: 'synthetic-test-box:' + randomUUID(),
  };
  const returned = await Promise.all(Array.from({ length: 12 }, () => rpc('billing_deliver_test', purchase)));
  assert.ok(returned.every(r => r.purchaseId === returned[0].purchaseId && r.grant.generation === 10));
  const history = () => rpc('billing_purchase_history', { p_owner: owner });
  assert.equal((await history()).purchases.length, 1);
  const command = (action, args = {}) => rpc('usage_command', { p_owner: owner, p_action: action, ...args });
  assert.equal((await command('status')).generation.total, 15);
  // Prepare a member with exhausted free allowance, then use nine of the ten paid
  // generation rights through the real reserve -> ready -> commit entry points.
  assert.equal((await admin.from('usage_subjects').update({ generation_used: 5 }).eq('id', subject)).error, null);
  const reservation = () => ({ p_id: randomUUID(), p_kind: 'generation', p_fingerprint: fingerprint });
  for (let i = 0; i < 9; i++) {
    const op = reservation();
    assert.equal((await command('reserve', op)).state, 'reserved');
    await command('ready', { p_id: op.p_id, p_result: { result: { candidates: [1] } } });
    assert.equal((await command('commit', { p_id: op.p_id })).state, 'committed');
  }
  const operations = Array.from({ length: 12 }, reservation);
  const results = await Promise.all(operations.map(op => command('reserve', op)));
  assert.equal(results.filter(op => op.state === 'reserved').length, 1);
  assert.equal(results.filter(op => op.state === 'exhausted').length, 11);
  const winner = operations[results.findIndex(op => op.state === 'reserved')];
  await command('ready', { p_id: winner.p_id, p_result: { result: { candidates: [1] } } });
  const commits = await Promise.all(Array.from({ length: 4 }, () => command('commit', { p_id: winner.p_id })));
  assert.ok(commits.every(op => op.state === 'committed'));
  assert.equal((await history()).purchases[0].grant.remainingGeneration, 0);
  assert.deepEqual((await command('status')).generation, { used: 15, total: 15, available: false });
});
