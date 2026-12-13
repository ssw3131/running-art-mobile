// Durations are measured from the bundled PCM recordings, not virtual route time.
export const recordedCues = [
  { file: 'runpen_voice_left.wav', text: '잠시 후 좌회전하세요.', durationMs: 2280 },
  { file: 'runpen_voice_right.wav', text: '잠시 후 우회전하세요.', durationMs: 2250 },
  { file: 'runpen_voice_uturn.wav', text: '잠시 후 뒤로 돌아가세요.', durationMs: 2390 },
  { file: 'runpen_voice_straight_short.wav', text: '다음 안내까지 직진하세요.', durationMs: 2220 },
  { file: 'runpen_voice_straight_200.wav', text: '200미터 직진하세요.', durationMs: 2150 },
  { file: 'runpen_voice_straight_more.wav', text: '200미터 더 직진하세요.', durationMs: 2450 },
  { file: 'runpen_voice_off_route.wav', text: '코스를 벗어났어요. 화면에서 돌아가는 경로를 확인해 주세요.', durationMs: 5000 },
  { file: 'runpen_voice_returned.wav', text: '코스로 돌아왔어요. 남은 코스를 이어가세요.', durationMs: 3900 },
  { file: 'runpen_voice_arrival.wav', text: '코스를 완주했어요. 축하합니다!', durationMs: 2964 },
] as const;

/** Extra preparation time is pacing only: never stretch or accelerate the voice. */
export function recordedCuePacingMs(text: string) {
  const cue = recordedCues.find(value => value.text === text);
  return cue ? cue.durationMs + 750 : 0;
}
