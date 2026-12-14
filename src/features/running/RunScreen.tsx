import { GenerationLoadingModal } from '@/features/course-generation/GenerationLoadingModal';
import { requestLocationUse } from '@/features/map/location-use';
import { AppAlert as Alert } from '@/components/ui/app-alert';
import { Link, Tabs, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText as Text } from '@/components/ui';
import { useAuth } from '@/features/auth/use-auth';
import { getStorage } from '@/modules/storage/database';
import { running } from '@/modules/running/runtime';
import { MAX_GAP_MS, RunPermissionError, runErrorMessage, statusLabel, type Run, type RunPoint } from '@/modules/running/model';
import RunPath from '@/features/running/RunPath';
import { RunButton, RunStats, useRunStyles } from '@/features/running/ui';
import SavedCourseChooser from '@/features/running/SavedCourseChooser';
import CourseRunPreparation from '@/features/running/CourseRunPreparation';
import LiveGuidancePanel from '@/features/running/LiveGuidancePanel';
import type { GuidanceOptions, RunGuidance, RunPreparation } from '@/modules/running/guidance';
import { runFinishDestination } from '@/modules/running/finish-destination';
import { openServiceTab } from '@/features/service/open-service-tab';
import { guidanceNative } from '@/modules/guidance/native';
import { subscribeRecording } from '@/modules/running/recording-events';

