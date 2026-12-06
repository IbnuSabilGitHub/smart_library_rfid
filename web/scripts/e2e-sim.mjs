#!/usr/bin/env node
// ============================================================================
// SIMULATOR UJI END-TO-END (tanpa hardware) — Smart Library RFID UMKT
// ----------------------------------------------------------------------------
// Meniru ESP32 lewat HTTP (kontrak sama dengan firmware: /api/device/scan,
// /sync, /telemetry) dan menjalankan skenario Soal 8 + kasus tepi/kelemahan.
// Data identitas & buku di-inject MELALUI aturan yang ada (Mode Registrasi ->
// scan UID bertipe EKTP/STICKER -> POST /api/members | /api/books), bukan SQL.
//
// Pemakaian:
//   node scripts/e2e-sim.mjs                 # jalankan semua skenario (server terisolasi)
//   node scripts/e2e-sim.mjs --slow          # + skenario menunggu 60 dtk / 16 dtk
//   node scripts/e2e-sim.mjs --keep          # jangan hapus salinan sementara
//   node scripts/e2e-sim.mjs --base http://localhost:3000 --seed-only
//                                            # hanya inject data demo ke server tertentu
//
// Default-nya skrip MENYALIN kode web ke folder sementara & menjalankan server
// sendiri di port 3100 dengan database sementara + tanpa token Telegram, jadi
// database/server dev Anda yang sedang berjalan TIDAK tersentuh.
// ============================================================================
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { spawn, spawnSync } from "node:child_process"
import { DatabaseSync } from "node:sqlite"

const args = process.argv.slice(2)
const flag = (n) => args.includes(n)
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined)

const ROOT = path.resolve(import.meta.dirname, "..")
const PORT = Number(opt("--port") ?? 3100)
const EXTERNAL_BASE = opt("--base")
const SEED_ONLY = flag("--seed-only")
const SLOW = flag("--slow")
const KEEP = flag("--keep")
const FORCE = flag("--force")
const DEFAULT_KEY = "umkt-smart-library-dev-key"
const KEY = EXTERNAL_BASE
  ? process.env.E2E_DEVICE_KEY || DEFAULT_KEY
  : process.env.E2E_DEVICE_KEY || "e2e-isolated-test-key-2026"

if (EXTERNAL_BASE && !SEED_ONLY && !FORCE) {
  console.error(
    "Menolak: --base tanpa --seed-only akan MENGUBAH threshold/mode/data server tsb.\n" +
      "Tambahkan --force bila memang yakin (jangan arahkan ke server demo asli)."
  )
  process.exit(2)
}

let BASE = EXTERNAL_BASE ?? `http://127.0.0.1:${PORT}`
let isolated = null // { tmp, child, dbPath }

// ----------------------------------------------------------------------------
// Server terisolasi
// ----------------------------------------------------------------------------
function rmJunction(p) {
  if (process.platform === "win32") spawnSync("cmd", ["/c", "rmdir", p])
  else fs.unlinkSync(p)
}

async function startIsolated() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "smartlib-e2e-"))
  for (const d of ["app", "components", "hooks", "lib", "public", "types"]) {
    if (fs.existsSync(path.join(ROOT, d)))
      fs.cpSync(path.join(ROOT, d), path.join(tmp, d), { recursive: true })
  }
  for (const f of [
    "next.config.ts",
    "tsconfig.json",
    "postcss.config.mjs",
    "package.json",
    "components.json",
    "instrumentation.ts",
  ]) {
    if (fs.existsSync(path.join(ROOT, f))) fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f))
  }
  fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(tmp, "node_modules"), "junction")

  const dbPath = path.join(tmp, "e2e.db")
  const env = {
    ...process.env,
    DATABASE_PATH: dbPath,
    DEVICE_API_KEY: KEY,
    TELEGRAM_BOT_TOKEN: "",
    TELEGRAM_CHAT_ID: "",
    NEXT_TELEMETRY_DISABLED: "1",
  }
  const nextBin = path.join(ROOT, "node_modules", "next", "dist", "bin", "next")
  const child = spawn(process.execPath, [nextBin, "dev", "-p", String(PORT), "--webpack"], {
    cwd: tmp,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  })
  let log = ""
  child.stdout.on("data", (d) => (log += d))
  child.stderr.on("data", (d) => (log += d))
  isolated = { tmp, child, dbPath, getLog: () => log }

  const t0 = Date.now()
  while (Date.now() - t0 < 150_000) {
    if (child.exitCode !== null) throw new Error("Server uji berhenti:\n" + log.slice(-1500))
    try {
      const r = await fetch(`${BASE}/api/health`)
      if (r.ok) return
    } catch {}
    await sleep(1000)
  }
  throw new Error("Server uji tidak siap dalam 150 dtk:\n" + log.slice(-1500))
}

function stopIsolated() {
  if (!isolated) return
  const { tmp, child } = isolated
  try {
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"])
    else child.kill("SIGKILL")
  } catch {}
  if (KEEP) {
    console.log(`\n[keep] salinan uji: ${tmp}`)
    return
  }
  try {
    rmJunction(path.join(tmp, "node_modules")) // hanya tautan, bukan node_modules asli
  } catch {}
  for (let i = 0; i < 5; i++) {
    try {
      fs.rmSync(tmp, { recursive: true, force: true })
      break
    } catch {
      spawnSync(process.execPath, ["-e", "setTimeout(()=>{},500)"])
    }
  }
}

