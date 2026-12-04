import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

const PORT = 3005
const BASE_URL = process.env.VERIFY_BASE_URL || `http://127.0.0.1:${PORT}`
const API_KEY = process.env.DEVICE_API_KEY || "umkt-smart-library-dev-key"
const TEST_DB_PATH = path.join(process.cwd(), "data", "verify-test.db")

function cleanupDbFiles() {
  for (const suffix of ["", "-wal", "-shm"]) {
    const file = `${TEST_DB_PATH}${suffix}`
    if (fs.existsSync(file)) {
      fs.rmSync(file, { force: true })
    }
  }
}

async function waitForHealth(timeoutMs = 20000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`)
      if (res.ok) {
        return
      }
    } catch {
      // Waiting for Next.js startup
    }
    await new Promise((r) => setTimeout(r, 400))
  }
  throw new Error(`Server tidak siap dalam ${timeoutMs}ms di ${BASE_URL}`)
}

async function api(pathname, options = {}) {
  const res = await fetch(`${BASE_URL}${pathname}`, options)
  const text = await res.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {
    json = { raw: text }
  }
  return { status: res.status, json }
}

async function runSuite() {
  // 1. Health check & API key enforcement
  const health = await api("/api/health")
  assert.equal(health.status, 200)
  assert.equal(health.json.ok, true)
  assert.equal(health.json.database, "sqlite-wal")

  const unauthSync = await api("/api/device/sync")
  assert.equal(unauthSync.status, 401)
  const unauthScan = await api("/api/device/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ uid: "04AABBCCDD" }),
  })
  assert.equal(unauthScan.status, 401)
  const unauthTel = await api("/api/device/telemetry", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ temperature: 27, humidity: 60 }),
  })
  assert.equal(unauthTel.status, 401)

  // 2. Sync defaults
  const sync1 = await api("/api/device/sync", {
    headers: { "X-API-Key": API_KEY },
  })
  assert.equal(sync1.status, 200)
  assert.equal(sync1.json.mode, "TRANSAKSI")
  assert.equal(sync1.json.humidity_threshold, 70)
  assert.equal(sync1.json.temp_threshold, 35)

  // 3. Registration mode & Auto-UID
  const ctrlReg = await api("/api/device/control", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode: "REGISTRASI" }),
  })
  assert.equal(ctrlReg.status, 200)
  assert.equal(ctrlReg.json.device.mode, "REGISTRASI")

  const regScan = await api("/api/device/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify({ uid: "04 11 22 33 44 55 66" }),
  })
  assert.equal(regScan.status, 200)
  assert.equal(regScan.json.action, "REGISTERED_UID")
  assert.equal(regScan.json.buzzer, "SHORT_1")
  assert.equal(regScan.json.led, "GREEN_BLINK")

  const dashAfterRegScan = await api("/api/dashboard")
  assert.equal(
    dashAfterRegScan.json.device.last_scanned_uid,
    "04112233445566"
  )

  // Create Members & Books + check duplicate/cross-table conflicts
  const mA = await api("/api/members", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      uid_ktp: "04112233445566",
      nama: "Ahmad Fauzan",
      nim: "2311102441001",
    }),
  })
  assert.equal(mA.status, 201)

  const mB = await api("/api/members", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      uid_ktp: "04223344556677",
      nama: "Siti Rahmawati",
      nim: "2311102441014",
    }),
  })
  assert.equal(mB.status, 201)

  const dupCross = await api("/api/books", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      uid_buku: "04112233445566",
      judul: "Buku Uji Konflik UID",
      kode_rak: "RAK-X",
    }),
  })
  assert.equal(dupCross.status, 409)

  const b1 = await api("/api/books", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      uid_buku: "AA11BB22",
      judul: "Sistem Embedded ESP32",
      kode_rak: "RAK-TI-01",
    }),
  })
  assert.equal(b1.status, 201)

  const b2 = await api("/api/books", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      uid_buku: "CC33DD44",
      judul: "Jaringan Komputer Modern",
      kode_rak: "RAK-TI-02",
    }),
  })
  assert.equal(b2.status, 201)

  const b3 = await api("/api/books", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      uid_buku: "EE55FF66",
      judul: "Arsitektur IoT",
      kode_rak: "RAK-TI-03",
    }),
  })
  assert.equal(b3.status, 201)

  // Switch back to TRANSAKSI mode
  await api("/api/device/control", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode: "TRANSAKSI" }),
  })

  // 4. Borrow Book 1 & Book 2 by Member A, then test quota limit (Scenario 4 & 7)
  const tapMemberA1 = await api("/api/device/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify({ uid: "04112233445566" }),
  })
  assert.equal(tapMemberA1.json.action, "WAIT_BOOK")
  assert.equal(tapMemberA1.json.active_member_uid, "04112233445566")

  const borrowBook1 = await api("/api/device/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify({
      uid: "AA11BB22",
      active_member_uid: tapMemberA1.json.active_member_uid,
    }),
  })
  assert.equal(borrowBook1.json.action, "SUCCESS")
  assert.equal(borrowBook1.json.buzzer, "SHORT_2")
  assert.equal(borrowBook1.json.led, "GREEN_SOLID")

  const tapMemberA2 = await api("/api/device/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify({ uid: "04112233445566" }),
  })
  assert.equal(tapMemberA2.json.action, "WAIT_BOOK")

  const borrowBook2 = await api("/api/device/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify({
      uid: "CC33DD44",
      active_member_uid: tapMemberA2.json.active_member_uid,
    }),
  })
  assert.equal(borrowBook2.json.action, "SUCCESS")

  // Member A quota 2/2 -> must be DENIED immediately on tap e-KTP
  const quotaDenied = await api("/api/device/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify({ uid: "04112233445566" }),
  })
  assert.equal(quotaDenied.json.action, "DENIED")
  assert.equal(quotaDenied.json.buzzer, "FAST_3")
  assert.equal(quotaDenied.json.led, "RED_SOLID")

  // 5. Unknown UID denied (Scenario 6)
  const unknownDenied = await api("/api/device/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify({ uid: "DEADBEEF" }),
  })
  assert.equal(unknownDenied.json.action, "DENIED")

  // 6. Member B tries to borrow Book 1 (owned by A) -> DENIED (Scenario 9)
  const tapMemberB = await api("/api/device/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify({ uid: "04223344556677" }),
  })
  assert.equal(tapMemberB.json.action, "WAIT_BOOK")

  const borrowConflict = await api("/api/device/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify({
      uid: "AA11BB22",
      active_member_uid: tapMemberB.json.active_member_uid,
    }),
  })
  assert.equal(borrowConflict.json.action, "DENIED")
  assert.equal(borrowConflict.json.buzzer, "FAST_3")

  // 7. Tap available Book 3 without e-KTP -> DENIED; tap Member B twice -> SESSION_CANCELLED
  const tapAvailableBook = await api("/api/device/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify({ uid: "EE55FF66" }),
  })
  assert.equal(tapAvailableBook.json.action, "DENIED")

  const cancelSession = await api("/api/device/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify({
      uid: "04223344556677",
      active_member_uid: "04223344556677",
    }),
  })
  assert.equal(cancelSession.json.action, "SESSION_CANCELLED")

  // 8. Delete protection while borrowed
  const delMemberBlocked = await api(`/api/members/${mA.json.member.id}`, {
    method: "DELETE",
  })
  assert.equal(delMemberBlocked.status, 409)
  const delBookBlocked = await api(`/api/books/${b1.json.book.id}`, {
    method: "DELETE",
  })
  assert.equal(delBookBlocked.status, 409)

  // 9. Return Book 1 on time (Scenario 10)
  const returnBook1 = await api("/api/device/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify({ uid: "AA11BB22" }),
  })
  assert.equal(returnBook1.json.action, "SUCCESS")
  assert.equal(returnBook1.json.buzzer, "SHORT_2")

  // 10. Simulate overdue on Book 2 & return late (Scenario 11)
  const dashLoans = await api("/api/dashboard")
  const book2Loan = dashLoans.json.loans.find(
    (l) => l.book_id === b2.json.book.id && l.status === "DIPINJAM"
  )
  assert.ok(book2Loan, "Pinjaman aktif Buku 2 harus ditemukan")

  const simOverdue = await api(`/api/loans/${book2Loan.id}/simulate-overdue`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ days: 4 }),
  })
  assert.equal(simOverdue.status, 200)
  assert.equal(simOverdue.json.loan.is_overdue, true)

  const returnLate = await api("/api/device/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify({ uid: "CC33DD44" }),
  })
  assert.equal(returnLate.json.action, "RETURN_LATE")
  assert.equal(returnLate.json.buzzer, "LONG_1")
  assert.equal(returnLate.json.led, "RED_BLINK")

  // Now deleting idle Member A and Book 1 succeeds
  const delBookOk = await api(`/api/books/${b1.json.book.id}`, {
    method: "DELETE",
  })
  assert.equal(delBookOk.status, 200)
  const delMemberOk = await api(`/api/members/${mA.json.member.id}`, {
    method: "DELETE",
  })
  assert.equal(delMemberOk.status, 200)

  // 11. Telemetry danger, hysteresis, mute, and one-shot test_buzzer (Scenario 12)
  const telDanger = await api("/api/device/telemetry", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify({ temperature: 29.5, humidity: 72.0 }),
  })
  assert.equal(telDanger.status, 200)
  assert.equal(telDanger.json.env_alert_active, true)

  // Inside hysteresis band (68% <= 69% < 70%) -> remains in alert
  const telHyst = await api("/api/device/telemetry", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify({ temperature: 29.5, humidity: 69.0 }),
  })
  assert.equal(telHyst.json.env_alert_active, true)

  // Mute & test buzzer & adjust threshold
  const ctrlMute = await api("/api/device/control", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mute_alarm: true,
      test_buzzer: true,
      humidity_threshold: 75,
      temp_threshold: 36,
    }),
  })
  assert.equal(ctrlMute.status, 200)
  assert.equal(ctrlMute.json.device.mute_alarm, true)
  assert.equal(ctrlMute.json.device.test_buzzer_pending, true)

  const syncTest1 = await api("/api/device/sync", {
    headers: { "X-API-Key": API_KEY },
  })
  assert.equal(syncTest1.json.mute_alarm, true)
  assert.equal(syncTest1.json.test_buzzer, true)
  assert.equal(syncTest1.json.humidity_threshold, 75)

  const syncTest2 = await api("/api/device/sync", {
    headers: { "X-API-Key": API_KEY },
  })
  assert.equal(syncTest2.json.test_buzzer, false)

  // Below hysteresis (75 - 2 = 73% RH, 36 - 1 = 35 C) -> clears alert & resets mute
  const telNormal = await api("/api/device/telemetry", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },
    body: JSON.stringify({ temperature: 28.0, humidity: 65.0 }),
  })
  assert.equal(telNormal.json.env_alert_active, false)
  assert.equal(telNormal.json.mute_alarm, false)

  console.log("Semua skenario verifikasi API (12 skenario + auth + histeresis) LULUS.")
}

async function main() {
  if (process.env.VERIFY_BASE_URL) {
    await runSuite()
    return
  }

  cleanupDbFiles()
  const server = spawn(
    process.execPath,
    [path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(PORT)],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_PATH: TEST_DB_PATH,
        DEVICE_API_KEY: API_KEY,
        TELEGRAM_BOT_TOKEN: "",
        TELEGRAM_CHAT_ID: "",
      },
      stdio: ["ignore", "pipe", "pipe"],
    }
  )

  let stderr = ""
  server.stderr.on("data", (chunk) => {
    stderr += chunk.toString()
  })

  try {
    await waitForHealth()
    await runSuite()
  } catch (err) {
    if (stderr) {
      console.error("Server stderr:\n", stderr)
    }
    throw err
  } finally {
    server.kill("SIGTERM")
    await new Promise((r) => setTimeout(r, 800))
    cleanupDbFiles()
  }
}

main().catch((err) => {
  console.error("Verifikasi API GAGAL:", err)
  process.exit(1)
})