export default function RunScreen() {
  const styles = useRunStyles(),insets=useSafeAreaInsets();
  const auth=useAuth(),owner=auth.ready?auth.account?.id??'':null;
  const [loadedOwner,setLoadedOwner]=useState<string|null>(null);
  const params = useLocalSearchParams<{ courseId?: string; restart?: string }>();
  const courseId = typeof params.courseId === 'string' ? params.courseId : undefined;
  const [preparationRetry,setPreparationRetry]=useState(0);
  const [guide, setGuide] = useState<RunGuidance | null>(null);
  const [run, setRun] = useState<Run | null>(null), [points, setPoints] = useState<RunPoint[]>([]);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [ready, setReady] = useState(false), [now, setNow] = useState(0);
  const [preparationMessage, setPreparationMessage] = useState('');
  const [finishing,setFinishing] = useState(false);
  const working = useRef(false), generation = useRef(0), revision = useRef('');
  const supported = Platform.OS === 'android';
  const refresh = useCallback(async () => {
    const request = generation.current;
    const repo = (await getStorage()).runs, active = await repo.active();
    const key = `${active?.id}:${active?.pointCount}`;
    const path = key !== revision.current ? (active ? await repo.points(active.id) : []) : null;
    const guidance = active?.courseId ? await repo.guidance(active.id) : null;
    if (request !== generation.current) return;
    setRun(active); setGuide(guidance); setLoadedOwner(owner); setNow(Date.now()); setReady(true);
    if (path) { setPoints(path); revision.current = key; }
  }, [owner]);
  useFocusEffect(useCallback(() => {
    if (!supported || owner===null) return;
    setError(''); revision.current='';
    setBusy(working.current);
    const request = ++generation.current;
    let polling = false, ticks = 0;
    const poll = async () => {
      if (polling || working.current || AppState.currentState !== 'active') return;
      polling = true;
      try {
        if (ticks++ % 5 === 0) await running.monitor();
        if(request!==generation.current)return;
        await refresh();
        if (request === generation.current && running.error()) setError(running.error()!);
      } catch (cause) { if (request === generation.current) setError(runErrorMessage(cause)); }
      finally { polling = false; }
    };
    void poll(); const timer = setInterval(() => void poll(), 1000);
    const unsubscribe=subscribeRecording(()=>void poll());
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') { ticks = 0; void poll(); } });
    return () => { generation.current++; running.cancelPreparation(); clearInterval(timer); unsubscribe(); subscription.remove(); };
  }, [refresh, supported,owner]));
  async function act(action: () => Promise<unknown>) {
    if (working.current) return;
    working.current = true; setBusy(true); setError('');
    const request = generation.current;
    try { await action(); }
    catch (cause) { if (request === generation.current) {
      setError(runErrorMessage(cause));
      if(cause instanceof RunPermissionError)Alert.alert('러닝 시작에 필요한 권한',cause.message,[{text:'취소',style:'cancel'},{text:'설정 열기',onPress:()=>void Linking.openSettings().catch(()=>setError('기기 설정에서 위치·알림 권한을 확인해 주세요.'))}]);
    } }
    finally {
      if (request === generation.current) { await refresh().catch(cause => setError(runErrorMessage(cause))); }
      // Tabs stay mounted after blur. Do not leave a cancelled operation busy.
      setBusy(false);
      setPreparationMessage('');
      working.current = false;
    }
  }
  async function startOrResume(prepared?: RunPreparation) {
    if(!await requestLocationUse('running')) return;
    Alert.alert('화면이 잠겨도 러닝 기록', 'GPS 경로를 이 기기에 저장합니다. 다음 위치 설정에서 정확한 위치와 항상 허용을 선택해 주세요. 러닝 중에는 지속 알림이 표시되며 일시정지·종료하면 위치 수집을 멈춥니다.', [
      { text: '취소', style: 'cancel' }, { text: '계속', onPress: () => void act(async () => {
        if(run)return running.resume(run.id);
        const created=courseId&&params.restart===courseId?await running.start(courseId,prepared,setPreparationMessage,true):await running.start(courseId,prepared,setPreparationMessage);
        const mode=prepared?.read().mode;
        if(mode){const repo=(await getStorage()).runs,guide=await repo.guidance(created.id);if(guide)await repo.setGuidanceOptions(created.id,{...guide.options,mode});}
      }) },
    ]);
  }
  function finish() {
    if (!run) return;
    const id = run.id;
    Alert.alert(run.courseOutcome === 'arrival-pending' ? '완주 기록을 저장할까요?' : '러닝을 종료할까요?', '현재까지 기록을 저장합니다. 미완주 코스는 다음에 선택하면 저장한 경로와 진행 지점부터 이어 달릴 수 있어요. 동기화를 켜둔 계정은 연결되면 서버에도 저장됩니다.', [
      { text: '취소', style: 'cancel' }, { text: '종료·저장', onPress: () => {setFinishing(true);void act(async () => { await running.finish(id); router.setParams({ courseId: undefined, restart: undefined }); const destination=runFinishDestination(await(await getStorage()).runs.get(id));if(destination.pathname==='/run-result')router.push(destination);else openServiceTab(destination); }).finally(()=>setFinishing(false));} },
    ]);
  }
  function options(value: GuidanceOptions) {
    if (!run) return;
    void act(async () => { await (await getStorage()).runs.setGuidanceOptions(run.id, value); guidanceNative?.selectVoice?.(value.voiceGender??'female'); if (!value.voice) guidanceNative?.silenceLive(); });
  }
  const immersive=!!courseId||!!(run&&guide&&loadedOwner===owner);
  const screenOptions=<><Tabs.Screen options={{headerShown:!immersive,tabBarStyle:immersive?{display:'none'}:undefined}}/><GenerationLoadingModal visible={finishing} title="러닝 기록을 저장하고 있어요." message="달린 경로와 완주 기록을 저장하고 있어요."/></>;
  if(run && guide && loadedOwner===owner) return <>{screenOptions}<LiveGuidancePanel key={run.id} run={run} guide={guide} points={points} now={now} busy={busy} error={error} onOptions={options} onFinish={finish} onPauseResume={run.status==='running'?()=>void act(()=>running.pause(run.id)):startOrResume}/></>;
  if(supported&&ready&&!run&&courseId)return <>{screenOptions}<View style={{flex:1,marginTop:-insets.top}}><CourseRunPreparation key={`${courseId}:${preparationRetry}`} id={courseId} restart={!!courseId&&params.restart===courseId} busy={busy} onStart={startOrResume}/>{((busy&&!!preparationMessage)||!!error)&&<View style={{position:'absolute',top:insets.top+12,left:26,right:26,padding:12,borderRadius:12,backgroundColor:'#FFFFFF',gap:8}}>{busy&&!!preparationMessage&&<><Text testID="run-preparation-status" accessibilityLiveRegion="polite" style={styles.body}>{preparationMessage}</Text><RunButton title="러닝 시작 준비 취소" id="run-preparation-cancel" onPress={()=>running.cancelPreparation()}/></>}{!!error&&<><Text testID="run-error" accessibilityRole="alert" style={styles.error}>{error}</Text><RunButton title="현재 위치 다시 확인" id="run-preparation-retry" onPress={()=>{setError('');setPreparationRetry(n=>n+1);}}/></>}</View>}</View></>;
  if(supported&&ready&&loadedOwner===owner&&!run&&!courseId)return <>{screenOptions}<SavedCourseChooser key={owner} busy={busy}/></>;
  const last = points[points.length - 1];
  return <>{screenOptions}<SafeAreaView style={styles.screen} edges={['left', 'right']}><ScrollView contentContainerStyle={styles.content}>
    <Text style={styles.title}>{guide || courseId ? '코스 러닝' : '러닝 기록'}</Text>
    <Text style={styles.body}>GPS로 달린 경로를 이 기기에 저장해요. 인터넷 없이도 기록할 수 있어요.</Text>
    {!supported ? <Text>러닝 추적은 Android 앱에서 사용해 주세요.</Text> : <>
      {busy && <ActivityIndicator />}
      {busy && !run && preparationMessage && <><Text testID="run-preparation-status" accessibilityLiveRegion="polite" style={styles.body}>{preparationMessage}</Text><RunButton title="러닝 시작 준비 취소" id="run-preparation-cancel" onPress={() => running.cancelPreparation()} /></>}
      {!!error && <Text testID="run-error" accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!ready && <RunButton title="다시 불러오기" id="run-retry" disabled={busy} onPress={() => void act(async () => { await running.recover(); await refresh(); })} />}
      {run && loadedOwner===owner && <>
        {courseId && courseId !== run.courseId && <Text style={styles.body}>이미 진행 중인 러닝이 있어요. 먼저 이 기록을 재개하거나 종료해 주세요.</Text>}
        <Text style={styles.title} testID="run-status">{statusLabel[run.status]}</Text>
        {!!run.reason && <Text style={styles.error}>{run.reason}</Text>}
        <RunStats run={run} now={now} />
        {run.status === 'running' && <Text testID="run-signal" style={styles.body}>{!last || now - last.timestamp > MAX_GAP_MS ? 'GPS 신호를 기다리고 있어요. 하늘이 열린 곳으로 이동해 주세요. 공백 구간은 거리에 더하지 않아요.' : `GPS 수신 중 · 마지막 정확도 ±${Math.round(last.accuracy!)}m`}</Text>}
        {!guide && <><RunPath points={points} /><Text style={styles.body}>배경 지도 없이 저장한 궤적을 표시해요. 일시정지·GPS 공백은 선을 끊어 표시합니다.</Text></>}
      </>}
      {ready && !run && courseId && <CourseRunPreparation key={courseId} id={courseId} restart={!!courseId&&params.restart===courseId} busy={busy} onStart={startOrResume} />}
      {ready && ((!run && !courseId) || (run && run.status !== 'running')) && <RunButton title={run?.courseOutcome === 'arrival-pending' ? '계속 달리기' : run ? '러닝 재개' : '러닝 시작'} id="run-start" disabled={busy} onPress={startOrResume} />}
      {run?.status === 'running' && <RunButton title="일시정지" id="run-pause" disabled={busy} onPress={() => void act(() => running.pause(run.id))} />}
      {run && <RunButton title={run.courseOutcome === 'arrival-pending' ? '완주 확인·저장' : '러닝 종료·저장'} id="run-finish" disabled={busy} onPress={finish} />}
      {run && run.status !== 'running' && loadedOwner === owner && <Text style={styles.body}>30분 이내에 이어 달릴 수 있어요. 시간이 지나면 지금까지의 기록을 보관함에 저장해요.</Text>}
    </>}
    <Link href="/runs" style={styles.link}>러닝 기록 목록</Link>
  </ScrollView></SafeAreaView></>;
}
