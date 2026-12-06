import crypto from "node:crypto"

import {
  getDb,
  getLiveActivityBuffer,
  pushActivityEvent,
  withImmediateTransaction,
} from "@/lib/db"
import {
  isTelegramConfigured,
  notifyEnvironmentAlert,
  notifyEnvironmentRecovery,
  notifyOverdueReturn,
} from "@/lib/telegram"
import type {
  ActivityEvent,
  BookRecord,
  BuzzerPattern,
  DashboardSnapshot,
  DeviceMode,
  DeviceStateSnapshot,
  DeviceSyncResponse,
  LedPattern,
  LoanRecord,
  LoanStatus,
  MemberRecord,
  RegistrationTarget,
  RfidTagType,
  ScanAction,
  ScanResponse,
  TelemetryPoint,
} from "@/lib/types"

const MS_PER_DAY = 24 * 60 * 60 * 1000
const DEFAULT_LOAN_DURATION_DAYS = 7
const DEFAULT_MAX_ACTIVE_LOANS = 2
const REGISTRATION_TIMEOUT_SECONDS = 60
const ONLINE_WINDOW_MS = 15_000
const TELEGRAM_ALERT_COOLDOWN_MS = 5 * 60 * 1000
const REG_CAPTURE_TTL_MS = 5 * 60 * 1000

export class ServiceError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

interface RawMemberRow {
  id: number
  uid_ktp: string
  nama: string
  nim: string
  created_at: string
  active_loan_count?: number
}

interface RawBookRow {
  id: number
  uid_buku: string
  judul: string
  kode_rak: string
  status: "TERSEDIA" | "DIPINJAM"
  created_at: string
  current_borrower_name?: string | null
  current_borrower_nim?: string | null
}

interface RawLoanRow {
  id: number
  member_id: number
  book_id: number
  borrowed_at: string
  due_at: string
  returned_at: string | null
  status: LoanStatus
  member_nama: string
  member_nim: string
  uid_ktp: string
  book_judul: string
  book_kode_rak: string
  uid_buku: string
}

interface RawTelemetryRow {
  id: number
  temperature: number
  humidity: number
  is_alert: number
  recorded_at: string
}

interface RawDeviceStateRow {
  id: number
  mode: DeviceMode
  registration_target: RegistrationTarget | null
  mode_expires_at: string | null
  mute_alarm: number
  test_buzzer_pending: number
  humidity_threshold: number
  temp_threshold: number
  loan_duration_days: number
  max_active_loans: number
  env_alert_active: number
  last_alert_sent_at: string | null
  last_scanned_uid: string | null
  last_scanned_tag_type: RfidTagType | null
  last_scanned_sak: string | null
  last_scanned_at: string | null
  last_seen_at: string | null
  last_scan_action: ScanAction | null
  last_oled_title: string | null
  last_oled_detail: string | null
  last_buzzer: BuzzerPattern | null
  last_led: LedPattern | null
  reg_captured_uid: string | null
  reg_captured_tag_type: RfidTagType | null
  reg_captured_sak: string | null
  reg_captured_target: RegistrationTarget | null
  reg_captured_at: string | null
}

function getExpectedApiKey(): string {
  return process.env.DEVICE_API_KEY?.trim() ?? ""
}

export function verifyDeviceApiKey(request: Request): boolean {
  const provided = request.headers.get("x-api-key")?.trim() ?? ""
  const expected = getExpectedApiKey()
  if (!provided || !expected) {
    return false
  }

  const providedBuf = Buffer.from(provided, "utf8")
  const expectedBuf = Buffer.from(expected, "utf8")
  if (providedBuf.length !== expectedBuf.length) {
    return false
  }

  return crypto.timingSafeEqual(providedBuf, expectedBuf)
}

export function normalizeUid(raw: string): string {
  const cleaned = raw.trim().replace(/[\s:-]+/g, "").toUpperCase()
  if (!/^(?:[0-9A-F]{2}){2,10}$/.test(cleaned)) {
    throw new ServiceError(
      400,
      "INVALID_UID",
      "UID RFID harus berupa 4–20 karakter heksadesimal berjumlah genap (2–10 byte)."
    )
  }
  return cleaned
}

function truncateOled(text: string, maxLen = 20): string {
  const trimmed = text.trim()
  if (trimmed.length <= maxLen) {
    return trimmed
  }
  return `${trimmed.slice(0, maxLen - 3).trimEnd()}...`
}

function calculateLateDays(dueAtIso: string, referenceMs: number): number {
  const dueMs = Date.parse(dueAtIso)
  if (!Number.isFinite(dueMs) || referenceMs <= dueMs) {
    return 0
  }
  return Math.max(1, Math.ceil((referenceMs - dueMs) / MS_PER_DAY))
}

function getDeviceStateRow(): RawDeviceStateRow {
  const db = getDb()
  const row = db
    .prepare("SELECT * FROM device_state WHERE id = 1")
    .get() as unknown as RawDeviceStateRow | undefined

  if (!row) {
    db.prepare("INSERT OR IGNORE INTO device_state (id) VALUES (1)").run()
    return db
      .prepare("SELECT * FROM device_state WHERE id = 1")
      .get() as unknown as RawDeviceStateRow
  }

  return row
}

function refreshModeExpiry(nowMs = Date.now()): RawDeviceStateRow {
  const db = getDb()
  const state = getDeviceStateRow()

  if (state.mode === "REGISTRASI" && state.mode_expires_at) {
    const expiresMs = Date.parse(state.mode_expires_at)
    if (Number.isFinite(expiresMs) && nowMs >= expiresMs) {
      db.prepare(
        "UPDATE device_state SET mode = 'TRANSAKSI', mode_expires_at = NULL, registration_target = NULL WHERE id = 1"
      ).run()
      return {
        ...state,
        mode: "TRANSAKSI",
        registration_target: null,
        mode_expires_at: null,
      }
    }
  }

  return state
}

function mapDeviceState(
  row: RawDeviceStateRow,
  nowMs = Date.now()
): DeviceStateSnapshot {
  const lastSeenMs = row.last_seen_at ? Date.parse(row.last_seen_at) : NaN
  const online =
    Number.isFinite(lastSeenMs) && nowMs - lastSeenMs <= ONLINE_WINDOW_MS

  let modeRemainingSeconds = 0
  if (row.mode === "REGISTRASI" && row.mode_expires_at) {
    const expiresMs = Date.parse(row.mode_expires_at)
    if (Number.isFinite(expiresMs) && expiresMs > nowMs) {
      modeRemainingSeconds = Math.ceil((expiresMs - nowMs) / 1000)
    }
  }

  return {
    mode: row.mode,
    registration_target: row.registration_target ?? null,
    mode_expires_at: row.mode_expires_at,
    mode_remaining_seconds: modeRemainingSeconds,
    mute_alarm: Boolean(row.mute_alarm),
    test_buzzer_pending: Boolean(row.test_buzzer_pending),
    humidity_threshold: row.humidity_threshold,
    temp_threshold: row.temp_threshold,
    loan_duration_days: row.loan_duration_days ?? DEFAULT_LOAN_DURATION_DAYS,
    max_active_loans: row.max_active_loans ?? DEFAULT_MAX_ACTIVE_LOANS,
    env_alert_active: online ? Boolean(row.env_alert_active) : false,
    last_alert_sent_at: row.last_alert_sent_at,
    last_scanned_uid: row.last_scanned_uid,
    last_scanned_tag_type: row.last_scanned_tag_type,
    last_scanned_sak: row.last_scanned_sak,
    last_scanned_at: row.last_scanned_at,
    last_seen_at: row.last_seen_at,
    online,
    last_scan_action: row.last_scan_action,
    last_oled_title: row.last_oled_title,
    last_oled_detail: row.last_oled_detail,
    last_buzzer: row.last_buzzer,
    last_led: row.last_led,
    reg_captured_uid: row.reg_captured_uid ?? null,
    reg_captured_tag_type: row.reg_captured_tag_type ?? null,
    reg_captured_sak: row.reg_captured_sak ?? null,
    reg_captured_target: row.reg_captured_target ?? null,
    reg_captured_at: row.reg_captured_at ?? null,
    telegram_configured: isTelegramConfigured(),
  }
}

