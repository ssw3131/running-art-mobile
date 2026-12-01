jest.mock('expo-router',()=>({Stack:{Screen:()=>null}}));
import {fireEvent,render,screen,waitFor} from '@testing-library/react-native';
import AccountLocation from '../../src/app/account-location';
import {AlertHost} from '../../src/components/ui/AlertHost';
import {locationConsent} from '../../src/modules/location-consent/runtime';
const mockStatus={owner:'qa',policy:{id:'v1',body:'qa'},scopes:[{scope:'running',state:'active',revision:1,policy_id:'v1',erasing:false,erase_before:0}]};
jest.mock('../../src/modules/location-consent/runtime',()=>({locationConsent:{snapshot:()=>mockStatus,subscribe:()=>()=>{},refresh:jest.fn(async()=>mockStatus),change:jest.fn(async()=>mockStatus)}}));
jest.mock('../../src/features/account/use-account',()=>({useAccountData:()=>({preferences:{theme:'light'}})}));
jest.mock('../../src/features/map/location-use',()=>({requestLocationUse:jest.fn(async()=>true)}));
beforeEach(()=>{jest.mocked(locationConsent.change).mockReset().mockResolvedValue(mockStatus as any);});
test('withdrawal requires explicit confirmation and discloses run-summary deletion',async()=>{
 await render(<><AccountLocation/><AlertHost/></>);
 await fireEvent.press(screen.getByRole('button',{name:'위치정보 이용 동의 철회'}));
 expect(screen.getByText(/GPS 러닝 수집과 전송을 중단합니다/)).toBeVisible();expect(locationConsent.change).not.toHaveBeenCalled();
 await fireEvent.press(screen.getByRole('button',{name:'취소'}));expect(locationConsent.change).not.toHaveBeenCalled();
 await fireEvent.press(screen.getByRole('button',{name:'위치정보 이용 동의 철회'}));await fireEvent.press(screen.getByRole('button',{name:'동의 철회'}));
 await waitFor(()=>expect(locationConsent.change).toHaveBeenCalledWith('running','revoke'));
 expect(await screen.findByText(/다른 기기의 기기 사본은 다시 연결할 때/)).toBeVisible();
});
test('server failure is not rendered as withdrawal complete',async()=>{
 jest.mocked(locationConsent.change).mockRejectedValue(Error('서버 삭제 대기'));
 await render(<><AccountLocation/><AlertHost/></>);await fireEvent.press(screen.getByRole('button',{name:'위치정보 이용 동의 철회'}));await fireEvent.press(screen.getByRole('button',{name:'동의 철회'}));
 expect(await screen.findByText('서버 삭제 대기')).toBeVisible();expect(screen.queryByText(/서버 삭제가 완료/)).toBeNull();
});
