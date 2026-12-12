import { ThemeProvider } from '../../src/theme/ThemeProvider';
import { colors, darkColors } from '../../src/theme/tokens';
jest.mock('../../src/features/map/location-use',()=>({requestLocationUse:async()=>true}));
import React from 'react';
import { fireEvent,render,screen,waitFor } from '@testing-library/react-native';
import AccountScreen from '../../src/features/account/AccountScreen';
import AccountWithdrawScreen from '../../src/app/account-withdraw';
import { defaultAccountPreferences } from '../../src/modules/account/model';
const mockSave=jest.fn(),mockSet=jest.fn(),mockPush=jest.fn(),mockReadPermission=jest.fn(),mockRequestPermission=jest.fn(),mockSignOut=jest.fn();
let mockTheme: 'system'|'light'|'dark'='system';
const mockWithdrawal={ready:true,pending:false},mockSync={};
jest.mock('expo-router',()=>({Stack:{Screen:()=>null},router:{push:(...a:any[])=>mockPush(...a)},useFocusEffect:(fn:any)=>require('react').useEffect(fn,[fn])}));
jest.mock('expo-location',()=>({getForegroundPermissionsAsync:(...a:any[])=>mockReadPermission(...a),requestForegroundPermissionsAsync:(...a:any[])=>mockRequestPermission(...a)}));
jest.mock('../../src/features/auth/use-auth',()=>({useAuth:()=>({ready:true,busy:false,configured:true,account:{id:'owner',name:'러너',providers:['google']},providers:['google']})}));
jest.mock('../../src/modules/auth/runtime',()=>({authentication:{getSnapshot:()=>({account:{id:'owner'}}),signOut:()=>mockSignOut()}}));
jest.mock('../../src/modules/sync/runtime',()=>({personalSync:{subscribe:()=>()=>{},getSnapshot:()=>mockSync}}));
jest.mock('../../src/modules/account/withdrawal-runtime',()=>({accountWithdrawal:{subscribe:()=>()=>{},getSnapshot:()=>mockWithdrawal}}));
jest.mock('../../src/features/account/use-account',()=>({useAccountData:()=>({ready:true,preferences:{...require('../../src/modules/account/model').defaultAccountPreferences,theme:mockTheme},setPreferences:mockSet,statistics:{distanceM:12345,activeMs:7200000,finishedCourses:3}})}));
jest.mock('../../src/features/account/ui',()=>({...jest.requireActual('../../src/features/account/ui'),ProfileAvatar:()=>null}));
jest.mock('../../src/features/membership/use-membership',()=>({useMembership:()=>({owner:'owner',status:'complete'})}));
jest.mock('../../src/features/achievements/use-achievements',()=>({useAchievements:()=>({data:{badges:[],awards:[]}})}));
jest.mock('../../src/features/usage/use-usage',()=>({useUsage:()=>({data:{generation:{total:105,used:10},save:{total:15,used:6}}})}));
jest.mock('../../src/modules/storage/database',()=>({getStorage:async()=>({account:{savePreferences:(...a:any[])=>mockSave(...a)}})}));
beforeEach(()=>{mockTheme='system';jest.clearAllMocks();mockReadPermission.mockResolvedValue({granted:false,canAskAgain:true});mockRequestPermission.mockResolvedValue({granted:false});mockSave.mockImplementation(async value=>value);});
test('withdrawal explains the start, cooldown and expiry of the free allowance', async () => {
  await render(<AccountWithdrawScreen />);
  const notice = screen.getByTestId('withdraw-usage-retention');
  expect(notice).toBeVisible();
  expect(notice).toHaveTextContent(/마지막 계정을 삭제하면.*7일이 지나야 다시 가입/);
  expect(notice).toHaveTextContent(/삭제 시점부터 90일 동안.*누적 무료 사용량/);
  expect(notice).toHaveTextContent(/기존 무료 잔여량을 이어 쓰고.*신규 무료 혜택/);
});
test('account shows actual remaining counts and checks permission without requesting it on entry',async()=>{
 await render(<AccountScreen/>);await waitFor(()=>expect(mockReadPermission).toHaveBeenCalled());
 expect(screen.getByText('Google 계정과 연결됨')).toBeVisible();expect(screen.getByText(/95회/)).toBeVisible();expect(screen.getByText(/9회/)).toBeVisible();
 expect(mockRequestPermission).not.toHaveBeenCalled();expect(screen.getByRole('switch',{name:'위치 권한'}).props.accessibilityState.checked).toBe(false);
 await fireEvent.press(screen.getByTestId('setting-location'));await waitFor(()=>expect(mockRequestPermission).toHaveBeenCalledTimes(1));
});
test('voice and theme controls save owned preferences, billing does not invent a purchase history',async()=>{
 await render(<AccountScreen/>);await fireEvent.press(screen.getByTestId('setting-voice'));await waitFor(()=>expect(mockSave).toHaveBeenCalledWith({...defaultAccountPreferences,guidance:{...defaultAccountPreferences.guidance,voice:!defaultAccountPreferences.guidance.voice}}));
 await waitFor(()=>expect(screen.getByTestId('theme-dark')).toBeEnabled());await fireEvent.press(screen.getByTestId('theme-dark'));await waitFor(()=>expect(mockSave).toHaveBeenCalledWith({...defaultAccountPreferences,theme:'dark'}));
 await fireEvent.press(screen.getByTestId('account-purchases'));expect(mockPush).toHaveBeenCalledWith('/purchase-history');expect(mockSignOut).not.toHaveBeenCalled();
});
test('body weight is opt-in, validates input before a write, and can be cleared explicitly',async()=>{
 await render(<AccountScreen/>);await fireEvent.press(screen.getByTestId('account-weight'));
 expect(screen.getByTestId('body-weight-input').props.value).toBe('');expect(mockSave).not.toHaveBeenCalled();
 await fireEvent.changeText(screen.getByTestId('body-weight-input'),'70.55');await fireEvent.press(screen.getByTestId('save-weight'));
 expect(screen.getByRole('alert')).toHaveTextContent(/소수점 한 자리/);expect(mockSave).not.toHaveBeenCalled();
 await fireEvent.changeText(screen.getByTestId('body-weight-input'),'65.5');await fireEvent.press(screen.getByTestId('save-weight'));
 await waitFor(()=>expect(mockSave).toHaveBeenCalledWith({...defaultAccountPreferences,weightKg:65.5}));
 await waitFor(()=>expect(screen.queryByTestId('body-weight-input')).toBeNull());
 await fireEvent.press(screen.getByTestId('account-weight'));await fireEvent.press(screen.getByTestId('save-weight'));
 await waitFor(()=>expect(mockSave).toHaveBeenLastCalledWith(defaultAccountPreferences));
});

 test('pack entry points show actual allowances without inventing an active paid pack',async()=>{
 await render(<AccountScreen/>);expect(screen.getByText('남은 이용 횟수')).toBeVisible();expect(screen.queryByText('이용중')).toBeNull();
 for(const id of ['account-packs','account-benefits']){await fireEvent.press(screen.getByTestId(id));expect(mockPush).toHaveBeenLastCalledWith('/packs');}
 expect(mockSave).not.toHaveBeenCalled();
 });

 test('connected provider is informational and sync has a separate status and navigation row',async()=>{
  await render(<AccountScreen/>);expect(screen.getByTestId('account-provider').props.accessibilityRole).toBeUndefined();
  expect(screen.getByText('꺼짐')).toBeVisible();await fireEvent.press(screen.getByTestId('account-sync'));expect(mockPush).toHaveBeenLastCalledWith('/account-sync');
  await fireEvent.press(screen.getByTestId('account-refunds'));expect(mockPush).toHaveBeenLastCalledWith('/payment-refunds');
 });
 test('turning location off waits for confirmation before opening device settings',async()=>{
  mockReadPermission.mockResolvedValue({granted:true});const {AppAlert}=require('../../src/components/ui/app-alert');const {Linking}=require('react-native');
  const alert=jest.spyOn(AppAlert,'alert').mockImplementation(()=>{}),settings=jest.spyOn(Linking,'openSettings').mockResolvedValue(undefined);
  await render(<AccountScreen/>);await waitFor(()=>expect(screen.getByRole('switch',{name:'위치 권한'}).props.accessibilityState.checked).toBe(true));
  await fireEvent.press(screen.getByTestId('setting-location'));expect(settings).not.toHaveBeenCalled();expect(alert).toHaveBeenCalledWith('위치 권한을 끌까요?',expect.any(String),expect.any(Array),expect.any(Object));
  const actions=alert.mock.calls[0][2] as any[];actions[1].onPress();expect(settings).toHaveBeenCalledTimes(1);alert.mockRestore();settings.mockRestore();
 });

 test('sync navigation renders the actual refresh and trailing arrow assets with nonshrinking geometry',async()=>{
  await render(<AccountScreen/>);
  expect(screen.getByTestId('account-sync-left-icon')).toHaveStyle({width:16,height:16,flexShrink:0});
  expect(screen.getByTestId('account-sync-right-icon')).toHaveStyle({width:30,height:30,flexShrink:0});
  await fireEvent.press(screen.getByTestId('account-sync'));expect(mockPush).toHaveBeenLastCalledWith('/account-sync');
 });

 test('Figma map, refund and user icons remain readable in dark mode',async()=>{
  mockTheme='dark';await render(<ThemeProvider palette={darkColors}><AccountScreen/></ThemeProvider>);
  for(const name of ['theme','refunds','account']) expect(screen.getByTestId(`account-${name}-icon`).props.tintColor).toBe(require('react-native').processColor(name==='refunds'?darkColors.muted:darkColors.text));
 });

test('remaining allowance changes its own palette with account preferences and preserves actual counts',async()=>{
 mockTheme='light';await render(<ThemeProvider palette={colors}><AccountScreen/></ThemeProvider>);
 expect(screen.getByTestId('account-allowance')).toHaveStyle({backgroundColor:'#FEF2EC'});
 mockTheme='dark';await screen.rerender(<ThemeProvider palette={darkColors}><AccountScreen/></ThemeProvider>);
 expect(screen.getByTestId('account-allowance')).toHaveStyle({backgroundColor:darkColors.allowanceSurface});
 expect(screen.getByText('남은 이용 횟수')).toHaveStyle({color:darkColors.allowanceHeading});
 expect(screen.getByText(/95회/)).toHaveStyle({color:darkColors.selected});
 expect(screen.getByText(/9회/)).toBeVisible();
 expect(mockSave).not.toHaveBeenCalled();
});
