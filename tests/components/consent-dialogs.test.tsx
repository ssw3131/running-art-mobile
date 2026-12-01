import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AlertHost } from '../../src/components/ui/AlertHost';
import { AppAlert, alertStore } from '../../src/components/ui/app-alert';
import { LocationUseHost } from '../../src/features/map/LocationUseHost';
import { locationUse, promptLocationUse } from '../../src/features/map/location-prompt';
const requestLocationUse=(scope:'current'|'running'='current',signal?:AbortSignal)=>promptLocationUse(scope,{id:'qa-location',body:'게시된 위치정보 약관 본문'},signal);
const mockPolicy=jest.fn();
jest.mock('../../src/modules/auth/runtime',()=>({authClient:{rpc:(...args:unknown[])=>mockPolicy(...args)}}));
afterEach(()=>{const current=locationUse.snapshot();if(current)locationUse.answer(current.id,false);let alert=alertStore.snapshot();while(alert){alertStore.dismiss(alert.id);alert=alertStore.snapshot();}});
test('confirm waits for explicit acceptance; cancel and single alert do not run the destructive action',async()=>{
 const confirm=jest.fn();await render(<AlertHost/>);
 await act(()=>AppAlert.alert('기록 삭제','복구할 수 없어요.',[{text:'취소',style:'cancel'},{text:'삭제',onPress:confirm}]));
 expect(confirm).not.toHaveBeenCalled();await fireEvent.press(screen.getByRole('button',{name:'취소'}));expect(confirm).not.toHaveBeenCalled();
 await act(()=>AppAlert.alert('기록 삭제','복구할 수 없어요.',[{text:'취소',style:'cancel'},{text:'삭제',onPress:confirm}]));
 await fireEvent.press(screen.getByRole('button',{name:'삭제'}));expect(confirm).toHaveBeenCalledTimes(1);
 await act(()=>AppAlert.alert('저장 완료'));expect(screen.getByRole('button',{name:'확인'})).toBeVisible();await fireEvent.press(screen.getByRole('button',{name:'확인'}));expect(screen.queryByText('저장 완료')).toBeNull();
});
test('location disclosure never accepts implicitly; policy can be read and returned from before cancel',async()=>{
 mockPolicy.mockResolvedValue({data:{body:'게시된 위치정보 약관 본문'},error:null});await render(<LocationUseHost/>);
 let answer!:Promise<boolean>;await act(()=>{answer=requestLocationUse();});
 expect(screen.getByText('현재 위치 사용')).toBeVisible();
 await fireEvent.press(screen.getByTestId('location-use-policy'));
 expect(await screen.findByText('게시된 위치정보 약관 본문')).toBeVisible();expect(mockPolicy).not.toHaveBeenCalled();
 await fireEvent.press(screen.getByText('안내로 돌아가기'));await fireEvent.press(screen.getByTestId('location-use-cancel'));expect(await answer).toBe(false);
 await act(()=>{answer=requestLocationUse('running');});await fireEvent.press(screen.getByTestId('location-use-accept'));expect(await answer).toBe(true);
});
test('an aborted or superseded disclosure cannot enable GPS',async()=>{
 const a=new AbortController();const first=requestLocationUse('current',a.signal);a.abort();expect(await first).toBe(false);expect(locationUse.snapshot()).toBeNull();
 const second=requestLocationUse();const third=requestLocationUse('running');expect(await second).toBe(false);locationUse.answer(locationUse.snapshot()!.id,true);expect(await third).toBe(true);
});
