import { angle, bearing, positionAt, turnsFor, type PreparedRoute } from './geometry.ts';

/** Distances follow the route, including gentle bends; IDs persist with the run. */
export function straightAnnouncements(route: PreparedRoute, progress: number, emitted: ReadonlySet<string>, prefix = '') {
  const turns = turnsFor(route), next = turns.find(turn => turn.meters > progress + 3);
  if (!next) return [];
  const start = turns.findLast(turn => turn.meters <= progress + 3)?.meters ?? 0;
  const length = Math.round((next.meters - start) * 1000) / 1000, remaining = next.meters - progress;
  if (length < 200 || remaining <= 30) return [];
  const id = `${prefix}${next.id}-straight`, middle = `${id}-200`;
  if (emitted.has(id) && (length < 400 || remaining > 200 || emitted.has(middle))) return [];
  const headings: number[] = [];
  for (let m = start; m < next.meters - 1; m += 10) {
    headings.push(bearing(positionAt(route, m), positionAt(route, Math.min(m + 10, next.meters))));
  }
  const curved = headings.some(h => Math.abs(angle(h - headings[0])) > 15);
  const meters = Math.max(1, Math.round(remaining));
  const more = emitted.has(id);
  const text = curved ? `이 길을 따라 약 ${meters}미터${more ? ' 더' : ''} 가세요.`
    : `${more ? '' : '앞으로 '}약 ${meters}미터${more ? ' 더' : ''} 직진하세요.`;
  if (!more) return [{ id, text }, ...(length >= 400 && remaining <= 200 ? [{ id: middle, text: '' }] : [])];
  return length >= 400 && remaining <= 200 && !emitted.has(middle) ? [{ id: middle, text }] : [];
}
