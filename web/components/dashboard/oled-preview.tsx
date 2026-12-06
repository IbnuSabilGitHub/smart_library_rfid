"use client"

import { formatUidSpaced } from "@/components/dashboard/formatters"
import { Badge } from "@/components/ui/badge"
import type {
  BuzzerPattern,
  DeviceStateSnapshot,
  LedPattern,
} from "@/lib/types"

const LED_LABELS: Record<LedPattern, string> = {
  OFF: "Mati",
  GREEN_BLINK: "Hijau kedip",
  GREEN_SOLID: "Hijau nyala",
  RED_BLINK: "Merah kedip",
  RED_SOLID: "Merah nyala",
}

const BUZZER_LABELS: Record<BuzzerPattern, string> = {
  NONE: "Siaga",
  SHORT_1: "1x pendek",
  SHORT_2: "2x pendek",
  LONG_1: "1x panjang",
  FAST_3: "3x cepat",
}

interface OledPreviewProps {
  device: DeviceStateSnapshot
  latestTemperature: number | null
  latestHumidity: number | null
}

export function OledPreview({
  device,
  latestTemperature,
  latestHumidity,
}: OledPreviewProps) {
  const oledLineTop = `UMKT LIB  ${device.online ? "WIFI:OK" : "OFFLINE"}`
  const oledModeLine =
    device.mode === "REGISTRASI"
      ? device.registration_target === "MEMBER"
        ? `REG:KTP (${device.mode_remaining_seconds}s)`
        : device.registration_target === "BOOK"
          ? `REG:BUKU (${device.mode_remaining_seconds}s)`
          : `MODE:REGISTRASI (${device.mode_remaining_seconds}s)`
      : "MODE:TRANSAKSI"
  const oledTitleLine = device.last_oled_title ?? "Siap Memindai"
  const oledDetailLine =
    device.last_oled_detail ??
    (device.last_scanned_uid
      ? formatUidSpaced(device.last_scanned_uid)
      : "Tempel e-KTP / Buku")
  const oledEnvLine = `T:${
    latestTemperature !== null ? latestTemperature.toFixed(1) : "--.-"
  }C  RH:${latestHumidity !== null ? latestHumidity.toFixed(0) : "--"}%`

  return (
    <div className="flex flex-col gap-2.5">
      <div className="rounded-lg border border-oled-border bg-oled-surface p-3.5 font-mono text-xs text-oled-ink shadow-inner">
        <div className="flex items-center justify-between border-b border-oled-border pb-2 text-[11px] text-oled-muted">
          <span>{oledLineTop}</span>
          <span>{oledModeLine}</span>
        </div>
        <div className="flex flex-col gap-1 py-2.5">
          <div className="truncate text-sm font-semibold tracking-tight">
            {oledTitleLine}
          </div>
          <div className="truncate text-xs text-oled-muted">
            {oledDetailLine}
          </div>
        </div>
        <div className="flex items-center justify-between border-t border-oled-border pt-2 text-[11px] text-oled-muted tabular-nums">
          <span>{oledEnvLine}</span>
          <span>
            {device.env_alert_active
              ? device.mute_alarm
                ? "ALARM:MUTE"
                : "ALARM:ON"
              : "ALM:SIAGA"}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="outline">
          LED: {device.last_led ? LED_LABELS[device.last_led] : "Siaga"}
        </Badge>
        <Badge variant="outline">
          Buzzer:{" "}
          {device.mute_alarm
            ? "Disenyapkan"
            : device.last_buzzer
              ? BUZZER_LABELS[device.last_buzzer]
              : "Siaga"}
        </Badge>
        <Badge variant={device.telegram_configured ? "secondary" : "outline"}>
          Telegram: {device.telegram_configured ? "Terhubung" : "Mode lokal"}
        </Badge>
      </div>
    </div>
  )
}
