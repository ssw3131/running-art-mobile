import { requireOptionalNativeModule } from 'expo-modules-core';
import * as SecureStore from 'expo-secure-store';
import { authentication } from '../auth/runtime';
import { guestAccess } from '../auth/guest-access';
import { currentLocationAccess } from '../location-consent/current-access';
import { mapTransfer } from './transfer-consent';

const key = 'runpen.map-transfer.receipt';
const transport = requireOptionalNativeModule<{ setAllowed(value: boolean): void }>('RunPenMapTransport');
const driver: Parameters<typeof mapTransfer.bind>[1] = {
  read() { const raw = SecureStore.getItem(key); return raw ? JSON.parse(raw) : null; },
  write(receipt) { SecureStore.setItem(key, JSON.stringify(receipt)); },
  native(allowed) {
    if (allowed && !transport) throw new Error('온라인 지도 모듈을 사용할 수 없어요.');
    transport?.setAllowed(allowed);
  },
};
export function startMapTransfer() {
  function reconcile() {
    const auth = authentication.getSnapshot();
    if (!auth.ready) { mapTransfer.suspend(); return; }
    const subject = auth.account?.id ?? guestAccess.session();
    mapTransfer.bind(typeof subject === 'symbol' ? 'guest' : subject, driver, currentLocationAccess.permits(subject));
  }
  const auth = authentication.subscribe(reconcile), guest = guestAccess.subscribe(reconcile);
  const location = currentLocationAccess.subscribe(reconcile);
  reconcile();
  return () => { auth(); guest(); location(); mapTransfer.suspend(); };
}
