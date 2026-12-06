// Each authorization interval owns a signal. Revoked work must never enter a later interval.
type Choice = 'unset' | 'granted' | 'denied';
type Receipt = { version: string; subject: string; choice: Choice; at: number };
type Driver = {
  read(): Receipt | null;
  write(receipt: Receipt | null): void;
  native(allowed: boolean): void;
};
export const transferVersion = 'maptiler-security-20261205-v2';
export const consentRequired = '온라인 지도와 검색을 사용하려면 현재 위치 조회와 MapTiler 국외 제공에 모두 동의해 주세요.';

export function createMapTransferConsent() {
  let driver: Driver | undefined;
  let state = { subject: null as string | null, choice: 'unset' as Choice, locationAllowed: false, allowed: false, generation: 0 };
  let permit: AbortController | null = null;
  const listeners = new Set<() => void>();
  function block() {
    const previous = permit;
    permit = null;
    try { driver?.native(false); } finally { previous?.abort(); }
  }
  function publish(subject: string | null, choice: Choice, locationAllowed: boolean) {
    state = { subject, choice, locationAllowed, allowed: !!permit, generation: state.generation + 1 };
    for (const notify of listeners) notify();
  }
  function enable() {
    if (!driver) throw new Error(consentRequired);
    driver.native(true);
    permit = new AbortController();
  }
  return {
    snapshot: () => state,
    subscribe(notify: () => void) { listeners.add(notify); return () => { listeners.delete(notify); }; },
    suspend() {
      if (state.subject === null && !permit) return;
      try { block(); } finally { driver = undefined; publish(null, 'unset', false); }
    },
    bind(subject: string | null, next: Driver, locationAllowed: boolean) {
      locationAllowed = !!subject && locationAllowed;
      if (driver === next && state.subject === subject) {
        if (locationAllowed === state.locationAllowed) return;
        try {
          if (locationAllowed && state.choice === 'granted') enable();
          else block();
        } catch { /* A failed native transition keeps the transport closed. */ }
        finally { publish(subject, state.choice, locationAllowed); }
        return;
      }
      driver = next;
      let choice: Choice = 'unset';
      try {
        block();
        const saved = next.read();
        if (saved && subject && subject !== 'guest' && saved.version === transferVersion && saved.subject === subject) {
          if (saved.choice === 'granted' && Number.isFinite(saved.at)) {
            if (locationAllowed) enable();
            choice = 'granted';
          }
          else if (saved.choice === 'denied') choice = 'denied';
        } else if (saved) next.write(null);
      } catch { choice = 'unset'; }
      publish(subject, choice, locationAllowed);
    },
    decide(expected: typeof state, allow: boolean) {
      if (expected !== state || !state.subject || !driver) throw new Error('계정이 바뀌었어요. 다시 확인해 주세요.');
      const subject = state.subject, choice = allow ? 'granted' : 'denied';
      try {
        block();
        if (subject !== 'guest') driver.write({ version: transferVersion, subject, choice, at: Date.now() });
        if (allow && state.locationAllowed) enable();
      } catch {
        try { driver.write(null); } catch { /* Remain blocked in this process. */ }
        publish(subject, 'denied', state.locationAllowed);
        throw new Error('설정을 저장하지 못했어요. 지도 전송은 중단됐어요. 다시 시도해 주세요.');
      }
      publish(subject, choice, state.locationAllowed);
    },
    async run<T>(caller: AbortSignal | undefined, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
      const authorization = permit?.signal;
      if (!authorization || authorization.aborted || caller?.aborted) throw new Error(consentRequired);
      const controller = new AbortController(), abort = () => controller.abort();
      authorization.addEventListener('abort', abort);
      caller?.addEventListener('abort', abort);
      try {
        const result = await work(controller.signal);
        if (controller.signal.aborted) throw new Error(consentRequired);
        return result;
      } finally {
        authorization.removeEventListener('abort', abort);
        caller?.removeEventListener('abort', abort);
      }
    },
  };
}
export const mapTransfer = createMapTransferConsent();
