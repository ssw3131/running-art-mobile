import React from 'react';
import { Image as NativeImage } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import RunCardScreen from '../../src/app/run-card';
import { AlertHost } from '../../src/components/ui/AlertHost';

const mockCapture = jest.fn(), mockRetain = jest.fn(), mockShare = jest.fn(), mockRelease = jest.fn();
const mockMap = jest.fn(() => ({pending:false})), mockAddress = jest.fn();
let mockOwner = 'owner';
jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, useLocalSearchParams: () => ({ id: 'record' }), useFocusEffect: (effect: any) => require('react').useEffect(effect, [effect]) }));
jest.mock('../../src/features/auth/use-auth', () => ({ useAuth: () => ({ account: { id: mockOwner, name: '러너' } }) }));
jest.mock('../../src/modules/auth/runtime', () => ({ authentication: { getSnapshot: () => ({ account: { id: mockOwner } }) } }));
jest.mock('../../src/features/achievements/use-run-result', () => ({ useCardRun: () => ({ data:{ status:'completed', startedAt:0, activeMs:60000, distanceM:100 }, error:'', retry:jest.fn() }), useRunResult: () => ({ data: { run: { status: 'completed', startedAt: 0, activeMs: 60000, distanceM: 100 }, course: null, points: [],achievements:{badges:[]} }, error: '', retry: jest.fn() }) }));
jest.mock('../../src/features/achievements/use-share-map',()=>({useShareMap:(...args: unknown[])=>mockMap.apply(null,args as [])}));
jest.mock('../../src/features/course-generation/use-point-address',()=>({usePointAddress:mockAddress}));
jest.mock('../../src/features/account/use-profile-photo',()=>({useProfilePhoto:()=>null}));
jest.mock('../../src/features/achievements/ShareCard', () => ({ ShareCard: ({ onReady, onError }: any) => require('react').createElement(require('react-native').View, { testID: 'canvas', onReady, onError }) }));
jest.mock('../../src/features/achievements/AchievementImage', () => ({ AchievementImage: (props: any) => require('react').createElement(require('react-native').View, props) }));
jest.mock('../../src/features/service/open-service-tab', () => ({ openServiceTab: jest.fn() }));
jest.mock('react-native-view-shot', () => ({ captureRef: (...args: any[]) => mockCapture(...args), releaseCapture: (...args: any[]) => mockRelease(...args) }));
jest.mock('../../src/modules/achievements/image-file', () => ({ retainCard: (...args: any[]) => mockRetain(...args), shareCardFile: (...args: any[]) => mockShare(...args), saveCardFile: jest.fn().mockResolvedValue('saved') }));

beforeEach(() => {
  mockMap.mockClear(); mockAddress.mockClear(); mockOwner = 'owner'; mockCapture.mockReset().mockResolvedValue('file:///capture.png');
  mockRetain.mockReset().mockResolvedValue('file:///retained.png'); mockShare.mockReset().mockResolvedValue(undefined); mockRelease.mockReset();
  jest.spyOn(NativeImage, 'getSize').mockResolvedValue({ width: 1080, height: 1080 });
});
afterEach(() => jest.restoreAllMocks());

test('shows image preparation, retries a failed canvas, then shares the retained PNG', async () => {
  await render(<RunCardScreen/>);
  expect(screen.getByTestId('card-loading')).toBeTruthy();
  expect(screen.getByTestId('card-share')).toBeDisabled();
  expect(mockMap).not.toHaveBeenCalled(); expect(mockAddress).not.toHaveBeenCalled();
  const staleReady = screen.getByTestId('canvas').props.onReady;
  await fireEvent(screen.getByTestId('canvas'), 'error');
  await fireEvent.press(screen.getByText('카드 이미지 다시 불러오기'));
  await act(() => staleReady());
  expect(screen.getByTestId('card-share')).toBeDisabled();
  await fireEvent(screen.getByTestId('canvas'), 'ready');
  expect(screen.getByTestId('card-share')).toBeEnabled();
  await fireEvent.press(screen.getByTestId('card-share'));
  await waitFor(() => expect(mockShare).toHaveBeenCalledWith('file:///retained.png', expect.any(Function), 'kakao'));
  expect(mockCapture).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ format: 'png', width: 1080, height: 1080 }));
  expect(mockRelease).toHaveBeenCalledWith('file:///capture.png');
  expect(screen.getByTestId('card-png-preview')).toBeTruthy();
});

