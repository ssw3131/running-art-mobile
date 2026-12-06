// Members use the server-confirmed current-location grant. A guest grant belongs
// to one browsing session. An empty or stale subject never authorizes a map.
type Subject = string | symbol;
let authorized: Subject | null = null;
const listeners = new Set<() => void>();
export const currentLocationAccess = {
  permits(subject: Subject | null) { return subject !== null && subject === authorized; },
  set(subject: Subject | null) {
    if (authorized === subject) return;
    authorized = subject;
    for (const notify of listeners) notify();
  },
  subscribe(notify: () => void) { listeners.add(notify); return () => { listeners.delete(notify); }; },
};
