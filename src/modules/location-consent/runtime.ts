import { createClient } from '@supabase/supabase-js';
import { fetch as expoFetch } from 'expo/fetch';
import * as Crypto from 'expo-crypto';
import { authentication,authClient } from '../auth/runtime';
import { guestAccess } from '../auth/guest-access';
import { authConfig } from '../auth/config';
import { getStorage } from '../storage/database';
import { createLocationConsentController } from './controller';
import { createLocationConsentRemote } from './remote';
import { LocationConsentError, permitted, type LocationScope } from './model';
import { locationInterruption } from './interruption';
import { currentLocationAccess } from './current-access';
import type { EvidencePurpose } from './evidence';
import { promptLocationUse } from './prompt';
const owner=()=>authentication.getSnapshot().account?.id??'';
async function remoteFor(expected:string){
 const config=authConfig(process.env.EXPO_PUBLIC_SUPABASE_URL,process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
 const session=await authClient?.auth.getSession();
 if(!config||session?.error||session?.data.session?.user.id!==expected||owner()!==expected)throw new LocationConsentError('로그인 상태를 확인해 주세요.');
 const token=session.data.session.access_token;
 const client=createClient(config.url,config.key,{accessToken:async()=>token,global:{fetch:async(input,init)=>{
  if(owner()!==expected)throw new LocationConsentError('계정이 변경됐어요.');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{return await expoFetch(input as string,{...init,signal:controller.signal}) as unknown as Response;}finally{clearTimeout(timer);}
 }}});
 return createLocationConsentRemote(client,expected);
}
async function stop(scope:LocationScope){
 locationInterruption.block(scope);
 if(scope==='running'){
  const {running}=await import('../running/runtime');running.cancelPreparation();
  const {trackingDriver}=await import('../running/native-driver');await trackingDriver.stop();
  const store=await getStorage(),active=await store.runs.active();
  if(active?.status==='running'&&await store.locationConsent.allowed(owner(),'running'))await store.runs.transition(active.id,'interrupted','위치정보 이용이 중단됐어요. 위치정보 관리에서 상태를 확인해 주세요.');
 }
}
const core=createLocationConsentController({owner,remote:remoteFor,repository:async()=>(await getStorage()).locationConsent,uuid:Crypto.randomUUID,stop,prompt:promptLocationUse});
let checkedAt=0,checkedOwner='',checking:Promise<boolean>|null=null;
let guestRequest=0;
let currentChanges=0;
function publishCurrentAccess(){
 const s=core.snapshot(),account=owner();
 currentLocationAccess.set(currentChanges===0&&s&&s.owner===account&&permitted(s,'current')?account:null);
}
core.subscribe(()=>{
 const s=core.snapshot(),account=owner();checkedAt=0;
 publishCurrentAccess();
 for(const scope of ['current','running'] as const){if(s&&s.owner===account&&permitted(s,scope))locationInterruption.allow(scope);else locationInterruption.block(scope);}
});
export const locationConsent={...core,
 async request(scope:LocationScope,signal?:AbortSignal){
  if(!owner()&&scope==='current'){
   const session=guestAccess.session();
   if(!session||!authentication.getSnapshot().ready||signal?.aborted||!authClient)return false;
   const attempt=++guestRequest;
   const current=()=>!owner()&&guestAccess.session()===session&&attempt===guestRequest&&!signal?.aborted;
   currentLocationAccess.set(null);
   const {data,error}=await authClient.rpc('get_service_policy',{p_kind:'location'});
   if(error||!data?.id||!data?.body)throw new LocationConsentError('위치정보 이용약관을 불러오지 못했어요.');
   if(!current())return false;
   const accepted=await promptLocationUse(scope,data,signal);
   if(current()&&accepted){
    locationInterruption.allow(scope);currentLocationAccess.set(session);return true;
   }
   return false;
  }
  const result=await core.request(scope,signal);if(result)locationInterruption.allow(scope);return result;},
 async change(scope:LocationScope,action:'pause'|'resume'|'revoke'){
  checkedAt=0;
  if(scope!=='current'){locationInterruption.block(scope);return core.change(scope,action);}
  currentChanges++;currentLocationAccess.set(null);
  let confirmed=false;
  try {
   locationInterruption.block(scope);
   const result=await core.change(scope,action);
   confirmed=true;
   return result;
  } finally {
   currentChanges--;
   // A failed pause/revocation must not restore the previous active snapshot.
   if(confirmed&&currentChanges===0)publishCurrentAccess();
  }
 },
 async verifyRunning(){
  const account=owner();if(!account||locationInterruption.blocked('running'))return false;
  const repo=(await getStorage()).locationConsent;if((await repo.pending(account))?.scope==='running')return false;
  const localAllowed=await repo.allowed(account,'running'),receipt=core.snapshot();
  const continuing=localAllowed&&receipt?.owner===account&&permitted(receipt,'running');
  if(checkedOwner===account&&Date.now()-checkedAt<15000)return localAllowed;
  checking??=(async()=>{
   try{const remote=await remoteFor(account),status=await remote.status();if(owner()!==account)return false;
    await repo.apply(status);if(owner()!==account)return false;
    const allowed=permitted(status,'running');if(!allowed)locationInterruption.block('running');
    checkedAt=Date.now();checkedOwner=account;return allowed;
   }catch{checkedAt=Date.now();checkedOwner=account;return !!continuing;}finally{checking=null;}
  })();
  // An already authorized live run can continue offline. New starts still go
  // through request()/the server; sync always reconciles before any transfer.
  return continuing?true:checking;
 },
};
export async function recordDeviceLocationUse(expected:string,purpose:EvidencePurpose,at:number){
 const scope=purpose==='lookup'?'current':'running';
 if(owner()!==expected||locationInterruption.blocked(scope))throw new LocationConsentError('위치 동의 상태가 변경됐어요.');
 const repo=(await getStorage()).locationConsent;
 if(owner()!==expected||locationInterruption.blocked(scope))throw new LocationConsentError('위치 동의 상태가 변경됐어요.');
 await repo.record(expected,Crypto.randomUUID().replaceAll('-',''),purpose,at);
}

async function syncEvidence(account:string){
 const repo=(await getStorage()).locationConsent;
 const at=Date.now();
 await repo.purgeEvidence(at);
 const rows=await repo.evidence(account,at);
 if(!rows.length)return;
 const remote=await remoteFor(account);
 for(const row of rows){
  if(owner()!==account)return;
  const accepted=await remote.recordEvidence(row);
  if(owner()!==account)return;
  await repo.markEvidence(account,row.event_id,accepted);
 }
}

let started=false,busy=false;
export function startLocationConsent(){if(started)return;started=true;
 let previous=owner();
 authentication.subscribe(()=>{if(previous!==owner()){previous=owner();core.invalidate();checkedAt=0;locationInterruption.block('current');locationInterruption.block('running');void reconcile();}});
 async function reconcile(){if(!owner()||busy)return;busy=true;try{const account=owner();await core.refresh();if(owner()===account)await syncEvidence(account);}catch{/* Pending destructive requests remain blocked and are retried. */}finally{busy=false;}}
 void reconcile();setInterval(()=>void reconcile(),30000);
}
