export type LocationScope = 'current' | 'running';
export type LocationAction = 'grant' | 'pause' | 'resume' | 'revoke';
export type Consent = { scope: LocationScope; policy_id:string|null; state:'active'|'paused'|'revoked'; revision:number; erase_before:number; erasing:boolean; audit_revoked_revision?:number };
export type LocationPolicy = {id:string;body:string};
export type ConsentStatus = {owner:string;policy:LocationPolicy|null;scopes:Consent[];pending?:{scope:LocationScope;action:'pause'|'revoke'}};
export class LocationConsentError extends Error {}
export const emptyConsent=(scope:LocationScope):Consent=>({scope,policy_id:null,state:'revoked',revision:0,erase_before:0,erasing:false});
export function parseStatus(value:unknown,owner:string):ConsentStatus {
 const v=value as ConsentStatus;
 if(!v||v.owner!==owner||!Array.isArray(v.scopes)||v.scopes.length>2||new Set(v.scopes.map(s=>s.scope)).size!==v.scopes.length)throw Error('Invalid consent status');
 if(v.policy!==null&&(!v.policy||typeof v.policy.id!=='string'||!v.policy.id||typeof v.policy.body!=='string'||!v.policy.body))throw Error('Invalid location policy');
 for(const s of v.scopes)if(!['current','running'].includes(s.scope)||!['active','paused','revoked'].includes(s.state)||!Number.isSafeInteger(s.revision)||s.revision<0||!Number.isSafeInteger(s.erase_before)||s.erase_before<0||(s.audit_revoked_revision!==undefined&&(!Number.isSafeInteger(s.audit_revoked_revision)||s.audit_revoked_revision<0||s.audit_revoked_revision>s.revision))||typeof s.erasing!=='boolean'||(s.policy_id!==null&&typeof s.policy_id!=='string'))throw Error('Invalid location receipt');
 return v;
}
export function permitted(status:ConsentStatus,scope:LocationScope){const s=status.scopes.find(s=>s.scope===scope);return status.pending?.scope!==scope&&!!status.policy&&s?.policy_id===status.policy.id&&s.state==='active'&&!s.erasing;}
