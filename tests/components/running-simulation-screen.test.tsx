import React from 'react';
import { AppState } from 'react-native';
import { act, render, waitFor } from '@testing-library/react-native';
import RunSimulationScreen from '../../src/app/run-simulation';
import { createRunningSimulation } from '../../src/modules/running/simulation';
const mockRoute:[number,number][]=[[127,37],[127.005,37],[127.005,37.005],[127,37.005],[127,37]];
const mockSnapshot={schemaVersion:1,engineVersion:'0.2',source:'osm',shape:'heart',origin:{lat:37,lng:127},targetKm:2,lengthKm:2,score:80,route:mockRoute,target:mockRoute};
let mockRestart:string|undefined;
let mockContinuation:any,mockPanel:any,mockMode:string|undefined,mockVoice=true,mockGender:string|undefined;
const mockSave=jest.fn();const mockFinishVoice=jest.fn();
const mockFeedback=jest.fn(),mockSelectVoice=jest.fn();
jest.mock('expo-router',()=>({router:{push:jest.fn(),replace:jest.fn()},useLocalSearchParams:()=>({courseId:'a'.repeat(32),mode:mockMode,restart:mockRestart}),useFocusEffect:(f:any)=>require('react').useEffect(f,[f])}));
jest.mock('../../src/features/auth/use-auth',()=>({useAuth:()=>({account:{id:'owner'}})}));
jest.mock('../../src/modules/auth/runtime',()=>({authentication:{getSnapshot:()=>({account:{id:'owner'}})}}));
jest.mock('../../src/modules/storage/database',()=>({getStorage:async()=>({courses:{get:async()=>({id:'a'.repeat(32),name:'코스',snapshot:mockSnapshot})},account:{preferences:async()=>({guidance:{voice:mockVoice,voiceGender:mockGender,background:true,mode:'map'}})},runs:{active:async()=>null,simulationContinuation:async()=>mockContinuation,newSimulationId:async()=>'c'.repeat(32),saveSimulation:(...args:any[])=>mockSave(...args)}})}));
jest.mock('../../src/modules/guidance/native',()=>({guidanceNative:{selectVoice:(...args:any[])=>mockSelectVoice(...args),prepareLive:jest.fn(),finishLive:()=>mockFinishVoice(),silenceLive:jest.fn(),liveStatus:()=>({voiceReady:true,voiceError:''}),feedbackLive:(...args:any[])=>mockFeedback(...args)}}));
jest.mock('../../src/modules/guidance/activity',()=>({guidanceActivity:{active:()=>false,set:jest.fn()}}));
jest.mock('../../src/modules/running/navigation',()=>({planApproach:jest.fn()}));
jest.mock('../../src/features/running/LiveGuidancePanel',()=>({__esModule:true,default:(p:any)=>{mockPanel=p;return require('react').createElement(require('react-native').Text,{},'지도');}}));
beforeEach(()=>{mockRestart=undefined;mockGender=undefined;mockSelectVoice.mockClear();mockVoice=true;mockSave.mockReset();mockSave.mockResolvedValue({id:'c'.repeat(32),courseOutcome:'finished'});mockFinishVoice.mockClear();mockMode=undefined;AppState.currentState='active';jest.useFakeTimers();mockFeedback.mockClear();const player=createRunningSimulation(mockRoute);player.play(0);player.update(2000);player.pause(2000);mockContinuation={recordId:'b'.repeat(32),checkpoint:player.checkpoint(),trace:player.snapshot().trace,...player.recording()};});
afterEach(()=>jest.useRealTimers());
test('real simulation screen loads committed continuation before play and inherits voice preferences through spoken turns',async()=>{
 await render(<RunSimulationScreen/>);await waitFor(()=>expect(mockPanel?.guide.options.voice).toBe(true));
 expect(mockPanel.run.status).toBe('paused');expect(mockPanel.simulationState.progressM).toBeGreaterThan(100);expect(mockPanel.simulationState.trace.flat().length).toBeGreaterThan(10);
 await act(()=>mockPanel.onPauseResume());for(let i=0;i<50;i++)await act(()=>jest.advanceTimersByTime(100));
 expect(mockFeedback).toHaveBeenCalled();expect(mockFeedback.mock.calls.every(c=>/회전|뒤로|직진|이 길을 따라|코스를|코스로/.test(c[1]))).toBe(true);
 expect(mockFeedback.mock.calls.some(c=>/직진|이 길을 따라/.test(c[1]))).toBe(true);
 const spoken=mockFeedback.mock.calls.length;await act(()=>jest.advanceTimersByTime(100));expect(mockFeedback).toHaveBeenCalledTimes(spoken);
});


