import {AppAlert} from '../../src/components/ui/app-alert';
import {router} from 'expo-router';
import React from 'react';
import {act,render,screen,waitFor} from '@testing-library/react-native';
import {AppState} from 'react-native';
import RunScreen from '../../src/features/running/RunScreen';
import {recordingChanged} from '../../src/modules/running/recording-events';
const mockActive=jest.fn(),mockPoints=jest.fn(),mockFinish=jest.fn(),mockStart=jest.fn(),mockSetOptions=jest.fn();
let mockCourseId:string|undefined;
jest.mock('../../src/features/map/location-use',()=>({requestLocationUse:async()=>true}));
jest.mock('expo-router',()=>({router:{setParams:jest.fn(),push:jest.fn()},Tabs:{Screen:()=>null},Link:()=>null,useLocalSearchParams:()=>({courseId:mockCourseId}),useFocusEffect:(effect:any)=>require('react').useEffect(effect,[effect])}));
jest.mock('../../src/features/auth/use-auth',()=>({useAuth:()=>({ready:true,account:{id:'A'}})}));
jest.mock('../../src/modules/storage/database',()=>({getStorage:async()=>({runs:{active:mockActive,points:mockPoints,get:async()=>({id:'run',courseOutcome:'finished'}),guidance:async()=>({options:{mode:'map',voice:true,background:true}}),setGuidanceOptions:(...a:any[])=>mockSetOptions(...a)}})}));
jest.mock('../../src/modules/running/runtime',()=>({running:{start:(...a:any[])=>mockStart(...a),finish:(...args:any[])=>mockFinish(...args),monitor:async()=>{},error:()=>null,cancelPreparation:()=>{}}}));
jest.mock('../../src/modules/guidance/native',()=>({guidanceNative:null}));
jest.mock('../../src/features/running/LiveGuidancePanel',()=>({__esModule:true,default:(props:any)=>require('react').createElement(require('react-native').View,{testID:'recording-map',...props})}));
jest.mock('../../src/features/running/RunPath',()=>({__esModule:true,default:()=>null}));
jest.mock('../../src/features/running/SavedCourseChooser',()=>({__esModule:true,default:()=>null}));
jest.mock('../../src/features/running/CourseRunPreparation',()=>({__esModule:true,default:(p:any)=>require('react').createElement(require('react-native').View,{testID:'mock-run-preparation',...p})}));
test('a committed live GPS event updates map points without pause, focus change or timer advance',async()=>{
 jest.useFakeTimers();AppState.currentState='active';
 const first={sequence:1,segment:0,longitude:127,latitude:37};
 mockActive.mockResolvedValue({id:'run',status:'running',courseId:'course',pointCount:1});mockPoints.mockResolvedValue([first]);
 const view=await render(<RunScreen/>);expect(screen.getByTestId('recording-map').props.points).toEqual([first]);
 const second={...first,sequence:2,latitude:37.0001};
 mockActive.mockResolvedValue({id:'run',status:'running',courseId:'course',pointCount:2});mockPoints.mockResolvedValue([first,second]);
 await act(async()=>recordingChanged());
 expect(screen.getByTestId('recording-map').props.points).toEqual([first,second]);
 await view.unmount();jest.useRealTimers();
});


test.each([true,false])('finishing shows the runner until storage settles and closes on success or error (%s)',async(success)=>{
 jest.useFakeTimers();AppState.currentState='active';
 let resolve!:()=>void,reject!:(e:Error)=>void;
 mockFinish.mockReturnValue(new Promise<void>((a,b)=>{resolve=a;reject=b;}));
 mockActive.mockResolvedValue({id:'run',status:'running',courseId:'course',pointCount:0});mockPoints.mockResolvedValue([]);
 jest.mocked(router.push).mockClear();
 const alert=jest.spyOn(AppAlert,'alert').mockImplementation(()=>{});
 try{
  const view=await render(<RunScreen/>);
  await act(()=>screen.getByTestId('recording-map').props.onFinish());
  const finish=alert.mock.calls.at(-1)![2]!.find(b=>b.text==='종료·저장')!;
  await act(()=>finish.onPress!());
  expect(screen.getByText('러닝 기록을 저장하고 있어요.')).toBeVisible();
  expect(screen.getByTestId('generation-running-character')).toBeTruthy();
  expect(screen.queryByTestId('cancel-route')).toBeNull();
  await act(async()=>{if(success)resolve();else reject(new Error('저장 실패'));});
  expect(screen.queryByTestId('generation-running-character')).toBeNull();
  if(success)expect(router.push).toHaveBeenCalledWith({pathname:'/run-result',params:{id:'run'}});
  else expect(router.push).not.toHaveBeenCalled();
  await view.unmount();
 }finally{alert.mockRestore();jest.useRealTimers();}
});


test('starting from simple preparation preserves voice options and selects simple for the created run',async()=>{
 jest.useFakeTimers();AppState.currentState='active';mockCourseId='course';mockActive.mockResolvedValue(null);mockPoints.mockResolvedValue([]);mockStart.mockResolvedValue({id:'created'});mockSetOptions.mockResolvedValue(undefined);
 const alert=jest.spyOn(AppAlert,'alert').mockImplementation(()=>{});
 try{
  const view=await render(<RunScreen/>);
  await act(async()=>screen.getByTestId('mock-run-preparation').props.onStart({courseId:'course',read:()=>({fix:null,mode:'focus'})}));
  const confirm=alert.mock.calls.at(-1)![2]!.find(b=>b.text==='계속')!;
  await act(async()=>confirm.onPress!());
  await waitFor(()=>expect(mockSetOptions).toHaveBeenCalledWith('created',{mode:'focus',voice:true,background:true}));
  await view.unmount();
 }finally{mockCourseId=undefined;alert.mockRestore();jest.useRealTimers();}
});
