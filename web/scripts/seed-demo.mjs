import fs from "node:fs"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"

const FORCE = process.argv.includes("--force")

const configuredPath = process.env.DATABASE_PATH?.trim()
const dbPath = configuredPath
  ? path.isAbsolute(configuredPath)
    ? configuredPath
    : path.resolve(process.cwd(), configuredPath)
  : path.join(process.cwd(), "data", "smart-library.db")

fs.mkdirSync(path.dirname(dbPath), { recursive: true })
const db = new DatabaseSync(dbPath)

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

const deviceCols = new Set(
  db.prepare("PRAGMA table_info(device_state)").all().map((c) => c.name)
)
for (const [col, def] of [
  ["registration_target", "TEXT"],
  ["loan_duration_days", "INTEGER NOT NULL DEFAULT 7"],
  ["max_active_loans", "INTEGER NOT NULL DEFAULT 2"],
  ["last_scanned_tag_type", "TEXT"],
  ["last_scanned_sak", "TEXT"],
  ["reg_captured_uid", "TEXT"],
  ["reg_captured_tag_type", "TEXT"],
  ["reg_captured_sak", "TEXT"],
  ["reg_captured_target", "TEXT"],
  ["reg_captured_at", "TEXT"],
]) {
  if (!deviceCols.has(col)) {
    db.exec(`ALTER TABLE device_state ADD COLUMN ${col} ${def}`)
  }
}

const existingCounts = db
  .prepare(
    `SELECT
       (SELECT COUNT(*) FROM members) AS members,
       (SELECT COUNT(*) FROM books) AS books,
       (SELECT COUNT(*) FROM loans) AS loans`
  )
  .get()

if (
  !FORCE &&
  (existingCounts.members > 0 || existingCounts.books > 0 || existingCounts.loans > 0)
) {
  db.close()
  console.error(
    `Database sudah berisi data (${existingCounts.members} anggota, ${existingCounts.books} buku, ${existingCounts.loans} transaksi).\n` +
      "db:seed bersifat destruktif (menghapus data yang ada). Jalankan dengan --force untuk menimpa, atau gunakan 'npm run db:inject' untuk menambah data tanpa menghapus."
  )
  process.exit(1)
}

const nowMs = Date.now()
const DAY_MS = 24 * 60 * 60 * 1000
const MIN_MS = 60 * 1000
const iso = (offsetMs) => new Date(nowMs + offsetMs).toISOString()

db.exec(`
  BEGIN IMMEDIATE;
  DELETE FROM loans;
  DELETE FROM books;
  DELETE FROM members;
  DELETE FROM telemetry;
`)

const insertMember = db.prepare(
  "INSERT INTO members (uid_ktp, nama, nim, created_at) VALUES (?, ?, ?, ?)"
)
const m1 = Number(
  insertMember.run("04A1B2C3D4E5F6", "Ahmad Fauzan", "2311102441001", iso(-14 * DAY_MS)).lastInsertRowid
)
const m2 = Number(
  insertMember.run("049B21C4D5E607", "Siti Rahmawati", "2311102441014", iso(-12 * DAY_MS)).lastInsertRowid
)
const m3 = Number(
  insertMember.run("047C32D5E6F718", "Budi Santoso", "2311102441022", iso(-10 * DAY_MS)).lastInsertRowid
)
insertMember.run("045D43E6F7A829", "Nurul Hidayah", "2311102441038", iso(-6 * DAY_MS))

