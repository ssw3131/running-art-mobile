import { mapTransfer } from '../../src/modules/map/transfer-consent';
import { ThemeProvider } from '../../src/theme/ThemeProvider';
import { colors, darkColors } from '../../src/theme/tokens';
import { AppAlert as Alert } from '../../src/components/ui/app-alert';
jest.mock('../../src/features/course-generation/GenerationIcon',()=>({GenerationIcon:({name,color}:any)=>require('react').createElement(require('react-native').View,{testID:'icon-'+name,color})}));
jest.mock('../../src/modules/image-contour/picker',()=>({pickContourImage:jest.fn()}));
import React from 'react';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import CourseGenerationScreen from '../../src/features/course-generation/CourseGenerationScreen';

let mockParams:Record<string,string>={};
let mockUsage: any;
jest.mock('../../src/features/usage/use-usage', () => ({ useUsage: () => mockUsage }));
let mockG: any;
let mockMapProps: any;
let mockAccount: { id: string } | null = null;
const mockPush = jest.fn(), mockSave = jest.fn();
jest.mock('../../src/modules/auth/runtime',()=>({authentication:{getSnapshot:()=>({account:mockAccount}),subscribe:()=>()=>{}}}));
jest.mock('../../src/modules/storage/database',()=>({getStorage:async()=>({courses:{findHash:async()=>null,save:(...args:any[])=>mockSave(...args)}})}));
jest.mock('../../src/modules/usage/runtime',()=>({readUsage:async()=>({version:1,generation:{used:2,total:5},save:{used:2,total:10}})}));
jest.mock('../../src/features/course-generation/use-course-generation', () => ({
  useCourseGeneration: () => mockG, locationMessage: () => '지도를 움직여 탐색 중심을 선택해 주세요.',
}));
jest.mock('../../src/features/auth/use-auth', () => ({ useAuth: () => ({ ready: true, account: mockAccount }) }));
jest.mock('../../src/modules/map/MapSurface', () => ({ __esModule: true, default: (props: any) => {
  mockMapProps = props; return require('react').createElement(require('react-native').View, { testID: 'map-preview' });
} }));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams,
  router: { push: (...args: any[]) => mockPush(...args) },
  useFocusEffect: (effect: any) => require('react').useEffect(effect, [effect]),
}));
const grid = require('../../assets/route-lab/grid.json');
const baseline = require('../fixtures/route-engine/grid-heart-v02.json').result;
const completed = (count = 2) => ({ result: { ...baseline, candidates: baseline.candidates.slice(0, count) },
  origin: grid.origin, options: { ...grid.options, shape: 'heart', targetKm: 3 }, liveRoads: false });
beforeEach(() => {mockParams={};mapTransfer.bind('owner',{read:()=>null,write(){},native(){}},true);mapTransfer.decide(mapTransfer.snapshot(),true);
  mockUsage = { data: { generation: { used: 2, total: 5 } }, error: '', refresh: jest.fn() };
  mockPush.mockReset();mockSave.mockReset().mockResolvedValue({id:'saved',created:true});
  mockAccount = {id: 'owner'};
  mockG = {
    tab: 'conditions', datasetId: 'grid', dataset: { synthetic: true, input: grid, description: '가상 도로' },
    shape: 'heart', targetKm: 3, customTemplate: null, drawingOpen: false, diagnostics: false,
    state: { kind: 'idle', message: '조건을 선택해 주세요.' }, completed: null, selected: 0, seconds: 0,
    centerState: { center: grid.origin, location: { kind: 'idle' }, position: null }, center: { beginMove: jest.fn(), move: jest.fn(), choose:jest.fn() },
    roads: {}, overlay: null, mapMoving: false, validCenter: true, cannotCalculate: false,
  };
  for (const key of ['reset', 'setTab', 'setShape', 'setTargetKm', 'setDrawingOpen', 'setCustomTemplate', 'setCustomSource', 'setDiagnostics', 'setRoadMode', 'setDeviceOnly', 'changeSearch', 'start', 'cancel', 'locate', 'setSelected', 'setFixedCenter', 'setMapMoving', 'setMapReady', 'setValidCenter']) mockG[key] = jest.fn();
  mockG.setTab.mockImplementation((tab: string) => { mockG.tab = tab; });
});

