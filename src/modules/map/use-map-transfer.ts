import { useSyncExternalStore } from 'react';
import { mapTransfer } from './transfer-consent';
export function useMapTransfer() {
  return useSyncExternalStore(mapTransfer.subscribe, mapTransfer.snapshot, mapTransfer.snapshot);
}