const insertBook = db.prepare(
  "INSERT INTO books (uid_buku, judul, kode_rak, status, created_at) VALUES (?, ?, ?, ?, ?)"
)
const b1 = Number(
  insertBook.run("53A1B2C3D4E501", "Sistem Embedded & ESP32", "RAK-TI-01", "DIPINJAM", iso(-20 * DAY_MS)).lastInsertRowid
)
const b2 = Number(
  insertBook.run("53B2C3D4E5F602", "Jaringan Komputer Modern", "RAK-TI-02", "DIPINJAM", iso(-20 * DAY_MS)).lastInsertRowid
)
insertBook.run("53C3D4E5F60703", "Dasar Pemrograman Web Next.js", "RAK-TI-03", "TERSEDIA", iso(-18 * DAY_MS))
const b4 = Number(
  insertBook.run("53D4E5F6071804", "Basis Data Relasional & SQLite", "RAK-TI-04", "DIPINJAM", iso(-15 * DAY_MS)).lastInsertRowid
)
insertBook.run("53E5F607182905", "Arsitektur IoT & Protokol HTTP", "RAK-TI-01", "TERSEDIA", iso(-11 * DAY_MS))
const b6 = Number(
  insertBook.run("53F60718293A06", "Rekayasa Perangkat Lunak", "RAK-TI-05", "TERSEDIA", iso(-9 * DAY_MS)).lastInsertRowid
)

const insertLoan = db.prepare(
  "INSERT INTO loans (member_id, book_id, borrowed_at, due_at, returned_at, status) VALUES (?, ?, ?, ?, ?, ?)"
)
// Ahmad Fauzan: 2 active loans (kuota 2/2 penuh)
insertLoan.run(m1, b1, iso(-2 * DAY_MS), iso(5 * DAY_MS), null, "DIPINJAM")
insertLoan.run(m1, b2, iso(-1 * DAY_MS), iso(6 * DAY_MS), null, "DIPINJAM")
// Siti Rahmawati: 1 active overdue loan (-2 hari lewat jatuh tempo)
insertLoan.run(m2, b4, iso(-9 * DAY_MS), iso(-2 * DAY_MS), null, "DIPINJAM")
// Budi Santoso: 1 returned loan
insertLoan.run(m3, b6, iso(-8 * DAY_MS), iso(-1 * DAY_MS), iso(-2 * DAY_MS), "DIKEMBALIKAN")

const insertTelemetry = db.prepare(
  "INSERT INTO telemetry (temperature, humidity, is_alert, recorded_at) VALUES (?, ?, ?, ?)"
)
const sampleTemps = [
  25.8, 25.9, 26.0, 26.1, 26.3, 26.2, 26.4, 26.6,
  26.8, 27.0, 27.1, 27.0, 26.9, 27.2, 27.4, 27.5,
  27.4, 27.6, 27.7, 27.8, 27.6, 27.5, 27.4, 27.3,
]
const sampleHumidities = [
  58.5, 59.0, 59.4, 60.1, 60.5, 61.0, 61.2, 61.8,
  62.4, 63.0, 63.2, 62.9, 63.5, 64.1, 64.8, 65.2,
  65.0, 64.6, 64.2, 63.9, 63.7, 63.5, 63.2, 62.8,
]
for (let i = 0; i < sampleTemps.length; i += 1) {
  const offset = -1 * (sampleTemps.length - 1 - i) * MIN_MS
  insertTelemetry.run(sampleTemps[i], sampleHumidities[i], 0, iso(offset))
}

db.prepare(
  `UPDATE device_state
   SET mode = 'TRANSAKSI',
       registration_target = NULL,
       mode_expires_at = NULL,
       mute_alarm = 0,
       test_buzzer_pending = 0,
       humidity_threshold = 70.0,
       temp_threshold = 35.0,
       loan_duration_days = 7,
       max_active_loans = 2,
       env_alert_active = 0,
       last_alert_sent_at = NULL,
       last_scanned_uid = '53B2C3D4E5F602',
       last_scanned_tag_type = 'STICKER',
       last_scanned_sak = '0x00',
       last_scanned_at = ?,
       last_seen_at = ?,
       last_scan_action = 'SUCCESS',
       last_oled_title = 'Pinjam Berhasil',
       last_oled_detail = 'Jaringan Komputer...',
       last_buzzer = 'SHORT_2',
       last_led = 'GREEN_SOLID',
       reg_captured_uid = NULL,
       reg_captured_tag_type = NULL,
       reg_captured_sak = NULL,
       reg_captured_target = NULL,
       reg_captured_at = NULL
   WHERE id = 1`
).run(iso(-35 * 1000), iso(-2 * 1000))

db.exec("COMMIT")
db.close()

console.log(`Seed demo Perpustakaan UMKT berhasil ditulis ke: ${dbPath}`)