export function processTelemetry(
  temperature: number,
  humidity: number
): {
  recorded_at: string
  temperature: number
  humidity: number
  env_alert_active: boolean
  mute_alarm: boolean
  telegram_notified: boolean
} {
  if (
    !Number.isFinite(temperature) ||
    temperature < -20 ||
    temperature > 80
  ) {
    throw new ServiceError(
      400,
      "INVALID_TEMPERATURE",
      "Nilai suhu harus berada antara -20 dan 80 °C."
    )
  }

  if (!Number.isFinite(humidity) || humidity < 0 || humidity > 100) {
    throw new ServiceError(
      400,
      "INVALID_HUMIDITY",
      "Nilai kelembapan harus berada antara 0 dan 100% RH."
    )
  }

  const roundedTemp = Math.round(temperature * 10) / 10
  const roundedHumidity = Math.round(humidity * 10) / 10
  const nowMs = Date.now()
  const nowIso = new Date(nowMs).toISOString()

  let pendingNotification:
    | {
        type: "ALERT"
        humidityThreshold: number
        tempThreshold: number
        muted: boolean
      }
    | {
        type: "RECOVERY"
        humidityThreshold: number
        tempThreshold: number
      }
    | null = null

  const outcome = withImmediateTransaction((db) => {
    const state = getDeviceStateRow()
    const isDanger =
      roundedHumidity >= state.humidity_threshold ||
      roundedTemp >= state.temp_threshold
    const isBelowHysteresis =
      roundedHumidity < state.humidity_threshold - 2.0 &&
      roundedTemp < state.temp_threshold - 1.0

    let nextAlertActive = state.env_alert_active
    let nextMuteAlarm = state.mute_alarm
    let nextLastAlertSentAt = state.last_alert_sent_at

    if (isDanger) {
      nextAlertActive = 1
      if (state.env_alert_active === 0) {
        // Alarm bahaya baru tidak boleh otomatis dibisukan oleh mute lama saat kondisi normal
        nextMuteAlarm = 0
      }
    } else if (state.env_alert_active === 1 && isBelowHysteresis) {
      nextAlertActive = 0
      nextMuteAlarm = 0
    }

    const transitionedToDanger =
      state.env_alert_active === 0 && nextAlertActive === 1
    const transitionedToNormal =
      state.env_alert_active === 1 && nextAlertActive === 0

    if (nextAlertActive === 1) {
      const lastSentMs = state.last_alert_sent_at
        ? Date.parse(state.last_alert_sent_at)
        : NaN
      const cooldownElapsed =
        !Number.isFinite(lastSentMs) ||
        nowMs - lastSentMs >= TELEGRAM_ALERT_COOLDOWN_MS

      if (transitionedToDanger || cooldownElapsed) {
        nextLastAlertSentAt = nowIso
        pendingNotification = {
          type: "ALERT",
          humidityThreshold: state.humidity_threshold,
          tempThreshold: state.temp_threshold,
          muted: Boolean(nextMuteAlarm),
        }
      }
    } else if (transitionedToNormal) {
      pendingNotification = {
        type: "RECOVERY",
        humidityThreshold: state.humidity_threshold,
        tempThreshold: state.temp_threshold,
      }
    }

    db.prepare(
      `INSERT INTO telemetry (temperature, humidity, is_alert, recorded_at)
       VALUES (?, ?, ?, ?)`
    ).run(roundedTemp, roundedHumidity, nextAlertActive, nowIso)

    db.prepare(
      `DELETE FROM telemetry
       WHERE id NOT IN (SELECT id FROM telemetry ORDER BY id DESC LIMIT 2000)`
    ).run()

    db.prepare(
      `UPDATE device_state
       SET last_seen_at = ?,
           env_alert_active = ?,
           mute_alarm = ?,
           last_alert_sent_at = ?
       WHERE id = 1`
    ).run(nowIso, nextAlertActive, nextMuteAlarm, nextLastAlertSentAt)

    return {
      recorded_at: nowIso,
      temperature: roundedTemp,
      humidity: roundedHumidity,
      env_alert_active: Boolean(nextAlertActive),
      mute_alarm: Boolean(nextMuteAlarm),
      transitionedToDanger,
      transitionedToNormal,
    }
  })

  if (outcome.transitionedToDanger) {
    pushActivityEvent(
      "ALERT",
      "Peringatan iklim ruang koleksi",
      `Suhu ${roundedTemp.toFixed(1)} °C, Kelembapan ${roundedHumidity.toFixed(1)}% RH melewati ambang batas`,
      nowIso
    )
  } else if (outcome.transitionedToNormal) {
    pushActivityEvent(
      "RECOVERY",
      "Kondisi ruang kembali normal",
      `Suhu ${roundedTemp.toFixed(1)} °C, Kelembapan ${roundedHumidity.toFixed(1)}% RH di bawah batas histeresis`,
      nowIso
    )
  }

  let telegramNotified = false
  if (pendingNotification) {
    const notice = pendingNotification as
      | {
          type: "ALERT"
          humidityThreshold: number
          tempThreshold: number
          muted: boolean
        }
      | {
          type: "RECOVERY"
          humidityThreshold: number
          tempThreshold: number
        }
    telegramNotified = isTelegramConfigured()
    if (notice.type === "ALERT") {
      void notifyEnvironmentAlert({
        temperature: roundedTemp,
        humidity: roundedHumidity,
        humidityThreshold: notice.humidityThreshold,
        tempThreshold: notice.tempThreshold,
        muted: notice.muted,
      })
    } else {
      void notifyEnvironmentRecovery({
        temperature: roundedTemp,
        humidity: roundedHumidity,
        humidityThreshold: notice.humidityThreshold,
        tempThreshold: notice.tempThreshold,
      })
    }
  }

  return {
    recorded_at: outcome.recorded_at,
    temperature: outcome.temperature,
    humidity: outcome.humidity,
    env_alert_active: outcome.env_alert_active,
    mute_alarm: outcome.mute_alarm,
    telegram_notified: telegramNotified,
  }
}

function normalizeTagType(raw?: string | null): RfidTagType | null {
  const normalized = raw?.trim().toUpperCase()
  if (normalized === "EKTP" || normalized === "STICKER" || normalized === "UNKNOWN") {
    return normalized
  }
  return null
}

function normalizeSak(raw?: string | null): string | null {
  const normalized = raw?.trim()
  if (!normalized) {
    return null
  }
  return normalized.slice(0, 16)
}

