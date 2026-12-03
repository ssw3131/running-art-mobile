import { serialDatabase } from '../storage/serial-database.ts';
import type { StorageDatabase } from '../storage/types.ts';
import { requireOwner, type OwnerScope } from '../sync/ownership.ts';
import { logLocationEvidence, type EvidencePurpose, type LocationEvidence } from './evidence.ts';
import type { ConsentStatus, LocationScope } from './model.ts';
export const locationConsentMigration=`
 CREATE TABLE location_consent_state(owner_id TEXT NOT NULL,scope TEXT NOT NULL,state TEXT NOT NULL,revision INTEGER NOT NULL,erase_before INTEGER NOT NULL DEFAULT 0,blocked INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(owner_id,scope));
 CREATE TABLE location_erased_runs(owner_id TEXT NOT NULL,id TEXT NOT NULL,PRIMARY KEY(owner_id,id));
 CREATE TABLE location_consent_pending(owner_id TEXT PRIMARY KEY NOT NULL,scope TEXT NOT NULL,action TEXT NOT NULL,request_id TEXT NOT NULL,policy_id TEXT,expected_revision INTEGER NOT NULL);
 CREATE TRIGGER location_run_insert BEFORE INSERT ON running_sessions WHEN EXISTS(SELECT 1 FROM location_consent_state WHERE owner_id=NEW.owner_id AND scope='running' AND (blocked=1 OR NEW.started_at<=erase_before)) OR EXISTS(SELECT 1 FROM location_erased_runs WHERE owner_id=NEW.owner_id AND id=NEW.id) BEGIN SELECT RAISE(ABORT,'Location consent unavailable or run erased'); END;
 CREATE TRIGGER location_run_update BEFORE UPDATE ON running_sessions WHEN (NEW.owner_id IS NOT OLD.owner_id OR NEW.point_count<>OLD.point_count OR NEW.last_timestamp<>OLD.last_timestamp OR NEW.distance_m<>OLD.distance_m OR NEW.course_snapshot_json IS NOT OLD.course_snapshot_json OR NEW.guidance_json IS NOT OLD.guidance_json OR (NEW.status='running' AND OLD.status<>'running')) AND (EXISTS(SELECT 1 FROM location_consent_state WHERE owner_id=NEW.owner_id AND scope='running' AND (blocked=1 OR NEW.started_at<=erase_before)) OR EXISTS(SELECT 1 FROM location_erased_runs WHERE owner_id=NEW.owner_id AND id=NEW.id)) BEGIN SELECT RAISE(ABORT,'Location consent unavailable or run erased'); END;
 CREATE TRIGGER location_point_insert BEFORE INSERT ON running_points WHEN EXISTS(SELECT 1 FROM running_sessions r JOIN location_consent_state c ON c.owner_id=r.owner_id AND c.scope='running' WHERE r.id=NEW.run_id AND (c.blocked=1 OR r.started_at<=c.erase_before)) BEGIN SELECT RAISE(ABORT,'Location consent unavailable'); END;
`;
export type PendingConsent={scope:LocationScope;action:'pause'|'revoke';request_id:string;policy_id:string|null;expected_revision:number};
export function createLocationConsentRepository(database:StorageDatabase,scope:OwnerScope){
 const db=serialDatabase(database);
 return {
  record(owner:string,id:string,purpose:EvidencePurpose,at:number){return db.withExclusiveTransactionAsync(async tx=>{
   if(scope()!==owner)throw new Error('Account changed');
   if(!await logLocationEvidence(tx,owner,id,purpose,at))throw new Error('Location consent unavailable');
   if(scope()!==owner)throw new Error('Account changed');
  });},
  async evidence(owner:string,now:number){
   requireOwner(scope,owner);
   return db.getAllAsync<LocationEvidence>(`SELECT event_id,scope,purpose,revision,occurred_at FROM location_use_evidence
    WHERE owner_id=? AND sent=0 AND expires_at>? ORDER BY occurred_at LIMIT 25`,owner,now);
  },
  async markEvidence(owner:string,id:string,accepted:boolean){
   requireOwner(scope,owner);
   if(accepted)await db.runAsync('UPDATE location_use_evidence SET sent=1 WHERE owner_id=? AND event_id=?',owner,id);
   else await db.runAsync('DELETE FROM location_use_evidence WHERE owner_id=? AND event_id=?',owner,id);
  },
  async purgeEvidence(now:number){await db.runAsync('DELETE FROM location_use_evidence WHERE expires_at<=?',now);},
  pending:(owner:string)=>db.getFirstAsync<PendingConsent>('SELECT scope,action,request_id,policy_id,expected_revision FROM location_consent_pending WHERE owner_id=?',owner),
  async block(owner:string,pending:PendingConsent){requireOwner(scope,owner);await db.withExclusiveTransactionAsync(async tx=>{
   requireOwner(scope,owner);
   if(pending.action==='revoke')await tx.runAsync('DELETE FROM location_use_evidence WHERE owner_id=? AND scope=?',owner,pending.scope);
   if(pending.scope==='running'&&pending.action==='revoke'){
    await tx.runAsync('INSERT OR IGNORE INTO location_erased_runs(owner_id,id) SELECT owner_id,id FROM running_sessions WHERE owner_id=?',owner);
    await tx.runAsync('DELETE FROM running_sessions WHERE owner_id=?',owner);
    await tx.runAsync("DELETE FROM sync_conflicts WHERE owner_id=? AND kind='run'",owner);
    await tx.runAsync("DELETE FROM sync_deletions WHERE owner_id=? AND kind='run'",owner);
   }
   if(pending.scope==='running')await tx.runAsync("UPDATE running_sessions SET status='interrupted',reason='위치정보 이용이 중단됐어요.' WHERE owner_id=? AND status='running'",owner);
   await tx.runAsync("INSERT INTO location_consent_state(owner_id,scope,state,revision,blocked) VALUES(?,?,'revoked',0,1) ON CONFLICT(owner_id,scope) DO UPDATE SET blocked=1",owner,pending.scope);
   await tx.runAsync('INSERT INTO location_consent_pending(owner_id,scope,action,request_id,policy_id,expected_revision) VALUES(?,?,?,?,?,?) ON CONFLICT(owner_id) DO UPDATE SET scope=excluded.scope,action=excluded.action,request_id=excluded.request_id,policy_id=excluded.policy_id,expected_revision=excluded.expected_revision',owner,pending.scope,pending.action,pending.request_id,pending.policy_id,pending.expected_revision);
  });},
  async apply(status:ConsentStatus){requireOwner(scope,status.owner);await db.withExclusiveTransactionAsync(async tx=>{
   requireOwner(scope,status.owner);
   for(const s of status.scopes){
    const pending=await tx.getFirstAsync<{scope:string}>('SELECT scope FROM location_consent_pending WHERE owner_id=?',status.owner);
    await tx.runAsync('INSERT INTO location_consent_state(owner_id,scope,state,revision,erase_before,blocked) VALUES(?,?,?,?,?,?) ON CONFLICT(owner_id,scope) DO UPDATE SET state=excluded.state,revision=excluded.revision,erase_before=max(erase_before,excluded.erase_before),blocked=excluded.blocked',status.owner,s.scope,s.state,s.revision,s.erase_before,Number(s.state!=='active'||s.erasing||pending?.scope===s.scope||s.policy_id!==status.policy?.id));
    if(s.state==='revoked'||s.audit_revoked_revision){
     await tx.runAsync('DELETE FROM location_use_evidence WHERE owner_id=? AND scope=? AND (?=1 OR revision<=?)',
       status.owner,s.scope,Number(s.state==='revoked'),s.audit_revoked_revision??0);
    }
    if(s.scope==='running'&&s.erase_before>0){
     await tx.runAsync('INSERT OR IGNORE INTO location_erased_runs(owner_id,id) SELECT owner_id,id FROM running_sessions WHERE owner_id=? AND started_at<=?',status.owner,s.erase_before);
     await tx.runAsync('DELETE FROM running_sessions WHERE owner_id=? AND started_at<=?',status.owner,s.erase_before);
     await tx.runAsync("DELETE FROM sync_conflicts WHERE owner_id=? AND kind='run' AND id IN (SELECT id FROM location_erased_runs WHERE owner_id=?)",status.owner,status.owner);
     // Server owns these erasure tombstones; do not enqueue old local payloads.
     await tx.runAsync("DELETE FROM sync_deletions WHERE owner_id=? AND kind='run' AND id IN (SELECT id FROM location_erased_runs WHERE owner_id=?)",status.owner,status.owner);
    }
   }
  });},
  async clear(owner:string,id:string){requireOwner(scope,owner);await db.runAsync('DELETE FROM location_consent_pending WHERE owner_id=? AND request_id=?',owner,id);},
  async allowed(owner:string,kind:LocationScope){const row=await db.getFirstAsync<{blocked:number}>('SELECT blocked FROM location_consent_state WHERE owner_id=? AND scope=?',owner,kind);return row?.blocked===0;},
 };
}
export type LocationConsentRepository=ReturnType<typeof createLocationConsentRepository>;
