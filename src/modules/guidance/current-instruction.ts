import type { GuidanceEvent, GuidanceState } from './engine.ts';
import { recordedCuePacingMs, recordedCues } from './recorded-cues.ts';
import { selectVoiceCue } from './voice-events.ts';

export function readAnnouncement(value: unknown): GuidanceEvent | undefined {
  if (!value || typeof value !== 'object') return;
  const cue = value as GuidanceEvent;
  if (typeof cue.id !== 'string' || typeof cue.text !== 'string' || !Number.isFinite(cue.timestamp) || cue.timestamp < 0 ||
      !['straight', 'turn', 'off-route', 'returned', 'arrival'].includes(cue.kind) || typeof cue.vibrate !== 'boolean') return;
  return { ...cue };
}
/** Same-tick safety/turn priority as speech; later route observations replace the cue. */
export function rememberAnnouncement(previous: GuidanceEvent | undefined, cue: GuidanceEvent) {
  if (!previous || cue.timestamp > previous.timestamp) return { ...cue };
  if (cue.timestamp < previous.timestamp) return previous;
  return { ...(selectVoiceCue([previous, cue]) ?? cue) };
}
const shortText = recordedCues.find(cue => cue.file === 'runpen_voice_straight_short.wav')!.text;
const turns = { left: '잠시 후 좌회전하세요.', right: '잠시 후 우회전하세요.', uturn: '잠시 후 뒤로 돌아가세요.' } as const;
export type CurrentInstruction = { direction: GuidanceState['direction']; text: string; turnDistanceM?: number };

/** Display the current action, while instructionId/instructionM keep describing the upcoming turn. */
export function currentInstruction(state: GuidanceState): CurrentInstruction {
  const cue = state.announcement;
  if (state.status === 'weak' || state.phase === 'approach' || state.phase === 'direction' || state.phase === 'continued') {
    return { direction: state.direction, text: state.instruction };
  }
  if (state.status === 'arrived') return { direction: 'arrival', text: cue?.kind === 'arrival' ? cue.text : state.instruction };
  if (cue && (cue.kind === 'off-route' || cue.kind === 'returned') && state.elapsedMs >= cue.timestamp &&
      state.elapsedMs - cue.timestamp <= recordedCuePacingMs(cue.text)) {
    return { direction: cue.kind === 'returned' ? 'straight' : 'unknown', text: cue.text };
  }
  if (!state.instructionId && (state.status === 'off-route' || state.direction === 'uturn')) return { direction: state.direction, text: state.instruction };
  if (state.direction === 'unknown') return { direction: 'unknown', text: state.instruction };
  if (['left', 'right', 'uturn'].includes(state.direction) && state.instructionM <= 30) {
    const direction = state.direction as keyof typeof turns;
    const matches = cue?.kind === 'turn' && cue.id === `${state.instructionId}-30`;
    return { direction, text: matches ? cue.text : turns[direction], turnDistanceM: state.instructionM };
  }
  // Keep the exact spoken 200m block until the next announcement, not a changing future-turn label.
  const base = `${state.instructionId}-straight`;
  const matches = cue?.kind === 'straight' && (cue.id === base || cue.id.startsWith(`${base}-`));
  return { direction: 'straight', text: matches ? cue.text : shortText };
}