export function processRfidScan(
  rawUid: string,
  rawActiveMemberUid?: string | null,
  metadata?: {
    tagType?: string | null
    sak?: string | null
    uidLen?: number | null
  }
): ScanResponse {
  const uid = normalizeUid(rawUid)
  const activeMemberUid = rawActiveMemberUid?.trim()
    ? normalizeUid(rawActiveMemberUid)
    : null
  const tagType = normalizeTagType(metadata?.tagType)
  const sak = normalizeSak(metadata?.sak)

  const nowMs = Date.now()
  const nowIso = new Date(nowMs).toISOString()

  let overdueNotice: {
    memberName: string
    memberNim: string
    bookTitle: string
    rackCode: string
    lateDays: number
  } | null = null

  const result = withImmediateTransaction((db): ScanResponse => {
    const state = refreshModeExpiry(nowMs)
    const maxActiveLoans = Math.max(
      1,
      state.max_active_loans ?? DEFAULT_MAX_ACTIVE_LOANS
    )
    const loanDurationDays = Math.max(
      1,
      state.loan_duration_days ?? DEFAULT_LOAN_DURATION_DAYS
    )

    const persistFeedback = (response: ScanResponse): ScanResponse => {
      db.prepare(
        `UPDATE device_state
         SET last_scanned_uid = ?,
             last_scanned_tag_type = ?,
             last_scanned_sak = ?,
             last_scanned_at = ?,
             last_seen_at = ?,
             last_scan_action = ?,
             last_oled_title = ?,
             last_oled_detail = ?,
             last_buzzer = ?,
             last_led = ?
         WHERE id = 1`
      ).run(
        uid,
        tagType,
        sak,
        nowIso,
        nowIso,
        response.action,
        response.oled_title,
        response.oled_detail,
        response.buzzer,
        response.led
      )
      return {
        ...response,
        tag_type: tagType,
      }
    }

    if (state.mode === "REGISTRASI") {
      // 1. Validasi fisik tag terlebih dahulu (sebelum cek duplikat database)
      const uidByteLen = uid.length / 2
      const invalidStdTagLen =
        (tagType === "EKTP" || tagType === "STICKER") &&
        (uidByteLen !== 7 ||
          (metadata?.uidLen !== undefined &&
            metadata?.uidLen !== null &&
            metadata.uidLen !== 7))

      if (tagType === "UNKNOWN" || invalidStdTagLen) {
        pushActivityEvent(
          "DENIED",
          "Tag non-standar ditolak",
          `UID ${uid} (SAK ${sak ?? "-"}, ${metadata?.uidLen ?? uidByteLen} byte) bukan e-KTP atau stiker buku 7-byte`,
          nowIso
        )
        return persistFeedback({
          ok: false,
          action: "DENIED",
          active_member_uid: null,
          active_member_name: null,
          oled_title: "Tag Non-Standar",
          oled_detail: "Pakai KTP/Stiker",
          buzzer: "FAST_3",
          led: "RED_SOLID",
          message: `Tag ${uid} (SAK ${sak ?? "-"}) bukan e-KTP 7-byte (SAK 0x20) maupun stiker buku 7-byte (SAK 0x00).`,
        })
      }

      // 2. Pastikan jenis fisik tag sesuai target registrasi aktif (Anggota vs Buku)
      if (state.registration_target === "MEMBER" && tagType === "STICKER") {
        pushActivityEvent(
          "DENIED",
          "Salah jenis tag (Registrasi e-KTP)",
          `UID ${uid} adalah Stiker Buku (SAK ${sak ?? "-"}), bukan e-KTP`,
          nowIso
        )
        return persistFeedback({
          ok: false,
          action: "DENIED",
          active_member_uid: null,
          active_member_name: null,
          oled_title: "Bukan e-KTP!",
          oled_detail: "Ini Stiker Buku",
          buzzer: "FAST_3",
          led: "RED_SOLID",
          message:
            "Mode registrasi khusus e-KTP anggota, tetapi tag yang ditempel adalah Stiker Buku.",
        })
      }

      if (state.registration_target === "BOOK" && tagType === "EKTP") {
        pushActivityEvent(
          "DENIED",
          "Salah jenis tag (Registrasi Buku)",
          `UID ${uid} adalah kartu e-KTP (SAK ${sak ?? "-"}), bukan Stiker Buku`,
          nowIso
        )
        return persistFeedback({
          ok: false,
          action: "DENIED",
          active_member_uid: null,
          active_member_name: null,
          oled_title: "Bukan Stiker!",
          oled_detail: "Ini Kartu e-KTP",
          buzzer: "FAST_3",
          led: "RED_SOLID",
          message:
            "Mode registrasi khusus Stiker Buku, tetapi kartu yang ditempel adalah e-KTP.",
        })
      }

      // 3. Selalu cek duplikat lintas tabel (members & books) agar tabrakan UID langsung ditolak di alat
      const existingMember = db
        .prepare("SELECT nama, nim FROM members WHERE uid_ktp = ?")
        .get(uid) as unknown as { nama: string; nim: string } | undefined

      if (existingMember) {
        pushActivityEvent(
          "DENIED",
          "UID sudah terdaftar (Anggota)",
          `UID ${uid} sudah dimiliki ${existingMember.nama} (${existingMember.nim})`,
          nowIso
        )
        return persistFeedback({
          ok: false,
          action: "DENIED",
          active_member_uid: null,
          active_member_name: null,
          oled_title: "Sudah Terdaftar",
          oled_detail: truncateOled(`KTP: ${existingMember.nama}`),
          buzzer: "FAST_3",
          led: "RED_SOLID",
          message: `UID ${uid} sudah terdaftar sebagai e-KTP milik ${existingMember.nama} (${existingMember.nim}).`,
        })
      }

      const existingBook = db
        .prepare("SELECT judul, kode_rak FROM books WHERE uid_buku = ?")
        .get(uid) as unknown as { judul: string; kode_rak: string } | undefined

      if (existingBook) {
        pushActivityEvent(
          "DENIED",
          "UID sudah terdaftar (Buku)",
          `UID ${uid} sudah dipakai buku "${existingBook.judul}" (Rak ${existingBook.kode_rak})`,
          nowIso
        )
        return persistFeedback({
          ok: false,
          action: "DENIED",
          active_member_uid: null,
          active_member_name: null,
          oled_title: "Sudah Terdaftar",
          oled_detail: truncateOled(`Buku: ${existingBook.judul}`),
          buzzer: "FAST_3",
          led: "RED_SOLID",
          message: `UID ${uid} sudah terdaftar untuk buku "${existingBook.judul}" (Rak ${existingBook.kode_rak}).`,
        })
      }

      const tagLabel =
        tagType === "EKTP"
          ? "e-KTP"
          : tagType === "STICKER"
            ? "Stiker Buku"
            : "Tag RFID"
      const oledTitle =
        tagType === "EKTP"
          ? "e-KTP Terbaca"
          : tagType === "STICKER"
            ? "Stiker Terbaca"
            : "Tag Terbaca"

      const capturedTarget: RegistrationTarget | null =
        state.registration_target ??
        (tagType === "EKTP" ? "MEMBER" : tagType === "STICKER" ? "BOOK" : null)

      db.prepare(
        `UPDATE device_state
         SET reg_captured_uid = ?,
             reg_captured_tag_type = ?,
             reg_captured_sak = ?,
             reg_captured_target = ?,
             reg_captured_at = ?
         WHERE id = 1`
      ).run(uid, tagType, sak, capturedTarget, nowIso)

      pushActivityEvent(
        "REGISTER",
        "UID tertangkap di mode registrasi",
        `UID ${uid} (${tagLabel}${sak ? `, SAK ${sak}` : ""}) siap didaftarkan`,
        nowIso
      )
      return persistFeedback({
        ok: true,
        action: "REGISTERED_UID",
        active_member_uid: null,
        active_member_name: null,
        oled_title: oledTitle,
        oled_detail: "Isi Form di Web",
        buzzer: "SHORT_1",
        led: "GREEN_BLINK",
        message: `UID ${tagLabel} berhasil dikirim ke formulir registrasi web.`,
      })
    }

    const member = db
      .prepare("SELECT * FROM members WHERE uid_ktp = ?")
      .get(uid) as unknown as RawMemberRow | undefined

    const book = db
      .prepare("SELECT * FROM books WHERE uid_buku = ?")
      .get(uid) as unknown as RawBookRow | undefined

    const activeMember = activeMemberUid
      ? (db
          .prepare("SELECT * FROM members WHERE uid_ktp = ?")
          .get(activeMemberUid) as unknown as RawMemberRow | undefined)
      : undefined

    // 1. Kartu e-KTP anggota terdaftar dipindai
    if (member) {
      if (activeMember && activeMember.uid_ktp === member.uid_ktp) {
        return persistFeedback({
          ok: true,
          action: "SESSION_CANCELLED",
          active_member_uid: null,
          active_member_name: null,
          oled_title: "Sesi Dibatalkan",
          oled_detail: truncateOled(member.nama),
          buzzer: "SHORT_1",
          led: "GREEN_SOLID",
          message: `Sesi peminjaman ${member.nama} dibatalkan.`,
        })
      }

      const overdueCountRow = db
        .prepare(
          "SELECT COUNT(*) AS count FROM loans WHERE member_id = ? AND status = 'DIPINJAM' AND due_at < ?"
        )
        .get(member.id, nowIso) as unknown as { count: number }

      if (overdueCountRow.count > 0) {
        pushActivityEvent(
          "DENIED",
          "Peminjaman ditolak (ada pinjaman terlambat)",
          `${member.nama} (${member.nim}) masih memiliki ${overdueCountRow.count} buku melewati jatuh tempo`,
          nowIso
        )
        return persistFeedback({
          ok: false,
          action: "DENIED",
          active_member_uid: null,
          active_member_name: null,
          oled_title: "Ada Buku Telat",
          oled_detail: truncateOled(member.nama),
          buzzer: "FAST_3",
          led: "RED_SOLID",
          message: `${member.nama} masih memiliki ${overdueCountRow.count} buku terlambat yang belum dikembalikan.`,
        })
      }

      const activeCountRow = db
        .prepare(
          "SELECT COUNT(*) AS count FROM loans WHERE member_id = ? AND status = 'DIPINJAM'"
        )
        .get(member.id) as unknown as { count: number }

      if (activeCountRow.count >= maxActiveLoans) {
        pushActivityEvent(
          "DENIED",
          "Peminjaman ditolak (kuota penuh)",
          `${member.nama} (${member.nim}) sudah meminjam ${activeCountRow.count}/${maxActiveLoans} buku aktif`,
          nowIso
        )
        return persistFeedback({
          ok: false,
          action: "DENIED",
          active_member_uid: null,
          active_member_name: null,
          oled_title: `Kuota (${activeCountRow.count}/${maxActiveLoans})`,
          oled_detail: truncateOled(member.nama),
          buzzer: "FAST_3",
          led: "RED_SOLID",
          message: `${member.nama} sudah mencapai kuota maksimal ${maxActiveLoans} buku aktif (${activeCountRow.count}/${maxActiveLoans}).`,
        })
      }

      return persistFeedback({
        ok: true,
        action: "WAIT_BOOK",
        active_member_uid: member.uid_ktp,
        active_member_name: member.nama,
        oled_title: truncateOled(member.nama),
        oled_detail: "Tap Buku (15 dtk)",
        buzzer: "SHORT_1",
        led: "GREEN_BLINK",
        message: `e-KTP ${member.nama} valid (${activeCountRow.count}/${maxActiveLoans} buku aktif). Menunggu tag buku.`,
      })
    }

    // 2. Tag RFID buku terdaftar dipindai
    if (book) {
      if (activeMember) {
        if (book.status === "DIPINJAM") {
          pushActivityEvent(
            "DENIED",
            "Peminjaman ditolak (buku sedang dipinjam)",
            `${activeMember.nama} mencoba meminjam "${book.judul}" yang berstatus DIPINJAM`,
            nowIso
          )
          return persistFeedback({
            ok: false,
            action: "DENIED",
            active_member_uid: null,
            active_member_name: null,
            oled_title: "Buku Dipinjam",
            oled_detail: truncateOled(book.judul),
            buzzer: "FAST_3",
            led: "RED_SOLID",
            message: `Buku "${book.judul}" sedang dipinjam anggota lain.`,
          })
        }

        const overdueCountRow = db
          .prepare(
            "SELECT COUNT(*) AS count FROM loans WHERE member_id = ? AND status = 'DIPINJAM' AND due_at < ?"
          )
          .get(activeMember.id, nowIso) as unknown as { count: number }

        if (overdueCountRow.count > 0) {
          pushActivityEvent(
            "DENIED",
            "Peminjaman ditolak (ada pinjaman terlambat)",
            `${activeMember.nama} masih memiliki ${overdueCountRow.count} buku melewati jatuh tempo`,
            nowIso
          )
          return persistFeedback({
            ok: false,
            action: "DENIED",
            active_member_uid: null,
            active_member_name: null,
            oled_title: "Ada Buku Telat",
            oled_detail: truncateOled(activeMember.nama),
            buzzer: "FAST_3",
            led: "RED_SOLID",
            message: `${activeMember.nama} masih memiliki ${overdueCountRow.count} buku terlambat yang belum dikembalikan.`,
          })
        }

        const activeCountRow = db
          .prepare(
            "SELECT COUNT(*) AS count FROM loans WHERE member_id = ? AND status = 'DIPINJAM'"
          )
          .get(activeMember.id) as unknown as { count: number }

        if (activeCountRow.count >= maxActiveLoans) {
          pushActivityEvent(
            "DENIED",
            "Peminjaman ditolak (kuota penuh)",
            `${activeMember.nama} sudah meminjam ${activeCountRow.count}/${maxActiveLoans} buku aktif`,
            nowIso
          )
          return persistFeedback({
            ok: false,
            action: "DENIED",
            active_member_uid: null,
            active_member_name: null,
            oled_title: `Kuota (${activeCountRow.count}/${maxActiveLoans})`,
            oled_detail: truncateOled(activeMember.nama),
            buzzer: "FAST_3",
            led: "RED_SOLID",
            message: `Kuota peminjaman ${activeMember.nama} sudah penuh (${activeCountRow.count}/${maxActiveLoans}).`,
          })
        }

        const dueIso = new Date(
          nowMs + loanDurationDays * MS_PER_DAY
        ).toISOString()

        db.prepare(
          `INSERT INTO loans (member_id, book_id, borrowed_at, due_at, returned_at, status)
           VALUES (?, ?, ?, ?, NULL, 'DIPINJAM')`
        ).run(activeMember.id, book.id, nowIso, dueIso)

        db.prepare("UPDATE books SET status = 'DIPINJAM' WHERE id = ?").run(
          book.id
        )

        pushActivityEvent(
          "BORROW",
          `Dipinjam: ${book.judul}`,
          `${activeMember.nama} (${activeMember.nim}), jatuh tempo ${loanDurationDays} hari`,
          nowIso
        )

        return persistFeedback({
          ok: true,
          action: "SUCCESS",
          active_member_uid: null,
          active_member_name: null,
          oled_title: "Pinjam Berhasil",
          oled_detail: truncateOled(book.judul),
          buzzer: "SHORT_2",
          led: "GREEN_SOLID",
          message: `"${book.judul}" berhasil dipinjam oleh ${activeMember.nama}.`,
        })
      }

      // Tanpa sesi anggota aktif -> hanya boleh pengembalian otomatis
      if (book.status === "TERSEDIA") {
        pushActivityEvent(
          "DENIED",
          "Tag buku dipindai tanpa e-KTP",
          `"${book.judul}" masih berstatus TERSEDIA — tap e-KTP terlebih dahulu`,
          nowIso
        )
        return persistFeedback({
          ok: false,
          action: "DENIED",
          active_member_uid: null,
          active_member_name: null,
          oled_title: "Tap e-KTP Dulu",
          oled_detail: truncateOled(book.judul),
          buzzer: "FAST_3",
          led: "RED_SOLID",
          message: `Tap e-KTP anggota terlebih dahulu untuk meminjam "${book.judul}".`,
        })
      }

      const activeLoan = db
        .prepare(
          `SELECT l.*, m.nama AS member_nama, m.nim AS member_nim
           FROM loans l
           JOIN members m ON m.id = l.member_id
           WHERE l.book_id = ? AND l.status = 'DIPINJAM'
           ORDER BY l.id DESC
           LIMIT 1`
        )
        .get(book.id) as unknown as
        | {
            id: number
            due_at: string
            member_nama: string
            member_nim: string
          }
        | undefined

      if (!activeLoan) {
        db.prepare("UPDATE books SET status = 'TERSEDIA' WHERE id = ?").run(
          book.id
        )
        return persistFeedback({
          ok: true,
          action: "SUCCESS",
          active_member_uid: null,
          active_member_name: null,
          oled_title: "Dikembalikan",
          oled_detail: truncateOled(book.judul),
          buzzer: "SHORT_2",
          led: "GREEN_SOLID",
          message: `Status "${book.judul}" disinkronkan kembali ke TERSEDIA.`,
        })
      }

      const lateDays = calculateLateDays(activeLoan.due_at, nowMs)
      const nextLoanStatus: LoanStatus =
        lateDays > 0 ? "TERLAMBAT" : "DIKEMBALIKAN"

      db.prepare(
        "UPDATE loans SET returned_at = ?, status = ? WHERE id = ?"
      ).run(nowIso, nextLoanStatus, activeLoan.id)

      db.prepare("UPDATE books SET status = 'TERSEDIA' WHERE id = ?").run(
        book.id
      )

      if (lateDays > 0) {
        overdueNotice = {
          memberName: activeLoan.member_nama,
          memberNim: activeLoan.member_nim,
          bookTitle: book.judul,
          rackCode: book.kode_rak,
          lateDays,
        }

        pushActivityEvent(
          "LATE_RETURN",
          `Pengembalian terlambat ${lateDays} hari`,
          `${activeLoan.member_nama} mengembalikan "${book.judul}" melewati jatuh tempo`,
          nowIso
        )

        return persistFeedback({
          ok: true,
          action: "RETURN_LATE",
          active_member_uid: null,
          active_member_name: null,
          oled_title: `Terlambat ${lateDays} Hr`,
          oled_detail: truncateOled(book.judul),
          buzzer: "LONG_1",
          led: "RED_BLINK",
          message: `"${book.judul}" dikembalikan terlambat ${lateDays} hari oleh ${activeLoan.member_nama}.`,
        })
      }

      pushActivityEvent(
        "RETURN",
        `Dikembalikan tepat waktu: ${book.judul}`,
        `Peminjam ${activeLoan.member_nama} (${activeLoan.member_nim})`,
        nowIso
      )

      return persistFeedback({
        ok: true,
        action: "SUCCESS",
        active_member_uid: null,
        active_member_name: null,
        oled_title: "Dikembalikan",
        oled_detail: truncateOled(book.judul),
        buzzer: "SHORT_2",
        led: "GREEN_SOLID",
        message: `"${book.judul}" berhasil dikembalikan tepat waktu oleh ${activeLoan.member_nama}.`,
      })
    }

    // 3. UID belum terdaftar di tabel members maupun books
    pushActivityEvent(
      "DENIED",
      "Kartu atau tag tidak terdaftar",
      `UID ${uid} ditolak di mode transaksi`,
      nowIso
    )
    return persistFeedback({
      ok: false,
      action: "DENIED",
      active_member_uid: null,
      active_member_name: null,
      oled_title: "Tidak Terdaftar",
      oled_detail: "Daftar ke Petugas",
      buzzer: "FAST_3",
      led: "RED_SOLID",
      message: `Kartu atau tag dengan UID ${uid} belum terdaftar di sistem.`,
    })
  })

  if (overdueNotice) {
    void notifyOverdueReturn(overdueNotice)
  }

  return result
}