test('UI-GEN-01: generation requires confirmation, cancel does not compute or lose conditions', async () => {
  const chosenOrigin = { lat: 37.58135, lng: 126.96933 };
  mockG.dataset.synthetic = false;
  mockG.centerState.center = chosenOrigin;
  await render(<CourseGenerationScreen />);
  await fireEvent.press(screen.getByTestId('calculate-route'));
  expect(screen.getByText('현재 설정으로 코스 생성할까요?')).toBeVisible();
  expect(mockG.start).not.toHaveBeenCalled();
  expect(screen.getByText('코스 생성 1회 차감')).toBeVisible();
  expect(screen.getByTestId('generation-remaining')).toHaveTextContent('3회');
  expect(screen.getByTestId('generation-after')).toHaveTextContent('2회');
  expect(screen.getByTestId('generation-summary-map')).toHaveTextContent('3Km');
  expect(screen.getByTestId('generation-summary-flag')).toHaveTextContent('하트 코스');
  await fireEvent.press(screen.getByTestId('generation-confirm-cancel'));
  expect(mockG.start).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByTestId('calculate-route'));
  await fireEvent.press(screen.getByTestId('generation-confirm'));
  expect(mockG.start).toHaveBeenCalledTimes(1);
  expect(mockG.start).toHaveBeenCalledWith({ origin: chosenOrigin, shape: 'heart', targetKm: 3, customTemplate: undefined });
});

test('UI-GEN-02: unavailable location or a running job cannot open another generation', async () => {
  mockG.cannotCalculate = true;
  await render(<CourseGenerationScreen />);
  expect(screen.getByTestId('calculate-route')).toBeDisabled();
  mockG.cannotCalculate = false; mockG.state = { kind: 'running', message: '계산 중' };
  await screen.rerender(<CourseGenerationScreen />);
  expect(screen.getByTestId('calculate-route')).toBeDisabled();
  await fireEvent.press(screen.getByTestId('cancel-route'));
  expect(mockG.cancel).toHaveBeenCalledTimes(1);
});

test('UI-GEN-03: old result keeps its conditions and real candidate count after editing the next input', async () => {
  mockG.tab = 'conditions'; mockG.completed = completed(); mockG.shape = 'fish'; mockG.targetKm = 7;
  const previous = mockG.completed;
  mockG.state = { kind: 'done', message: '2개 코스를 찾았어요.' };
  await render(<CourseGenerationScreen />);
  expect(screen.getByTestId('generation-changed')).toBeVisible();
  await fireEvent.press(screen.getByTestId('calculate-route'));
  await fireEvent.press(screen.getByTestId('generation-confirm-cancel'));
  expect(mockG.completed).toBe(previous);
  expect(mockG.start).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByTestId('generation-view-results'));
  expect(mockG.setTab).toHaveBeenCalledWith('results');
  await screen.rerender(<CourseGenerationScreen />);
  expect(screen.getByText('추천 코스 2개')).toBeVisible();
  expect(mockMapProps.origin).toEqual(grid.origin);
  expect(mockMapProps.interactive).toBe(false);
  expect(screen.queryByTestId('candidate-2')).toBeNull();
  expect(screen.getByTestId('candidate-0').props.accessibilityState.selected).toBe(true);
  expect(screen.getAllByText(/예상 러닝 시간 :/).length).toBe(2);
  await fireEvent.press(screen.getByTestId('candidate-1'));
  expect(mockG.setSelected).toHaveBeenCalledWith(1);
  await fireEvent.press(screen.getByTestId('candidate-detail-1'));
  expect(mockPush.mock.lastCall?.[0]).toMatchObject({ pathname: '/course-candidate' });
});

test('UI-GEN-04: target toggle changes the map layer without changing the selected result', async () => {
  mockG.tab = 'results'; mockG.completed = completed(); mockG.overlay = { route: {}, target: {} };
  await render(<CourseGenerationScreen />);
  const overlay = mockMapProps.routeOverlay;
  expect(mockMapProps.showTarget).toBe(true);
  await fireEvent.press(screen.getByTestId('generation-target-toggle'));
  expect(mockMapProps.showTarget).toBe(false);
  expect(mockMapProps.routeOverlay).toBe(overlay);
  expect(mockG.setSelected).not.toHaveBeenCalled();
});

