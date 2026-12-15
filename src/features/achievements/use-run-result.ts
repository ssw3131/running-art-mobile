import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/features/auth/use-auth';
import { getStorage } from '@/modules/storage/database';
import { authentication } from '@/modules/auth/runtime';
import { RunError, runErrorMessage, type Run, type RunPoint } from '@/modules/running/model';
import { runArtwork, type RunArtwork, type RunCourse } from '@/modules/running/guidance';
import type { Achievements } from '@/modules/achievements/model';

export type RunResult = { run: Run; points: RunPoint[]; course: RunCourse | null; achievements: Achievements; shapeCompletion: number; weightKg?: number; artwork?: RunArtwork };
type Store = Awaited<ReturnType<typeof getStorage>>;
type Loader<T> = (store: Store, run: Run, check: () => void) => Promise<T>;

const loadDetails: Loader<RunResult> = async (store, run, check) => {
  const points = await store.runs.points(run.id); check();
  const guide = await store.runs.guidance(run.id); check();
  const gallery = await store.achievements.gallery(); check();
  const preferences = await store.account.preferences(); check();
  const shapeCompletion = gallery.records.filter(row => row.courseOutcome === 'finished' && row.shape === guide?.course.snapshot.shape &&
    (row.startedAt < run.startedAt || (row.startedAt === run.startedAt && row.id.localeCompare(run.id) <= 0))).length;
  const artwork = guide?.checkpoint && runArtwork(guide.course.snapshot.route, guide.checkpoint);
  return { run, points, artwork, course: guide?.course ?? null, achievements: gallery.summary, shapeCompletion, weightKg: preferences.weightKg };
};
const loadSummary: Loader<Run> = async (_store, run) => run;
export function useRunResult(id: string) { return useCompletedRun(id, loadDetails); }
export function useCardRun(id: string) { return useCompletedRun(id, loadSummary); }

function useCompletedRun<T>(id: string, load: Loader<T>) {
  const auth = useAuth(), owner = auth.ready ? auth.account?.id ?? '' : null;
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([owner, id, attempt]);
  const [state, setState] = useState<{ key: string; data: T | null; error: string }>({ key: '', data: null, error: '' });
  useFocusEffect(useCallback(() => {
    if (owner === null) return;
    let current = true;
    setState({ key, data: null, error: '' });
    void (async () => {
      try {
        const store = await getStorage();
        const check = () => { if (!current || (authentication.getSnapshot().account?.id ?? '') !== owner) throw new RunError('계정이나 화면이 변경되었어요.'); };
        check(); const run = await store.runs.get(id); check();
        if (run.status !== 'completed') throw new RunError('러닝 종료·저장 후 결과를 확인해 주세요.');
        const data = await load(store, run, check); check();
        setState({ key, data, error: '' });
      } catch (error) { if (current) setState({ key, data: null, error: runErrorMessage(error) }); }
    })();
    return () => { current = false; };
  }, [id, owner, key, load]));
  return { ...(state.key === key ? state : { data: null, error: '' }), retry: () => setAttempt(value => value + 1) };
}
