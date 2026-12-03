import type { StorageDatabase } from '../storage/types.ts';
import { StorageError } from '../storage/types.ts';
import { serialDatabase } from '../storage/serial-database.ts';
import { ownerId, requireOwner, type OwnerScope } from '../sync/ownership.ts';

// Only lifecycle metadata is stored here. The signed receipt stays in SecureStore.
export const withdrawalMigration = `
CREATE TABLE account_withdrawals(owner_id TEXT PRIMARY KEY NOT NULL,started_at INTEGER NOT NULL,retained_at INTEGER);
CREATE TRIGGER withdrawal_course_insert BEFORE INSERT ON saved_courses
WHEN EXISTS(SELECT 1 FROM account_withdrawals WHERE owner_id=NEW.owner_id)
BEGIN SELECT RAISE(ABORT,'Account withdrawal in progress'); END;
CREATE TRIGGER withdrawal_course_owner BEFORE UPDATE OF owner_id ON saved_courses
WHEN EXISTS(SELECT 1 FROM account_withdrawals WHERE owner_id=NEW.owner_id)
BEGIN SELECT RAISE(ABORT,'Account withdrawal in progress'); END;
CREATE TRIGGER withdrawal_run_insert BEFORE INSERT ON running_sessions
WHEN EXISTS(SELECT 1 FROM account_withdrawals WHERE owner_id=NEW.owner_id)
BEGIN SELECT RAISE(ABORT,'Account withdrawal in progress'); END;
CREATE TRIGGER withdrawal_run_owner BEFORE UPDATE OF owner_id ON running_sessions
WHEN EXISTS(SELECT 1 FROM account_withdrawals WHERE owner_id=NEW.owner_id)
BEGIN SELECT RAISE(ABORT,'Account withdrawal in progress'); END;
`;
export const deviceWithdrawalMigration = `
ALTER TABLE account_withdrawals ADD COLUMN purged_at INTEGER;
CREATE TABLE account_status_devices(owner_id TEXT PRIMARY KEY NOT NULL);
`;
type WithdrawalRow = { owner_id: string; started_at: number; retained_at: number | null; purged_at: number | null };
function accountId(value: string) {
  if (!ownerId(value)) throw new StorageError('validation', '로그인한 계정에서 탈퇴를 요청해 주세요.');
  return value;
}
export function createWithdrawalRepository(database: StorageDatabase, scope: OwnerScope, now = Date.now) {
  const db = serialDatabase(database);
  return {
    state: (owner: string) => db.getFirstAsync<WithdrawalRow>('SELECT * FROM account_withdrawals WHERE owner_id=?', accountId(owner)),
    async hasTracking(owner: string) {
      return !!await db.getFirstAsync("SELECT id FROM running_sessions WHERE owner_id=? AND status='running'", accountId(owner));
    },
    devices: () => db.getAllAsync<{owner_id:string}>('SELECT owner_id FROM account_status_devices ORDER BY owner_id'),
    async rememberDevice(owner: string) {
      await db.runAsync('INSERT OR IGNORE INTO account_status_devices(owner_id) VALUES(?)', accountId(owner));
    },
    async forgetDevice(owner: string) {
      await db.runAsync('DELETE FROM account_status_devices WHERE owner_id=?', accountId(owner));
    },
    begin: (owner: string) => db.withExclusiveTransactionAsync(async tx => {
      requireOwner(scope, accountId(owner));
      if (await tx.getFirstAsync("SELECT id FROM running_sessions WHERE status!='completed' AND owner_id=?", owner)) {
        throw new StorageError('validation', '진행 중인 러닝을 종료한 뒤 탈퇴해 주세요.');
      }
      await tx.runAsync('INSERT INTO account_withdrawals(owner_id,started_at) VALUES(?,?) ON CONFLICT(owner_id) DO NOTHING', owner, now());
      await tx.runAsync('UPDATE sync_accounts SET enabled=0 WHERE owner_id=?', owner);
      requireOwner(scope, owner);
    }),
    // Only call after server-confirmed deletion or a durable confirmed marker.
    purgeConfirmed: (owner: string) => db.withExclusiveTransactionAsync(async tx => {
      accountId(owner);
      const row = await tx.getFirstAsync<WithdrawalRow>('SELECT * FROM account_withdrawals WHERE owner_id=?', owner);
      if (row?.purged_at != null) return;
      const device = row ? null : await tx.getFirstAsync('SELECT owner_id FROM account_status_devices WHERE owner_id=?', owner);
      if (!row && !device) throw new StorageError('validation', '이 기기의 탈퇴 정보를 확인하지 못했어요.');
      await tx.runAsync('INSERT OR IGNORE INTO account_withdrawals(owner_id,started_at) VALUES(?,?)', owner, now());
      // Expo's exclusive transaction may not enforce the parent connection's FK pragma.
      for (const table of ['running_points', 'run_activity_history', 'achievement_regions']) {
        await tx.runAsync(`DELETE FROM ${table} WHERE run_id IN (SELECT id FROM running_sessions WHERE owner_id=?)`, owner);
      }
      for (const table of ['running_sessions', 'saved_courses', 'account_preferences', 'sync_accounts', 'sync_deletions',
        'sync_conflicts', 'usage_pending', 'usage_generation_pending', 'location_use_evidence',
        'location_consent_state', 'location_consent_pending', 'location_erased_runs']) {
        await tx.runAsync(`DELETE FROM ${table} WHERE owner_id=?`, owner);
      }
      await tx.runAsync('UPDATE account_withdrawals SET purged_at=? WHERE owner_id=?', now(), owner);
    }),
  };
}
export type WithdrawalRepository = ReturnType<typeof createWithdrawalRepository>;
