interface GlobalTelegramState {
  __smartLibraryTelegramPolling?: boolean
  __smartLibraryTelegramOffset?: number
  __smartLibraryTelegramWarnedMissing?: boolean
}

const globalTelegram = globalThis as typeof globalThis & GlobalTelegramState

interface TelegramUpdate {
  update_id: number
  message?: {
    message_id: number
    text?: string
    chat: {
      id: number
      type: string
    }
    from?: {
      first_name?: string
      username?: string
    }
  }
}

function getBotToken(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? ""
  if (!token || token.startsWith("<") || token.startsWith("YOUR_")) {
    return ""
  }
  return token
}

function getDefaultChatId(): string {
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim() ?? ""
  if (!chatId || chatId.startsWith("<") || chatId.startsWith("YOUR_")) {
    return ""
  }
  return chatId
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}

export function isTelegramConfigured(): boolean {
  return Boolean(getBotToken() && getDefaultChatId())
}

export async function sendTelegramMessage(
  text: string,
  targetChatId?: string
): Promise<boolean> {
  const token = getBotToken()
  const chatId = targetChatId?.trim() || getDefaultChatId()

  if (!token || !chatId) {
    return false
  }

  try {
    const response = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: "HTML",
        }),
        signal: AbortSignal.timeout(6000),
      }
    )

    if (!response.ok) {
      const detail = await response.text().catch(() => "")
      console.error("[Telegram] sendMessage gagal:", response.status, detail)
      return false
    }

    return true
  } catch (error) {
    console.error("[Telegram] Gagal mengirim pesan:", error)
    return false
  }
}

export async function notifyEnvironmentAlert(params: {
  temperature: number
  humidity: number
  humidityThreshold: number
  tempThreshold: number
  muted: boolean
}): Promise<void> {
  const reasons: string[] = []
  if (params.humidity >= params.humidityThreshold) {
    reasons.push(
      `Kelembapan ${params.humidity.toFixed(1)}% RH (>= ${params.humidityThreshold.toFixed(0)}%)`
    )
  }
  if (params.temperature >= params.tempThreshold) {
    reasons.push(
      `Suhu ${params.temperature.toFixed(1)} °C (>= ${params.tempThreshold.toFixed(0)} °C)`
    )
  }

  const lines = [
    "<b>PERINGATAN RUANG KOLEKSI — PERPUSTAKAAN UMKT</b>",
    "",
    `Suhu saat ini: <b>${params.temperature.toFixed(1)} °C</b> (batas ${params.tempThreshold.toFixed(0)} °C)`,
    `Kelembapan saat ini: <b>${params.humidity.toFixed(1)}% RH</b> (batas ${params.humidityThreshold.toFixed(0)}% RH)`,
    reasons.length > 0 ? `Pemicu: ${escapeHtml(reasons.join(" & "))}` : "",
    `Status buzzer: ${params.muted ? "Disenyapkan (muted)" : "Aktif berbunyi"}`,
    "",
    "Perintah cepat: /status  /mute  /unmute  /test",
  ].filter(Boolean)

  await sendTelegramMessage(lines.join("\n"))
}

export async function notifyEnvironmentRecovery(params: {
  temperature: number
  humidity: number
  humidityThreshold: number
  tempThreshold: number
}): Promise<void> {
  const lines = [
    "<b>KONDISI KEMBALI NORMAL — PERPUSTAKAAN UMKT</b>",
    "",
    `Suhu saat ini: <b>${params.temperature.toFixed(1)} °C</b> (batas ${params.tempThreshold.toFixed(0)} °C)`,
    `Kelembapan saat ini: <b>${params.humidity.toFixed(1)}% RH</b> (batas ${params.humidityThreshold.toFixed(0)}% RH)`,
    "Alarm lingkungan dan status senyap otomatis direset.",
  ]

  await sendTelegramMessage(lines.join("\n"))
}

export async function notifyOverdueReturn(params: {
  memberName: string
  memberNim: string
  bookTitle: string
  rackCode: string
  lateDays: number
}): Promise<void> {
  const lines = [
    "<b>PENGEMBALIAN TERLAMBAT — PERPUSTAKAAN UMKT</b>",
    "",
    `Anggota: <b>${escapeHtml(params.memberName)}</b> (${escapeHtml(params.memberNim)})`,
    `Buku: <b>${escapeHtml(params.bookTitle)}</b> [${escapeHtml(params.rackCode)}]`,
    `Keterlambatan: <b>${params.lateDays} hari</b>`,
    "",
    "Catatan keterlambatan telah direkam di dashboard sirkulasi.",
  ]

  await sendTelegramMessage(lines.join("\n"))
}

