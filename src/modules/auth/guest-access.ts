/** Browsing consent for this app session; never a credential or membership receipt. */
let session: symbol | null = null;
const listeners = new Set<() => void>();
export const guestAccess = {
  getSnapshot: () => session !== null,
  session: () => session,
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  enter() { if (session) return; session = Symbol('guest'); listeners.forEach(listener => listener()); },
  leave() { if (!session) return; session = null; listeners.forEach(listener => listener()); },
};
