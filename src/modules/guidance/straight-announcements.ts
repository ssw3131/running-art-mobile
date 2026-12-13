import { turnsFor, type PreparedRoute } from './geometry.ts';

/** Recorded cues in route-distance blocks; IDs survive pause/restore and GPS jitter. */
export function straightAnnouncements(route: PreparedRoute, progress: number, emitted: ReadonlySet<string>, prefix = '') {
  const turns = turnsFor(route), next = turns.find(turn => turn.meters > progress + 3);
  const end = next?.meters ?? route.totalMeters;
  const start = turns.findLast(turn => turn.meters <= progress + 3)?.meters ?? 0;
  const remaining = end - progress;
  if (remaining <= 30) return [];
  const traveled = Math.max(0, progress - start), block = Math.floor((traveled + 0.001) / 200);
  const base = `${prefix}${next?.id ?? 'finish'}-straight`;
  const id = block === 0 ? base : `${base}-${block * 200}`;
  // An old or delayed fix must not replay a block already superseded by a later one.
  if (emitted.has(id) || [...emitted].some(key => key.startsWith(`${base}-`) && Number(key.slice(base.length + 1)) > block * 200)) return [];
  // Skip a stale distance cue rather than promise 200m when less remains.
  const text = remaining >= 199.999 ? (block === 0 ? '200미터 직진하세요.' : '200미터 더 직진하세요.') : '다음 안내까지 직진하세요.';
  // Do not repeat the short-tail cue if a delayed update spans multiple blocks.
  if (text === '다음 안내까지 직진하세요.' && emitted.has(`${base}-short`)) return [];
  return [{ id, text }, ...(text === '다음 안내까지 직진하세요.' ? [{ id: `${base}-short`, text: '' }] : [])];
}
