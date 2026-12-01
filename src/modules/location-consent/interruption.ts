import type { LocationScope } from './model.ts';
const listeners=new Set<(scope:LocationScope)=>void>();
const blocked=new Set<LocationScope>(['current','running']);
export const locationInterruption={
 block(scope:LocationScope){if(blocked.has(scope))return;blocked.add(scope);listeners.forEach(f=>f(scope));},
 allow(scope:LocationScope){blocked.delete(scope);},
 blocked:(scope:LocationScope)=>blocked.has(scope),
 subscribe(f:(scope:LocationScope)=>void){listeners.add(f);return()=>{listeners.delete(f);};},
};
