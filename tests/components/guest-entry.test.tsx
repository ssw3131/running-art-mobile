import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import EntryScreen from '../../src/features/membership/EntryScreen';
import { guestAccess } from '../../src/modules/auth/guest-access';
import { GuestMemberNotice } from '../../src/features/auth/GuestMemberNotice';
const mockSignIn = jest.fn();
let mockBrowserState: { busy?: boolean; message?: string; browserRetry?: { provider: string; mode: string } };
let mockAccount:any=null;const mockSignOut=jest.fn();
let mockMode:string|undefined='login';let mockLogoutNotice=0;const mockReplace=jest.fn();
jest.mock('expo-router',()=>({router:{replace:(...args:any[])=>mockReplace(...args)},useLocalSearchParams:()=>({mode:mockMode})}));
jest.mock('../../src/features/auth/use-auth',()=>({useAuth:()=>({ready:true,account:mockAccount,logoutNotice:mockLogoutNotice,configured:true,busy:false,providers:['kakao','custom:naver','google'], ...mockBrowserState})}));
jest.mock('../../src/modules/auth/runtime',()=>({authentication:{signIn:(...args: unknown[])=>mockSignIn(...args),signOut:()=>mockSignOut()}}));
beforeEach(()=>{mockBrowserState={};mockSignIn.mockReset();mockAccount=null;mockSignOut.mockReset();guestAccess.leave();mockLogoutNotice=0;mockReplace.mockReset();});
test.each(['login','signup'])('%s guest entry opens browsing without authenticating',async mode=>{
 mockMode=mode;await render(<EntryScreen/>);await fireEvent.press(screen.getByTestId('signup-guest'));
 expect(guestAccess.getSnapshot()).toBe(true);expect(mockReplace).toHaveBeenCalledWith('/');
 if(mode==='signup'){expect(screen.getByText('러닝코스 생성 5회, 저장 10회 무료!',{exact:false})).toBeVisible();expect(screen.getByTestId('signup-free-allowance-policy')).toHaveTextContent('가입 시 1회 제공 · 매월 무료 추가 없음');}
});
test('member tab notice never mounts guest record readers',async()=>{
 const read=jest.fn();function Private(){read();return null;}
 await render(<GuestMemberNotice><Private/></GuestMemberNotice>);expect(read).not.toHaveBeenCalled();expect(screen.getByTestId('guest-member-notice')).toBeVisible();
});

test('a verified logout switches an already mounted signup screen to login without persistent success text',async()=>{
 mockMode=undefined;const view=await render(<EntryScreen/>);expect(screen.getByText('RunPen 회원 가입')).toBeVisible();
 mockLogoutNotice=1;await view.rerender(<EntryScreen/>);expect(screen.getByText('나의 러닝을 작품으로 간직하세요')).toBeVisible();expect(screen.queryByText('RunPen 회원 가입')).toBeNull();expect(screen.queryByTestId('signup-auth-message')).toBeNull();
});

 test('existing app account can log out before choosing another account',async()=>{
 mockAccount={id:'old-owner'};const view=await render(<EntryScreen/>);
 expect(screen.queryByTestId('signup-guest')).toBeNull();
 await fireEvent.press(screen.getByTestId('entry-switch-account'));expect(mockSignOut).toHaveBeenCalledTimes(1);
 expect(screen.getByTestId('entry-switch-account')).toBeVisible();
 mockAccount=null;mockLogoutNotice=1;await view.rerender(<EntryScreen/>);
 expect(screen.queryByTestId('entry-switch-account')).toBeNull();expect(screen.getByTestId('signup-guest')).toBeVisible();
});

test.each(['login', 'signup'])('%s browser recovery keeps the provider and mode, then clears while busy', async mode => {
  mockMode = mode;
  const view = await render(<EntryScreen />);
  expect(screen.queryByTestId('auth-retry')).toBeNull();
  await fireEvent.press(screen.getByTestId('signup-kakao'));
  expect(mockSignIn).toHaveBeenCalledWith('kakao', mode, false);
  mockBrowserState = { busy: true };
  await view.rerender(<EntryScreen />);
  expect(screen.getByTestId('signup-kakao').props.accessibilityState.busy).toBe(true);
  expect(screen.getByTestId('signup-guest')).toBeDisabled();
  expect(screen.getByTestId('signup-google')).toBeDisabled();
  mockBrowserState = { message: '로그인 화면을 열지 못했어요. (AUTH-01)', browserRetry: { provider: 'kakao', mode } };
  await view.rerender(<EntryScreen />);
  expect(screen.getByTestId('signup-auth-message')).toHaveTextContent('로그인 화면을 열지 못했어요. (AUTH-01)');
  expect(screen.getByTestId('signup-guest')).toBeEnabled();
  await fireEvent.press(screen.getByTestId('auth-retry'));
  expect(mockSignIn).toHaveBeenLastCalledWith('kakao', mode, false);
  await fireEvent.press(screen.getByTestId('auth-choose-browser'));
  expect(mockSignIn).toHaveBeenLastCalledWith('kakao', mode, true);
  mockBrowserState = { busy: true };
  await view.rerender(<EntryScreen />);
  expect(screen.queryByTestId('auth-choose-browser')).toBeNull();
  expect(screen.queryByTestId('signup-auth-message')).toBeNull();
});