test('UI-GEN-05: zero candidates and failure remain explicit and allow editing', async () => {
  jest.spyOn(Alert,'alert').mockImplementation(()=>{});
  mockG.tab = 'results'; mockG.completed = completed(0); mockG.state = { kind: 'done', message: '없어요' };
  await render(<CourseGenerationScreen />);
  expect(screen.getByTestId('generation-empty')).toBeVisible();
  expect(screen.queryByTestId('candidate-detail-0')).toBeNull();
  await fireEvent.press(screen.getByTestId('generation-edit'));
  expect(mockG.start).not.toHaveBeenCalled();
  expect(Alert.alert).toHaveBeenCalledWith('재설정 및 재생성하기',expect.stringContaining('생성 횟수는 차감되지 않습니다'),expect.any(Array));
  expect(mockG.start).not.toHaveBeenCalled();
  mockG.tab = 'results'; mockG.completed = null; mockG.state = { kind: 'error', message: '도로 자료를 받을 수 없어요.' };
  await screen.rerender(<CourseGenerationScreen />);
  expect(screen.getByTestId('calculation-error')).toHaveTextContent('도로 자료를 받을 수 없어요.');
  expect(screen.queryByTestId('candidate-0')).toBeNull();
});

test('UI-GEN-06: a condition changed while confirmation was open must be confirmed again', async () => {
  await render(<CourseGenerationScreen />);
  await fireEvent.press(screen.getByTestId('calculate-route'));
  mockG.targetKm = 7;
  await screen.rerender(<CourseGenerationScreen />);
  await fireEvent.press(screen.getByTestId('generation-confirm'));
  expect(mockG.start).not.toHaveBeenCalled();
  expect(screen.getByText('조건이 바뀌었어요. 현재 조건을 다시 확인해 주세요.')).toBeVisible();
});

test('UI-GEN-07: recommendation reset warns, preserves results on cancel and returns to conditions without generating', async () => {
  mockG.tab='results';mockG.completed=completed();const result=mockG.completed;
  const alert=jest.spyOn(Alert,'alert').mockImplementation(()=>{});
  await render(<CourseGenerationScreen/>);await fireEvent.press(screen.getByTestId('generation-edit'));
  expect(mockG.reset).not.toHaveBeenCalled();expect(mockG.completed).toBe(result);expect(mockG.start).not.toHaveBeenCalled();
  const buttons=alert.mock.calls.at(-1)![2]!;expect(buttons.map(b=>b.text)).toEqual(['취소','확인']);
  await act(async()=>buttons.find(b=>b.text==='확인')!.onPress!());
  expect(mockG.reset).toHaveBeenCalledTimes(1);expect(mockG.setTab).toHaveBeenCalledWith('conditions');expect(mockG.start).not.toHaveBeenCalled();alert.mockRestore();
});

test('UI-GEN-08: real-map updates preserve place input and an open distance draft', async () => {
  mockG.dataset.synthetic = false;
  await render(<CourseGenerationScreen />);
  await fireEvent.changeText(screen.getByTestId('place-search-input'), 'Busan city hall');
  await fireEvent.press(screen.getByTestId('distance-more'));
  await fireEvent.changeText(screen.getByTestId('distance-input'), '20');
  mockG.mapMoving = true;
  await screen.rerender(<CourseGenerationScreen />);
  expect(screen.getByTestId('place-search-input')).toHaveDisplayValue('Busan city hall');
  expect(screen.getByTestId('distance-input')).toHaveDisplayValue('20');
  mockAccount = { id: 'another-owner' };
  await screen.rerender(<CourseGenerationScreen />);
  expect(screen.getByTestId('place-search-input')).toHaveDisplayValue('');
  expect(screen.queryByTestId('distance-input')).toBeNull();
});

test('UI-GEN-09: current location queries GPS without opening the picker and blocks duplicate requests', async () => {
  mockG.dataset.synthetic = false;
  await render(<CourseGenerationScreen />);
  await fireEvent.press(screen.getByTestId('route-locate'));
  expect(mockG.locate).toHaveBeenCalledTimes(1);
  expect(mockPush).not.toHaveBeenCalled();
  mockG.centerState.location = { kind: 'loading' };
  await screen.rerender(<CourseGenerationScreen />);
  expect(screen.getByTestId('route-locate')).toBeDisabled();
});

test('UI-GEN-10: removing the tabs still allows returning to a previous result without generating again', async () => {
  mockG.completed = completed(); mockG.shape = 'fish';
  const previous = mockG.completed;
  await render(<CourseGenerationScreen />);
  await fireEvent.press(screen.getByTestId('generation-view-results'));
  expect(mockG.setTab).toHaveBeenCalledWith('results');
  expect(mockG.completed).toBe(previous);
  expect(mockG.start).not.toHaveBeenCalled();
});


