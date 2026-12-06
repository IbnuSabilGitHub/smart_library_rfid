import fs from "node:fs"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"

const DEFAULT_MEMBERS = [
  { uid_ktp: "05AA0100000001", nama: "Muhammad Rizky Pratama", nim: "2411102441101" },
  { uid_ktp: "05AA0100000002", nama: "Aulia Putri Ramadhani", nim: "2411102441102" },
  { uid_ktp: "05AA0100000003", nama: "Dimas Saputra", nim: "2411102441103" },
  { uid_ktp: "05AA0100000004", nama: "Nadia Kartika Sari", nim: "2411102441104" },
  { uid_ktp: "05AA0100000005", nama: "Fajar Nugroho", nim: "2411102441105" },
  { uid_ktp: "05AA0100000006", nama: "Rina Oktaviani", nim: "2411102441106" },
]

const DEFAULT_BOOKS = [
  { uid_buku: "53AA0100000001", judul: "Sistem Embedded & ESP32", kode_rak: "RAK-TI" },
  { uid_buku: "53AA0100000002", judul: "Jaringan Komputer Modern", kode_rak: "RAK-TI" },
  { uid_buku: "53AA0100000003", judul: "Arsitektur IoT & Protokol HTTP", kode_rak: "RAK-TI" },
  { uid_buku: "53AA0100000004", judul: "Basis Data Relasional & SQLite", kode_rak: "RAK-TI" },
  { uid_buku: "53AA0100000005", judul: "Fiqih Sunnah Kontemporer", kode_rak: "RAK-AGAMA" },
  { uid_buku: "53AA0100000006", judul: "Sirah Nabawiyah Lengkap", kode_rak: "RAK-AGAMA" },
  { uid_buku: "53AA0100000007", judul: "Tafsir Al-Misbah Ringkas", kode_rak: "RAK-AGAMA" },
  { uid_buku: "53AA0100000008", judul: "One Piece Vol. 105", kode_rak: "RAK-MANGA" },
  { uid_buku: "53AA0100000009", judul: "Detective Conan Vol. 100", kode_rak: "RAK-MANGA" },
  { uid_buku: "53AA0100000010", judul: "Fisika Dasar Universitas", kode_rak: "RAK-SAINS" },
  { uid_buku: "53AA0100000011", judul: "Aljabar Linear & Aplikasinya", kode_rak: "RAK-SAINS" },
  { uid_buku: "53AA0100000012", judul: "Laskar Pelangi", kode_rak: "RAK-NOVEL" },
  { uid_buku: "53AA0100000013", judul: "Metodologi Penelitian Ilmiah", kode_rak: "RAK-UMUM" },
  { uid_buku: "53AA0100000014", judul: "Sejarah Nusantara Modern", kode_rak: "RAK-SEJARAH" },
  { uid_buku: "53AA0100000015", judul: "Pengantar Ekonomi Digital", kode_rak: "RAK-EKONOMI" },
]

function printHelp() {
  console.log(`
Smart Library RFID — Script Inject Data (Non-Destruktif & Idempoten)

Penggunaan:
  npm run db:inject                                      Inject batch default (6 e-KTP + 15 buku)
  npm run db:inject -- --member <UID> "<Nama>" <NIM>     Inject 1 data e-KTP anggota
  npm run db:inject -- --book <UID> "<Judul>" <KodeRak>  Inject 1 data buku RFID
  npm run db:inject -- --file <path.json>                Inject dari file JSON ({ members, books })
  npm run db:inject -- --help                            Tampilkan bantuan ini

Opsi tambahan:
  --allow-any-uid-len   Izinkan UID selain 7-byte (tetap wajib 4-10 byte / 8-20 hex)

Catatan:
  - Script ini TIDAK menghapus data anggota, buku, atau riwayat pinjaman yang sudah ada.
  - UID yang sudah terdaftar di members atau books akan dilewati otomatis (aman dijalankan ulang).
  - Contoh format JSON: { "members": [{ "uid_ktp": "...", "nama": "...", "nim": "..." }], "books": [{ "uid_buku": "...", "judul": "...", "kode_rak": "RAK-TI" }] }
`)
}

function resolveDatabasePath() {
  const configured = process.env.DATABASE_PATH?.trim()
  if (!configured) {
    return path.resolve(import.meta.dirname, "..", "data", "smart-library.db")
  }
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(process.cwd(), configured)
}

function normalizeUid(raw, allowAnyLen) {
  const cleaned = String(raw ?? "")
    .trim()
    .replace(/[\s:-]/g, "")
    .toUpperCase()
  if (!/^[0-9A-F]{8,20}$/.test(cleaned) || cleaned.length % 2 !== 0) {
    throw new Error(`UID "${raw}" tidak valid (harus 8-20 digit heksadesimal genap).`)
  }
  if (!allowAnyLen && cleaned.length !== 14) {
    throw new Error(
      `UID "${cleaned}" bukan 7 byte (14 hex). Gunakan --allow-any-uid-len jika memang sengaja.`
    )
  }
  return cleaned
}

function parseArgs(argv) {
  const flags = {
    help: false,
    allowAnyUidLen: false,
    member: null,
    book: null,
    file: null,
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === "--help" || arg === "-h") {
      flags.help = true
    } else if (arg === "--allow-any-uid-len") {
      flags.allowAnyUidLen = true
    } else if (arg === "--member") {
      const uid = argv[++i]
      const nama = argv[++i]
      const nim = argv[++i]
      if (!uid || !nama || !nim) {
        throw new Error('Format --member salah. Gunakan: --member <UID> "<Nama>" <NIM>')
      }
      flags.member = { uid_ktp: uid, nama, nim }
    } else if (arg === "--book") {
      const uid = argv[++i]
      const judul = argv[++i]
      const kodeRak = argv[++i]
      if (!uid || !judul || !kodeRak) {
        throw new Error('Format --book salah. Gunakan: --book <UID> "<Judul>" <KodeRak>')
      }
      flags.book = { uid_buku: uid, judul, kode_rak: kodeRak }
    } else if (arg === "--file") {
      const filePath = argv[++i]
      if (!filePath) {
        throw new Error("Format --file salah. Gunakan: --file <path.json>")
      }
      flags.file = filePath
    } else {
      throw new Error(`Argumen tidak dikenal: ${arg}. Jalankan dengan --help untuk panduan.`)
    }
  }

  return flags
}

