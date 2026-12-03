import type { SupabaseClient } from '@supabase/supabase-js';
import type { LocationEvidence } from './evidence.ts';
import { parseStatus, type LocationScope, type LocationAction } from './model.ts';
export function createLocationConsentRemote(client:SupabaseClient,owner:string){
 return {
  async status(){const {data,error}=await client.rpc('get_location_consent');if(error)throw error;return parseStatus(data,owner);},
  async change(scope:LocationScope,action:LocationAction,policy:string|null,id:string,revision:number){const {data,error}=await client.rpc('change_location_consent',{p_scope:scope,p_action:action,p_policy_id:policy,p_request_id:id,p_expected_revision:revision});if(error)throw error;return parseStatus(data,owner);},
  async recordEvidence(event:LocationEvidence){
   const {data,error}=await client.rpc('record_location_use_evidence',{
    p_event_id:event.event_id,p_scope:event.scope,p_purpose:event.purpose,
    p_revision:event.revision,p_occurred_at:event.occurred_at,
   });
   if(error)throw error;
   if(typeof data!=='boolean')throw Error('Invalid evidence response');
   return data;
  },
  async erase(){
   const {data,error}=await client.functions.invoke('location-erasure',{body:{}});
   if(error||data?.state==='deleting')throw Error('서버 파일을 삭제 중이에요. 연결 상태를 확인한 뒤 다시 확인해 주세요.');
   return parseStatus(data,owner);
  },
 };
}
export type LocationConsentRemote=Pick<ReturnType<typeof createLocationConsentRemote>,'status'|'change'|'erase'>;
