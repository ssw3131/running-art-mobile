import { locationConsent } from '@/modules/location-consent/runtime';
import { AppAlert } from '@/components/ui/app-alert';
export { locationUse } from './location-prompt';
export type { LocationUse } from './location-prompt';
export async function requestLocationUse(purpose:'current'|'running'='current',signal?:AbortSignal):Promise<boolean>{
 try{return await locationConsent.request(purpose,signal);}
 catch(error){if(!signal?.aborted)AppAlert.alert('위치정보 동의를 확인하지 못했어요',error instanceof Error?error.message:'인터넷 연결을 확인한 뒤 다시 시도해 주세요.');return false;}
}
