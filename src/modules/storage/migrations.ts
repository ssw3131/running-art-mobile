import { locationEvidenceMigration } from '../location-consent/evidence.ts';
import { locationConsentMigration } from '../location-consent/repository.ts';
import { StorageError, type StorageDatabase } from './types.ts';
import { personalSyncMigration } from '../sync/schema.ts';
import { runningGuidanceMigration } from '../running/guidance-schema.ts';
import { accountMigration } from '../account/schema.ts';
import { deviceWithdrawalMigration, withdrawalMigration } from '../account/withdrawal-repository.ts';
import { repairActivityHistories } from '../running/activity-history.ts';

const activityMigration = `CREATE TABLE run_activity_history (
    run_id TEXT PRIMARY KEY NOT NULL REFERENCES running_sessions(id) ON DELETE CASCADE,
    history TEXT NOT NULL);
  CREATE TRIGGER run_activity_started AFTER INSERT ON running_sessions WHEN NEW.status='running'
    BEGIN INSERT INTO run_activity_history(run_id,history) VALUES(NEW.id,'{"ancestors":[]}'); END;
  CREATE INDEX run_activity_course ON running_sessions(owner_id,course_snapshot_hash) WHERE course_snapshot_hash IS NOT NULL;`;
export const DATABASE_NAME = 'running-art.db';

// Append new migrations; never rewrite an already released migration.
// Migration 1 is the original test-only entity; migration 2 adds local courses.
export const migrations: readonly string[] = [
  `CREATE TABLE storage_test_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    content TEXT NOT NULL CHECK(length(trim(content)) BETWEEN 1 AND 200),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );`,
  `CREATE TABLE saved_courses (
    id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=32),
    name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 80),
    source TEXT NOT NULL CHECK(source IN ('osm','synthetic')),
    shape TEXT NOT NULL,
    target_km REAL NOT NULL CHECK(target_km>0 AND target_km<=1000),
    length_km REAL NOT NULL CHECK(length_km>0 AND length_km<=1000),
    score REAL NOT NULL CHECK(score>=0 AND score<=100),
    snapshot_json TEXT NOT NULL CHECK(length(snapshot_json) BETWEEN 1 AND 2097152),
    snapshot_hash TEXT NOT NULL UNIQUE CHECK(length(snapshot_hash)=64),
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE INDEX saved_courses_created ON saved_courses(created_at DESC,id DESC);`,
  `CREATE TABLE running_sessions (
    id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=32),
    status TEXT NOT NULL CHECK(status IN ('running','paused','interrupted','completed')),
    started_at INTEGER NOT NULL, ended_at INTEGER,
    active_ms REAL NOT NULL DEFAULT 0 CHECK(active_ms>=0), checkpoint_at INTEGER NOT NULL,
    resumed_at INTEGER NOT NULL, distance_m REAL NOT NULL DEFAULT 0 CHECK(distance_m>=0),
    point_count INTEGER NOT NULL DEFAULT 0, rejected_count INTEGER NOT NULL DEFAULT 0,
    last_timestamp INTEGER NOT NULL DEFAULT 0, segment INTEGER NOT NULL DEFAULT 0,
    break_pending INTEGER NOT NULL DEFAULT 1, reason TEXT
  );
  CREATE UNIQUE INDEX running_one_active ON running_sessions((1)) WHERE status!='completed';
  CREATE INDEX running_created ON running_sessions(started_at DESC,id DESC);
  CREATE TABLE running_points (
    run_id TEXT NOT NULL REFERENCES running_sessions(id) ON DELETE CASCADE,
    sequence INTEGER NOT NULL, segment INTEGER NOT NULL, timestamp INTEGER NOT NULL,
    latitude REAL NOT NULL CHECK(latitude BETWEEN -90 AND 90),
    longitude REAL NOT NULL CHECK(longitude BETWEEN -180 AND 180),
    accuracy REAL NOT NULL CHECK(accuracy>=0),
    PRIMARY KEY(run_id,sequence), UNIQUE(run_id,timestamp)
  );`,
  personalSyncMigration,
  runningGuidanceMigration,
  accountMigration,
  withdrawalMigration,
  `CREATE TABLE usage_pending(id TEXT PRIMARY KEY NOT NULL,owner_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('save','delete')),
    snapshot_json TEXT NOT NULL,snapshot_hash TEXT NOT NULL,name TEXT NOT NULL,course_id TEXT NOT NULL);
   CREATE INDEX usage_pending_owner ON usage_pending(owner_id,kind);
   CREATE TABLE usage_generation_pending(owner_id TEXT PRIMARY KEY NOT NULL,id TEXT NOT NULL,request_json TEXT NOT NULL,result_json TEXT);`,
  `CREATE TABLE achievement_regions(run_id TEXT PRIMARY KEY NOT NULL REFERENCES running_sessions(id) ON DELETE CASCADE,
    owner_id TEXT NOT NULL,region TEXT NOT NULL CHECK(length(region) BETWEEN 1 AND 300));`,
  activityMigration,
  locationConsentMigration,
  locationEvidenceMigration,
  deviceWithdrawalMigration,
];

export const SCHEMA_VERSION = migrations.length;

export async function migrateDatabase(db: StorageDatabase, steps: readonly string[] = migrations): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  await db.withExclusiveTransactionAsync(async (transaction) => {
    const row = await transaction.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    if (!row || !Number.isSafeInteger(row.user_version) || row.user_version < 0) {
      throw new Error('Invalid SQLite schema version');
    }
    if (row.user_version > steps.length) {
      throw new StorageError('newer-schema', '더 최신 앱에서 만든 데이터예요. 앱을 업데이트해 주세요. 기존 데이터는 유지돼요.');
    }
    for (let index = row.user_version; index < steps.length; index++) {
      await transaction.execAsync(steps[index]);
      if (steps[index] === activityMigration) {
        const courses = await transaction.getAllAsync<{owner: string; hash: string}>(
          'SELECT DISTINCT owner_id AS owner,course_snapshot_hash AS hash FROM running_sessions WHERE course_snapshot_hash IS NOT NULL');
        for (const course of courses) await repairActivityHistories(transaction, course.owner, course.hash);
      }
      // Version comes only from the migration array, never from user input.
      await transaction.execAsync(`PRAGMA user_version = ${index + 1}`);
    }
  });
}
