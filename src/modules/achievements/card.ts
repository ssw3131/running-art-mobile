import { fromByteArray } from 'base64-js';
import { strToU8 } from 'fflate';
import { durationLabel, paceLabel, type Run } from '../running/model.ts';

export type CardOptions = { format: 'story' | 'feed' | 'card' | 'square'; nickname: boolean; date: boolean };
export const defaultCardOptions: CardOptions = { format: 'story', nickname: true, date: true };
export const cardSize = (format: CardOptions['format']) => ({ width: 1080, height: format === 'story' ? 1920 : format === 'square' ? 1080 : format === 'feed' ? 1350 : 903 });

type CardRun = Pick<Run, 'status' | 'startedAt' | 'activeMs' | 'distanceM' | 'courseOutcome' | 'reason'>;
export function cardContent(run: CardRun, name: string, options: CardOptions) {
  if (run.status !== 'completed') throw new Error('Only completed runs can be shared');
  const date = new Date(run.startedAt);
  return {
    title: (run.reason?.startsWith('[시뮬레이션]') ? '시뮬레이션 · ' : '') + (run.courseOutcome === 'finished' ? '코스 완주' : '러닝 기록'),
    nickname: options.nickname ? [...name.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').trim()].slice(0, 20).join('') || '러너' : null,
    date: options.date ? `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일` : null,
    distance: `${(run.distanceM / 1000).toFixed(2)} km`,
    duration: durationLabel(run.activeMs),
    pace: paceLabel(run.activeMs, run.distanceM),
  };
}
export type CardContent = ReturnType<typeof cardContent>;
export function cardGradient(format: CardOptions['format']) {
  const height = cardSize(format).height / 3;
  return `data:image/svg+xml;base64,${fromByteArray(strToU8(`<svg xmlns="http://www.w3.org/2000/svg" width="360" height="${height}"><defs><linearGradient id="g" x1="0" y1="0" x2="0.55" y2="0.6"><stop stop-color="#FF9A2E"/><stop offset="1" stop-color="#FC3F80"/></linearGradient></defs><rect width="360" height="${height}" fill="url(#g)"/></svg>`))}`;
}