test('simulation inherits an explicit simple mode from preparation without changing voice preference',async()=>{
 mockMode='focus';await render(<RunSimulationScreen/>);
 await waitFor(()=>expect(mockPanel?.guide.options.mode).toBe('focus'));
 expect(mockPanel.guide.options.voice).toBe(true);
});

async function completeSimulation(){
 mockContinuation=null;const view=await render(<RunSimulationScreen/>);await waitFor(()=>expect(mockPanel?.simulationState).toBeTruthy());
 for(let i=0;i<900&&!mockSave.mock.calls.length;i++)await act(()=>jest.advanceTimersByTime(100));
 await waitFor(()=>expect(mockSave).toHaveBeenCalledTimes(1));return view;
}
test('recorded completion plays once after successful save and cleanup preserves its tail',async()=>{
 const view=await completeSimulation();
 expect(mockFeedback.mock.calls.filter(c=>c[1]==='코스를 완주했어요. 축하합니다!')).toHaveLength(1);
 await view.unmount();expect(mockFinishVoice).toHaveBeenCalled();
});
test('voice off suppresses all recordings including successful completion',async()=>{
 mockVoice=false;await completeSimulation();expect(mockFeedback).not.toHaveBeenCalled();
});
test('failed completion save never plays a success recording',async()=>{
 mockSave.mockRejectedValue(new Error('저장 실패'));await completeSimulation();
 expect(mockFeedback.mock.calls.filter(c=>c[1]==='코스를 완주했어요. 축하합니다!')).toHaveLength(0);
});

test('screen couples recorded turn playback to the visible map at simulation 1x',async()=>{
 mockContinuation=null;await render(<RunSimulationScreen/>);await waitFor(()=>expect(mockPanel?.simulationState).toBeTruthy());
 for(let i=0;i<350&&!mockFeedback.mock.calls.some(c=>/잠시 후/.test(c[1]));i++)await act(()=>jest.advanceTimersByTime(100));
 expect(mockFeedback.mock.calls.some(c=>/잠시 후/.test(c[1]))).toBe(true);
 const turn=mockPanel.simulationState.instructionId,elapsed=mockPanel.simulationState.elapsedMs;
 for(let i=0;i<20;i++)await act(()=>jest.advanceTimersByTime(100));
 expect(mockPanel.simulationState.instructionId).toBe(turn);
 expect(mockPanel.simulationState.instructionM).toBeGreaterThan(5);
 expect(mockPanel.simulationState.elapsedMs-elapsed).toBeLessThanOrEqual(3000);
 expect(mockPanel.simulationState.voicePaced).toBe(true);
});

test('simulation inherits male choice for guidance and the saved completion recording',async()=>{
 mockGender='male';await completeSimulation();
 expect(mockSelectVoice).toHaveBeenCalledWith('male');expect(mockSelectVoice.mock.calls.every(c=>c[0]==='male')).toBe(true);
 expect(mockFeedback.mock.calls.filter(c=>c[1]==='코스를 완주했어요. 축하합니다!')).toHaveLength(1);
});

test('explicit restart ignores the stored simulation continuation',async()=>{
 mockRestart='1';await render(<RunSimulationScreen/>);await waitFor(()=>expect(mockPanel?.run.status).toBe('running'));
 expect(mockPanel.simulationState.progressM).toBe(0);expect(mockPanel.simulationState.trace.flat().length).toBe(1);expect(mockSave).not.toHaveBeenCalled();
});