// ----------------------------------------------------------------------------
// HTTP helper + perangkat virtual
// ----------------------------------------------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function call(method, url, body, headers = {}) {
  const t0 = performance.now()
  const res = await fetch(BASE + url, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  })
  const text = await res.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {}
  return { status: res.status, json, text, ms: performance.now() - t0 }
}
const dev = (m, u, b) => call(m, u, b, { "x-api-key": KEY })
const control = (b) => call("POST", "/api/device/control", b)
const snapshot = async () => (await call("GET", "/api/dashboard")).json

// Tag fisik seperti dikirim firmware (classifyTagType di sensors.cpp)
const EKTP = (uid) => ({ uid, uid_len: uid.length / 2, sak: "0x20", tag_type: "EKTP" })
const STICKER = (uid) => ({ uid, uid_len: uid.length / 2, sak: "0x00", tag_type: "STICKER" })
const UNKNOWN4 = (uid = "08A1B2C3") => ({ uid, uid_len: 4, sak: "0x08", tag_type: "UNKNOWN" })

// Meniru logika sesi di smart_library_esp32.ino: sesi hanya hidup bila server
// membalas WAIT_BOOK; semua aksi lain menghapus sesi.
class VirtualEsp32 {
  session = null
  async tap(tag) {
    const r = await dev("POST", "/api/device/scan", {
      ...tag,
      active_member_uid: this.session,
    })
    this.session = r.json?.action === "WAIT_BOOK" ? r.json.active_member_uid : null
    return r
  }
  timeoutSession() {
    this.session = null // BORROW_SESSION_MS (15 dtk) habis di sisi firmware
  }
}

// ----------------------------------------------------------------------------
// Data demo (di-inject lewat aturan registrasi yang ada)
// ----------------------------------------------------------------------------
function uid7(seed, salt) {
  let x = (seed * 2654435761 + salt) >>> 0
  const b = [0x04]
  for (let i = 0; i < 6; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0
    b.push(x >>> 24)
  }
  return b.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase()
}

const CAST = {
  members: [
    ["Rina Maharani", "2411102441101"],
    ["Dimas Prasetyo", "2411102441102"],
    ["Salsabila Putri", "2411102441103"],
    ["Fajar Nugroho", "2411102441104"],
    ["Laila Kurniawati", "2411102441105"],
    ["Yoga Pratama", "2411102441106"],
  ].map(([nama, nim], i) => ({ nama, nim, uid: uid7(i + 1, 0xa11ce) })),
  books: [
    ["Algoritma dan Struktur Data", "RAK-TI-01"],
    ["Internet of Things: Konsep dan Implementasi", "RAK-TI-02"],
    ["Basis Data Lanjut", "RAK-TI-03"],
    ["Pemrograman Web Modern", "RAK-TI-04"],
    ["Jaringan Komputer", "RAK-TI-02"],
    ["Sistem Tertanam ESP32", "RAK-TI-01"],
    ["Rekayasa Perangkat Lunak", "RAK-TI-05"],
    ["Kecerdasan Buatan", "RAK-TI-06"],
  ].map(([judul, rak], i) => ({ judul, rak, uid: uid7(i + 1, 0xb00c) })),
}

async function registerMember(esp, m) {
  await control({ mode: "REGISTRASI", registration_target: "MEMBER" })
  const scan = await esp.tap(EKTP(m.uid))
  if (scan.json?.action !== "REGISTERED_UID") return { scan }
  const res = await call("POST", "/api/members", { uid_ktp: m.uid, nama: m.nama, nim: m.nim })
  return { scan, res }
}
async function registerBook(esp, b) {
  await control({ mode: "REGISTRASI", registration_target: "BOOK" })
  const scan = await esp.tap(STICKER(b.uid))
  if (scan.json?.action !== "REGISTERED_UID") return { scan }
  const res = await call("POST", "/api/books", { uid_buku: b.uid, judul: b.judul, kode_rak: b.rak })
  return { scan, res }
}

async function seedAll(esp) {
  let ok = 0
  for (const m of CAST.members) {
    const r = await registerMember(esp, m)
    if (r.res?.status === 201) ok++
    else console.log(`  ! anggota ${m.nama}: ${r.scan?.json?.message ?? r.res?.text}`)
  }
  for (const b of CAST.books) {
    const r = await registerBook(esp, b)
    if (r.res?.status === 201) ok++
    else console.log(`  ! buku ${b.judul}: ${r.scan?.json?.message ?? r.res?.text}`)
  }
  await control({ mode: "TRANSAKSI" })
  return ok
}

// ----------------------------------------------------------------------------
// Kerangka tes minimal
// ----------------------------------------------------------------------------
// sev: BUG = melanggar spesifikasi/ekspektasi jelas; WEAK = kelemahan desain;
//      INFO = pengamatan (sesuai scope tapi perlu diketahui penguji)
const results = []
function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}
const eq = (actual, expected, what) =>
  assert(actual === expected, `${what}: diharapkan ${JSON.stringify(expected)}, didapat ${JSON.stringify(actual)}`)

async function t(id, title, sev, fn) {
  try {
    await fn()
    results.push({ id, title, sev, pass: true })
    console.log(`  PASS  ${id}  ${title}`)
  } catch (e) {
    results.push({ id, title, sev, pass: false, why: e.message })
    console.log(`  FAIL  ${id}  [${sev}] ${title}\n          -> ${e.message}`)
  }
}
const section = (name) => console.log(`\n== ${name}`)

