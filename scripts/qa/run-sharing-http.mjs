// Read-only anonymous checks. Never publishes, reads, or modifies a real route.
import assert from 'node:assert/strict';
import { authConfig } from '../../src/modules/auth/config.ts';
const config = authConfig(process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
if (!config) throw new Error('Public Supabase configuration required');
const headers = { apikey: config.key, 'Content-Type': 'application/json' };
const request = (path, init = {}) => fetch(`${config.url}/rest/v1/${path}`, { ...init, headers, signal: AbortSignal.timeout(20000), redirect: 'error' });
const missing = await request('rpc/read_run_share', { method: 'POST', body: JSON.stringify({ p_token: 'invalid' }) });
assert.equal(missing.status, 404);
assert.equal((await missing.json()).code, 'PGRST202');
const shares = await request('run_shares?select=token&limit=0');
assert.equal(shares.status, 404);
assert.equal((await shares.json()).code, 'PGRST205');
const privateRecords = await request('personal_records?select=record_id&limit=0');
assert.ok([401, 403].includes(privateRecords.status));
console.log('PASS: retired public reader and table are absent; anonymous private record access is denied');
