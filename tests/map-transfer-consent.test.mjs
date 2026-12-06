import assert from 'node:assert/strict';
import test from 'node:test';
import { mapTransfer, createMapTransferConsent, transferVersion } from '../src/modules/map/transfer-consent.ts';
import { searchPlaces, reverseGeocode } from '../src/modules/map/place-search.ts';
import { loadRegionLabel } from '../src/modules/map/region-label.ts';
import { resolveAchievementRegion } from '../src/modules/achievements/regions.ts';
import { loadTerrain } from '../src/modules/terrain/client.ts';

function memory() {
  let receipt = null, enabled = false;
  return { read: () => receipt, write: value => { receipt = value; }, native: allow => { enabled = allow; }, enabled: () => enabled };
}
test('only a current separate choice opens transfers, isolated by version, subject and session', async () => {
  const gate = createMapTransferConsent(), driver = memory();
  driver.write({subject:'alice', choice:'granted', version:'prior', at:1});
  gate.bind('alice',driver, true);
  assert.equal(gate.snapshot().choice,'unset');
  const prompt = gate.snapshot();
  gate.decide(prompt,true);
  assert.equal(driver.read().version,transferVersion);
  const restarted=createMapTransferConsent();restarted.bind('alice',driver, true);
  assert.equal(restarted.snapshot().choice,'granted');
  restarted.decide(restarted.snapshot(),false);
  gate.suspend();gate.bind('alice',driver, true);
  assert.equal(gate.snapshot().choice,'denied');
  gate.bind('bob',driver, true);
  assert.throws(()=>gate.decide(prompt,true));
  assert.equal(driver.enabled(),false);
  gate.bind('guest',driver, true);gate.decide(gate.snapshot(),true);gate.bind(null,driver, true);gate.bind('guest',driver, true);
  assert.equal(gate.snapshot().choice,'unset');
  const broken={...driver,read:()=>{throw Error('disk');},write:()=>{throw Error('disk');}};
  gate.bind('bob',broken, true);
  assert.throws(()=>gate.decide(gate.snapshot(),true));assert.equal(driver.enabled(),false);
});

test('all shipping HTTP entry points block before consent, after refusal and after withdrawal; queued requests stay cancelled', async t => {
  const point={lat:37,lng:127}, signal=new AbortController().signal, driver=memory();
  const network=t.mock.method(globalThis,'fetch',async ()=>Response.json({features:[]}));
  const actions=()=>Promise.allSettled([searchPlaces('test',point,'qa',signal),reverseGeocode(point,'qa',signal),
    loadRegionLabel(point,'qa',signal),resolveAchievementRegion(point,'qa',signal),loadTerrain([[127,37],[127.01,37.01]],'qa',signal)]);
  mapTransfer.bind('member',driver, false);
  await actions();assert.equal(network.mock.callCount(),0);
  mapTransfer.decide(mapTransfer.snapshot(),false);await actions();assert.equal(network.mock.callCount(),0);
  mapTransfer.decide(mapTransfer.snapshot(),true);
  await actions();assert.equal(network.mock.callCount(),0);assert.equal(driver.enabled(),false);
  mapTransfer.suspend();mapTransfer.bind('member',driver, false);
  assert.equal(mapTransfer.snapshot().choice,'granted');
  await actions();assert.equal(network.mock.callCount(),0);assert.equal(driver.enabled(),false);
  mapTransfer.bind('member',driver, true);
  await searchPlaces('allowed',point,'qa',signal);assert.equal(network.mock.callCount(),1);
  let started,finish,seen;
  const inFlight=new Promise(resolve=>{started=resolve;});
  network.mock.mockImplementation((_url,init)=>{seen=init.signal;started();return new Promise(resolve=>{finish=()=>resolve(Response.json({features:[]}));});});
  const active=loadRegionLabel(point,'qa',signal);await inFlight;
  const queued=loadRegionLabel(point,'qa',signal);
  mapTransfer.bind('member', driver, false);
  assert.equal(seen.aborted,true);
  const blocked=actions();
  mapTransfer.bind('member', driver, true);finish();
  await Promise.allSettled([active,queued,blocked]);
  assert.equal(network.mock.callCount(),2);
  mapTransfer.decide(mapTransfer.snapshot(),false);await actions();assert.equal(network.mock.callCount(),2);
});