test('confirmation uses real exhausted allowance and never computes on cancel', async () => {
  mockUsage.data.generation = { used: 5, total: 5 };
  await render(<CourseGenerationScreen />);
  await fireEvent.press(screen.getByTestId('calculate-route'));
  expect(screen.getByText('코스 생성 횟수를 모두 사용했어요')).toBeVisible();
  expect(screen.getByTestId('allowance-exhausted-count')).toHaveTextContent('5 / 5');
  expect(screen.queryByTestId('generation-confirm')).toBeNull();
  await fireEvent.press(screen.getByText('취소'));
  expect(mockG.start).not.toHaveBeenCalled();
});

test('confirmation does not invent allowance while usage is unavailable', async () => {
  mockUsage.data = null;
  await render(<CourseGenerationScreen />);
  await fireEvent.press(screen.getByTestId('calculate-route'));
  expect(screen.getByTestId('generation-remaining')).toHaveTextContent('—회');
  expect(screen.getByTestId('generation-after')).toHaveTextContent('—회');
  expect(mockG.start).not.toHaveBeenCalled();
});

test('map expansion opens an account-scoped selected draft without generating', async () => {
  mockG.tab = 'results'; mockG.completed = completed(); mockG.selected = 1;
  await render(<CourseGenerationScreen />);
  await fireEvent.press(screen.getByTestId('recommendation-map-open'));
  expect(mockPush.mock.lastCall?.[0]).toMatchObject({ pathname: '/course-map', params: { target: '1' } });
  const { candidateDrafts } = require('../../src/features/course-generation/model');
  const draft = candidateDrafts.get(mockPush.mock.lastCall[0].params.draft, 'owner');
  expect(draft.rank).toBe(2);
  expect(draft.snapshot.shape).toBe('heart');
  expect(mockG.start).not.toHaveBeenCalled();
});


test.each(['cancelled', 'error'])('generation without a completed result returns to editable conditions after %s', async kind => {
  mockG.tab = 'results'; mockG.state = { kind, message: '다시 시도해 주세요.' };
  await render(<CourseGenerationScreen />);
  await fireEvent.press(screen.getByTestId('generation-edit'));
  expect(mockG.reset).toHaveBeenCalledTimes(1);
  expect(mockG.setTab).toHaveBeenCalledWith('conditions');
  expect(screen.queryByTestId('regeneration-confirm')).toBeNull();
  expect(mockG.start).not.toHaveBeenCalled();
  expect(mockG.shape).toBe('heart');
  expect(mockG.targetKm).toBe(3);
});

 test('changing the selected shape removes the heart orange tint',async()=>{
  const view=await render(<CourseGenerationScreen/>);
  mockG.shape='star';await view.rerender(<CourseGenerationScreen/>);
  const heart=screen.getByTestId('icon-heart'),star=screen.getByTestId('icon-star');
  expect(screen.getByTestId('shape-heart').props.accessibilityState.selected).toBe(false);
  expect(screen.getByTestId('shape-star').props.accessibilityState.selected).toBe(true);
  expect(heart!.props.color).not.toBe(star!.props.color);expect(star!.props.color).toBe('#FC5602');
 });

test('detail reset request opens populated course settings without consuming another generation',async()=>{
 const {requestRegeneration}=require('../../src/features/course-generation/regeneration-request');
 mockParams={resetRequest:requestRegeneration('owner',{origin:grid.origin,shape:'star',targetKm:7})};
 await render(<CourseGenerationScreen/>);expect(mockG.start).not.toHaveBeenCalled();expect(mockG.reset).toHaveBeenCalled();expect(mockG.setTab).toHaveBeenCalledWith('conditions');expect(mockG.setShape).toHaveBeenCalledWith('star');expect(mockG.setTargetKm).toHaveBeenCalledWith(7);
});


test('nearby comparison requires a choice and preserves the expansion reason with separate origin distance',async()=>{
 mockG.tab='results';mockG.completed=completed();mockG.selected=-1;mockG.state={kind:'done'};
 mockG.completed.result.proximity={defaultIndex:null,comparisonRequired:true,sourceKnown:true,stages:[300,500]};
 mockG.completed.result.candidates=mockG.completed.result.candidates.map((c:any,i:number)=>({...c,recommendation:i?'shape':'nearby'}));
 await render(<CourseGenerationScreen/>);
 expect(screen.getByTestId('nearby-explanation')).toHaveTextContent(/5점/);
 expect(screen.getByTestId('nearby-explanation')).toHaveTextContent(/300m → 500m/);
 expect(screen.getByText('가까운 코스')).toBeVisible();expect(screen.getByText('유사도가 높은 코스')).toBeVisible();
 expect(screen.getByTestId('candidate-0').props.accessibilityState.selected).toBe(false);
 expect(screen.queryByTestId('recommendation-map-open')).toBeNull();
 expect(screen.getAllByText(/코스까지 이동 거리/)).toHaveLength(2);
 await fireEvent.press(screen.getByTestId('candidate-1'));expect(mockG.setSelected).toHaveBeenCalledWith(1);
});

