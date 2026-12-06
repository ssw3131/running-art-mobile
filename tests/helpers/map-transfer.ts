import { mapTransfer } from '../../src/modules/map/transfer-consent';
export function grantTestMapTransfer() {
  mapTransfer.bind('test-member', { read: () => null, write() {}, native() {} }, true);
  mapTransfer.decide(mapTransfer.snapshot(), true);
}
