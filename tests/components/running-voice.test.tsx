import { trackingDriver } from '../../src/modules/running/native-driver';
const mockFeedback=jest.fn(),mockSelect=jest.fn();
jest.mock('expo-location',()=>({}));
jest.mock('expo-task-manager',()=>({}));
jest.mock('../../src/modules/guidance/native',()=>({guidanceNative:{selectVoice:(...args:any[])=>mockSelect(...args),feedbackLive:(...args:any[])=>mockFeedback(...args)}}));
const cues=[
 ['left','turn','잠시 후 좌회전하세요.'],['right','turn','잠시 후 우회전하세요.'],['uturn','turn','잠시 후 뒤로 돌아가세요.'],
 ['short','straight','다음 안내까지 직진하세요.'],['200','straight','200미터 직진하세요.'],['more','straight','200미터 더 직진하세요.'],
 ['off','off-route','코스를 벗어났어요. 화면에서 돌아가는 경로를 확인해 주세요.'],['return','returned','코스로 돌아왔어요. 남은 코스를 이어가세요.'],['arrival','arrival','코스를 완주했어요. 축하합니다!'],
] as const;
for(const [id,kind,text] of cues)test(`GPS forwards ${id} recording only with voice enabled; vibration stays independent`,()=>{
 const event={id,kind,text,vibrate:kind==='off-route',timestamp:0};
 trackingDriver.feedback!([event],true);expect(mockFeedback).toHaveBeenLastCalledWith(id,text,event.vibrate);
 trackingDriver.feedback!([event],false);expect(mockFeedback).toHaveBeenLastCalledWith(id,'',event.vibrate);
});
test('batched turn replaces a straight cue without losing a safety vibration',()=>{
 trackingDriver.feedback!([{id:'straight',kind:'straight',text:'200미터 직진하세요.',vibrate:true,timestamp:0},{id:'turn',kind:'turn',text:'잠시 후 우회전하세요.',vibrate:false,timestamp:0}],true);
 expect(mockFeedback).toHaveBeenLastCalledWith('turn','잠시 후 우회전하세요.',true);
});

test('GPS dispatch switches to the persisted male voice and legacy dispatch defaults to female',()=>{
 const event={id:'left',kind:'turn' as const,text:'잠시 후 좌회전하세요.',vibrate:false,timestamp:0};
 trackingDriver.feedback!([event],true,'male');expect(mockSelect).toHaveBeenLastCalledWith('male');
 trackingDriver.feedback!([event],true);expect(mockSelect).toHaveBeenLastCalledWith('female');
});
