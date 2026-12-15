import { bearing, distance, positionAt, prepareRoute, type Coordinate } from '@/modules/guidance/geometry';
import { loopAt } from '@/modules/guidance/loop-engine';
import type { GuidanceState } from '@/modules/guidance/engine';
import type { RunGuidanceCheckpoint } from '@/modules/running/guidance';
/** Use a multi-fix movement baseline, not two adjacent noisy GPS points.
 * Course tangent is only a fallback before a reliable movement is available.
 */
export function navigationBearing(route:Coordinate[],state:GuidanceState,checkpoint:RunGuidanceCheckpoint):number|undefined{
  if(state.status==='weak')return undefined;
  const trace=state.trace.at(-1);
  if(trace&&trace.length>1){
    const end=trace.at(-1)!;
    const baseline=Math.max(8,Math.min(15,(checkpoint.last?.accuracy??5)/2));
    for(let i=trace.length-2;i>=Math.max(0,trace.length-20);i--){
      if(distance(trace[i],end)>=baseline)return bearing(trace[i],end);
    }
  }
  if(checkpoint.version===2){
    if(state.returnPath.length>1){const path=prepareRoute(state.returnPath),at=Math.min(path.totalMeters,checkpoint.navigationProgress);return bearing(positionAt(path,at),positionAt(path,Math.min(path.totalMeters,at+15)));}
    if(checkpoint.origin!==null&&checkpoint.direction){const path=loopAt(prepareRoute(route),checkpoint.origin,checkpoint.direction),at=Math.min(path.totalMeters,checkpoint.cursor);return bearing(positionAt(path,at),positionAt(path,Math.min(path.totalMeters,at+15)));}
  }
  return undefined;
}
