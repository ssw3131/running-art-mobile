import { trackingTolerance } from '../guidance/tracking-tolerance.ts';
import type { VoiceGender } from '../guidance/recorded-cues.ts';
import { courseId, courseName, decodeSnapshot, encodeSnapshot, type CourseSnapshot } from '../courses/model.ts';
import { createGuidance, GUIDANCE_LIMITS, type GuidanceCheckpoint, type GuidanceState } from '../guidance/engine.ts';
import { RunError, type Fix } from './model.ts';
import { assertClosed, courseProjection, createLoopGuidance, loopAt, type LoopCheckpoint } from '../guidance/loop-engine.ts';

import { artPath } from '../guidance/course-art.ts';
import { positionAt, prepareRoute, type Coordinate } from '../guidance/geometry.ts';

export type RunArtwork = { position: Coordinate | null; paths: Coordinate[][] };
export function runArtwork(route: readonly Coordinate[], checkpoint: RunGuidanceCheckpoint): RunArtwork | undefined {
  if (checkpoint.version !== 2) return undefined;
  if (checkpoint.origin === null || checkpoint.direction === null) {
    return { position: checkpoint.phase === 'direction' ? courseProjection(route, checkpoint.current).position : null, paths: [] };
  }
  const lap = loopAt(prepareRoute(route), checkpoint.origin, checkpoint.direction);
  const spans = checkpoint.artSpans ?? (checkpoint.progress > 0 ? [[0, checkpoint.progress] as const] : []);
  return {
    position: positionAt(lap, checkpoint.cursor),
    paths: spans.map(([start, end]) => artPath(lap, [start, end])),
  };
}
export type CourseOutcome = 'active' | 'arrival-pending' | 'finished' | 'stopped';
export type RunCourse = { id: string; name: string; snapshot: CourseSnapshot };
export type RunPreparation = { courseId: string; read(): { fix: Fix | null; mode?:GuidanceOptions['mode'] } };
// Keep background for stored-option compatibility; live runs always track in the background.
export type GuidanceOptions = { voice: boolean; voiceGender?: VoiceGender; background: boolean; mode: 'map' | 'focus'; touchLock?: boolean };
export const defaultGuidanceOptions: GuidanceOptions = { voice: true, background: true, mode: 'map' };
export type RunGuidanceCheckpoint = GuidanceCheckpoint | LoopCheckpoint;
export type RunGuidance = { course: RunCourse; checkpoint: RunGuidanceCheckpoint; options: GuidanceOptions; state: GuidanceState };
export function createRunGuidance(coordinates: RunCourse['snapshot']['route'], saved?: RunGuidanceCheckpoint) {
  return saved?.version === 1 ? createGuidance(coordinates, saved) : createLoopGuidance(coordinates, saved);
}
export type GuidanceRow = { course_id: string | null; course_name: string | null; course_snapshot_json: string | null;
  course_snapshot_hash: string | null; guidance_json: string | null; guidance_options_json: string | null };
export const guidanceColumns = 'course_id,course_name,course_snapshot_json,course_snapshot_hash,guidance_json,guidance_options_json';
export function validateRunCourse(value: unknown): RunCourse {
  const c = value as RunCourse;
  if (!c) throw new RunError('러닝 코스 정보를 확인할 수 없어요.');
  const snapshot = encodeSnapshot(c.snapshot).snapshot;
  if (snapshot.source !== 'osm') throw new RunError('가상 테스트 코스는 실제 GPS 러닝에 사용할 수 없어요.');
  return { id: courseId(c.id), name: courseName(c.name), snapshot };
}
export function readRunGuidance(row: GuidanceRow): RunGuidance | null {
  if (row.course_id === null) return null;
  const course = validateRunCourse({ id: row.course_id, name: row.course_name,
    snapshot: decodeSnapshot(row.course_snapshot_json!, row.course_snapshot_hash!) });
  // Completed cloud records intentionally carry no executable checkpoint.
  const engine = row.guidance_json ? createRunGuidance(course.snapshot.route, JSON.parse(row.guidance_json)) : createGuidance(course.snapshot.route);
  const options = row.guidance_options_json ? validateGuidanceOptions(JSON.parse(row.guidance_options_json)) : { ...defaultGuidanceOptions };
  return { course, checkpoint: engine.checkpoint(), options, state: engine.snapshot() };
}
export function validateGuidanceOptions(value: GuidanceOptions): GuidanceOptions {
  if (!value || typeof value.voice !== 'boolean' || typeof value.background !== 'boolean' || !['map', 'focus'].includes(value.mode) || (value.touchLock !== undefined && typeof value.touchLock !== 'boolean') || (value.voiceGender !== undefined && !['female', 'male'].includes(value.voiceGender))) throw new RunError('러닝 안내 설정이 올바르지 않아요.');
  return { voice: value.voice, ...(value.voiceGender === undefined ? {} : { voiceGender: value.voiceGender }), background: value.background, mode: value.mode, ...(value.touchLock === undefined ? {} : { touchLock: value.touchLock }) };
}
export function isStartFix(fix: Fix | null | undefined, now: number): fix is Fix {
  return !!fix && Number.isFinite(fix.timestamp) && now - fix.timestamp <= 5000 && fix.timestamp <= now &&
    Number.isFinite(fix.latitude) && Number.isFinite(fix.longitude) && Math.abs(fix.latitude) <= 85 && Math.abs(fix.longitude) <= 180 &&
    fix.accuracy !== null && Number.isFinite(fix.accuracy) && fix.accuracy >= 0 && fix.accuracy <= GUIDANCE_LIMITS.accuracy;
}
export function startReadiness(course: RunCourse, fix: Fix | null, now: number) {
  if (!isStartFix(fix, now)) {
    return { ready: false, distanceM: null, message: '정확한 현재 위치를 확인해 주세요. 정확도 30m 이내의 최신 위치가 필요해요.' };
  }
  try { assertClosed(course.snapshot.route); } catch (error) { return { ready: false, distanceM: null, message: (error as Error).message }; }
  const distanceM = courseProjection(course.snapshot.route, [fix.longitude, fix.latitude]).separation;
  if (distanceM <= trackingTolerance(fix.accuracy!).match) return { ready: true, distanceM, message: '코스 위에 있어요. 원하는 방향으로 출발해 주세요.' };
  return { ready: true, distanceM, message: '코스에 합류하면 안내를 시작해요.' };
}
