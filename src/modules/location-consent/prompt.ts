import type { LocationPolicy } from './model.ts';
export type LocationUse = 'current' | 'running';
type Request = { policy:LocationPolicy; id: number; purpose: LocationUse; finish(allowed: boolean): void };
let request: Request | null = null;
let counter = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());
export const locationUse = {
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  snapshot: () => request,
  answer(id: number, allowed: boolean) { if (request?.id === id) request.finish(allowed); },
};
/** An explicit action requires disclosure even if Android permission is already granted. */
export function promptLocationUse(purpose: LocationUse, policy:LocationPolicy, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  request?.finish(false);
  return new Promise(resolve => {
    const id = ++counter;
    const finish = (allowed: boolean) => {
      signal?.removeEventListener('abort', abort);
      if (request?.id !== id) return;
      request = null; emit(); resolve(allowed);
    };
    const abort = () => finish(false);
    request = { id, purpose, policy, finish };
    signal?.addEventListener('abort', abort, { once: true }); emit();
  });
}