test('Kakao failure uses the shared alert and can retry the same PNG without recapturing', async () => {
  mockShare.mockRejectedValueOnce(new Error('no activity'));
  await render(<><RunCardScreen/><AlertHost/></>); await fireEvent(screen.getByTestId('canvas'), 'ready');
  await fireEvent.press(screen.getByTestId('card-share'));
  await waitFor(() => expect(screen.getByText('카카오톡 공유 안내')).toBeVisible());
  expect(screen.getByText('카카오톡을 열지 못했어요. 카카오톡 설치 여부를 확인해 주세요.')).toBeVisible();
  expect(screen.queryByTestId('card-message')).toBeNull();
  await fireEvent.press(screen.getByTestId('app-alert-action-0'));
  expect(screen.queryByText('카카오톡 공유 안내')).toBeNull();
  await fireEvent.press(screen.getByTestId('card-share'));
  await waitFor(() => expect(mockShare).toHaveBeenCalledTimes(2));
  expect(mockCapture).toHaveBeenCalledTimes(1);
});

test('capture failure is distinguished from sharing failure and does not send a file', async () => {
  mockCapture.mockRejectedValueOnce(new Error('view not ready'));
  await render(<RunCardScreen/>); await fireEvent(screen.getByTestId('canvas'), 'ready');
  await fireEvent.press(screen.getByTestId('card-share'));
  await waitFor(() => expect(screen.getByTestId('card-message')).toHaveTextContent(/카드 이미지를 만들지 못했어요/));
  expect(mockShare).not.toHaveBeenCalled(); expect(screen.getByTestId('card-share')).toBeEnabled();
});

test('account changes during capture prevent retention and external sharing', async () => {
  let finish!: (uri: string) => void;
  mockCapture.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const view = await render(<RunCardScreen/>); await fireEvent(screen.getByTestId('canvas'), 'ready');
  await fireEvent.press(screen.getByTestId('card-share'));
  await waitFor(() => expect(mockCapture).toHaveBeenCalledTimes(1));
  mockOwner = 'different-owner'; await view.rerender(<RunCardScreen/>);
  await act(async () => finish('file:///capture.png'));
  expect(mockRetain).not.toHaveBeenCalled(); expect(mockShare).not.toHaveBeenCalled();
  expect(mockRelease).toHaveBeenCalledWith('file:///capture.png');
});

test('platform selection prepares square and story exports separately without any public link action', async()=>{
 await render(<RunCardScreen/>);
 expect(screen.getByTestId('share-platform-kakao').props.accessibilityState.selected).toBe(true);
 await fireEvent.press(screen.getByTestId('share-platform-story'));
 expect(screen.queryByTestId('card-share')).toBeNull();
 expect(screen.getByTestId('card-story')).toBeDisabled();
 jest.mocked(NativeImage.getSize).mockResolvedValue({width:1080,height:1920});
 await fireEvent(screen.getByTestId('canvas'),'ready');
 await fireEvent.press(screen.getByTestId('card-story'));
 await waitFor(()=>expect(mockCapture).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({width:1080,height:1920})));
 await waitFor(()=>expect(mockShare).toHaveBeenCalledTimes(1));
 expect(screen.queryByTestId('share-platform-link')).toBeNull();
 expect(screen.queryByText('링크 공유')).toBeNull();
 expect(screen.getByTestId('card-story')).toBeEnabled();
 expect(mockShare).toHaveBeenCalledTimes(1);
});