function loadBatch(flags) {
  if (flags.member || flags.book) {
    return {
      members: flags.member ? [flags.member] : [],
      books: flags.book ? [flags.book] : [],
    }
  }

  if (flags.file) {
    const resolved = path.isAbsolute(flags.file)
      ? flags.file
      : path.resolve(process.cwd(), flags.file)
    const raw = fs.readFileSync(resolved, "utf8")
    const parsed = JSON.parse(raw)
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("File JSON harus berupa objek dengan field optional `members` dan `books`.")
    }
    return {
      members: Array.isArray(parsed.members) ? parsed.members : [],
      books: Array.isArray(parsed.books) ? parsed.books : [],
    }
  }

  return {
    members: DEFAULT_MEMBERS,
    books: DEFAULT_BOOKS,
  }
}

function ensureBaseTables(db) {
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
  `)
}

function main() {
  const flags = parseArgs(process.argv.slice(2))
  if (flags.help) {
    printHelp()
    return
  }

  const batch = loadBatch(flags)
  const dbPath = resolveDatabasePath()
  fs.mkdirSync(path.dirname(dbPath), { recursive: true })

  const db = new DatabaseSync(dbPath)
  ensureBaseTables(db)

  const checkMemberUid = db.prepare("SELECT nama FROM members WHERE uid_ktp = ?")
  const checkMemberNim = db.prepare("SELECT nama FROM members WHERE nim = ?")
  const checkBookUid = db.prepare("SELECT judul FROM books WHERE uid_buku = ?")
  const insertMember = db.prepare(
    "INSERT INTO members (uid_ktp, nama, nim, created_at) VALUES (?, ?, ?, ?)"
  )
  const insertBook = db.prepare(
    "INSERT INTO books (uid_buku, judul, kode_rak, status, created_at) VALUES (?, ?, ?, 'TERSEDIA', ?)"
  )

  const summary = {
    membersInserted: 0,
    membersSkipped: 0,
    booksInserted: 0,
    booksSkipped: 0,
  }

  const nowIso = new Date().toISOString()

  db.exec("BEGIN IMMEDIATE")
  try {
    for (const item of batch.members) {
      const uid = normalizeUid(item.uid_ktp, flags.allowAnyUidLen)
      const nama = String(item.nama ?? "").trim()
      const nim = String(item.nim ?? "").trim()
      if (nama.length < 2 || nama.length > 80) {
        throw new Error(`Nama anggota "${nama}" harus 2-80 karakter.`)
      }
      if (!/^[A-Za-z0-9._-]{4,24}$/.test(nim)) {
        throw new Error(`NIM "${nim}" harus 4-24 karakter alfanumerik.`)
      }

      const existingMember = checkMemberUid.get(uid)
      const existingNim = checkMemberNim.get(nim)
      const bookCollision = checkBookUid.get(uid)
      if (existingMember || existingNim || bookCollision) {
        summary.membersSkipped += 1
        continue
      }

      insertMember.run(uid, nama, nim, nowIso)
      summary.membersInserted += 1
    }

    for (const item of batch.books) {
      const uid = normalizeUid(item.uid_buku, flags.allowAnyUidLen)
      const judul = String(item.judul ?? "").trim()
      const kodeRak = String(item.kode_rak ?? "")
        .trim()
        .toUpperCase()
      if (judul.length < 2 || judul.length > 120) {
        throw new Error(`Judul buku "${judul}" harus 2-120 karakter.`)
      }
      if (kodeRak.length < 2 || kodeRak.length > 24) {
        throw new Error(`Kode rak "${kodeRak}" harus 2-24 karakter.`)
      }

      const existingBook = checkBookUid.get(uid)
      const memberCollision = checkMemberUid.get(uid)
      if (existingBook || memberCollision) {
        summary.booksSkipped += 1
        continue
      }

      insertBook.run(uid, judul, kodeRak, nowIso)
      summary.booksInserted += 1
    }

    db.exec("COMMIT")
  } catch (error) {
    try {
      db.exec("ROLLBACK")
    } catch {
      // Ignore rollback error
    }
    throw error
  }

  const totalMembers = db.prepare("SELECT COUNT(*) AS count FROM members").get().count
  const totalBooks = db.prepare("SELECT COUNT(*) AS count FROM books").get().count
  const rackCounts = db
    .prepare(
      "SELECT kode_rak, COUNT(*) AS count FROM books GROUP BY kode_rak ORDER BY count DESC, kode_rak ASC"
    )
    .all()

  console.log(`Database: ${dbPath}`)
  console.log(
    `e-KTP   : +${summary.membersInserted} ditambahkan, ${summary.membersSkipped} dilewati (total ${totalMembers})`
  )
  console.log(
    `Buku    : +${summary.booksInserted} ditambahkan, ${summary.booksSkipped} dilewati (total ${totalBooks})`
  )
  console.log(
    `Rak     : ${rackCounts.map((r) => `${r.kode_rak} (${r.count})`).join(", ")}`
  )
}

try {
  main()
} catch (error) {
  console.error(`[ERROR] ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
}