export function syncDevice(): DeviceSyncResponse {
  const nowMs = Date.now()
  const nowIso = new Date(nowMs).toISOString()

  return withImmediateTransaction((db) => {
    const state = refreshModeExpiry(nowMs)
    const shouldTestBuzzer = Boolean(state.test_buzzer_pending)

    db.prepare(
      `UPDATE device_state
       SET last_seen_at = ?,
           test_buzzer_pending = 0
       WHERE id = 1`
    ).run(nowIso)

    return {
      mode: state.mode,
      registration_target: state.registration_target ?? null,
      mute_alarm: Boolean(state.mute_alarm),
      test_buzzer: shouldTestBuzzer,
      humidity_threshold: state.humidity_threshold,
      temp_threshold: state.temp_threshold,
      env_alert_active: Boolean(state.env_alert_active),
    }
  })
}

export interface DeviceControlInput {
  mode?: DeviceMode
  registration_target?: RegistrationTarget | null
  mute_alarm?: boolean
  test_buzzer?: boolean
  humidity_threshold?: number
  temp_threshold?: number
  loan_duration_days?: number
  max_active_loans?: number
  clear_last_scan?: boolean
  clear_reg_capture?: boolean
}

export function updateDeviceControl(
  input: DeviceControlInput,
  source: "Dashboard" | "Telegram" = "Dashboard"
): DeviceStateSnapshot {
  const nowMs = Date.now()
  const nowIso = new Date(nowMs).toISOString()
  const changes: string[] = []

  if (
    input.mode !== undefined &&
    input.mode !== "TRANSAKSI" &&
    input.mode !== "REGISTRASI"
  ) {
    throw new ServiceError(
      400,
      "INVALID_MODE",
      "Mode perangkat harus TRANSAKSI atau REGISTRASI."
    )
  }

  if (
    input.registration_target !== undefined &&
    input.registration_target !== null &&
    input.registration_target !== "MEMBER" &&
    input.registration_target !== "BOOK"
  ) {
    throw new ServiceError(
      400,
      "INVALID_REGISTRATION_TARGET",
      "Target registrasi harus MEMBER, BOOK, atau null."
    )
  }

  if (input.humidity_threshold !== undefined) {
    if (
      !Number.isFinite(input.humidity_threshold) ||
      input.humidity_threshold < 30 ||
      input.humidity_threshold > 80
    ) {
      throw new ServiceError(
        400,
        "INVALID_THRESHOLD",
        "Ambang batas kelembapan harus antara 30% dan 80% RH (rentang sensor DHT11)."
      )
    }
  }

  if (input.temp_threshold !== undefined) {
    if (
      !Number.isFinite(input.temp_threshold) ||
      input.temp_threshold < 15 ||
      input.temp_threshold > 50
    ) {
      throw new ServiceError(
        400,
        "INVALID_THRESHOLD",
        "Ambang batas suhu harus antara 15 °C dan 50 °C."
      )
    }
  }

  if (input.loan_duration_days !== undefined) {
    if (
      !Number.isInteger(input.loan_duration_days) ||
      input.loan_duration_days < 1 ||
      input.loan_duration_days > 30
    ) {
      throw new ServiceError(
        400,
        "INVALID_LOAN_DURATION",
        "Durasi pinjam bawaan harus bilangan bulat antara 1 dan 30 hari."
      )
    }
  }

  if (input.max_active_loans !== undefined) {
    if (
      !Number.isInteger(input.max_active_loans) ||
      input.max_active_loans < 1 ||
      input.max_active_loans > 10
    ) {
      throw new ServiceError(
        400,
        "INVALID_MAX_LOANS",
        "Kuota maksimal pinjaman aktif harus bilangan bulat antara 1 dan 10 buku."
      )
    }
  }

  const nextStateRow = withImmediateTransaction((db) => {
    const current = refreshModeExpiry(nowMs)

    const nextMode = input.mode ?? current.mode
    let nextRegTarget: RegistrationTarget | null = current.registration_target ?? null
    if (nextMode === "TRANSAKSI") {
      nextRegTarget = null
    } else if (input.registration_target !== undefined) {
      nextRegTarget = input.registration_target
    } else if (input.mode === "REGISTRASI") {
      nextRegTarget = null
    }

    let nextModeExpires = current.mode_expires_at
    if (nextMode === "REGISTRASI" && (input.mode === "REGISTRASI" || input.registration_target !== undefined)) {
      nextModeExpires = new Date(
        nowMs + REGISTRATION_TIMEOUT_SECONDS * 1000
      ).toISOString()
      const modeLabel =
        nextRegTarget === "MEMBER"
          ? "Mode Registrasi e-KTP"
          : nextRegTarget === "BOOK"
            ? "Mode Registrasi Buku"
            : "Mode Registrasi"
      changes.push(`${modeLabel} aktif (60 dtk)`)
    } else if (input.mode === "TRANSAKSI") {
      nextModeExpires = null
      changes.push("Mode Transaksi aktif")
    }

    const nextMute =
      input.mute_alarm !== undefined
        ? input.mute_alarm
          ? 1
          : 0
        : current.mute_alarm
    if (input.mute_alarm !== undefined) {
      changes.push(
        input.mute_alarm ? "Buzzer alarm disenyapkan" : "Buzzer alarm diaktifkan"
      )
    }

    const nextTestBuzzer = input.test_buzzer ? 1 : current.test_buzzer_pending
    if (input.test_buzzer) {
      changes.push("Uji buzzer dikirim ke ESP32")
    }

    const nextHumThreshold =
      input.humidity_threshold !== undefined
        ? Math.round(input.humidity_threshold * 10) / 10
        : current.humidity_threshold
    const nextTempThreshold =
      input.temp_threshold !== undefined
        ? Math.round(input.temp_threshold * 10) / 10
        : current.temp_threshold

    if (
      input.humidity_threshold !== undefined ||
      input.temp_threshold !== undefined
    ) {
      changes.push(
        `Ambang batas diatur ke ${nextHumThreshold.toFixed(0)}% RH / ${nextTempThreshold.toFixed(0)} °C`
      )
    }

    const nextLoanDays =
      input.loan_duration_days !== undefined
        ? input.loan_duration_days
        : (current.loan_duration_days ?? DEFAULT_LOAN_DURATION_DAYS)
    const nextMaxLoans =
      input.max_active_loans !== undefined
        ? input.max_active_loans
        : (current.max_active_loans ?? DEFAULT_MAX_ACTIVE_LOANS)

    if (input.loan_duration_days !== undefined) {
      changes.push(`Durasi pinjam ${nextLoanDays} hari`)
    }
    if (input.max_active_loans !== undefined) {
      changes.push(`Kuota maks. ${nextMaxLoans} buku`)
    }

    const nextScannedUid = input.clear_last_scan ? null : current.last_scanned_uid
    const nextScannedAt = input.clear_last_scan ? null : current.last_scanned_at

    const shouldResetRegCapture = Boolean(
      input.clear_reg_capture ||
        input.mode === "TRANSAKSI" ||
        input.mode === "REGISTRASI" ||
        input.registration_target !== undefined
    )
    const nextRegCapturedUid = shouldResetRegCapture
      ? null
      : current.reg_captured_uid
    const nextRegCapturedTagType = shouldResetRegCapture
      ? null
      : current.reg_captured_tag_type
    const nextRegCapturedSak = shouldResetRegCapture
      ? null
      : current.reg_captured_sak
    const nextRegCapturedTarget = shouldResetRegCapture
      ? null
      : current.reg_captured_target
    const nextRegCapturedAt = shouldResetRegCapture
      ? null
      : current.reg_captured_at

    if (input.clear_reg_capture) {
      changes.push("Tangkapan UID registrasi direset")
    }

    db.prepare(
      `UPDATE device_state
       SET mode = ?,
           registration_target = ?,
           mode_expires_at = ?,
           mute_alarm = ?,
           test_buzzer_pending = ?,
           humidity_threshold = ?,
           temp_threshold = ?,
           loan_duration_days = ?,
           max_active_loans = ?,
           last_scanned_uid = ?,
           last_scanned_at = ?,
           reg_captured_uid = ?,
           reg_captured_tag_type = ?,
           reg_captured_sak = ?,
           reg_captured_target = ?,
           reg_captured_at = ?
       WHERE id = 1`
    ).run(
      nextMode,
      nextRegTarget,
      nextModeExpires,
      nextMute,
      nextTestBuzzer,
      nextHumThreshold,
      nextTempThreshold,
      nextLoanDays,
      nextMaxLoans,
      nextScannedUid,
      nextScannedAt,
      nextRegCapturedUid,
      nextRegCapturedTagType,
      nextRegCapturedSak,
      nextRegCapturedTarget,
      nextRegCapturedAt
    )

    return getDeviceStateRow()
  })

  if (changes.length > 0) {
    pushActivityEvent(
      "CONTROL",
      `Kendali jarak jauh (${source})`,
      changes.join(", "),
      nowIso
    )
  }

  return mapDeviceState(nextStateRow, nowMs)
}

