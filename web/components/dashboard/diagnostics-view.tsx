"use client"

import * as React from "react"
import {
  ClockCountdownIcon,
  CpuIcon,
  PulseIcon,
  SpeakerHighIcon,
  SpeakerSlashIcon,
  TelegramLogoIcon,
  TrashIcon,
  WrenchIcon,
} from "@phosphor-icons/react"

import { useDashboard } from "@/components/dashboard/dashboard-provider"
import {
  formatDateShortWita,
  formatDateTimeWita,
  formatTimeWita,
  formatUidSpaced,
} from "@/components/dashboard/formatters"
import { OledPreview } from "@/components/dashboard/oled-preview"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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
import { Separator } from "@/components/ui/separator"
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
import { toast } from "@/components/ui/toast"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { LoanRecord } from "@/lib/types"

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

export function DiagnosticsView() {
  const { snapshot, isControlling, sendDeviceControl, refreshNow } =
    useDashboard()
  const { kpi, device, telemetry, loans } = snapshot

  const [testingBuzzer, setTestingBuzzer] = React.useState(false)
  const [busyLoanId, setBusyLoanId] = React.useState<number | null>(null)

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

  async function handleClearRegCapture() {
    await sendDeviceControl(
      { clear_reg_capture: true },
      "Cache UID registrasi dibersihkan",
      "Slot reg_captured_uid telah dikosongkan."
    )
  }

  async function handleSimulateOverdue(loan: LoanRecord) {
    setBusyLoanId(loan.id)
    try {
      const response = await fetch(`/api/loans/${loan.id}/simulate-overdue`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days: 3 }),
      })
      const data = (await response.json()) as {
        ok?: boolean
        message?: string
      }

      if (!response.ok || !data.ok) {
        toast.add({
          type: "error",
          title: "Simulasi gagal",
          description: data.message ?? "Tidak dapat mengubah jatuh tempo.",
        })
        return
      }

      toast.add({
        type: "warning",
        title: "Jatuh tempo dimundurkan 3 hari",
        description: `Tap tag "${loan.book_judul}" di RFID-RC522 untuk menguji alarm dan notifikasi keterlambatan.`,
      })
      await refreshNow(false)
    } catch {
      toast.add({
        type: "error",
        title: "Koneksi gagal",
        description:
          "Tidak dapat terhubung ke server. Periksa koneksi jaringan Anda.",
      })
    } finally {
      setBusyLoanId(null)
    }
  }

  const activeLoans = loans.filter((l) => l.status === "DIPINJAM")
  const recentTelemetry = [...telemetry].reverse().slice(0, 15)

  return (
    <div className="flex flex-col gap-6">
      <Alert>
        <WrenchIcon />
        <AlertTitle>Panel khusus teknisi, pengujian alat, dan demo</AlertTitle>
        <AlertDescription>
          Gunakan menu utama untuk operasional perpustakaan sehari-hari. Halaman
          ini menyediakan pratinjau layar OLED ESP32, uji buzzer, simulasi
          keterlambatan, perintah Telegram, dan log mentah sensor DHT11.
        </AlertDescription>
      </Alert>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left (5 cols): Hardware twin + Telegram commands */}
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
            <CardContent className="gap-4">
              <OledPreview
                device={device}
                latestTemperature={kpi.latest_temperature}
                latestHumidity={kpi.latest_humidity}
              />

              <Separator />

              <div className="flex flex-col gap-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">
                    Sinkronisasi server
                  </span>
                  <span className="font-mono tabular-nums">
                    {formatTimeWita(snapshot.generated_at)} WITA
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">UID terakhir</span>
                  <span className="font-mono font-medium">
                    {formatUidSpaced(device.last_scanned_uid)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">
                    Tipe tag &amp; SAK terakhir
                  </span>
                  <span className="font-mono">
                    {device.last_scanned_tag_type ?? "—"}
                    {device.last_scanned_sak
                      ? ` (${device.last_scanned_sak})`
                      : ""}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">
                    Cache UID registrasi
                  </span>
                  <span className="font-mono">
                    {device.reg_captured_uid
                      ? `${formatUidSpaced(device.reg_captured_uid)} (${device.reg_captured_target ?? "—"})`
                      : "Kosong"}
                  </span>
                </div>
              </div>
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

        {/* Right (7 cols): Manual device control + Overdue demo simulator */}
        <div className="flex flex-col gap-6 lg:col-span-7">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CpuIcon className="size-4 text-primary" />
                Kontrol manual perangkat &amp; uji buzzer
              </CardTitle>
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
                    Mode registrasi otomatis kembali ke mode transaksi setelah
                    60 detik.
                  </FieldDescription>
                </Field>

                <Field orientation="horizontal">
                  <div className="flex flex-1 flex-col gap-0.5">
                    <FieldLabel htmlFor="diag-mute-alarm-switch">
                      Senyapkan buzzer alarm
                    </FieldLabel>
                    <FieldDescription>
                      Menghentikan suara buzzer di ESP32 saat kondisi suhu atau
                      kelembapan berada di zona bahaya.
                    </FieldDescription>
                  </div>
                  <Switch
                    id="diag-mute-alarm-switch"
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

                  {device.reg_captured_uid ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleClearRegCapture}
                      disabled={isControlling}
                    >
                      <TrashIcon data-icon="inline-start" />
                      Bersihkan cache UID
                    </Button>
                  ) : null}

                  {device.test_buzzer_pending ? (
                    <Badge variant="secondary">
                      Menunggu sinkronisasi ESP32
                    </Badge>
                  ) : null}
                </div>
              </FieldGroup>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ClockCountdownIcon className="size-4 text-primary" />
                Simulasi keterlambatan (Uji &amp; Demo)
              </CardTitle>
              <CardDescription>
                Mundurkan jatuh tempo pinjaman aktif sebesar 3 hari untuk
                menguji alarm keterlambatan dan notifikasi Telegram saat demo.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {activeLoans.length === 0 ? (
                <Empty className="min-h-44 border border-dashed">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <ClockCountdownIcon />
                    </EmptyMedia>
                    <EmptyTitle>Tidak ada pinjaman aktif</EmptyTitle>
                    <EmptyDescription>
                      Lakukan minimal 1 transaksi peminjaman melalui pembaca
                      RFID untuk menguji skenario keterlambatan.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
              <div className="divide-y divide-border rounded-lg border border-border/80">
                {activeLoans.map((loan) => {
                  const isBusy = busyLoanId === loan.id
                  return (
                    <div
                      key={loan.id}
                      className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium">
                            {loan.book_judul}
                          </span>
                          <Badge
                            variant={
                              loan.is_overdue ? "destructive" : "default"
                            }
                          >
                            {loan.is_overdue
                              ? `Terlambat ${loan.overdue_days} hr`
                              : "Dipinjam"}
                          </Badge>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {loan.member_nama} ({loan.member_nim}) — jatuh tempo{" "}
                          {formatDateShortWita(loan.due_at)}
                        </span>
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isBusy || loan.is_overdue}
                        className="w-fit shrink-0"
                        title={
                          loan.is_overdue
                            ? "Pinjaman ini sudah berstatus terlambat"
                            : "Mundurkan jatuh tempo 3 hari"
                        }
                        onClick={() => handleSimulateOverdue(loan)}
                      >
                        {isBusy ? (
                          <Spinner data-icon="inline-start" />
                        ) : (
                          <ClockCountdownIcon data-icon="inline-start" />
                        )}
                        Simulasi terlambat (-3 hr)
                      </Button>
                    </div>
                  )
                })}
              </div>
              )}
            </CardContent>
          </Card>
        </div>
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
