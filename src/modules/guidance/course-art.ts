import { positionAt, segmentAt, type Coordinate, type PreparedRoute } from './geometry.ts';

export type ArtSpan = [start: number, end: number];
export const MAX_REJOIN_M = 55;

export function addArtSpan(spans: ArtSpan[], start: number, end: number) {
  const last = spans.at(-1);
  if (last && start <= last[1]) last[1] = Math.max(last[1], end);
  else spans.push([start, end]);
}

export function hasLapCoverage(spans: readonly ArtSpan[], total: number, turns: readonly { meters: number }[]) {
  let covered = 0;
  let end = 0;
  for (const [start, finish] of spans) {
    if (start - end > MAX_REJOIN_M) return false;
    covered += finish - start;
    end = finish;
  }
  if (covered < total * 0.85) return false;
  let index = 0;
  return turns.every(({ meters }) => {
    while (index < spans.length && spans[index][1] < meters - 15) index++;
    return index < spans.length && spans[index][0] <= meters + 15;
  });
}

/** Include the original route vertices so snapping never cuts across a turn. */
export function artPath(route: PreparedRoute, [start, end]: ArtSpan): Coordinate[] {
  const coordinates = [positionAt(route, start)];
  for (let i = segmentAt(route, start) + 1; route.cumulative[i] < end; i++) coordinates.push(route.points[i]);
  if (end > start) coordinates.push(positionAt(route, end));
  return coordinates;
}
