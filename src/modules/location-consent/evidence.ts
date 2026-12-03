import type { SqlExecutor } from '../storage/types.ts';
import type { LocationScope } from './model.ts';

export const locationEvidenceMigration = `
  CREATE TABLE location_use_evidence (
    owner_id TEXT NOT NULL, event_id TEXT NOT NULL, scope TEXT NOT NULL,
    purpose TEXT NOT NULL, revision INTEGER NOT NULL, occurred_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL, sent INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(owner_id,event_id)
  );
  CREATE INDEX location_evidence_pending ON location_use_evidence(owner_id,sent,occurred_at);
  CREATE INDEX location_evidence_expiry ON location_use_evidence(expires_at);
`;
export type EvidencePurpose = 'lookup' | 'preparation' | 'tracking';
export type LocationEvidence = {
  event_id: string; scope: LocationScope; purpose: EvidencePurpose; revision: number; occurred_at: number;
};

function expiresAt(at: number) {
  const expiry = new Date(at), day = expiry.getUTCDate();
  expiry.setUTCDate(1);
  expiry.setUTCMonth(expiry.getUTCMonth() + 6);
  const last = new Date(expiry);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  expiry.setUTCDate(Math.min(day, last.getUTCDate()));
  return expiry.getTime();
}

export async function logLocationEvidence(tx: SqlExecutor, owner: string, id: string,
  purpose: EvidencePurpose, at: number) {
  const scope = purpose === 'lookup' ? 'current' : 'running';
  const consent = owner ? await tx.getFirstAsync<{ revision: number; blocked: number }>(
    'SELECT revision,blocked FROM location_consent_state WHERE owner_id=? AND scope=?', owner, scope) : null;
  if (owner && (!consent?.revision || consent.blocked)) return false;
  if (await tx.getFirstAsync('SELECT owner_id FROM account_withdrawals WHERE owner_id=?', owner)) return false;
  await tx.runAsync(`INSERT OR IGNORE INTO location_use_evidence
    (owner_id,event_id,scope,purpose,revision,occurred_at,expires_at)
    VALUES(?,?,?,?,?,?,?)`, owner, id, scope, purpose, consent?.revision ?? 0, at, expiresAt(at));
  return true;
}