const bookByUid = (snap, uid) => snap.books.find((b) => b.uid_buku === uid)
const memberByUid = (snap, uid) => snap.members.find((m) => m.uid_ktp === uid)
const loansOf = (snap, bookUid) => snap.loans.filter((l) => l.uid_buku === bookUid)

// ----------------------------------------------------------------------------
// Skenario
// ----------------------------------------------------------------------------
async function runSuite() {
  const esp = new VirtualEsp32()
  const [M1, M2, M3, M4, M5, M6] = CAST.members
  const [B1, B2, B3, B4, B5, B6, B7, B8] = CAST.books

  section("A. Keamanan & kontrak API perangkat")
  for (const [name, method, url, body] of [
    ["scan", "POST", "/api/device/scan", { uid: "04AABBCCDDEEFF" }],
    ["sync", "GET", "/api/device/sync"],
    ["telemetry", "POST", "/api/device/telemetry", { temperature: 25, humidity: 50 }],
  ]) {
    await t("A1", `/${name} tanpa X-API-Key ditolak 401`, "BUG", async () => {
      eq((await call(method, url, body)).status, 401, "status")
    })
    await t("A2", `/${name} dengan kunci salah ditolak 401`, "BUG", async () => {
      eq((await call(method, url, body, { "x-api-key": "salah" })).status, 401, "status")
    })
  }
  if (isolated) {
    await t("A3", "server menolak kunci default publik dari repo", "WEAK", async () => {
      const r = await call("GET", "/api/device/sync", undefined, { "x-api-key": DEFAULT_KEY })
      eq(r.status, 401, "status (kunci default ada di repo publik & secrets.example.h)")
    })
  }
  await t("A4", "endpoint kontrol/hapus tanpa kredensial apa pun", "INFO", async () => {
    // Sesuai scope "tanpa login", tapi siapa pun di Wi-Fi yang sama bisa memanggilnya.
    const r = await control({ mute_alarm: false })
    assert(r.status !== 200, "POST /api/device/control sukses tanpa autentikasi")
  })
  await t("A5", "JSON rusak -> 400, bukan 500", "BUG", async () => {
    const r = await dev("POST", "/api/device/scan", "{bukan json")
    eq(r.status, 400, "status")
  })

  section("B. Inject identitas & buku lewat aturan registrasi (Soal 8 #2, #3)")
  await t("B0", "POST /api/members tanpa scan fisik ditolak (SCAN_REQUIRED)", "BUG", async () => {
    await control({ mode: "TRANSAKSI" })
    const r = await call("POST", "/api/members", { uid_ktp: "04DEADBEEF0001", nama: "Hantu", nim: "9999999" })
    eq(r.status, 422, "status")
  })
  await t("B1", `inject ${CAST.members.length} anggota (scan EKTP -> form -> simpan)`, "BUG", async () => {
    for (const m of CAST.members) {
      const r = await registerMember(esp, m)
      eq(r.scan.json?.action, "REGISTERED_UID", `scan ${m.nama}`)
      eq(r.res.status, 201, `simpan ${m.nama}`)
    }
  })
  await t("B2", `inject ${CAST.books.length} buku (scan STICKER -> form -> simpan)`, "BUG", async () => {
    for (const b of CAST.books) {
      const r = await registerBook(esp, b)
      eq(r.scan.json?.action, "REGISTERED_UID", `scan ${b.judul}`)
      eq(r.res.status, 201, `simpan ${b.judul}`)
    }
    const s = await snapshot()
    eq(s.device.mode, "TRANSAKSI", "mode kembali otomatis")
    eq(s.kpi.total_books, CAST.books.length, "jumlah buku")
  })
  await t("B3", "mode registrasi anggota menolak stiker buku", "BUG", async () => {
    await control({ mode: "REGISTRASI", registration_target: "MEMBER" })
    const r = await esp.tap(STICKER("04112233445566"))
    eq(r.json.action, "DENIED", "action")
  })
  await t("B4", "mode registrasi buku menolak e-KTP", "BUG", async () => {
    await control({ mode: "REGISTRASI", registration_target: "BOOK" })
    const r = await esp.tap(EKTP("04112233445577"))
    eq(r.json.action, "DENIED", "action")
  })
  await t("B5", "tag non-standar 4-byte (SAK 0x08) ditolak saat registrasi", "BUG", async () => {
    await control({ mode: "REGISTRASI", registration_target: "MEMBER" })
    eq((await esp.tap(UNKNOWN4())).json.action, "DENIED", "action")
  })
  await t("B6", "UID anggota duplikat ditolak saat scan registrasi", "BUG", async () => {
    await control({ mode: "REGISTRASI", registration_target: "MEMBER" })
    eq((await esp.tap(EKTP(M1.uid))).json.action, "DENIED", "action")
  })
  await t("B7", "NIM duplikat ditolak (409)", "BUG", async () => {
    const dupe = { uid: uid7(99, 1), nama: "Kembar NIM", nim: M1.nim }
    const r = await registerMember(esp, dupe)
    eq(r.res.status, 409, "status")
  })
  await t("B8", "UID e-KTP yang sudah terdaftar ditolak saat scan registrasi buku & gagal simpan", "BUG", async () => {
    await control({ mode: "REGISTRASI", registration_target: "BOOK" })
    const scan = await esp.tap(STICKER(M2.uid))
    eq(scan.json.action, "DENIED", "ditolak saat scan")
    const r = await call("POST", "/api/books", { uid_buku: M2.uid, judul: "Tabrakan UID", kode_rak: "RAK-X" })
    assert(r.status === 409 || r.status === 422, `status simpan: diharapkan 409/422, didapat ${r.status}`)
  })
  await t("B8b", "scan registrasi buku langsung memberi tahu UID sudah milik anggota", "WEAK", async () => {
    // Pengecekan silang tabel hanya terjadi saat simpan; OLED alat sudah bilang 'UID Stiker Siap'.
    await control({ mode: "REGISTRASI", registration_target: "BOOK" })
    const r = await esp.tap(STICKER(M2.uid))
    eq(r.json.action, "DENIED", "action di alat")
  })
  await t("B9", "server memvalidasi tag_type EKTP harus UID 7-byte", "WEAK", async () => {
    // Klasifikasi tag hanya dilakukan firmware; server percaya penuh pada field klien.
    await control({ mode: "REGISTRASI", registration_target: "MEMBER" })
    const r = await esp.tap({ uid: "ABCDE", uid_len: 2, sak: "0x99", tag_type: "EKTP" })
    assert(r.json.action === "DENIED" || r.status === 400, `UID 'ABCDE' (5 hex, uid_len 2) diterima: ${r.json?.action}`)
  })
  await t("B10", "pesan OLED tidak membocorkan raw UID/SAK ke user", "BUG", async () => {
    const assertNoRawUid = (res, uid, label) => {
      const title = String(res.json?.oled_title ?? "")
      const detail = String(res.json?.oled_detail ?? "")
      const combined = `${title} ${detail}`.toUpperCase()
      assert(!combined.includes(uid.toUpperCase()), `${label}: UID bocor ke OLED (${combined})`)
      assert(!combined.includes("SAK"), `${label}: SAK bocor ke OLED (${combined})`)
    }

    await control({ mode: "REGISTRASI", registration_target: "MEMBER" })
    const regUid = uid7(88, 1)
    const rReg = await esp.tap(EKTP(regUid))
    eq(rReg.json.action, "REGISTERED_UID", "action registrasi")
    assertNoRawUid(rReg, regUid, "REGISTERED_UID")

    const badUid = "08A1B2C3"
    const rUnknown4 = await esp.tap(UNKNOWN4(badUid))
    eq(rUnknown4.json.action, "DENIED", "action tag non-standar")
    assertNoRawUid(rUnknown4, badUid, "Tag Non-Standar")

    await control({ mode: "TRANSAKSI" })
    const unregUid = "04DDDDDDDDDDDD"
    const rUnreg = await esp.tap(EKTP(unregUid))
    eq(rUnreg.json.action, "DENIED", "action tak terdaftar")
    assertNoRawUid(rUnreg, unregUid, "Tidak Terdaftar")
  })
  await control({ mode: "TRANSAKSI" })

  section("C. Sirkulasi (Soal 8 #4 - #11)")
  await t("C1", "pinjam valid: e-KTP -> buku, jatuh tempo +7 hari", "BUG", async () => {
    eq((await esp.tap(EKTP(M1.uid))).json.action, "WAIT_BOOK", "tap e-KTP")
    const r = await esp.tap(STICKER(B1.uid))
    eq(r.json.action, "SUCCESS", "tap buku")
    eq(r.json.buzzer, "SHORT_2", "buzzer")
    const s = await snapshot()
    eq(bookByUid(s, B1.uid).status, "DIPINJAM", "status buku")
    const loan = loansOf(s, B1.uid).find((l) => l.status === "DIPINJAM")
    const days = (Date.parse(loan.due_at) - Date.parse(loan.borrowed_at)) / 86_400_000
    eq(days, 7, "durasi pinjam (hari)")
  })
  await t("C2", "kuota: pinjaman ke-3 ditolak sejak tap e-KTP", "BUG", async () => {
    await esp.tap(EKTP(M1.uid))
    eq((await esp.tap(STICKER(B2.uid))).json.action, "SUCCESS", "pinjam ke-2")
    const r = await esp.tap(EKTP(M1.uid))
    eq(r.json.action, "DENIED", "tap e-KTP saat kuota penuh")
    eq(r.json.buzzer, "FAST_3", "buzzer")
    eq(memberByUid(await snapshot(), M1.uid).active_loan_count, 2, "pinjaman aktif")
  })
  await t("C3", "buku yang sedang dipinjam ditolak untuk anggota lain", "BUG", async () => {
    await esp.tap(EKTP(M2.uid))
    eq((await esp.tap(STICKER(B1.uid))).json.action, "DENIED", "action")
    const l = loansOf(await snapshot(), B1.uid).find((x) => x.status === "DIPINJAM")
    eq(l.member_nim, M1.nim, "peminjam asli tetap M1")
    esp.timeoutSession()
  })
  await t("C4", "tap buku tersedia tanpa e-KTP ditolak & status tak berubah", "BUG", async () => {
    esp.timeoutSession()
    eq((await esp.tap(STICKER(B3.uid))).json.action, "DENIED", "action")
    eq(bookByUid(await snapshot(), B3.uid).status, "TERSEDIA", "status")
  })
  await t("C5", "kartu tak terdaftar ditolak", "BUG", async () => {
    esp.timeoutSession()
    eq((await esp.tap(EKTP("04AAAAAAAAAAAA"))).json.action, "DENIED", "action")
  })
  await t("C6", "kembali tepat waktu (tap buku tanpa sesi) membebaskan kuota", "BUG", async () => {
    esp.timeoutSession()
    const r = await esp.tap(STICKER(B2.uid))
    eq(r.json.action, "SUCCESS", "action")
    const l = loansOf(await snapshot(), B2.uid)[0]
    eq(l.status, "DIKEMBALIKAN", "status loan")
    eq((await esp.tap(EKTP(M1.uid))).json.action, "WAIT_BOOK", "kuota bebas lagi")
    esp.timeoutSession()
  })
  await t("C7", "simulasi telat 3 hari -> pengembalian melaporkan 'Terlambat 3 Hr'", "BUG", async () => {
    const s = await snapshot()
    const loan = loansOf(s, B1.uid).find((l) => l.status === "DIPINJAM")
    eq((await call("POST", `/api/loans/${loan.id}/simulate-overdue`, { days: 3 })).status, 200, "simulate-overdue")
    esp.timeoutSession()
    const r = await esp.tap(STICKER(B1.uid))
    eq(r.json.action, "RETURN_LATE", "action")
    eq(r.json.oled_title, "Terlambat 3 Hr", "judul OLED")
  })
  await t("C8", "tap e-KTP yang sama saat sesi aktif = batal sesi", "BUG", async () => {
    esp.timeoutSession()
    await esp.tap(EKTP(M3.uid))
    eq((await esp.tap(EKTP(M3.uid))).json.action, "SESSION_CANCELLED", "action")
  })
  await t("C9", "e-KTP lain saat sesi aktif = ganti sesi", "BUG", async () => {
    esp.timeoutSession()
    await esp.tap(EKTP(M2.uid))
    const r = await esp.tap(EKTP(M3.uid))
    eq(r.json.action, "WAIT_BOOK", "action")
    eq(r.json.active_member_name, M3.nama, "nama sesi")
    esp.timeoutSession()
  })
  await t("C10", "anggota dengan buku TERLAMBAT (belum kembali) tidak boleh pinjam lagi", "WEAK", async () => {
    esp.timeoutSession()
    await esp.tap(EKTP(M4.uid))
    await esp.tap(STICKER(B4.uid))
    esp.timeoutSession()
    const loan = loansOf(await snapshot(), B4.uid).find((l) => l.status === "DIPINJAM")
    await call("POST", `/api/loans/${loan.id}/simulate-overdue`, { days: 5 })
    const r = await esp.tap(EKTP(M4.uid))
    esp.timeoutSession()
    assert(r.json.action === "DENIED", `M4 punya buku telat 5 hari tetapi tap e-KTP -> ${r.json.action}`)
  })
  await t("C11", "balapan: 2 anggota rebutan 1 buku -> tepat 1 sukses", "BUG", async () => {
    const a = new VirtualEsp32()
    const b = new VirtualEsp32()
    await a.tap(EKTP(M5.uid))
    await b.tap(EKTP(M6.uid))
    const [ra, rb] = await Promise.all([a.tap(STICKER(B5.uid)), b.tap(STICKER(B5.uid))])
    const wins = [ra, rb].filter((r) => r.json.action === "SUCCESS").length
    eq(wins, 1, "jumlah sukses")
    eq(loansOf(await snapshot(), B5.uid).filter((l) => l.status === "DIPINJAM").length, 1, "loan aktif B5")
  })
  await t("C12", "balapan: 1 sesi, 3 buku bersamaan -> maksimal kuota (2)", "BUG", async () => {
    const x = new VirtualEsp32()
    await x.tap(EKTP(M6.uid)) // M6 belum punya pinjaman
    const rs = await Promise.all(
      [B6, B7, B8].map((b) => dev("POST", "/api/device/scan", { ...STICKER(b.uid), active_member_uid: x.session }))
    )
    const wins = rs.filter((r) => r.json.action === "SUCCESS").length
    assert(wins <= 2, `${wins} pinjaman sukses dalam 1 sesi, melebihi kuota 2`)
  })
  await t("C13", "pengembalian manual via panel: ganda -> 409", "BUG", async () => {
    const s = await snapshot()
    const active = s.loans.find((l) => l.status === "DIPINJAM")
    eq((await call("POST", `/api/loans/${active.id}/return`)).status, 200, "return pertama")
    eq((await call("POST", `/api/loans/${active.id}/return`)).status, 409, "return kedua")
  })

  section("D. Validasi input UID")
  for (const [label, uid, want400] of [
    ["kosong", "", true],
    ["non-heks", "ZZZZZZZZ", true],
    ["terlalu pendek (3 hex)", "ABC", true],
    ["terlalu panjang (21 hex)", "A".repeat(21), true],
    ["injeksi SQL", "04'; DROP TABLE members;--", true],
  ]) {
    await t("D1", `UID ${label} -> 400`, "BUG", async () => {
      const r = await dev("POST", "/api/device/scan", { uid })
      eq(r.status, want400 ? 400 : 200, "status")
    })
  }
  await t("D2", "UID dinormalisasi (huruf kecil, ':' dan spasi) dikenali sebagai UID sama", "BUG", async () => {
    esp.timeoutSession()
    const spaced = M3.uid.toLowerCase().match(/../g).join(":")
    eq((await dev("POST", "/api/device/scan", { uid: spaced })).json.action, "WAIT_BOOK", "action")
  })
  await t("D3", "UID heks panjang ganjil (5 digit) ditolak", "WEAK", async () => {
    eq((await dev("POST", "/api/device/scan", { uid: "ABCDE" })).status, 400, "status")
  })
  await t("D4", "nama berisi HTML/SQL tersimpan apa adanya & daftar tetap sehat", "INFO", async () => {
    const evil = { uid: uid7(77, 7), nama: `<img src=x onerror=alert(1)>'; DROP TABLE members;--`, nim: "EVIL-0001" }
    const r = await registerMember(esp, evil)
    eq(r.res.status, 201, "simpan")
    const s = await snapshot()
    eq(memberByUid(s, evil.uid).nama, evil.nama, "round-trip nama")
    assert(s.members.length >= CAST.members.length, "tabel members masih utuh")
  })

  section("E. Lingkungan DHT11, alarm, histeresis (Soal 8 #12)")
  const tele = (temperature, humidity) => dev("POST", "/api/device/telemetry", { temperature, humidity })
  await control({ humidity_threshold: 70, temp_threshold: 35, mute_alarm: false })
  await tele(25, 50)
  await t("E1", "kondisi normal -> tidak ada alarm", "BUG", async () => {
    eq((await tele(25, 50)).json.env_alert_active, false, "env_alert_active")
  })
  await t("E2", "RH tepat = ambang (70.0) memicu alarm", "BUG", async () => {
    eq((await tele(25, 70)).json.env_alert_active, true, "env_alert_active")
  })
  await t("E3", "histeresis RH: 69% tetap alarm, 67.9% pulih", "BUG", async () => {
    eq((await tele(25, 69)).json.env_alert_active, true, "69%")
    eq((await tele(25, 67.9)).json.env_alert_active, false, "67.9%")
  })
  await t("E4", "pulih hanya bila suhu DAN RH turun di bawah histeresis", "BUG", async () => {
    eq((await tele(35, 50)).json.env_alert_active, true, "suhu = 35")
    eq((await tele(34.5, 50)).json.env_alert_active, true, "34.5 (belum < 34)")
    eq((await tele(33.9, 50)).json.env_alert_active, false, "33.9")
  })
  for (const [label, body] of [
    ["suhu 81", { temperature: 81, humidity: 50 }],
    ["RH 101", { temperature: 25, humidity: 101 }],
    ["teks", { temperature: "abc", humidity: 50 }],
    ["nilai null", { temperature: null, humidity: null }],
    ["string kosong", { temperature: "", humidity: "" }],
    ["body kosong", {}],
  ]) {
    await t("E5", `telemetri tidak valid (${label}) ditolak 400`, "BUG", async () => {
      eq((await dev("POST", "/api/device/telemetry", body)).status, 400, "status")
    })
  }
  await t("E6", "mute saat kondisi normal tidak membisukan alarm BERIKUTNYA", "WEAK", async () => {
    await tele(25, 50)
    await control({ mute_alarm: true })
    const r = await tele(25, 75)
    await control({ mute_alarm: false })
    await tele(25, 50)
    eq(r.json.mute_alarm, false, "alarm baru langsung dalam keadaan muted")
  })
  await t("E7", "recovery otomatis mereset mute", "BUG", async () => {
    await tele(25, 80)
    await control({ mute_alarm: true })
    await tele(25, 50)
    eq((await snapshot()).device.mute_alarm, false, "mute_alarm setelah pulih")
  })
  await t("E8", "ambang RH tidak boleh di atas jangkauan DHT11 (80% RH)", "WEAK", async () => {
    // DHT11: 20-80% RH. Threshold 90% tidak akan pernah tercapai -> alarm mati diam-diam.
    const r = await control({ humidity_threshold: 90 })
    await control({ humidity_threshold: 70 })
    eq(r.status, 400, "status untuk threshold 90%")
  })

  section("F. Kendali jarak jauh & validasi")
  for (const [label, body] of [
    ["mode salah", { mode: "TIDUR" }],
    ["RH 29", { humidity_threshold: 29 }],
    ["RH 96", { humidity_threshold: 96 }],
    ["suhu 14", { temp_threshold: 14 }],
    ["durasi 0", { loan_duration_days: 0 }],
    ["durasi 1.5", { loan_duration_days: 1.5 }],
    ["kuota 11", { max_active_loans: 11 }],
    ["mute bukan boolean", { mute_alarm: "ya" }],
    ["kosong", {}],
  ]) {
    await t("F1", `kontrol ${label} -> 400`, "BUG", async () => {
      eq((await control(body)).status, 400, "status")
    })
  }
  await t("F2", "test_buzzer hanya terkirim sekali lewat /sync", "BUG", async () => {
    await control({ test_buzzer: true })
    eq((await dev("GET", "/api/device/sync")).json.test_buzzer, true, "sync #1")
    eq((await dev("GET", "/api/device/sync")).json.test_buzzer, false, "sync #2")
  })
  await t("F3", "clear_last_scan:\"false\" ditolak 400 dan tidak menghapus scan terakhir", "WEAK", async () => {
    await esp.tap(EKTP("04BBBBBBBBBBBB"))
    const r = await control({ clear_last_scan: "false" })
    eq(r.status, 400, "status")
    assert((await snapshot()).device.last_scanned_uid !== null, "scan terakhir terhapus")
  })
  await t("F4", "kuota dari dashboard berlaku seketika (max_active_loans=1)", "BUG", async () => {
    esp.timeoutSession()
    await control({ max_active_loans: 1 })
    // M5 memegang B5 dari C11 (atau M6) -> salah satunya sudah punya >=1 pinjaman aktif
    const holder = loansOf(await snapshot(), B5.uid).find((l) => l.status === "DIPINJAM")
    const uid = holder.uid_ktp
    const r = await esp.tap(EKTP(uid))
    await control({ max_active_loans: 2 })
    esp.timeoutSession()
    eq(r.json.action, "DENIED", "action")
  })

  section("G. Integritas data")
  await t("G1", "hapus anggota dengan riwayat pinjam ditolak (409) & riwayat tetap utuh", "BUG", async () => {
    const s = await snapshot()
    const m = s.members.find((x) => x.uid_ktp === M1.uid)
    const before = s.loans.filter((l) => l.member_id === m.id && l.status !== "DIPINJAM").length
    assert(before > 0, "prasyarat: M1 punya riwayat selesai")
    // bebaskan pinjaman aktif M1 dulu (aturan app: tidak boleh hapus bila masih ada)
    for (const l of s.loans.filter((x) => x.member_id === m.id && x.status === "DIPINJAM"))
      await call("POST", `/api/loans/${l.id}/return`)
    const s2 = await snapshot()
    const hist = s2.loans.filter((l) => l.member_id === m.id).length
    eq((await call("DELETE", `/api/members?id=${m.id}`)).status, 409, "tolak hapus anggota berriwayat")
    const after = (await snapshot()).loans.filter((l) => l.member_id === m.id).length
    eq(after, hist, `riwayat loan anggota (ada ${hist} sebelum hapus)`)
  })
  await t("G2", "hapus buku dengan riwayat pinjam ditolak (409) & riwayat tetap utuh", "BUG", async () => {
    const s = await snapshot()
    const book = bookByUid(s, B3.uid)
    // buat riwayat B3: pinjam lalu kembalikan
    await esp.tap(EKTP(M3.uid))
    await esp.tap(STICKER(B3.uid))
    esp.timeoutSession()
    await esp.tap(STICKER(B3.uid))
    const hist = (await snapshot()).loans.filter((l) => l.book_id === book.id).length
    assert(hist > 0, "prasyarat: B3 punya riwayat")
    eq((await call("DELETE", `/api/books/${book.id}`)).status, 409, "tolak hapus buku berriwayat")
    const after = (await snapshot()).loans.filter((l) => l.book_id === book.id).length
    eq(after, hist, "riwayat loan buku")
  })
  await t("G3", "hapus anggota dengan pinjaman aktif ditolak (409)", "BUG", async () => {
    const s = await snapshot()
    const holder = s.members.find((m) => m.active_loan_count > 0)
    assert(holder, "prasyarat: ada anggota dengan pinjaman aktif")
    eq((await call("DELETE", `/api/members?id=${holder.id}`)).status, 409, "status")
  })
  await t("G5", "perpanjangan loan yang sudah telat ditolak (409) & status telat tetap utuh", "WEAK", async () => {
    const loan = loansOf(await snapshot(), B4.uid).find((l) => l.status === "DIPINJAM")
    assert(loan?.is_overdue, "prasyarat: loan B4 sedang telat (dari C10)")
    const r = await call("POST", `/api/loans/${loan.id}/extend`, { days: 7 })
    eq(r.status, 409, "tolak extend loan telat")
    const after = loansOf(await snapshot(), B4.uid).find((l) => l.id === loan.id)
    assert(after.is_overdue, "status telat terhapus")
  })
  await t("G6", "perpanjangan loan aktif belum telat berhasil (200) & due_at bertambah", "BUG", async () => {
    esp.timeoutSession()
    eq((await esp.tap(EKTP(M2.uid))).json.action, "WAIT_BOOK", "tap e-KTP M2")
    eq((await esp.tap(STICKER(B3.uid))).json.action, "SUCCESS", "pinjam B3")
    esp.timeoutSession()

    const loan = loansOf(await snapshot(), B3.uid).find((l) => l.status === "DIPINJAM")
    assert(loan && !loan.is_overdue, "prasyarat: loan aktif B3 belum telat")
    const oldDueMs = Date.parse(loan.due_at)

    const r = await call("POST", `/api/loans/${loan.id}/extend`, { days: 5 })
    eq(r.status, 200, "status extend")
    eq(r.json?.ok, true, "ok extend")
    const newDueMs = Date.parse(r.json?.loan?.due_at)
    const addedDays = Math.round((newDueMs - oldDueMs) / 86_400_000)
    eq(addedDays, 5, "tambahan hari jatuh tempo")

    eq((await esp.tap(STICKER(B3.uid))).json.action, "SUCCESS", "kembalikan B3")
  })
  if (isolated) {
    await t("G4", "DB menjamin maksimal 1 pinjaman aktif per buku (constraint, bukan hanya kode app)", "WEAK", async () => {
      const db = new DatabaseSync(isolated.dbPath)
      db.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;")
      const row = db.prepare("SELECT member_id, book_id FROM loans WHERE status = 'DIPINJAM' LIMIT 1").get()
      assert(row, "prasyarat: ada loan aktif")
      let inserted = false
      let newId = null
      try {
        const res = db
          .prepare(
            "INSERT INTO loans (member_id, book_id, borrowed_at, due_at, returned_at, status) VALUES (?, ?, ?, ?, NULL, 'DIPINJAM')"
          )
          .run(row.member_id, row.book_id, new Date().toISOString(), new Date().toISOString())
        inserted = true
        newId = Number(res.lastInsertRowid)
      } catch {}
      if (inserted) db.prepare("DELETE FROM loans WHERE id = ?").run(newId)
      db.close()
      assert(!inserted, "INSERT loan aktif ganda untuk buku yang sama berhasil (tidak ada partial UNIQUE index)")
    })
  }

  section("H. Performa (target Soal 1: respons transaksi <= 3 dtk)")
  await t("H1", "50 scan beruntun: p95 < 500 ms, maks < 3000 ms", "BUG", async () => {
    const ms = []
    for (let i = 0; i < 50; i++) ms.push((await dev("POST", "/api/device/scan", EKTP("04CCCCCCCCCCCC"))).ms)
    ms.sort((a, b) => a - b)
    const p95 = ms[Math.floor(ms.length * 0.95)]
    assert(p95 < 500 && ms.at(-1) < 3000, `p95=${p95.toFixed(0)} ms, max=${ms.at(-1).toFixed(0)} ms`)
  })
  await t("H2", "ukuran /api/dashboard setelah data uji < 100 KB (dipolling tiap 2 dtk)", "INFO", async () => {
    const r = await call("GET", "/api/dashboard")
    assert(r.text.length < 100_000, `${(r.text.length / 1024).toFixed(1)} KB`)
  })

  section("I. Rute dashboard & redirect")
  for (const route of ["/", "/anggota", "/buku", "/peminjaman", "/pengaturan", "/teknis"]) {
    await t("I1", `halaman ${route} merespons 200`, "BUG", async () => {
      const res = await fetch(BASE + route, { redirect: "manual" })
      eq(res.status, 200, `status ${route}`)
    })
  }
  for (const [from, to] of [
    ["/sirkulasi", "/peminjaman"],
    ["/perangkat", "/pengaturan"],
  ]) {
    await t("I2", `rute lama ${from} redirect ke ${to}`, "BUG", async () => {
      const res = await fetch(BASE + from, { redirect: "manual" })
      assert(
        res.status === 307 || res.status === 308,
        `status redirect ${from} diharapkan 307/308, didapat ${res.status}`
      )
      const loc = res.headers.get("location") ?? ""
      assert(loc.endsWith(to), `Location diharapkan mengarah ke ${to}, didapat ${JSON.stringify(loc)}`)
      const target = await fetch(BASE + from)
      eq(target.status, 200, "status akhir setelah redirect")
    })
  }

  if (SLOW) {
    section("S. Skenario lambat")
    await t("S1", "Mode Registrasi kedaluwarsa otomatis setelah 60 dtk", "BUG", async () => {
      await control({ mode: "REGISTRASI", registration_target: "MEMBER" })
      await sleep(61_000)
      eq((await dev("GET", "/api/device/sync")).json.mode, "TRANSAKSI", "mode")
    })
    await t("S2", "alat dianggap offline setelah 15 dtk tanpa kontak", "BUG", async () => {
      await dev("GET", "/api/device/sync")
      eq((await snapshot()).device.online, true, "online segera")
      await sleep(16_000)
      eq((await snapshot()).device.online, false, "online setelah 16 dtk")
    })
    await t("S3", "alarm lingkungan yang aktif dilepas/ditandai basi saat alat mati", "WEAK", async () => {
      await tele(25, 80)
      await sleep(16_000)
      const s = await snapshot()
      assert(!(s.device.online === false && s.device.env_alert_active === true),
        "alat offline tetapi status BAHAYA & suhu terakhir tetap tampil seolah live (tidak ada penanda basi / notifikasi Telegram 'alat mati')")
      await tele(25, 50)
    })
  }
}

