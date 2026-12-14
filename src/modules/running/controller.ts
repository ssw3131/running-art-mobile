import { RunError, type Fix } from './model.ts';
import type { RunRepository } from './repository.ts';
import type { GuidanceEvent } from '../guidance/engine.ts';
import { createRunGuidance, isStartFix, type RunPreparation } from './guidance.ts';
import type { ApproachPlanner } from './approach.ts';

export interface TrackingDriver {
  prepare(): Promise<void>;
  start(): Promise<void>;
  stop(): Promise<void>;
  healthy(): Promise<boolean>;
  authorized?(): Promise<boolean>;
  locate?(signal?: AbortSignal): Promise<Fix>;
  feedback?(events: readonly GuidanceEvent[], voice: boolean, voiceGender?: 'female'|'male'): void;
  silence?(): void;
  foreground?(): boolean;
}
export function createRunController(repository: () => Promise<RunRepository>, driver: TrackingDriver, planner?: ApproachPlanner, onRecorded?:()=>void) {
  let tail: Promise<unknown> = Promise.resolve(), recovered = false;
  let failure: string | null = null;
  let preparing: AbortController | null = null, navigating: AbortController | null = null, nextNavigation = 0;
  async function scheduleNavigation(repo: RunRepository,force=false) {
    if(!planner||navigating||(!force&&Date.now()<nextNavigation))return;
    const run=await repo.active();if(!run?.courseId||run.status!=='running')return;
    const guide=await repo.guidance(run.id);if(!guide)return;
    const engine=createRunGuidance(guide.course.snapshot.route,guide.checkpoint);
    if(!('navigationRequest' in engine))return;
    const request=engine.navigationRequest();if(!request||engine.snapshot().status==='weak')return;
    const cancel=new AbortController();navigating=cancel;nextNavigation=Date.now()+15000;
    // Never hold the GPS queue or a SQLite transaction during road I/O/routing.
    void planner({course:guide.course.snapshot,position:request.position,accuracy:30,targetM:request.targetM},cancel.signal)
      .then(plan=>cancel.signal.aborted?undefined:queue(()=>repo.setNavigation(run.id,request.key,plan,null)),error=>cancel.signal.aborted?undefined:queue(()=>repo.setNavigation(run.id,request.key,null,error instanceof Error?error.message:'복귀 경로를 확인하지 못했어요. 다시 시도해 주세요.')))
      .catch(()=>{}).finally(()=>{if(navigating===cancel)navigating=null;});
  }
  function queue<T>(work: () => Promise<T>) { const result = tail.then(work); tail = result.catch(() => {}); return result; }
  async function stop() {
    navigating?.abort();navigating=null;
    try { driver.silence?.(); await driver.stop(); }
    catch { throw new RunError('위치 서비스를 끄지 못했어요. 다시 시도해 주세요. 추가 좌표는 기록에 반영하지 않아요.'); }
  }
  async function recover(repo: RunRepository) {
    if (recovered) return false;
    const active = await repo.active();
    if (active?.status === 'running') await repo.transition(active.id, 'interrupted', '앱이 다시 시작되어 마지막 저장 지점에서 중단했어요. 재개하거나 종료할 수 있어요.');
    await stop();
    recovered = true;
    return true;
  }
  async function fail(repo: RunRepository, message: string) {
    failure = message;
    try {
      const active = await repo.active();
      if (active?.status === 'running') await repo.transition(active.id, 'interrupted', message);
    } finally { await stop(); }
  }
  return {
    cancelPreparation: () => { preparing?.abort(); },
    retryNavigation: () => queue(async()=>{navigating?.abort();navigating=null;nextNavigation=0;await scheduleNavigation(await repository(),true);}),
    recover: () => queue(async () => { const repo = await repository(); await recover(repo); }),
    start: (courseId?: string, prepared?: RunPreparation, progress?: (message: string) => void, restart = false) => queue(async () => {
      const cancel=new AbortController();preparing=cancel;
      const check=()=>{if(cancel.signal.aborted)throw new RunError('러닝 준비를 취소했어요.');};
      try {
      const repo = await repository(); await recover(repo);
      if (await repo.active()) throw new RunError('진행 중인 러닝을 먼저 재개하거나 종료해 주세요.');
      progress?.('위치 권한을 확인하고 있어요.');
      await driver.prepare();
      check();
      const readPrepared = () => prepared && prepared.courseId === courseId ? prepared.read() : undefined;
      const locate = async (previous?: Fix) => {
        check();
        const current = readPrepared()?.fix;
        if (isStartFix(current, Date.now())) return current;
        if (isStartFix(previous, Date.now())) return previous;
        progress?.('정확한 현재 위치를 확인하고 있어요.');
        const value = await driver.locate?.(cancel.signal);
        check();
        if (!isStartFix(value, Date.now())) throw new RunError('정확도 30m 이내의 최신 위치를 기다리고 있어요. 하늘이 열린 곳에서 다시 시작해 주세요.');
        return value;
      };
      const fix = courseId ? await locate() : undefined;
      check();
      progress?.('GPS 기록을 시작하고 있어요.');
      const run = restart ? await repo.start(courseId, fix, true) : await repo.start(courseId, fix);
      try { await driver.start(); failure = null; }
      catch { await fail(repo, 'GPS 추적을 시작하지 못했어요. 위치 권한을 확인하고 재개해 주세요.'); throw new RunError(failure!); }
      return run;
      } finally {if(preparing===cancel)preparing=null;}
    }),
    resume: (id: string) => queue(async () => {
      const repo = await repository(); await recover(repo);
      const run = await repo.get(id);
      if (run.status === 'running') return;
      if (run.status === 'completed') throw new RunError('이미 종료한 러닝이에요.');
      // Always clean up a previous failed stop before registering a new stream.
      await stop(); await driver.prepare();
      await repo.transition(id, 'running');
      try { await driver.start(); failure = null; }
      catch { await fail(repo, 'GPS 추적을 재개하지 못했어요. 다시 시도해 주세요.'); throw new RunError(failure!); }
    }),
    pause: (id: string) => queue(async () => {
      const repo = await repository(); await recover(repo);
      try { await repo.transition(id, 'paused'); }
      catch (error) { await fail(repo, '일시정지 상태를 저장하지 못해 추적을 중단했어요. 저장 공간을 확인해 주세요.'); throw error; }
      await stop();
    }),
    finish: (id: string) => queue(async () => {
      const repo = await repository(); await recover(repo);
      try { await repo.transition(id, 'completed'); }
      catch (error) { await fail(repo, '종료 상태를 저장하지 못해 추적을 중단했어요. 다시 종료해 주세요.'); throw error; }
      await stop(); failure = null;
    }),
    monitor: () => queue(async () => {
      const repo = await repository(); await recover(repo);
      const active = await repo.active();
      if (active?.status === 'running') {
        try {
          // Screen visibility and legacy background=false preferences must not
          // pause an actual run. Permission/service failures still stop tracking.
          if (failure || !await driver.healthy()) await fail(repo, failure ?? '위치 권한 또는 위치 서비스가 꺼져 기록을 중단했어요.');
          else { await repo.checkpoint(active.id); await scheduleNavigation(repo); }
        } catch (error) { await fail(repo, '러닝 상태를 확인하거나 저장하지 못해 추적을 중단했어요. 다시 시도해 주세요.'); throw error; }
      } else await stop();
      return repo.active();
    }),
    ingest: (fixes: readonly Fix[], error?: string) => queue(async () => {
      // A fresh headless JS process has unknown downtime too. Preserve the last
      // checkpoint and require explicit resume instead of silently restarting GPS.
      let repo: RunRepository | undefined;
      try {
        repo = await repository();
        const cleanedUp = await recover(repo);
        // A callback can race unregister/service binding or arrive after a failed
        // stop. Retry cleanup even after this JS process has already recovered.
        if ((await repo.active())?.status !== 'running') { if (!cleanedUp) await stop(); return; }
        if (error || failure) { await fail(repo, error ?? failure!); return; }
        if(driver.authorized&&!await driver.authorized()){await fail(repo,'위치 동의 또는 서버 확인이 필요해 기록을 중단했어요. 다시 동의 상태를 확인해 주세요.');return;}
        const result = await repo.append(fixes);
        onRecorded?.();
        // Effects follow the transaction, so a failed write never announces a
        // successful arrival. Stopping the GPS service does not discard the run.
        if (result.paused) await stop();
        if(result.voiceGender)driver.feedback?.(result.events,result.voice,result.voiceGender);else driver.feedback?.(result.events,result.voice);
        if(!result.paused)await scheduleNavigation(repo);
      } catch {
        failure = 'GPS 기록 저장에 실패해 추적을 중단했어요. 저장 공간을 확인한 뒤 재개해 주세요.';
        if (repo) await fail(repo, failure).catch(() => {});
        else await driver.stop().catch(() => {});
      }
    }),
    error: () => failure,
  };
}