export function listMembers(): MemberRecord[] {
  const db = getDb()
  const rows = db
    .prepare(
      `SELECT m.*,
              COALESCE(SUM(CASE WHEN l.status = 'DIPINJAM' THEN 1 ELSE 0 END), 0) AS active_loan_count
       FROM members m
       LEFT JOIN loans l ON l.member_id = m.id
       GROUP BY m.id
       ORDER BY m.created_at DESC, m.id DESC`
    )
    .all() as unknown as RawMemberRow[]

  return rows.map((row) => ({
    id: row.id,
    uid_ktp: row.uid_ktp,
    nama: row.nama,
    nim: row.nim,
    created_at: row.created_at,
    active_loan_count: Number(row.active_loan_count ?? 0),
  }))
}

export function createMember(input: {
  uid_ktp: string
  nama: string
  nim: string
}): MemberRecord {
  const uid = normalizeUid(input.uid_ktp)
  const nama = input.nama.trim()
  const nim = input.nim.trim()

  if (nama.length < 2 || nama.length > 80) {
    throw new ServiceError(
      400,
      "INVALID_NAME",
      "Nama mahasiswa harus terdiri dari 2–80 karakter."
    )
  }

  if (!/^[A-Za-z0-9._-]{4,24}$/.test(nim)) {
    throw new ServiceError(
      400,
      "INVALID_NIM",
      "NIM harus terdiri dari 4–24 karakter alfanumerik."
    )
  }

  const nowIso = new Date().toISOString()

  const created = withImmediateTransaction((db): MemberRecord => {
    // Wajib Scan Ketat: UID anggota hanya sah jika baru dipindai dari RFID-RC522 pada Mode Registrasi e-KTP
    const deviceState = db
      .prepare(
        `SELECT reg_captured_uid, reg_captured_tag_type, reg_captured_sak, reg_captured_target, reg_captured_at
         FROM device_state WHERE id = 1`
      )
      .get() as unknown as
      | {
          reg_captured_uid: string | null
          reg_captured_tag_type: RfidTagType | null
          reg_captured_sak: string | null
          reg_captured_target: RegistrationTarget | null
          reg_captured_at: string | null
        }
      | undefined

    if (!deviceState || deviceState.reg_captured_uid !== uid) {
      throw new ServiceError(
        422,
        "SCAN_REQUIRED",
        "Wajib memindai kartu e-KTP melalui RFID-RC522 pada Mode Registrasi e-KTP terlebih dahulu (input manual tidak diizinkan)."
      )
    }

    if (deviceState.reg_captured_target !== "MEMBER") {
      throw new ServiceError(
        422,
        "TAG_TYPE_MISMATCH",
        "UID ini tidak ditangkap pada Mode Registrasi e-KTP. Aktifkan Mode Registrasi e-KTP lalu pindai ulang."
      )
    }

    if (deviceState.reg_captured_tag_type !== "EKTP") {
      throw new ServiceError(
        422,
        "TAG_TYPE_MISMATCH",
        `UID ${uid} bukan e-KTP 7-byte terverifikasi (SAK ${deviceState.reg_captured_sak ?? "-"}).`
      )
    }

    const regCapturedMs = deviceState.reg_captured_at
      ? Date.parse(deviceState.reg_captured_at)
      : NaN
    if (!Number.isFinite(regCapturedMs) || Date.now() - regCapturedMs > REG_CAPTURE_TTL_MS) {
      throw new ServiceError(
        422,
        "SCAN_EXPIRED",
        "Sesi tangkapan UID e-KTP sudah kedaluwarsa (> 5 menit). Silakan pindai ulang kartu e-KTP."
      )
    }

    const bookCollision = db
      .prepare("SELECT judul FROM books WHERE uid_buku = ?")
      .get(uid) as unknown as { judul: string } | undefined

    if (bookCollision) {
      throw new ServiceError(
        409,
        "UID_USED_BY_BOOK",
        `UID ${uid} sudah terdaftar sebagai tag buku "${bookCollision.judul}".`
      )
    }

    const existingUid = db
      .prepare("SELECT nama FROM members WHERE uid_ktp = ?")
      .get(uid) as unknown as { nama: string } | undefined
    if (existingUid) {
      throw new ServiceError(
        409,
        "DUPLICATE_UID",
        `UID e-KTP ${uid} sudah terdaftar atas nama ${existingUid.nama}.`
      )
    }

    const existingNim = db
      .prepare("SELECT nama FROM members WHERE nim = ?")
      .get(nim) as unknown as { nama: string } | undefined
    if (existingNim) {
      throw new ServiceError(
        409,
        "DUPLICATE_NIM",
        `NIM ${nim} sudah terdaftar atas nama ${existingNim.nama}.`
      )
    }

    const res = db
      .prepare(
        `INSERT INTO members (uid_ktp, nama, nim, created_at)
         VALUES (?, ?, ?, ?)`
      )
      .run(uid, nama, nim, nowIso)

    // Lapis 3: Kembalikan alat otomatis ke mode TRANSAKSI dan bersihkan capture registrasi
    db.prepare(
      `UPDATE device_state
       SET mode = 'TRANSAKSI',
           mode_expires_at = NULL,
           registration_target = NULL,
           reg_captured_uid = NULL,
           reg_captured_tag_type = NULL,
           reg_captured_sak = NULL,
           reg_captured_target = NULL,
           reg_captured_at = NULL
       WHERE id = 1`
    ).run()

    return {
      id: Number(res.lastInsertRowid),
      uid_ktp: uid,
      nama,
      nim,
      created_at: nowIso,
      active_loan_count: 0,
    }
  })

  pushActivityEvent(
    "REGISTER",
    `Anggota baru terdaftar: ${nama}`,
    `NIM ${nim}, UID e-KTP ${uid}`,
    nowIso
  )

  return created
}

