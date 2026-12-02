import { emptyConsent, LocationConsentError, permitted, type ConsentStatus, type LocationAction, type LocationPolicy, type LocationScope } from './model.ts';
import type { LocationConsentRemote } from './remote.ts';
import type { LocationConsentRepository } from './repository.ts';
export function createLocationConsentController(deps:{owner():string;remote(owner:string):Promise<LocationConsentRemote>;repository():Promise<LocationConsentRepository>;uuid():string;stop(scope:LocationScope):Promise<void>;prompt(scope:LocationScope,policy:LocationPolicy,signal:AbortSignal):Promise<boolean>}){
 let epoch=0,tail:Promise<unknown>=Promise.resolve(),prompt:AbortController|null=null;
 let status:ConsentStatus|null=null;
 const listeners=new Set<()=>void>();
 const publish=(next:ConsentStatus)=>{status=next;listeners.forEach(f=>f());};
 const check=(owner:string,version:number)=>{if(deps.owner()!==owner||version!==epoch)throw new LocationConsentError('계정 또는 위치 동의 상태가 변경됐어요.');};
 function queue<T>(work:()=>Promise<T>){const result=tail.then(work);tail=result.catch(()=>{});return result;}
 async function load(owner:string,version:number){
  const remote=await deps.remote(owner);check(owner,version);
  const repository=await deps.repository();check(owner,version);
  let next=await remote.status();check(owner,version);
  const pending=await repository.pending(owner);check(owner,version);
  if(pending){
   const s=next.scopes.find(s=>s.scope===pending.scope)??emptyConsent(pending.scope);
   // A stale destructive request must never target a newer grant from another device.
   if(s.revision===pending.expected_revision){next=await remote.change(pending.scope,pending.action,pending.policy_id,pending.request_id,pending.expected_revision);check(owner,version);}
   else if((pending.action==='revoke'&&s.state!=='revoked')||(pending.action==='pause'&&s.state!=='paused')){publish({...next,pending:{scope:pending.scope,action:pending.action}});throw new LocationConsentError('다른 기기에서 동의 상태가 변경됐어요. 현재 상태를 확인한 뒤 다시 요청해 주세요.');}
   await repository.clear(owner,pending.request_id);check(owner,version);
  }
  const run=next.scopes.find(s=>s.scope==='running');
  if(!permitted(next,'running'))await deps.stop('running');
  check(owner,version);await repository.apply(next);check(owner,version);
  publish(next);
  if(run?.erasing){next=await remote.erase();check(owner,version);await repository.apply(next);check(owner,version);}
  publish(next);return {next,remote,repository};
 }
 return {
  subscribe:(f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f);};},
  snapshot:()=>status,
  invalidate(){epoch++;prompt?.abort();status=null;listeners.forEach(f=>f());},
  refresh:()=>queue(async()=>{const owner=deps.owner(),v=epoch;if(!owner)return null;return (await load(owner,v)).next;}),
  async request(scope:LocationScope,signal?:AbortSignal){
   return queue(async()=>{
    const owner=deps.owner(),v=epoch;if(!owner)throw new LocationConsentError('위치정보 이용 동의는 로그인 후 진행해 주세요. 출발지는 지도에서 직접 선택할 수 있어요.');
    if(signal?.aborted)return false;
    const {next,remote,repository}=await load(owner,v);if(signal?.aborted)return false;
    if(permitted(next,scope))return true;
    if(!next.policy)throw new LocationConsentError('현재 위치정보 이용약관을 불러올 수 없어요. 잠시 후 다시 시도해 주세요.');
    const s=next.scopes.find(s=>s.scope===scope)??emptyConsent(scope);
    if(s.erasing)throw new LocationConsentError('이전 위치 기록을 삭제 중이에요. 완료 후 다시 동의해 주세요.');
    const cancel=new AbortController();prompt=cancel;const abort=()=>cancel.abort();signal?.addEventListener('abort',abort,{once:true});
    try{
     if(!await deps.prompt(scope,next.policy,cancel.signal)||cancel.signal.aborted)return false;
     check(owner,v);
     const accepted=await remote.change(scope,'grant',next.policy.id,deps.uuid(),s.revision);check(owner,v);
     await repository.apply(accepted);check(owner,v);publish(accepted);
     return !signal?.aborted&&permitted(accepted,scope);
    }finally{signal?.removeEventListener('abort',abort);if(prompt===cancel)prompt=null;}
   });
  },
  change(scope:LocationScope,action:Exclude<LocationAction,'grant'>){
   epoch++;prompt?.abort();const v=epoch,owner=deps.owner();
   // Stop local collection before doing network I/O. A durable pending request
   // keeps the scope blocked through process death/network failure.
   return queue(async()=>{
    if(!owner)throw new LocationConsentError('로그인한 계정에서 변경해 주세요.');
    const repository=await deps.repository();check(owner,v);
    if(await repository.pending(owner))await load(owner,v);
    if(!status||status.owner!==owner)throw new LocationConsentError('서버 상태를 먼저 확인해 주세요.');
    const s=status.scopes.find(s=>s.scope===scope)??emptyConsent(scope);
    const id=deps.uuid();
    if(action!=='resume'){await repository.block(owner,{scope,action,request_id:id,policy_id:s.policy_id,expected_revision:s.revision});publish({...status,pending:{scope,action}});}
    await deps.stop(scope);check(owner,v);
    const remote=await deps.remote(owner);check(owner,v);
    const changed=await remote.change(scope,action,s.policy_id,id,s.revision);check(owner,v);
    if(action!=='resume')await repository.clear(owner,id);
    await repository.apply(changed);check(owner,v);publish(changed);
    if(changed.scopes.some(s=>s.erasing)){const done=await remote.erase();check(owner,v);await repository.apply(done);publish(done);}
    return status!;
   });
  },
 };
}
