"use client"

import * as React from "react"
import {
  PulseIcon,
  SpeakerHighIcon,
  SpeakerSlashIcon,
  TelegramLogoIcon,
} from "@phosphor-icons/react"

import { useDashboard } from "@/components/dashboard/dashboard-provider"
import {
  formatDateTimeWita,
  formatTimeWita,
} from "@/components/dashboard/formatters"
import { OledPreview } from "@/components/dashboard/oled-preview"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { Slider } from "@/components/ui/slider"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

type DeviceModeOption = "TRANSAKSI" | "REG_MEMBER" | "REG_BOOK"

const TELEGRAM_COMMANDS = [
  {
    cmd: "/status",
    desc: "Cek suhu, kelembapan, status ESP32, dan ringkasan pinjaman aktif",
  },
  {
    cmd: "/mute",
    desc: "Senyapkan bunyi buzzer saat alarm lingkungan sedang aktif",
  },
  {
    cmd: "/unmute",
    desc: "Aktifkan kembali bunyi buzzer alarm lingkungan",
  },
  {
    cmd: "/test",
    desc: "Bunyikan tes buzzer pada perangkat ESP32",
  },
]

export function DeviceView() {
  const { snapshot, isControlling, sendDeviceControl } = useDashboard()
  const { kpi, device, telemetry } = snapshot

  const [humOverride, setHumOverride] = React.useState<number | null>(null)
  const [tempOverride, setTempOverride] = React.useState<number | null>(null)
  const [testingBuzzer, setTestingBuzzer] = React.useState(false)

  const humDraft = Math.min(80, humOverride ?? device.humidity_threshold)
  const tempDraft = tempOverride ?? device.temp_threshold

  const thresholdsDirty =
    Math.abs(humDraft - device.humidity_threshold) >= 0.1 ||
    Math.abs(tempDraft - device.temp_threshold) >= 0.1

  const activeModeOption: DeviceModeOption =
    device.mode === "REGISTRASI"
      ? device.registration_target === "BOOK"
        ? "REG_BOOK"
        : "REG_MEMBER"
      : "TRANSAKSI"

  async function handleModeChange(nextValues: string[]) {
    const selected = nextValues[0] as DeviceModeOption | undefined
    if (!selected || selected === activeModeOption) {
      return
    }

    if (selected === "TRANSAKSI") {
      await sendDeviceControl(
        { mode: "TRANSAKSI", registration_target: null },
        "Mode transaksi diaktifkan",
        "Perangkat kembali memproses peminjaman dan pengembalian."
      )
      return
    }

    const isMember = selected === "REG_MEMBER"
    await sendDeviceControl(
      { mode: "REGISTRASI", registration_target: isMember ? "MEMBER" : "BOOK" },
      isMember
        ? "Mode registrasi e-KTP aktif (60 detik)"
        : "Mode registrasi buku aktif (60 detik)",
      isMember
        ? "Tempelkan kartu e-KTP anggota pada pembaca RFID-RC522."
        : "Tempelkan stiker RFID buku pada pembaca RFID-RC522."
    )
  }

  async function handleTestBuzzer() {
    setTestingBuzzer(true)
    try {
      await sendDeviceControl(
        { test_buzzer: true },
        "Perintah uji buzzer dikirim",
        "ESP32 akan membunyikan buzzer pada sinkronisasi berikutnya."
      )
    } finally {
      setTestingBuzzer(false)
    }
  }

  async function handleSaveThresholds(event: React.FormEvent) {
    event.preventDefault()
    const ok = await sendDeviceControl(
      {
        humidity_threshold: humDraft,
        temp_threshold: tempDraft,
      },
      "Ambang batas alarm disimpan",
      `Batas baru: ${humDraft.toFixed(0)}% RH dan ${tempDraft.toFixed(0)} °C.`
    )
    if (ok) {
      setHumOverride(null)
      setTempOverride(null)
    }
  }

  async function handleResetDefaults() {
    setHumOverride(70)
    setTempOverride(35)
    const ok = await sendDeviceControl(
      {
        humidity_threshold: 70,
        temp_threshold: 35,
      },
      "Ambang batas dikembalikan ke bawaan",
      "Kelembapan 70% RH dan suhu 35 °C."
    )
    if (ok) {
      setHumOverride(null)
      setTempOverride(null)
    }
  }

  const recentTelemetry = [...telemetry].reverse().slice(0, 15)

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left (5 cols): Hardware twin + Telegram bot reference */}
        <div className="flex flex-col gap-6 lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle>Pratinjau OLED 0.96&quot; ESP32</CardTitle>
              <CardDescription>
                Terakhir terlihat:{" "}
                {device.last_seen_at
                  ? formatDateTimeWita(device.last_seen_at)
                  : "Belum terhubung"}
              </CardDescription>
              <CardAction>
                <Badge variant={device.online ? "default" : "outline"}>
                  {device.online ? "Online" : "Offline"}
                </Badge>
              </CardAction>
            </CardHeader>
            <CardContent>
              <OledPreview
                device={device}
                latestTemperature={kpi.latest_temperature}
                latestHumidity={kpi.latest_humidity}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TelegramLogoIcon className="size-4 text-primary" />
                Integrasi Bot Telegram
              </CardTitle>
              <CardDescription>
                Long Polling aktif untuk notifikasi bahaya dan keterlambatan
              </CardDescription>
              <CardAction>
                <Badge
                  variant={device.telegram_configured ? "default" : "outline"}
                >
                  {device.telegram_configured ? "Terhubung" : "Mode lokal"}
                </Badge>
              </CardAction>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col gap-2.5 text-sm">
                {TELEGRAM_COMMANDS.map((item) => (
                  <div
                    key={item.cmd}
                    className="flex items-start gap-3 rounded-lg border border-border/70 bg-muted/30 px-3 py-2"
                  >
                    <code className="shrink-0 font-mono text-xs font-semibold text-primary">
                      {item.cmd}
                    </code>
                    <span className="text-xs text-muted-foreground">
                      {item.desc}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right (7 cols): Remote control & alarm thresholds */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Kendali jarak jauh &amp; ambang batas alarm</CardTitle>
            <CardDescription>
              Pengaturan disinkronkan ke ESP32 setiap 2 detik melalui endpoint
              REST
            </CardDescription>
          </CardHeader>
          <CardContent className="gap-5">
            <FieldGroup className="gap-4">
              <Field>
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel>Mode pembacaan RFID</FieldLabel>
                  {device.mode === "REGISTRASI" ? (
                    <Badge variant="default" className="tabular-nums">
                      Aktif {device.mode_remaining_seconds} dtk
                    </Badge>
                  ) : null}
                </div>
                <ToggleGroup
                  variant="outline"
                  spacing={0}
                  value={[activeModeOption]}
                  onValueChange={handleModeChange}
                  disabled={isControlling}
                  className="w-full"
                >
                  <ToggleGroupItem value="TRANSAKSI" className="flex-1">
                    Transaksi
                  </ToggleGroupItem>
                  <ToggleGroupItem value="REG_MEMBER" className="flex-1">
                    Reg. e-KTP
                  </ToggleGroupItem>
                  <ToggleGroupItem value="REG_BOOK" className="flex-1">
                    Reg. Buku
                  </ToggleGroupItem>
                </ToggleGroup>
                <FieldDescription>
                  Mode registrasi otomatis kembali ke mode transaksi setelah 60
                  detik.
                </FieldDescription>
              </Field>

              <Field orientation="horizontal">
                <div className="flex flex-1 flex-col gap-0.5">
                  <FieldLabel htmlFor="device-mute-alarm-switch">
                    Senyapkan buzzer alarm
                  </FieldLabel>
                  <FieldDescription>
                    Menghentikan suara buzzer di ESP32 saat kondisi suhu atau
                    kelembapan berada di zona bahaya.
                  </FieldDescription>
                </div>
                <Switch
                  id="device-mute-alarm-switch"
                  checked={device.mute_alarm}
                  disabled={isControlling}
                  onCheckedChange={(checked) => {
                    void sendDeviceControl(
                      { mute_alarm: checked },
                      checked
                        ? "Buzzer alarm disenyapkan"
                        : "Buzzer alarm diaktifkan"
                    )
                  }}
                />
              </Field>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleTestBuzzer}
                  disabled={isControlling || testingBuzzer}
                >
                  {testingBuzzer ? (
                    <Spinner data-icon="inline-start" />
                  ) : device.mute_alarm ? (
                    <SpeakerSlashIcon data-icon="inline-start" />
                  ) : (
                    <SpeakerHighIcon data-icon="inline-start" />
                  )}
                  Uji buzzer
                </Button>
                {device.test_buzzer_pending ? (
                  <Badge variant="secondary">Menunggu sinkronisasi ESP32</Badge>
                ) : null}
              </div>
            </FieldGroup>

            <Separator />

            <form onSubmit={handleSaveThresholds}>
              <FieldGroup className="gap-4">
                <Field>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor="device-humidity-threshold">
                      Ambang batas kelembapan (% RH)
                    </FieldLabel>
                    <Input
                      id="device-humidity-threshold"
                      type="number"
                      min={30}
                      max={80}
                      step={1}
                      value={humDraft}
                      onChange={(e) => {
                        const parsed = Number(e.target.value)
                        if (Number.isFinite(parsed)) {
                          setHumOverride(parsed)
                        }
                      }}
                      className="h-8 w-20 text-right tabular-nums"
                    />
                  </div>
                  <Slider
                    min={30}
                    max={80}
                    step={1}
                    value={Number.isFinite(humDraft) ? humDraft : 70}
                    onValueChange={(next) => {
                      setHumOverride(Array.isArray(next) ? next[0] : next)
                    }}
                    aria-label="Ambang batas kelembapan"
                  />
                  <FieldDescription>
                    Rentang ukur sensor DHT11 adalah 20–80% RH (batas maks. 80%).
                    Histeresis pemulihan otomatis sebesar -2% RH sebelum status
                    kembali normal.
                  </FieldDescription>
                </Field>

                <Field>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor="device-temp-threshold">
                      Ambang batas suhu (°C)
                    </FieldLabel>
                    <Input
                      id="device-temp-threshold"
                      type="number"
                      min={15}
                      max={50}
                      step={1}
                      value={tempDraft}
                      onChange={(e) => {
                        const parsed = Number(e.target.value)
                        if (Number.isFinite(parsed)) {
                          setTempOverride(parsed)
                        }
                      }}
                      className="h-8 w-20 text-right tabular-nums"
                    />
                  </div>
                  <Slider
                    min={15}
                    max={50}
                    step={1}
                    value={Number.isFinite(tempDraft) ? tempDraft : 35}
                    onValueChange={(next) => {
                      setTempOverride(Array.isArray(next) ? next[0] : next)
                    }}
                    aria-label="Ambang batas suhu"
                  />
                  <FieldDescription>
                    Histeresis pemulihan otomatis sebesar -1 °C sebelum status
                    kembali normal.
                  </FieldDescription>
                </Field>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Button
                    type="submit"
                    disabled={!thresholdsDirty || isControlling}
                  >
                    {isControlling ? <Spinner data-icon="inline-start" /> : null}
                    Simpan batas
                  </Button>
                  {device.humidity_threshold !== 70 ||
                  device.temp_threshold !== 35 ||
                  humDraft !== 70 ||
                  tempDraft !== 35 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={handleResetDefaults}
                      disabled={isControlling}
                    >
                      Reset bawaan (70% / 35°C)
                    </Button>
                  ) : null}
                </div>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Telemetry Log Table */}
      <Card>
        <CardHeader>
          <CardTitle>Riwayat pembacaan sensor DHT11</CardTitle>
          <CardDescription>
            15 sampel pembacaan suhu dan kelembapan terbaru dari ESP32
          </CardDescription>
        </CardHeader>
        <CardContent>
          {recentTelemetry.length === 0 ? (
            <Empty className="min-h-44 border border-dashed">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <PulseIcon />
                </EmptyMedia>
                <EmptyTitle>Belum ada data telemetri</EmptyTitle>
                <EmptyDescription>
                  Data suhu dan kelembapan akan muncul di sini setelah ESP32
                  mengirim telemetri ke server.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-32">Waktu</TableHead>
                  <TableHead>Suhu (°C)</TableHead>
                  <TableHead>Kelembapan (% RH)</TableHead>
                  <TableHead>Status lingkungan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentTelemetry.map((point) => (
                  <TableRow key={point.id}>
                    <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                      {formatTimeWita(point.recorded_at)}
                    </TableCell>
                    <TableCell className="font-medium tabular-nums">
                      {point.temperature.toFixed(1)} °C
                    </TableCell>
                    <TableCell className="font-medium tabular-nums">
                      {point.humidity.toFixed(1)}% RH
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={point.is_alert ? "destructive" : "secondary"}
                      >
                        {point.is_alert ? "Bahaya" : "Normal"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