export function deleteMember(memberId: number): void {
  if (!Number.isInteger(memberId) || memberId <= 0) {
    throw new ServiceError(400, "INVALID_ID", "ID anggota tidak valid.")
  }

  const deletedName = withImmediateTransaction((db) => {
    const member = db
      .prepare("SELECT id, nama FROM members WHERE id = ?")
      .get(memberId) as unknown as { id: number; nama: string } | undefined

    if (!member) {
      throw new ServiceError(404, "NOT_FOUND", "Data anggota tidak ditemukan.")
    }

    const activeLoan = db
      .prepare(
        "SELECT COUNT(*) AS count FROM loans WHERE member_id = ? AND status = 'DIPINJAM'"
      )
      .get(memberId) as unknown as { count: number }

    if (activeLoan.count > 0) {
      throw new ServiceError(
        409,
        "MEMBER_HAS_ACTIVE_LOANS",
        `${member.nama} masih memiliki ${activeLoan.count} pinjaman buku aktif.`
      )
    }

    const loanHistory = db
      .prepare("SELECT COUNT(*) AS count FROM loans WHERE member_id = ?")
      .get(memberId) as unknown as { count: number }

    if (loanHistory.count > 0) {
      throw new ServiceError(
        409,
        "MEMBER_HAS_LOAN_HISTORY",
        `${member.nama} memiliki ${loanHistory.count} riwayat sirkulasi sehingga tidak dapat dihapus demi integritas log.`
      )
    }

    db.prepare("DELETE FROM members WHERE id = ?").run(memberId)
    return member.nama
  })

  pushActivityEvent(
    "CONTROL",
    `Anggota dihapus: ${deletedName}`,
    "Data anggota dihapus dari direktori",
    new Date().toISOString()
  )
}

export function listBooks(): BookRecord[] {
  const db = getDb()
  const rows = db
    .prepare(
      `SELECT b.*,
              m.nama AS current_borrower_name,
              m.nim AS current_borrower_nim
       FROM books b
       LEFT JOIN loans l ON l.book_id = b.id AND l.status = 'DIPINJAM'
       LEFT JOIN members m ON m.id = l.member_id
       ORDER BY b.created_at DESC, b.id DESC`
    )
    .all() as unknown as RawBookRow[]

  return rows.map((row) => ({
    id: row.id,
    uid_buku: row.uid_buku,
    judul: row.judul,
    kode_rak: row.kode_rak,
    status: row.status,
    created_at: row.created_at,
    current_borrower_name: row.current_borrower_name ?? null,
    current_borrower_nim: row.current_borrower_nim ?? null,
  }))
}

export function createBook(input: {
  uid_buku: string
  judul: string
  kode_rak: string
}): BookRecord {
  const uid = normalizeUid(input.uid_buku)
  const judul = input.judul.trim()
  const kodeRak = input.kode_rak.trim().toUpperCase()

  if (judul.length < 2 || judul.length > 120) {
    throw new ServiceError(
      400,
      "INVALID_TITLE",
      "Judul buku harus terdiri dari 2–120 karakter."
    )
  }

  if (kodeRak.length < 2 || kodeRak.length > 24) {
    throw new ServiceError(
      400,
      "INVALID_RACK",
      "Kode rak harus terdiri dari 2–24 karakter."
    )
  }

  const nowIso = new Date().toISOString()

  const created = withImmediateTransaction((db): BookRecord => {
    // Wajib Scan Ketat: UID buku hanya sah jika baru dipindai dari RFID-RC522 pada Mode Registrasi Buku
    const deviceState = db
      .prepare(
        `SELECT reg_captured_uid, reg_captured_tag_type, reg_captured_sak, reg_captured_target, reg_captured_at
         FROM device_state WHERE id = 1`
      )
      .get() as unknown as
      | {
          reg_captured_uid: string | null
          reg_captured_tag_type: RfidTagType | null
          reg_captured_sak: string | null
          reg_captured_target: RegistrationTarget | null
          reg_captured_at: string | null
        }
      | undefined

    if (!deviceState || deviceState.reg_captured_uid !== uid) {
      throw new ServiceError(
        422,
        "SCAN_REQUIRED",
        "Wajib memindai stiker RFID buku melalui RFID-RC522 pada Mode Registrasi Buku terlebih dahulu (input manual tidak diizinkan)."
      )
    }

    if (deviceState.reg_captured_target !== "BOOK") {
      throw new ServiceError(
        422,
        "TAG_TYPE_MISMATCH",
        "UID ini tidak ditangkap pada Mode Registrasi Buku. Aktifkan Mode Registrasi Buku lalu pindai ulang."
      )
    }

    if (deviceState.reg_captured_tag_type !== "STICKER") {
      throw new ServiceError(
        422,
        "TAG_TYPE_MISMATCH",
        `UID ${uid} bukan Stiker Buku NTAG 7-byte terverifikasi (SAK ${deviceState.reg_captured_sak ?? "-"}).`
      )
    }

    const regCapturedMs = deviceState.reg_captured_at
      ? Date.parse(deviceState.reg_captured_at)
      : NaN
    if (!Number.isFinite(regCapturedMs) || Date.now() - regCapturedMs > REG_CAPTURE_TTL_MS) {
      throw new ServiceError(
        422,
        "SCAN_EXPIRED",
        "Sesi tangkapan UID stiker buku sudah kedaluwarsa (> 5 menit). Silakan pindai ulang stiker buku."
      )
    }

    const memberCollision = db
      .prepare("SELECT nama FROM members WHERE uid_ktp = ?")
      .get(uid) as unknown as { nama: string } | undefined

    if (memberCollision) {
      throw new ServiceError(
        409,
        "UID_USED_BY_MEMBER",
        `UID ${uid} sudah terdaftar sebagai e-KTP milik ${memberCollision.nama}.`
      )
    }

    const existingBook = db
      .prepare("SELECT judul FROM books WHERE uid_buku = ?")
      .get(uid) as unknown as { judul: string } | undefined

    if (existingBook) {
      throw new ServiceError(
        409,
        "DUPLICATE_UID",
        `UID buku ${uid} sudah terdaftar untuk "${existingBook.judul}".`
      )
    }

    const res = db
      .prepare(
        `INSERT INTO books (uid_buku, judul, kode_rak, status, created_at)
         VALUES (?, ?, ?, 'TERSEDIA', ?)`
      )
      .run(uid, judul, kodeRak, nowIso)

    // Lapis 3: Kembalikan alat otomatis ke mode TRANSAKSI dan bersihkan capture registrasi
    db.prepare(
      `UPDATE device_state
       SET mode = 'TRANSAKSI',
           mode_expires_at = NULL,
           registration_target = NULL,
           reg_captured_uid = NULL,
           reg_captured_tag_type = NULL,
           reg_captured_sak = NULL,
           reg_captured_target = NULL,
           reg_captured_at = NULL
       WHERE id = 1`
    ).run()

    return {
      id: Number(res.lastInsertRowid),
      uid_buku: uid,
      judul,
      kode_rak: kodeRak,
      status: "TERSEDIA",
      created_at: nowIso,
      current_borrower_name: null,
      current_borrower_nim: null,
    }
  })

  pushActivityEvent(
    "REGISTER",
    `Buku baru ditambahkan: ${judul}`,
    `Rak ${kodeRak}, UID tag ${uid}`,
    nowIso
  )

  return created
}

