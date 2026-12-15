import React from 'react';
import { fireEvent,render,screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import LiveGuidancePanel from '../../src/features/running/LiveGuidancePanel';
import { createRunningSimulation } from '../../src/modules/running/simulation';
import { offset } from '../../src/modules/guidance/geometry';
jest.mock('../../src/features/running/use-device-heading',()=>({useDeviceHeading:()=>undefined}));
jest.mock('expo-router',()=>({router:{push:jest.fn()}}));
jest.mock('../../src/features/guidance/GuidanceMap',()=>({__esModule:true,default:(props:any)=>require('react').createElement(require('react-native').View,{testID:'live-map',...props})}));
jest.mock('../../src/modules/running/runtime',()=>({running:{retryNavigation:jest.fn()}}));
jest.mock('../../src/modules/guidance/native',()=>({guidanceNative:null}));
const mockState={direction:'left',instruction:'다음 교차로에서 좌회전',instructionM:250,status:'normal',phase:'lap',remainingM:1800,totalM:5000,progressM:3200,returnPath:[],trace:[]};
jest.mock('../../src/modules/running/guidance',()=>({...jest.requireActual('../../src/modules/running/guidance'),createRunGuidance:()=>({tick:()=>mockState,snapshot:()=>mockState})}));
const run:any={id:'a',status:'running',startedAt:0,checkpointAt:1000,activeMs:10000,distanceM:3200};
const guide:any={course:{name:'하트',snapshot:{route:[]}},checkpoint:{},options:{mode:'focus',voice:true,background:true}};
function props(){return {run,guide,points:[],now:1000,busy:false,error:'',onOptions:jest.fn(),onPauseResume:jest.fn(),onFinish:jest.fn(),onPermission:jest.fn()};}

test('real accelerated simulation resolves overlapping origins into a focus arrow, and signal loss removes it',async()=>{
 const route=[[0,0],[0,3],[0,0],[0,240],[240,240],[240,0],[0,0]].map(([x,y])=>offset([127,37],x,y));
 const simulation=createRunningSimulation(route),p=props();simulation.play(0);
 const view=await render(<LiveGuidancePanel {...p} simulationState={simulation.snapshot()}/>);
 expect(screen.getByTestId('run-direction-waiting')).toBeVisible();
 const moving=simulation.update(1000);
 await view.rerender(<LiveGuidancePanel {...p} simulationState={moving}/>);
 expect(screen.getByTestId('run-direction-arrow')).toBeVisible();
 expect(screen.getByTestId('run-instruction')).toHaveTextContent('200미터 직진하세요.');
 expect(screen.getByTestId('run-direction-straight')).toBeVisible();
 simulation.command('lost');
 await view.rerender(<LiveGuidancePanel {...p} simulationState={simulation.update(2000)}/>);
 expect(screen.queryByTestId('run-direction-arrow')).toBeNull();
 expect(screen.getByTestId('run-direction-waiting')).toBeVisible();
});

test('focus shows a confirmed turn arrow and a neutral location icon for an unknown direction, without a permission button',async()=>{
 const p=props();const view=await render(<LiveGuidancePanel {...p}/>);
 expect(screen.getByTestId('run-direction-arrow')).toBeVisible();
 await view.rerender(<LiveGuidancePanel {...p} simulationState={{...mockState,status:'weak',direction:'unknown',instruction:'위치 확인 중'} as any}/>);
 expect(screen.queryByTestId('run-direction-arrow')).toBeNull();
 expect(screen.getByTestId('run-direction-waiting')).toBeVisible();
 expect(screen.queryByText('GPS',{exact:true})).toBeNull();expect(screen.queryByText('위치 권한 설정')).toBeNull();
});

test('map compass follows the measured summary including safe-area/accessory offset',async()=>{
 const p=props();await render(<LiveGuidancePanel {...p} guide={{...guide,options:{...guide.options,mode:'map'}}}/>);
 await fireEvent(screen.getByTestId('run-map-content'),'layout',{nativeEvent:{layout:{x:0,y:45,width:360,height:700}}});
 await fireEvent(screen.getByTestId('run-map-summary'),'layout',{nativeEvent:{layout:{x:0,y:0,width:360,height:222}}});
 expect(screen.getByTestId('live-map').props.compassTop).toBe(279);
 expect(screen.queryByText('위치 권한 설정')).toBeNull();
});

test.each(['running','paused','simulation'])('%s map permits exploration and only the touch-lock setting disables gestures',async mode=>{
 const p=props();
 p.run={...run,status:mode==='paused'?'paused':'running'};
 p.guide={...guide,options:{...guide.options,mode:'map'}};
 const simulationState=mode==='simulation'?mockState as any:undefined;
 const view=await render(<LiveGuidancePanel {...p} simulationState={simulationState}/>);
 expect(screen.getByTestId('live-map').props.navigationMode).toBe(true);
 expect(screen.getByTestId('live-map').props.gesturesEnabled).toBe(true);
 p.guide={...p.guide,options:{...p.guide.options,touchLock:true}};
 await view.rerender(<LiveGuidancePanel {...p} simulationState={simulationState}/>);
 expect(screen.getByTestId('run-touch-unlock')).toBeVisible();
 expect(screen.getByTestId('live-map',{includeHiddenElements:true}).props.gesturesEnabled).toBe(false);
 await fireEvent(screen.getByTestId('run-touch-unlock'),'accessibilityAction',{nativeEvent:{actionName:'activate'}});
 expect(screen.getByTestId('live-map').props.gesturesEnabled).toBe(true);
 expect(p.onOptions).toHaveBeenLastCalledWith({...p.guide.options,touchLock:false});
 expect(p.onPauseResume).not.toHaveBeenCalled();expect(p.onFinish).not.toHaveBeenCalled();
});

test('the recenter button stays above a growing return card through accessory and viewport changes',async()=>{
 const p=props();
 const approach={...mockState,phase:'return',returnPath:[[127,37],[127.001,37]],returnM:730} as any;
 await render(<LiveGuidancePanel {...p} run={{...run,status:'paused'}} guide={{...guide,options:{...guide.options,mode:'map'}}} simulationState={approach}/>);
 expect(screen.queryByTestId('run-turn-distance')).toBeNull();
 expect(screen.getByTestId('run-return-distance')).toHaveTextContent(/730m/);
 const layout=async(id:string,y:number,height:number)=>fireEvent(screen.getByTestId(id),'layout',{nativeEvent:{layout:{x:0,y,width:360,height}}});
 await layout('run-map-background',0,800);
 await layout('run-map-content',45,700);
 await layout('run-map-instruction',650,50);
 expect(screen.getByTestId('live-map').props.recenterBottom).toBe(240);
 for(const box of [{height:800,contentTop:45,instructionTop:480},{height:800,contentTop:45,instructionTop:430},{height:800,contentTop:0,instructionTop:430},{height:700,contentTop:0,instructionTop:430}]){
  await layout('run-map-background',0,box.height);
  await layout('run-map-content',box.contentTop,box.height-box.contentTop);
  await layout('run-map-instruction',box.instructionTop,120);
  const buttonBottom=box.height-screen.getByTestId('live-map').props.recenterBottom;
  expect(box.contentTop+box.instructionTop-buttonBottom).toBeGreaterThanOrEqual(12);
 }
});
test('UI-LIVE-01: actual metrics and separate pause/end callbacks, persisted settings are independent',async()=>{
 const p=props();await render(<LiveGuidancePanel {...p}/>);expect(screen.getByTestId('run-distance')).toHaveTextContent('3.20 km');
 await fireEvent.press(screen.getByTestId('run-pause'));expect(p.onPauseResume).toHaveBeenCalledTimes(1);expect(p.onFinish).not.toHaveBeenCalled();
 await fireEvent.press(screen.getByTestId('run-guidance-settings'));expect(router.push).toHaveBeenCalledWith({pathname:'/run-settings',params:{runId:'a'}});
 await fireEvent.press(screen.getByTestId('run-guidance-mode'));expect(p.onOptions).toHaveBeenLastCalledWith({mode:'map',voice:true,background:true});
});
test('UI-LIVE-02: touch lock neither changes background tracking nor finishes; accessibility unlock works',async()=>{
 const p=props();p.guide={...guide,options:{...guide.options,touchLock:true}};await render(<LiveGuidancePanel {...p}/>);
 expect(screen.getByTestId('run-touch-unlock')).toBeVisible();expect(p.onOptions).not.toHaveBeenCalled();expect(p.onFinish).not.toHaveBeenCalled();
 await fireEvent(screen.getByTestId('run-touch-unlock'),'accessibilityAction',{nativeEvent:{actionName:'activate'}});expect(screen.queryByTestId('run-touch-unlock')).toBeNull();
 expect(p.onOptions).toHaveBeenLastCalledWith({...p.guide.options,touchLock:false});
 await fireEvent.press(screen.getByTestId('run-finish'));expect(p.onFinish).toHaveBeenCalledTimes(1);
});

test('UI-LIVE-03: long press keeps the modal until release so the next pause is actionable',async()=>{
 const p=props();p.guide={...guide,options:{...guide.options,touchLock:true}};await render(<LiveGuidancePanel {...p}/>);
 await fireEvent(screen.getByTestId('run-touch-unlock'),'pressIn');
 await fireEvent(screen.getByTestId('run-touch-unlock'),'pressOut');
 expect(screen.getByTestId('run-touch-unlock')).toBeVisible();
 await fireEvent(screen.getByTestId('run-touch-unlock'),'pressIn');
 await fireEvent(screen.getByTestId('run-touch-unlock'),'longPress');
 expect(screen.getByTestId('run-touch-unlock')).toBeVisible();
 await fireEvent(screen.getByTestId('run-touch-unlock'),'pressOut');
 expect(screen.queryByTestId('run-touch-unlock')).toBeNull();
 expect(p.onOptions).toHaveBeenLastCalledWith({...p.guide.options,touchLock:false});
 await fireEvent.press(screen.getByTestId('run-pause'));expect(p.onPauseResume).toHaveBeenCalledTimes(1);
});

test('real recorded GPS points, not checkpoint trace, reach the live map with pause gaps preserved',async()=>{
 const p=props(),points:any=[{sequence:1,segment:0,longitude:127,latitude:37,timestamp:1000},{sequence:2,segment:0,longitude:127.001,latitude:37,timestamp:2000},{sequence:3,segment:1,longitude:127.002,latitude:37,timestamp:25000}];
 const view=await render(<LiveGuidancePanel {...p} guide={{...guide,options:{...guide.options,mode:'map'}}} points={points}/>);
 expect(screen.getByTestId('live-map').props.state.trace).toEqual([[[127,37],[127.001,37]],[[127.002,37]]]);
 await view.rerender(<LiveGuidancePanel {...p} guide={{...guide,options:{...guide.options,mode:'map'}}} points={[...points,{...points[2],sequence:4,longitude:127.003,timestamp:26000}]}/>);
 expect(screen.getByTestId('live-map').props.state.trace[1]).toEqual([[127.002,37],[127.003,37]]);
});

test.each(['map','focus'])('%s approach displays free joining without path, turn instructions or routing retry',async mode=>{
 const p=props(),route=[[127,37],[127.002,37],[127.002,37.002],[127,37]] as [number,number][];
 const {createLoopGuidance}=require('../../src/modules/guidance/loop-engine');
 const engine=createLoopGuidance(route);engine.ingest({position:[126.999,37],timestamp:1000,accuracy:5});
 const state=engine.snapshot();
 await render(<LiveGuidancePanel {...p} guide={{...guide,course:{...guide.course,snapshot:{route}},checkpoint:engine.checkpoint(),options:{...guide.options,mode}}} simulationState={state}/>);
 expect(screen.getByTestId('run-instruction')).toHaveTextContent('코스에 합류하면 안내를 시작해요.');
 expect(screen.queryByTestId('run-direction-arrow')).toBeNull();expect(screen.queryByTestId('run-turn-distance')).toBeNull();
 expect(screen.queryByTestId('run-return-distance')).toBeNull();expect(screen.queryByTestId('run-navigation-retry')).toBeNull();
 if(mode==='map')expect(screen.getByTestId('live-map').props.state.position).toEqual([126.999,37]);
});

test.each(['map','focus'])('%s banner keeps the spoken straight action and changes together with the 30m turn cue',async mode=>{
 const p=props();const options={...guide.options,mode};
 const straight={...mockState,instructionId:'turn-4',instruction:'우회전하세요',direction:'right',instructionM:250,elapsedMs:30000,events:[],announcement:{id:'turn-4-straight',kind:'straight',text:'200미터 직진하세요.',timestamp:1000,vibrate:false}} as any;
 const view=await render(<LiveGuidancePanel {...p} guide={{...guide,options}} simulationState={straight}/>);
 expect(screen.getByTestId('run-instruction')).toHaveTextContent('200미터 직진하세요.');
 expect(screen.getByTestId('run-direction-straight')).toBeVisible();expect(screen.queryByTestId('run-turn-distance')).toBeNull();
 const turning={...straight,instructionM:28,announcement:{id:'turn-4-30',kind:'turn',text:'잠시 후 우회전하세요.',timestamp:30000,vibrate:false}};
 await view.rerender(<LiveGuidancePanel {...p} guide={{...guide,options}} simulationState={turning}/>);
 expect(screen.getByTestId('run-instruction')).toHaveTextContent('잠시 후 우회전하세요.');
 expect(screen.queryByTestId('run-direction-straight')).toBeNull();expect(screen.getByTestId('run-turn-distance')).toHaveTextContent(/30m/);
 expect(screen.getByTestId('run-direction-arrow').props.style.transform).toEqual([{scaleX:-1}]);
});
test('Figma straight uses its original 48px root and scales inside the existing focus slot',async()=>{
 const ReactNative=require('react-native');const dimensions=jest.spyOn(ReactNative,'useWindowDimensions').mockReturnValue({width:412,height:917,scale:1,fontScale:1});
 try{
  await render(<LiveGuidancePanel {...props()} simulationState={{...mockState,instructionM:250,direction:'right',events:[]} as any}/>);
  const image=screen.getByTestId('run-direction-arrow');expect(image.props.source).toEqual([require('../../assets/running/banner-20261213/straight.svg')]);
  expect(image.props.style).toMatchObject({width:48,height:48,transform:[{scale:125/48}]});
  expect(image.props.tintColor).toBe(ReactNative.processColor('#FFFFFF'));expect(screen.getByTestId('run-direction-straight').props.style).toMatchObject({width:125,height:125});
 }finally{dimensions.mockRestore();}
});

test('touch-lock overlay also shows the current straight cue rather than the future turn',async()=>{
 const p=props();const state={...mockState,direction:'right',instruction:'우회전하세요',instructionId:'turn-2',elapsedMs:1000,announcement:{id:'turn-2-straight',kind:'straight',text:'200미터 직진하세요.',timestamp:1000,vibrate:false}} as any;
 await render(<LiveGuidancePanel {...p} guide={{...guide,options:{...guide.options,touchLock:true}}} simulationState={state}/>);
 expect(screen.getByTestId('run-locked-instruction')).toHaveTextContent('200미터 직진하세요.');
});


test('the live map shows the matched cursor and draws course vertices without exposing the raw GPS line',async()=>{
 const start:[number,number]=[127,37], route=[[0,0],[80,0],[80,80],[0,80],[0,0]].map(([x,y])=>offset(start,x,y));
 const prepared=props();
 const points=[{sequence:1,segment:0,longitude:126.9,latitude:37.1,timestamp:500,accuracy:5}];
 const checkpoint={version:2,origin:0,direction:1,phase:'lap',progress:110,cursor:110,artSpans:[[0,80],[100,110]]};
 await render(<LiveGuidancePanel {...prepared} guide={{...prepared.guide,course:{...prepared.guide.course,snapshot:{route}},checkpoint,options:{...prepared.guide.options,mode:'map'}}} points={points}/>);
 const map=screen.getByTestId('live-map');
 expect(map.props.showPosition).toBe(true);
 expect(map.props.state.trace).toHaveLength(2);
 expect(map.props.state.trace[0][0]).toEqual(start);
 expect(map.props.state.position[0]).toBeCloseTo(route[1][0],6);
 expect(map.props.state.position).not.toEqual([points[0].longitude,points[0].latitude]);
});

test.each(['approach', 'return', 'continued'])('live %s follows the fix without adding it to the course artwork', async phase => {
 const route = [[0,0],[80,0],[80,80],[0,80],[0,0]].map(([x,y])=>offset([127,37],x,y));
 const current = offset(route[0], -60, -60);
 const joined = phase !== 'approach';
 const checkpoint = {
   version: 2, phase, current, last: { position: current, timestamp: 500, accuracy: 5 },
   origin: joined ? 0 : null, direction: joined ? 1 : null, cursor: joined ? 80 : 0,
   progress: joined ? 80 : 0, artSpans: joined ? [[0,80]] : [],
 };
 await render(<LiveGuidancePanel {...props()} guide={{...guide, course:{...guide.course,snapshot:{route}}, checkpoint, options:{...guide.options,mode:'map'}}}/>);
 const map = screen.getByTestId('live-map');
 expect(map.props.showPosition).toBe(true);
 expect(map.props.state.position).toEqual(current);
 expect(map.props.state.trace).toHaveLength(joined ? 1 : 0);
 expect(map.props.state.trace.flat()).not.toContainEqual(current);
});