test('unconfirmed source connection is explained instead of suggesting a nearby course',async()=>{
 mockG.tab='results';mockG.completed=completed(1);mockG.selected=-1;mockG.state={kind:'done'};
 mockG.completed.result.proximity={defaultIndex:null,comparisonRequired:false,sourceKnown:false,stages:[]};
 mockG.completed.result.candidates=mockG.completed.result.candidates.map((c:any)=>({...c,recommendation:'unknown'}));
 await render(<CourseGenerationScreen/>);expect(screen.getByTestId('nearby-explanation')).toHaveTextContent(/보행 도로 연결을 확인하지 못/);
 expect(screen.getByText('접근 거리 확인 불가')).toBeVisible();expect(screen.queryByText('가까운 코스')).toBeNull();
});

test('qualified far-only results explain the threshold and require manual selection',async()=>{
 mockG.tab='results';mockG.completed=completed(1);mockG.selected=-1;mockG.state={kind:'done'};
 mockG.completed.result.proximity={defaultIndex:null,comparisonRequired:false,sourceKnown:true,stages:[300,500,1000]};
 mockG.completed.result.candidates[0]={...mockG.completed.result.candidates[0],recommendation:'far',approach:{distanceM:1500}};
 await render(<CourseGenerationScreen/>);
 expect(screen.getByTestId('nearby-explanation')).toHaveTextContent(/합류 1km 이내에 유사도 기준을 만족하는 코스가 없어 더 먼 대안/);
 expect(screen.getByTestId('candidate-0').props.accessibilityState.selected).toBe(false);
 expect(screen.queryByTestId('recommendation-map-open')).toBeNull();
});

test('empty qualified results explain the minimum without offering nonexistent alternatives',async()=>{
 mockG.tab='results';mockG.completed=completed(0);mockG.completed.liveRoads=true;mockG.selected=-1;mockG.state={kind:'done'};
 mockG.completed.result.proximity={defaultIndex:null,comparisonRequired:false,sourceKnown:true,stages:[300,500,1000]};
 await render(<CourseGenerationScreen/>);
 expect(screen.getByTestId('generation-empty')).toHaveTextContent(/유사도 50% 이상인 코스를 찾지 못했어요\./);
 expect(screen.queryByTestId('nearby-explanation')).toBeNull();
 expect(screen.queryByTestId('generation-run')).toBeNull();
 mockG.completed.result.proximity.sourceKnown=false;
 await screen.rerender(<CourseGenerationScreen/>);
 expect(screen.getByTestId('nearby-explanation')).toHaveTextContent(/보행 도로 연결을 확인하지 못/);
 expect(screen.getByTestId('generation-empty')).not.toHaveTextContent(/50%/);
});

 test('guest generation opens signup benefits without computing even when map is not ready',async()=>{
  mockAccount=null;mockG.cannotCalculate=true;
  await render(<CourseGenerationScreen/>);
  expect(screen.getByTestId('calculate-route')).toBeEnabled();
  await fireEvent.press(screen.getByTestId('calculate-route'));
  expect(screen.getByText('무료 코스 저장')).toBeVisible();
  expect(screen.queryByTestId('generation-confirm')).toBeNull();
  await fireEvent.press(screen.getByTestId('guest-signup'));
  expect(mockPush).toHaveBeenCalledWith({pathname:'/account-entry',params:{mode:'signup'}});
  expect(mockG.start).not.toHaveBeenCalled();
 });
 test('recommendations sort similarity while preserving original candidate actions',async()=>{
  mockG.tab='results';mockG.completed=completed();mockG.selected=1;
  mockG.completed.result.candidates=mockG.completed.result.candidates.map((c:any,i:number)=>({...c,score:{...c.score,raw:i?95:60}}));
  await render(<CourseGenerationScreen/>);
  const rows=screen.getAllByLabelText(/^유사도/);
  expect(rows.map(row=>row.props.testID)).toEqual(['candidate-1','candidate-0']);
  await fireEvent.press(rows[0]);expect(mockG.setSelected).toHaveBeenCalledWith(1);
  await fireEvent.press(screen.getByTestId('candidate-detail-1'));
  const {candidateDrafts}=require('../../src/features/course-generation/model');
  expect(candidateDrafts.get(mockPush.mock.lastCall[0].params.draft,'owner').rank).toBe(2);
  expect(screen.queryByText(/코스 난이도/)).toBeNull();
  expect(screen.getByTestId('generation-save')).toBeEnabled();
 });

