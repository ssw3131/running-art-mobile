import type { GuidanceEvent, GuidanceState } from './engine.ts';

/** Ignore queued cues for passed turns, stale fixes and weak GPS before TTS. */
export function eligibleVoiceEvents(events: readonly GuidanceEvent[], state: GuidanceState) {
  return events.filter(event => {
    if (state.status === 'weak' || state.elapsedMs - event.timestamp > 5000 || event.timestamp > state.elapsedMs) return false;
    if (event.kind !== 'turn' && event.kind !== 'straight') return true;
    if (!state.instructionId || (state.status !== 'normal' && state.phase !== 'return')) return false;
    if (event.kind === 'turn') return event.id === `${state.instructionId}-30` && state.instructionM <= 30;
    return state.instructionM > 30 && (event.id === `${state.instructionId}-straight` || event.id === `${state.instructionId}-straight-200`);
  });
}
export function selectVoiceCue(events: readonly GuidanceEvent[]) {
  return events.findLast(event => event.kind === 'turn') ?? events.findLast(event => event.kind === 'straight');
}