async function handleTelegramCommand(
  chatId: string,
  rawText: string
): Promise<void> {
  const allowedChatId = getDefaultChatId()
  if (!allowedChatId || chatId !== allowedChatId) {
    await sendTelegramMessage(
      "Akses ditolak. Chat ID ini belum terdaftar sebagai petugas Perpustakaan UMKT.",
      chatId
    )
    return
  }

  const command = rawText.trim().split(/\s+/)[0]?.split("@")[0]?.toLowerCase()
  const service = await import("@/lib/library-service")

  switch (command) {
    case "/start":
    case "/help": {
      await sendTelegramMessage(
        [
          "<b>Bot Monitoring Perpustakaan UMKT</b>",
          "",
          "Perintah tersedia:",
          "/status — Ringkasan sensor DHT11, status ESP32, dan sirkulasi",
          "/mute — Senyapkan bunyi buzzer alarm lingkungan",
          "/unmute — Aktifkan kembali bunyi buzzer alarm",
          "/test — Bunyikan tes buzzer pada perangkat ESP32",
        ].join("\n"),
        chatId
      )
      break
    }

    case "/status": {
      const snap = service.getDashboardSnapshot()
      const tempText =
        snap.kpi.latest_temperature !== null
          ? `${snap.kpi.latest_temperature.toFixed(1)} °C`
          : "Belum ada data"
      const humText =
        snap.kpi.latest_humidity !== null
          ? `${snap.kpi.latest_humidity.toFixed(1)}% RH`
          : "Belum ada data"

      await sendTelegramMessage(
        [
          "<b>STATUS SISTEM PERPUSTAKAAN UMKT</b>",
          "",
          `Perangkat ESP32: <b>${snap.device.online ? "Online" : "Offline"}</b>`,
          `Mode aktif: <b>${snap.device.mode}</b>`,
          `Suhu ruang: <b>${tempText}</b> (batas ${snap.device.temp_threshold.toFixed(0)} °C)`,
          `Kelembapan: <b>${humText}</b> (batas ${snap.device.humidity_threshold.toFixed(0)}% RH)`,
          `Status lingkungan: <b>${snap.device.env_alert_active ? "BAHAYA" : "NORMAL"}</b>`,
          `Status buzzer: <b>${snap.device.mute_alarm ? "Disenyapkan" : "Aktif"}</b>`,
          "",
          `Pinjaman aktif: <b>${snap.kpi.active_loans}</b> (${snap.kpi.overdue_loans} terlambat)`,
          `Koleksi tersedia: <b>${snap.kpi.available_books}/${snap.kpi.total_books}</b> buku`,
        ].join("\n"),
        chatId
      )
      break
    }

    case "/mute": {
      service.updateDeviceControl({ mute_alarm: true }, "Telegram")
      await sendTelegramMessage(
        "Buzzer alarm lingkungan telah disenyapkan dari Telegram.",
        chatId
      )
      break
    }

    case "/unmute": {
      service.updateDeviceControl({ mute_alarm: false }, "Telegram")
      await sendTelegramMessage(
        "Buzzer alarm lingkungan telah diaktifkan kembali dari Telegram.",
        chatId
      )
      break
    }

    case "/test": {
      service.updateDeviceControl({ test_buzzer: true }, "Telegram")
      await sendTelegramMessage(
        "Perintah uji buzzer dikirim ke antrean ESP32. Buzzer akan berbunyi pada sinkronisasi berikutnya (<= 2 detik).",
        chatId
      )
      break
    }

    default: {
      await sendTelegramMessage(
        "Perintah tidak dikenali. Gunakan /status, /mute, /unmute, atau /test.",
        chatId
      )
      break
    }
  }
}

async function pollLoop(): Promise<void> {
  while (globalTelegram.__smartLibraryTelegramPolling) {
    const token = getBotToken()
    if (!token) {
      await new Promise((resolve) => setTimeout(resolve, 10000))
      continue
    }

    try {
      const offset = globalTelegram.__smartLibraryTelegramOffset ?? 0
      const url = new URL(`https://api.telegram.org/bot${token}/getUpdates`)
      url.searchParams.set("timeout", "25")
      url.searchParams.set("allowed_updates", JSON.stringify(["message"]))
      if (offset > 0) {
        url.searchParams.set("offset", String(offset))
      }

      const response = await fetch(url, {
        signal: AbortSignal.timeout(32000),
      })

      if (!response.ok) {
        await new Promise((resolve) => setTimeout(resolve, 5000))
        continue
      }

      const data = (await response.json()) as {
        ok?: boolean
        result?: TelegramUpdate[]
      }

      if (data.ok && Array.isArray(data.result)) {
        for (const update of data.result) {
          globalTelegram.__smartLibraryTelegramOffset = update.update_id + 1
          const text = update.message?.text
          const chatId = update.message?.chat?.id
          if (text && chatId !== undefined && text.trim().startsWith("/")) {
            await handleTelegramCommand(String(chatId), text).catch((err) => {
              console.error("[Telegram] Error handle command:", err)
            })
          }
        }
      }
    } catch (error) {
      if (error instanceof Error && error.name !== "TimeoutError") {
        console.warn("[Telegram] Polling terganggu, mencoba ulang:", error.message)
      }
      await new Promise((resolve) => setTimeout(resolve, 4000))
    }
  }
}

export function startTelegramPolling(): void {
  if (globalTelegram.__smartLibraryTelegramPolling) {
    return
  }

  if (!isTelegramConfigured()) {
    if (!globalTelegram.__smartLibraryTelegramWarnedMissing) {
      globalTelegram.__smartLibraryTelegramWarnedMissing = true
      console.info(
        "[Telegram] TELEGRAM_BOT_TOKEN atau TELEGRAM_CHAT_ID belum diisi; Long Polling nonaktif."
      )
    }
    return
  }

  globalTelegram.__smartLibraryTelegramPolling = true
  void pollLoop()
}