test('selected recommendation saves only after consent and keeps its original candidate snapshot',async()=>{
 mockG.tab='results';mockG.completed=completed();mockG.selected=1;
 await render(<CourseGenerationScreen/>);await fireEvent.press(screen.getByTestId('generation-save'));
 await waitFor(()=>screen.getByTestId('save-allowance-confirm'));expect(mockSave).not.toHaveBeenCalled();
 await fireEvent.press(screen.getByTestId('save-allowance-confirm'));await waitFor(()=>expect(mockSave).toHaveBeenCalledTimes(1));
 const {courseFromCalculation}=require('../../src/features/route-lab/saved-course');
 expect(mockSave.mock.lastCall[0]).toEqual(courseFromCalculation(mockG.completed,1));expect(mockG.start).not.toHaveBeenCalled();
});

test('selected shape follows live theme changes and only the current shape stays highlighted',async()=>{
 await render(<ThemeProvider palette={colors}><CourseGenerationScreen/></ThemeProvider>);
 expect(screen.getByTestId('shape-heart')).toHaveStyle({backgroundColor:'#FFF0E8'});
 mockG.shape='star';await screen.rerender(<ThemeProvider palette={darkColors}><CourseGenerationScreen/></ThemeProvider>);
 expect(screen.getByTestId('shape-heart')).toHaveStyle({backgroundColor:darkColors.surface});
 expect(screen.getByTestId('shape-star')).toHaveStyle({backgroundColor:darkColors.selectedSurface});
 expect(screen.getByTestId('shape-star').props.accessibilityState.selected).toBe(true);
});

test('dark map selection uses orange and running overlay reflects current calculation message',async()=>{
 mockG.dataset={...mockG.dataset,synthetic:false};
 const view=await render(<ThemeProvider palette={darkColors}><CourseGenerationScreen/></ThemeProvider>);
 expect(screen.getByTestId('icon-mapPin').props.color).toBe(darkColors.action);
 mockG.state={kind:'running',message:'다른 위치의 추천 코스를 찾고 있어요.'};
 await view.rerender(<ThemeProvider palette={darkColors}><CourseGenerationScreen/></ThemeProvider>);
 expect(screen.getByTestId('generation-loading-message')).toHaveTextContent('다른 위치의 추천 코스를 찾고 있어요.');
});


test('course map centers the consent button and removes the preview touch interceptor until opt-in',async()=>{
 mapTransfer.decide(mapTransfer.snapshot(),false);mockG.dataset.synthetic=false;
 await render(<CourseGenerationScreen/>);
 expect(screen.getByTestId('map-consent-center')).toBeVisible();
 expect(screen.getByText('내용 확인하고 지도 보기')).toBeVisible();
 expect(screen.queryByTestId('course-map-preview-open')).toBeNull();
 await fireEvent.press(screen.getByTestId('map-transfer-settings'));
 expect(mapTransfer.snapshot().allowed).toBe(false);
 await fireEvent.press(screen.getByText('동의하지 않음'));
 expect(mapTransfer.snapshot().allowed).toBe(false);
 expect(screen.getByTestId('map-consent-center')).toBeVisible();
});
test('empty recommendations explain that no generation credit was charged before resetting',async()=>{
 mockG.completed=completed(0);mockG.tab='results';mockG.state={kind:'done',message:'조건에 맞는 코스가 없어요.'};
 const alert=jest.spyOn(Alert,'alert').mockImplementation(()=>{});
 try{
  await render(<CourseGenerationScreen/>);
  await fireEvent.press(screen.getByTestId('generation-edit'));
  expect(alert.mock.calls[0][1]).toContain('생성 횟수는 차감되지 않습니다');
  expect(alert.mock.calls[0][1]).not.toContain('생성 코스는 삭제');
  const confirm=alert.mock.calls[0][2]!.find((b:any)=>b.text==='확인');
  await act(()=>confirm!.onPress!());expect(mockG.reset).toHaveBeenCalled();expect(mockG.setTab).toHaveBeenCalledWith('conditions');
 }finally{alert.mockRestore();}
});
