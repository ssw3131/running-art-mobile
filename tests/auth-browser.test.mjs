import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createIsolatedAuthBrowser } from '../src/modules/auth/browser-session.ts';
const require = createRequire(import.meta.url);
const patch = require('../scripts/patch-expo-web-browser.cjs');

test('Android opens each login attempt privately in the capability-checked browser and preserves callback/cancel results', async () => {
 let checks = 0; const opened = [];
 const open = createIsolatedAuthBrowser({ platform: 'android', isolatedBrowserPackage: async () => { checks++; return 'com.android.chrome'; },
  open: async (...args) => { opened.push(args); return opened.length === 1 ? { type: 'cancel' } : { type: 'success', url: 'runningart://auth/callback?code=test' }; } });
 assert.deepEqual(await open('https://auth.invalid/authorize?code_challenge=test', 'runningart://auth/callback'), { type: 'cancel' });
 assert.equal((await open('https://auth.invalid/authorize?code_challenge=new', 'runningart://auth/callback')).type, 'success');
 assert.equal(checks, 2);
 assert.deepEqual(opened.map(x => x[2]), Array(2).fill({ browserPackage: 'com.android.chrome', preferEphemeralSession: true }));
 assert.match(opened[1][0], /code_challenge=new/);
 assert.equal(opened[1][1], 'runningart://auth/callback');
});
test('unsupported or missing native capability never silently opens a shared browser', async () => {
 for (const resolve of [async () => null, async () => { throw new Error('missing native method'); }]) {
  let opened = 0;
  const open = createIsolatedAuthBrowser({ platform: 'android', isolatedBrowserPackage: resolve, open: async () => { opened++; return { type: 'opened' }; } });
  await assert.rejects(open('https://auth.invalid', 'runningart://auth/callback'), /Chrome/);
  assert.equal(opened, 0);
 }
});
test('iOS requests the system private authentication session without querying Android browsers', async () => {
 const open = createIsolatedAuthBrowser({ platform: 'ios', isolatedBrowserPackage: async () => { throw Error('must not query'); },
  open: async (_url, _redirect, options) => { assert.deepEqual(options, { preferEphemeralSession: true }); return { type: 'cancel' }; } });
 assert.deepEqual(await open('https://auth.invalid', 'runningart://auth/callback'), { type: 'cancel' });
});
test('pinned native patch reproduces exactly, remains idempotent and refuses upstream drift', () => {
 for (const spec of patch.specs) {
  const current = readFileSync(new URL('../node_modules/expo-web-browser/' + spec.path, import.meta.url), 'utf8');
  let original = current;
  for (const [before, after] of [...spec.replacements].reverse()) original = original.replace(after, before);
  const result = patch.patchSource(spec.path, original);
  assert.equal(result, current);
  assert.equal(patch.patchSource(spec.path, result), result);
  assert.throws(() => patch.patchSource(spec.path, original + '\n// upstream change'), /Review upstream/);
 }
 const config = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
 assert.ok(config.expo.autolinking.android.buildFromSource.includes('expo-web-browser'));
 assert.match(config.scripts.postinstall, /patch-expo-web-browser/);
});