// ----------------------------------------------------------------------------
// Main
// ----------------------------------------------------------------------------
async function main() {
  if (!EXTERNAL_BASE) {
    console.log(`Menyiapkan server uji terisolasi di ${BASE} (pertama kali ± 30-90 dtk)...`)
    await startIsolated()
  } else {
    console.log(`Memakai server eksternal: ${BASE}`)
  }

  // Pemanasan rute (dev server mengompilasi saat pertama kali diakses)
  for (const u of ["/api/dashboard", "/api/members", "/api/books"]) await call("GET", u)
  await dev("GET", "/api/device/sync")
  await dev("POST", "/api/device/telemetry", { temperature: 25, humidity: 50 })
  await dev("POST", "/api/device/scan", EKTP("04CCCCCCCCCCCC"))

  if (SEED_ONLY) {
    const n = await seedAll(new VirtualEsp32())
    console.log(`Inject selesai: ${n}/${CAST.members.length + CAST.books.length} entri berhasil.`)
    return
  }

  await runSuite()

  const fails = results.filter((r) => !r.pass)
  console.log("\n==================== RINGKASAN ====================")
  console.log(`Total ${results.length} | PASS ${results.length - fails.length} | FAIL ${fails.length}`)
  for (const sev of ["BUG", "WEAK", "INFO"]) {
    const list = fails.filter((f) => f.sev === sev)
    if (!list.length) continue
    console.log(`\n[${sev}] ${list.length} temuan`)
    for (const f of list) console.log(`  - ${f.id} ${f.title}\n      ${f.why}`)
  }
  const out = opt("--json")
  if (out) fs.writeFileSync(out, JSON.stringify(results, null, 2))
  process.exitCode = fails.some((f) => f.sev === "BUG") ? 1 : 0
}

try {
  await main()
} catch (e) {
  console.error("\nSimulator gagal:", e.message)
  process.exitCode = 2
} finally {
  stopIsolated()
}