export function deleteBook(bookId: number): void {
  if (!Number.isInteger(bookId) || bookId <= 0) {
    throw new ServiceError(400, "INVALID_ID", "ID buku tidak valid.")
  }

  const deletedTitle = withImmediateTransaction((db) => {
    const book = db
      .prepare("SELECT id, judul, status FROM books WHERE id = ?")
      .get(bookId) as unknown as
      | { id: number; judul: string; status: string }
      | undefined

    if (!book) {
      throw new ServiceError(404, "NOT_FOUND", "Data buku tidak ditemukan.")
    }

    const activeLoan = db
      .prepare(
        "SELECT COUNT(*) AS count FROM loans WHERE book_id = ? AND status = 'DIPINJAM'"
      )
      .get(bookId) as unknown as { count: number }

    if (book.status === "DIPINJAM" || activeLoan.count > 0) {
      throw new ServiceError(
        409,
        "BOOK_CURRENTLY_BORROWED",
        `Buku "${book.judul}" sedang dipinjam dan belum dapat dihapus.`
      )
    }

    const loanHistory = db
      .prepare("SELECT COUNT(*) AS count FROM loans WHERE book_id = ?")
      .get(bookId) as unknown as { count: number }

    if (loanHistory.count > 0) {
      throw new ServiceError(
        409,
        "BOOK_HAS_LOAN_HISTORY",
        `Buku "${book.judul}" memiliki ${loanHistory.count} riwayat sirkulasi sehingga tidak dapat dihapus demi integritas log.`
      )
    }

    db.prepare("DELETE FROM books WHERE id = ?").run(bookId)
    return book.judul
  })

  pushActivityEvent(
    "CONTROL",
    `Buku dihapus: ${deletedTitle}`,
    "Koleksi buku dihapus dari direktori",
    new Date().toISOString()
  )
}

export function simulateLoanOverdue(loanId: number, days = 3): LoanRecord {
  if (!Number.isInteger(loanId) || loanId <= 0) {
    throw new ServiceError(400, "INVALID_ID", "ID peminjaman tidak valid.")
  }

  const clampedDays = Math.min(Math.max(Math.round(days), 1), 60)
  const nowMs = Date.now()
  // Kurangi 0.5 hari agar Math.ceil((now - due) / 1 hari) tepat = clampedDays hingga 12 jam ke depan
  const simulatedDueIso = new Date(
    nowMs - (clampedDays - 0.5) * MS_PER_DAY
  ).toISOString()

  const updated = withImmediateTransaction((db) => {
    const state = getDeviceStateRow()
    const loanDurationDays = Math.max(
      1,
      state.loan_duration_days ?? DEFAULT_LOAN_DURATION_DAYS
    )
    const simulatedBorrowedIso = new Date(
      nowMs - (clampedDays - 0.5 + loanDurationDays) * MS_PER_DAY
    ).toISOString()

    const existing = db
      .prepare("SELECT * FROM loans WHERE id = ?")
      .get(loanId) as unknown as { id: number; status: LoanStatus } | undefined

    if (!existing) {
      throw new ServiceError(
        404,
        "NOT_FOUND",
        "Transaksi peminjaman tidak ditemukan."
      )
    }

    if (existing.status !== "DIPINJAM") {
      throw new ServiceError(
        409,
        "LOAN_NOT_ACTIVE",
        "Hanya peminjaman aktif yang dapat disimulasikan terlambat."
      )
    }

    db.prepare(
      "UPDATE loans SET borrowed_at = ?, due_at = ? WHERE id = ?"
    ).run(simulatedBorrowedIso, simulatedDueIso, loanId)

    return db
      .prepare(
        `SELECT l.*,
                m.nama AS member_nama,
                m.nim AS member_nim,
                m.uid_ktp,
                b.judul AS book_judul,
                b.kode_rak AS book_kode_rak,
                b.uid_buku
         FROM loans l
         JOIN members m ON m.id = l.member_id
         JOIN books b ON b.id = l.book_id
         WHERE l.id = ?`
      )
      .get(loanId) as unknown as RawLoanRow
  })

  pushActivityEvent(
    "CONTROL",
    `Simulasi jatuh tempo lewat (${clampedDays} hari)`,
    `"${updated.book_judul}" dipinjam oleh ${updated.member_nama} siap diuji pengembalian terlambat`,
    new Date(nowMs).toISOString()
  )

  return mapLoanRow(updated, nowMs)
}

export function extendLoanDueDate(
  loanId: number,
  extraDays?: number
): LoanRecord {
  if (!Number.isInteger(loanId) || loanId <= 0) {
    throw new ServiceError(400, "INVALID_ID", "ID peminjaman tidak valid.")
  }

  const nowMs = Date.now()
  let appliedDays = DEFAULT_LOAN_DURATION_DAYS

  const updated = withImmediateTransaction((db) => {
    const state = getDeviceStateRow()
    const defaultDays = Math.max(
      1,
      state.loan_duration_days ?? DEFAULT_LOAN_DURATION_DAYS
    )
    appliedDays = Math.min(
      Math.max(Math.round(extraDays ?? defaultDays), 1),
      30
    )

    const existing = db
      .prepare("SELECT id, due_at, status FROM loans WHERE id = ?")
      .get(loanId) as unknown as
      | { id: number; due_at: string; status: LoanStatus }
      | undefined

    if (!existing) {
      throw new ServiceError(
        404,
        "NOT_FOUND",
        "Transaksi peminjaman tidak ditemukan."
      )
    }

    if (existing.status !== "DIPINJAM") {
      throw new ServiceError(
        409,
        "LOAN_NOT_ACTIVE",
        "Hanya peminjaman aktif yang dapat diperpanjang."
      )
    }

    if (calculateLateDays(existing.due_at, nowMs) > 0) {
      throw new ServiceError(
        409,
        "LOAN_OVERDUE",
        "Peminjaman yang sudah melewati jatuh tempo tidak dapat diperpanjang. Kembalikan buku terlebih dahulu."
      )
    }

    const existingDueMs = Date.parse(existing.due_at)
    const baseMs = Number.isFinite(existingDueMs)
      ? Math.max(existingDueMs, nowMs)
      : nowMs
    const nextDueIso = new Date(baseMs + appliedDays * MS_PER_DAY).toISOString()

    db.prepare("UPDATE loans SET due_at = ? WHERE id = ?").run(
      nextDueIso,
      loanId
    )

    return db
      .prepare(
        `SELECT l.*,
                m.nama AS member_nama,
                m.nim AS member_nim,
                m.uid_ktp,
                b.judul AS book_judul,
                b.kode_rak AS book_kode_rak,
                b.uid_buku
         FROM loans l
         JOIN members m ON m.id = l.member_id
         JOIN books b ON b.id = l.book_id
         WHERE l.id = ?`
      )
      .get(loanId) as unknown as RawLoanRow
  })

  pushActivityEvent(
    "CONTROL",
    `Perpanjangan jatuh tempo (+${appliedDays} hari)`,
    `"${updated.book_judul}" untuk ${updated.member_nama} diperpanjang ${appliedDays} hari`,
    new Date(nowMs).toISOString()
  )

  return mapLoanRow(updated, nowMs)
}

export function returnLoanById(loanId: number): LoanRecord {
  if (!Number.isInteger(loanId) || loanId <= 0) {
    throw new ServiceError(400, "INVALID_ID", "ID peminjaman tidak valid.")
  }

  const nowMs = Date.now()
  const nowIso = new Date(nowMs).toISOString()

  let overdueNotice: {
    memberName: string
    memberNim: string
    bookTitle: string
    rackCode: string
    lateDays: number
  } | null = null

  const updated = withImmediateTransaction((db) => {
    const existing = db
      .prepare(
        `SELECT l.*,
                m.nama AS member_nama,
                m.nim AS member_nim,
                m.uid_ktp,
                b.judul AS book_judul,
                b.kode_rak AS book_kode_rak,
                b.uid_buku
         FROM loans l
         JOIN members m ON m.id = l.member_id
         JOIN books b ON b.id = l.book_id
         WHERE l.id = ?`
      )
      .get(loanId) as unknown as RawLoanRow | undefined

    if (!existing) {
      throw new ServiceError(
        404,
        "NOT_FOUND",
        "Transaksi peminjaman tidak ditemukan."
      )
    }

    if (existing.status !== "DIPINJAM") {
      throw new ServiceError(
        409,
        "LOAN_ALREADY_RETURNED",
        "Buku pada transaksi ini sudah dikembalikan sebelumnya."
      )
    }

    const lateDays = calculateLateDays(existing.due_at, nowMs)
    const nextStatus: LoanStatus = lateDays > 0 ? "TERLAMBAT" : "DIKEMBALIKAN"

    db.prepare(
      "UPDATE loans SET returned_at = ?, status = ? WHERE id = ?"
    ).run(nowIso, nextStatus, loanId)

    db.prepare("UPDATE books SET status = 'TERSEDIA' WHERE id = ?").run(
      existing.book_id
    )

    if (lateDays > 0) {
      overdueNotice = {
        memberName: existing.member_nama,
        memberNim: existing.member_nim,
        bookTitle: existing.book_judul,
        rackCode: existing.book_kode_rak,
        lateDays,
      }
      pushActivityEvent(
        "LATE_RETURN",
        `Pengembalian terlambat ${lateDays} hari (operator)`,
        `${existing.member_nama} mengembalikan "${existing.book_judul}"`,
        nowIso
      )
    } else {
      pushActivityEvent(
        "RETURN",
        `Dikembalikan via panel operator: ${existing.book_judul}`,
        `Peminjam ${existing.member_nama} (${existing.member_nim})`,
        nowIso
      )
    }

    return {
      ...existing,
      returned_at: nowIso,
      status: nextStatus,
    }
  })

  if (overdueNotice) {
    void notifyOverdueReturn(overdueNotice)
  }

  return mapLoanRow(updated, nowMs)
}