test('saving has explicit square/story choices and retains the selected ratio on return',async()=>{
 await render(<RunCardScreen/>);
 await fireEvent.press(screen.getByTestId('share-platform-save'));
 expect(screen.getByTestId('card-format-square').props.accessibilityState.checked).toBe(true);
 await fireEvent.press(screen.getByTestId('card-format-story'));
 expect(screen.getByTestId('card-format-story').props.accessibilityState.checked).toBe(true);
 await fireEvent.press(screen.getByTestId('share-platform-instagram'));
 await fireEvent.press(screen.getByTestId('share-platform-save'));
 expect(screen.getByTestId('card-format-story').props.accessibilityState.checked).toBe(true);
 expect(screen.getByTestId('card-save')).toBeDisabled();
});

test('hiding nickname or date invalidates the previous PNG and never requests a location image',async()=>{
 await render(<RunCardScreen/>);
 await fireEvent(screen.getByTestId('canvas'),'ready'); await fireEvent.press(screen.getByTestId('card-share'));
 await waitFor(()=>expect(screen.getByTestId('card-png-preview')).toBeTruthy());
 for(const field of ['nickname','date']){
   await fireEvent.press(screen.getByTestId('card-option-'+field));
   expect(screen.getByTestId('card-option-'+field).props.accessibilityState.checked).toBe(false);
 }
 expect(screen.queryByTestId('card-png-preview')).toBeNull();
 expect(screen.getByTestId('card-share')).toBeDisabled();
 expect(mockMap).not.toHaveBeenCalled(); expect(mockAddress).not.toHaveBeenCalled();
});


test('dark sharing keeps the save icon visible, clips circular SNS art and clears the system navigation area',async()=>{
 const {ThemeProvider}=require('../../src/theme/ThemeProvider');const {darkColors}=require('../../src/theme/tokens');
 const area=require('react-native-safe-area-context');const spy=jest.spyOn(area,'useSafeAreaInsets').mockReturnValue({top:24,bottom:48,left:0,right:0});
 try{
  await render(<ThemeProvider palette={darkColors}><RunCardScreen/></ThemeProvider>);
  expect(screen.getByTestId('share-platform-art-save').props.tintColor).toBe(darkColors.text);
  for(const platform of ['instagram','story'])expect(screen.getByTestId(`share-platform-icon-${platform}`)).toHaveStyle({borderRadius:12,overflow:'hidden'});
  expect(screen.getByTestId('run-card-content').props.contentContainerStyle.paddingBottom).toBe(64);
 }finally{spy.mockRestore();}
});


test('dark selected SNS, ratio and checked options use dark surfaces while light art is preserved',async()=>{
 const {ThemeProvider}=require('../../src/theme/ThemeProvider');const {darkColors,colors}=require('../../src/theme/tokens');
 const view=await render(<ThemeProvider palette={darkColors}><RunCardScreen/></ThemeProvider>);
 expect(screen.getByTestId('share-platform-kakao')).toHaveStyle({backgroundColor:darkColors.selectedSurface});
 expect(screen.getByTestId('card-option-nickname-art').props.source).toBe(require('../../assets/achievements/sharing-20261213/checkbox-on-dark.svg'));
 await fireEvent.press(screen.getByTestId('card-option-nickname'));
 expect(screen.queryByTestId('card-option-nickname-art')).toBeNull();
 expect(screen.getByTestId('card-option-nickname').props.accessibilityState.checked).toBe(false);
 await fireEvent.press(screen.getByTestId('card-option-nickname'));
 await fireEvent.press(screen.getByTestId('share-platform-save'));
 expect(screen.getByTestId('card-format-square')).toHaveStyle({backgroundColor:darkColors.selectedSurface});
 expect(screen.getByText('정사각형 1:1')).toHaveStyle({color:darkColors.selected});
 await view.rerender(<ThemeProvider palette={colors}><RunCardScreen/></ThemeProvider>);
 expect(screen.getByTestId('card-option-nickname-art').props.source).toBe(require('../../assets/ui/checkbox-on.svg'));
 expect(screen.getByTestId('card-format-square')).toHaveStyle({backgroundColor:'#FFF1E9'});
});
