import { navigationBearing } from '../../src/features/running/navigation-bearing';
import { offset } from '../../src/modules/guidance/geometry';
import { createLoopGuidance } from '../../src/modules/guidance/loop-engine';
const route=[[0,0],[0,240],[240,240],[240,0],[0,0]].map(([x,y])=>offset([127,37],x,y));
test('map rotation follows the next course leg in either running direction',()=>{
 const engine=createLoopGuidance(route),state={...engine.snapshot(),status:'normal' as const},checkpoint=engine.checkpoint();
 const forward={...checkpoint,origin:0,direction:1 as const,cursor:0};
 expect(navigationBearing(route,state,forward)).toBeCloseTo(0,1);
 expect(navigationBearing(route,state,{...forward,cursor:260})).toBeCloseTo(90,1);
 expect(navigationBearing(route,state,{...forward,direction:-1})).toBeCloseTo(90,1);
});
test('a return route rotates upward independently of the original course tangent',()=>{
 const engine=createLoopGuidance(route),checkpoint=engine.checkpoint();
 const state={...engine.snapshot(),status:'normal' as const,returnPath:[route[2],route[3]]};
 expect(navigationBearing(route,state,checkpoint)).toBeCloseTo(180,1);
});

test('before joining, the latest recorded movement supplies bearing and no movement defers to the device heading',()=>{
 const engine=createLoopGuidance(route),state={...engine.snapshot(),status:'normal' as const},checkpoint=engine.checkpoint();
 expect(navigationBearing(route,state,checkpoint)).toBeUndefined();
 const moving={...state,trace:[[route[2],route[3]]]};
 expect(navigationBearing(route,moving,checkpoint)).toBeCloseTo(180,1);
});


test('actual movement takes precedence over a stale course cursor and phone orientation',()=>{
 const engine=createLoopGuidance(route),checkpoint={...engine.checkpoint(),origin:0,direction:1 as const,cursor:0};
 const state={...engine.snapshot(),status:'normal' as const,trace:[[offset(route[0],0,10),offset(route[0],10,10),offset(route[0],20,10)]]};
 expect(navigationBearing(route,state,checkpoint)).toBeCloseTo(90,1);
 expect(navigationBearing(route,{...state,status:'weak'},checkpoint)).toBeUndefined();
});
test('small adjacent jitter uses a longer movement baseline',()=>{
 const engine=createLoopGuidance(route),state={...engine.snapshot(),status:'normal' as const,trace:[[route[0],offset(route[0],0,10),offset(route[0],1,10)]]};
 expect(Math.abs(navigationBearing(route,state,engine.checkpoint())!)).toBeLessThan(10);
});