function mapLoanRow(row: RawLoanRow, nowMs: number): LoanRecord {
  const referenceMs = row.returned_at ? Date.parse(row.returned_at) : nowMs
  const overdueDays = calculateLateDays(row.due_at, referenceMs)
  const isOverdue = row.status === "TERLAMBAT" || (row.status === "DIPINJAM" && overdueDays > 0)

  return {
    id: row.id,
    member_id: row.member_id,
    book_id: row.book_id,
    member_nama: row.member_nama,
    member_nim: row.member_nim,
    uid_ktp: row.uid_ktp,
    book_judul: row.book_judul,
    book_kode_rak: row.book_kode_rak,
    uid_buku: row.uid_buku,
    borrowed_at: row.borrowed_at,
    due_at: row.due_at,
    returned_at: row.returned_at,
    status: row.status,
    is_overdue: isOverdue,
    overdue_days: overdueDays,
  }
}

function buildChartTelemetrySeries(rows: RawTelemetryRow[]): TelemetryPoint[] {
  if (rows.length === 0) {
    return []
  }

  const mapped: TelemetryPoint[] = rows.map((row) => ({
    id: row.id,
    temperature: row.temperature,
    humidity: row.humidity,
    is_alert: Boolean(row.is_alert),
    recorded_at: row.recorded_at,
  }))

  const MAX_CHART_POINTS = 40
  if (mapped.length <= MAX_CHART_POINTS) {
    return mapped
  }

  const firstMs = Date.parse(mapped[0].recorded_at)
  const lastMs = Date.parse(mapped[mapped.length - 1].recorded_at)
  const spanMs =
    Number.isFinite(firstMs) && Number.isFinite(lastMs)
      ? Math.max(0, lastMs - firstMs)
      : 0

  // If timestamps are all within < 60s (e.g. burst test script), sample evenly by index
  if (spanMs < 60_000) {
    const sampled: TelemetryPoint[] = []
    const step = (mapped.length - 1) / (MAX_CHART_POINTS - 1)
    for (let i = 0; i < MAX_CHART_POINTS; i += 1) {
      sampled.push(mapped[Math.round(i * step)])
    }
    return sampled
  }

  // Time-bucketed aggregation so slow DHT11 climate drift across hours is clearly visible
  const targetBuckets = 36
  const rawBucketMs = Math.ceil(spanMs / targetBuckets)
  const minuteMs = 60_000
  const bucketMs = Math.max(minuteMs, Math.ceil(rawBucketMs / minuteMs) * minuteMs)

  const buckets = new Map<
    number,
    {
      id: number
      tempSum: number
      humSum: number
      count: number
      isAlert: boolean
      recordedAt: string
    }
  >()

  for (const point of mapped) {
    const ts = Date.parse(point.recorded_at)
    const bucketKey = Number.isFinite(ts)
      ? Math.floor(ts / bucketMs) * bucketMs
      : point.id
    const existing = buckets.get(bucketKey)
    if (existing) {
      existing.id = point.id
      existing.tempSum += point.temperature
      existing.humSum += point.humidity
      existing.count += 1
      existing.isAlert = existing.isAlert || point.is_alert
      existing.recordedAt = point.recorded_at
    } else {
      buckets.set(bucketKey, {
        id: point.id,
        tempSum: point.temperature,
        humSum: point.humidity,
        count: 1,
        isAlert: point.is_alert,
        recordedAt: point.recorded_at,
      })
    }
  }

  const series: TelemetryPoint[] = Array.from(buckets.values()).map((b) => ({
    id: b.id,
    temperature: Math.round((b.tempSum / b.count) * 10) / 10,
    humidity: Math.round((b.humSum / b.count) * 10) / 10,
    is_alert: b.isAlert,
    recorded_at: b.recordedAt,
  }))

  // Keep the latest point exact so the chart right edge matches the live KPI gauge
  const latestRaw = mapped[mapped.length - 1]
  if (series.length > 0) {
    series[series.length - 1] = latestRaw
  }

  return series
}

export function getDashboardSnapshot(): DashboardSnapshot {
  const db = getDb()
  const nowMs = Date.now()
  const nowIso = new Date(nowMs).toISOString()

  const rawDevice = refreshModeExpiry(nowMs)
  const device = mapDeviceState(rawDevice, nowMs)

  const allTelemetryRows = db
    .prepare(
      `SELECT id, temperature, humidity, is_alert, recorded_at
       FROM telemetry
       ORDER BY id ASC`
    )
    .all() as unknown as RawTelemetryRow[]

  const telemetry: TelemetryPoint[] = allTelemetryRows
    .slice(-30)
    .map((row) => ({
      id: row.id,
      temperature: row.temperature,
      humidity: row.humidity,
      is_alert: Boolean(row.is_alert),
      recorded_at: row.recorded_at,
    }))

  const telemetry_chart = buildChartTelemetrySeries(allTelemetryRows)

  const rawLoans = db
    .prepare(
      `SELECT l.*,
              m.nama AS member_nama,
              m.nim AS member_nim,
              m.uid_ktp,
              b.judul AS book_judul,
              b.kode_rak AS book_kode_rak,
              b.uid_buku
       FROM loans l
       JOIN members m ON m.id = l.member_id
       JOIN books b ON b.id = l.book_id
       ORDER BY
         CASE WHEN l.status = 'DIPINJAM' THEN 0 ELSE 1 END,
         COALESCE(l.returned_at, l.borrowed_at) DESC,
         l.id DESC
       LIMIT 100`
    )
    .all() as unknown as RawLoanRow[]

  const loans = rawLoans.map((row) => mapLoanRow(row, nowMs))
  const members = listMembers()
  const books = listBooks()

  const latestTelemetry = telemetry.at(-1) ?? null
  const activeLoansCount = loans.filter((l) => l.status === "DIPINJAM").length
  const overdueLoansCount = loans.filter(
    (l) => l.status === "DIPINJAM" && l.is_overdue
  ).length
  const availableBooksCount = books.filter(
    (b) => b.status === "TERSEDIA"
  ).length

  // Merge persisted loan & alert records with live memory buffer
  const liveEvents = getLiveActivityBuffer()
  const persistedEvents: ActivityEvent[] = loans.slice(0, 12).map((loan) => {
    if (loan.status === "TERLAMBAT") {
      return {
        id: `loan-late-${loan.id}`,
        category: "LATE_RETURN",
        title: `Terlambat ${loan.overdue_days} hari: ${loan.book_judul}`,
        detail: `${loan.member_nama} (${loan.member_nim})`,
        created_at: loan.returned_at ?? loan.borrowed_at,
      }
    }
    if (loan.status === "DIKEMBALIKAN") {
      return {
        id: `loan-ret-${loan.id}`,
        category: "RETURN",
        title: `Dikembalikan: ${loan.book_judul}`,
        detail: `${loan.member_nama} (${loan.member_nim})`,
        created_at: loan.returned_at ?? loan.borrowed_at,
      }
    }
    return {
      id: `loan-bor-${loan.id}`,
      category: "BORROW",
      title: `Dipinjam: ${loan.book_judul}`,
      detail: `${loan.member_nama} (${loan.member_nim}), rak ${loan.book_kode_rak}`,
      created_at: loan.borrowed_at,
    }
  })

  const mergedByKey = new Map<string, ActivityEvent>()
  for (const ev of [...liveEvents, ...persistedEvents]) {
    const dedupKey = `${ev.category}|${ev.title}|${ev.created_at.slice(0, 19)}`
    if (!mergedByKey.has(dedupKey)) {
      mergedByKey.set(dedupKey, ev)
    }
  }

  const activities = Array.from(mergedByKey.values())
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 14)

  return {
    generated_at: nowIso,
    kpi: {
      total_members: members.length,
      total_books: books.length,
      available_books: availableBooksCount,
      active_loans: activeLoansCount,
      overdue_loans: overdueLoansCount,
      latest_temperature: latestTelemetry?.temperature ?? null,
      latest_humidity: latestTelemetry?.humidity ?? null,
      latest_recorded_at: latestTelemetry?.recorded_at ?? null,
    },
    device,
    telemetry,
    telemetry_chart,
    loans,
    members,
    books,
    activities,
  }
}
