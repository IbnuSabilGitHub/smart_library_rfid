import fs from "node:fs"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"

import type { ActivityCategory, ActivityEvent } from "@/lib/types"

const MAX_ACTIVITY_BUFFER = 30

interface GlobalDbState {
  __smartLibraryDb?: DatabaseSync
  __smartLibraryDbPath?: string
  __smartLibrarySchemaVersion?: number
  __smartLibraryActivities?: ActivityEvent[]
  __smartLibraryActivitySeq?: number
}

const CURRENT_SCHEMA_VERSION = 6

const globalState = globalThis as typeof globalThis & GlobalDbState

function resolveDatabasePath(): string {
  const configured = process.env.DATABASE_PATH?.trim()
  if (!configured) {
    return path.join(process.cwd(), "data", "smart-library.db")
  }
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(/*turbopackIgnore: true*/ process.cwd(), configured)
}

function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uid_ktp TEXT NOT NULL UNIQUE,
      nama TEXT NOT NULL,
      nim TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS books (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uid_buku TEXT NOT NULL UNIQUE,
      judul TEXT NOT NULL,
      kode_rak TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'TERSEDIA' CHECK (status IN ('TERSEDIA', 'DIPINJAM')),
      created_at TEXT NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS loans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE RESTRICT,
      book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE RESTRICT,
      borrowed_at TEXT NOT NULL,
      due_at TEXT NOT NULL,
      returned_at TEXT,
      status TEXT NOT NULL CHECK (status IN ('DIPINJAM', 'DIKEMBALIKAN', 'TERLAMBAT'))
    ) STRICT;

    CREATE TABLE IF NOT EXISTS telemetry (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      temperature REAL NOT NULL,
      humidity REAL NOT NULL,
      is_alert INTEGER NOT NULL DEFAULT 0 CHECK (is_alert IN (0, 1)),
      recorded_at TEXT NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS device_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      mode TEXT NOT NULL DEFAULT 'TRANSAKSI' CHECK (mode IN ('TRANSAKSI', 'REGISTRASI')),
      registration_target TEXT,
      mode_expires_at TEXT,
      mute_alarm INTEGER NOT NULL DEFAULT 0 CHECK (mute_alarm IN (0, 1)),
      test_buzzer_pending INTEGER NOT NULL DEFAULT 0 CHECK (test_buzzer_pending IN (0, 1)),
      humidity_threshold REAL NOT NULL DEFAULT 70.0,
      temp_threshold REAL NOT NULL DEFAULT 35.0,
      loan_duration_days INTEGER NOT NULL DEFAULT 7,
      max_active_loans INTEGER NOT NULL DEFAULT 2,
      env_alert_active INTEGER NOT NULL DEFAULT 0 CHECK (env_alert_active IN (0, 1)),
      last_alert_sent_at TEXT,
      last_scanned_uid TEXT,
      last_scanned_tag_type TEXT,
      last_scanned_sak TEXT,
      last_scanned_at TEXT,
      last_seen_at TEXT,
      last_scan_action TEXT,
      last_oled_title TEXT,
      last_oled_detail TEXT,
      last_buzzer TEXT,
      last_led TEXT,
      reg_captured_uid TEXT,
      reg_captured_tag_type TEXT,
      reg_captured_sak TEXT,
      reg_captured_target TEXT,
      reg_captured_at TEXT
    ) STRICT;

    CREATE INDEX IF NOT EXISTS idx_loans_member_status ON loans(member_id, status);
    CREATE INDEX IF NOT EXISTS idx_loans_book_status ON loans(book_id, status);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_loans_one_active_per_book ON loans(book_id) WHERE status = 'DIPINJAM';
    CREATE INDEX IF NOT EXISTS idx_loans_borrowed_at ON loans(borrowed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_telemetry_recorded_at ON telemetry(recorded_at DESC);

    INSERT OR IGNORE INTO device_state (id) VALUES (1);
  `)

  ensureDeviceStateColumns(db)
}

function ensureDeviceStateColumns(db: DatabaseSync): void {
  const columns = db
    .prepare("PRAGMA table_info(device_state)")
    .all() as Array<{ name: string }>
  const existing = new Set(columns.map((col) => col.name))

  if (!existing.has("last_scanned_tag_type")) {
    db.exec("ALTER TABLE device_state ADD COLUMN last_scanned_tag_type TEXT")
  }
  if (!existing.has("last_scanned_sak")) {
    db.exec("ALTER TABLE device_state ADD COLUMN last_scanned_sak TEXT")
  }
  if (!existing.has("registration_target")) {
    db.exec("ALTER TABLE device_state ADD COLUMN registration_target TEXT")
  }
  if (!existing.has("reg_captured_uid")) {
    db.exec("ALTER TABLE device_state ADD COLUMN reg_captured_uid TEXT")
  }
  if (!existing.has("reg_captured_tag_type")) {
    db.exec("ALTER TABLE device_state ADD COLUMN reg_captured_tag_type TEXT")
  }
  if (!existing.has("reg_captured_sak")) {
    db.exec("ALTER TABLE device_state ADD COLUMN reg_captured_sak TEXT")
  }
  if (!existing.has("reg_captured_target")) {
    db.exec("ALTER TABLE device_state ADD COLUMN reg_captured_target TEXT")
  }
  if (!existing.has("reg_captured_at")) {
    db.exec("ALTER TABLE device_state ADD COLUMN reg_captured_at TEXT")
  }
  if (!existing.has("loan_duration_days")) {
    db.exec("ALTER TABLE device_state ADD COLUMN loan_duration_days INTEGER NOT NULL DEFAULT 7")
  }
  if (!existing.has("max_active_loans")) {
    db.exec("ALTER TABLE device_state ADD COLUMN max_active_loans INTEGER NOT NULL DEFAULT 2")
  }
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_loans_one_active_per_book ON loans(book_id) WHERE status = 'DIPINJAM'"
  )
}

export function getDb(): DatabaseSync {
  const dbPath = resolveDatabasePath()

  if (globalState.__smartLibraryDb && globalState.__smartLibraryDbPath === dbPath) {
    if (globalState.__smartLibrarySchemaVersion !== CURRENT_SCHEMA_VERSION) {
      ensureDeviceStateColumns(globalState.__smartLibraryDb)
      globalState.__smartLibrarySchemaVersion = CURRENT_SCHEMA_VERSION
    }
    return globalState.__smartLibraryDb
  }

  if (globalState.__smartLibraryDb) {
    try {
      globalState.__smartLibraryDb.close()
    } catch {
      // Ignore close error during path switch
    }
  }

  fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  const db = new DatabaseSync(dbPath)
  initializeSchema(db)

  globalState.__smartLibraryDb = db
  globalState.__smartLibraryDbPath = dbPath
  globalState.__smartLibrarySchemaVersion = CURRENT_SCHEMA_VERSION
  return db
}

export function withImmediateTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb()
  db.exec("BEGIN IMMEDIATE")
  try {
    const result = fn(db)
    db.exec("COMMIT")
    return result
  } catch (error) {
    try {
      db.exec("ROLLBACK")
    } catch {
      // Ignore rollback errors when transaction already ended
    }
    throw error
  }
}

export function pushActivityEvent(
  category: ActivityCategory,
  title: string,
  detail: string,
  createdAt = new Date().toISOString()
): ActivityEvent {
  if (!globalState.__smartLibraryActivities) {
    globalState.__smartLibraryActivities = []
  }
  const seq = (globalState.__smartLibraryActivitySeq ?? 0) + 1
  globalState.__smartLibraryActivitySeq = seq

  const event: ActivityEvent = {
    id: `live-${seq}-${createdAt}`,
    category,
    title,
    detail,
    created_at: createdAt,
  }

  globalState.__smartLibraryActivities = [
    event,
    ...globalState.__smartLibraryActivities,
  ].slice(0, MAX_ACTIVITY_BUFFER)

  return event
}

export function getLiveActivityBuffer(): ActivityEvent[] {
  return globalState.__smartLibraryActivities ?? []
}
