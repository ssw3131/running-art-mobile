import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createAndroidAuthBrowser } from '../src/modules/auth/browser-session.ts';
const require = createRequire(import.meta.url);
const patch = require('../scripts/patch-expo-web-browser.cjs');

const url = 'https://auth.invalid/authorize?code_challenge=test';
const redirect = 'runningart://auth/callback';
const chrome = 'com.android.chrome', samsung = 'com.sec.android.app.sbrowser';
const request = { choose: false, canLaunch: () => true, launching() {} };

function browser(overrides = {}) {
  const calls = [];
  const open = createAndroidAuthBrowser({
    isolatedBrowserPackage: async () => null,
    browsers: async () => ({ browserPackages: [], servicePackages: [] }),
    openTab: async (uri, options) => { calls.push(['tab', uri, options]); return { type: 'opened' }; },
    openExternal: async uri => calls.push(['external', uri]),
    openChooser: async uri => calls.push(['chooser', uri]),
    ...overrides,
  });
  return { open, calls };
}

test('Android checks for private tabs on every login, including after an update', async () => {
  let installed = null;
  const f = browser({ isolatedBrowserPackage: async () => installed });
  await f.open(url, redirect, request);
  installed = chrome;
  await f.open(url, redirect, request);
  assert.deepEqual(f.calls, [['external', url], ['tab', url, { browserPackage: chrome, preferEphemeralSession: true }]]);
});

test('Chrome and Samsung preferred tabs work without private mode, including Chrome disabled', async () => {
  for (const [preferred, packages] of [[samsung, [chrome, samsung]], [chrome, [samsung, chrome]], [null, [samsung]]]) {
    const f = browser({
      isolatedBrowserPackage: async () => { throw Error('missing patch'); },
      browsers: async () => ({ browserPackages: packages, servicePackages: packages, preferredBrowserPackage: preferred }),
    });
    await f.open(url, redirect, request);
    assert.deepEqual(f.calls, [['tab', url, { browserPackage: preferred ?? samsung, preferEphemeralSession: false }]]);
  }
});

test('missing, incomplete and failed discovery allow the normal HTTPS intent', async () => {
  for (const browsers of [async () => { throw Error('probe'); },
    async () => ({ browserPackages: [chrome], preferredBrowserPackage: chrome, servicePackages: [samsung] })]) {
    const f = browser({ browsers });
    assert.equal((await f.open(url, redirect, request)).type, 'opened');
    assert.deepEqual(f.calls, [['external', url]]);
  }
});

test('launch rejection falls back once with the original request, never after cancel or dismiss', async () => {
  for (const type of ['throw', 'cancel', 'dismiss']) {
    const f = browser({ isolatedBrowserPackage: async () => chrome, openTab: async () => {
      if (type === 'throw') throw Error('gone');
      return { type };
    } });
    assert.equal((await f.open(url, redirect, request)).type, type === 'throw' ? 'opened' : type);
    assert.deepEqual(f.calls, type === 'throw' ? [['external', url]] : []);
  }
});

test('manual browser choice bypasses both automatic paths, even with a working default', async () => {
  const f = browser({ isolatedBrowserPackage: async () => chrome });
  await f.open(url, redirect, { ...request, choose: true });
  assert.deepEqual(f.calls, [['chooser', url]]);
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
