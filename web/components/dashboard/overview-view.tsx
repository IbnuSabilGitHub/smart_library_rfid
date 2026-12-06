"use client"

import Link from "next/link"
import dynamic from "next/dynamic"
import {
  BellRingingIcon,
  BooksIcon,
  DropIcon,
  SlidersHorizontalIcon,
  SpeakerHighIcon,
  SpeakerSlashIcon,
  ThermometerIcon,
} from "@phosphor-icons/react"

import { useDashboard } from "@/components/dashboard/dashboard-provider"
import {
  formatDateShortWita,
  formatDateTimeWita,
  formatTimeWita,
  formatUidSpaced,
} from "@/components/dashboard/formatters"
import { OledPreview } from "@/components/dashboard/oled-preview"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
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
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { ActivityCategory } from "@/lib/types"

type QuickModeOption = "TRANSAKSI" | "REG_MEMBER" | "REG_BOOK"

const TelemetryChart = dynamic(
  () =>
    import("@/components/dashboard/telemetry-chart").then(
      (mod) => mod.TelemetryChart
    ),
  {
    ssr: false,
    loading: () => <Skeleton className="h-72 w-full rounded-lg lg:h-[348px]" />,
  }
)

const ACTIVITY_LABELS: Record<
  ActivityCategory,
  { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
> = {
  BORROW: { label: "Pinjam", variant: "default" },
  RETURN: { label: "Kembali", variant: "secondary" },
  LATE_RETURN: { label: "Terlambat", variant: "destructive" },
  DENIED: { label: "Ditolak", variant: "destructive" },
  REGISTER: { label: "Registrasi", variant: "outline" },
  ALERT: { label: "Alarm", variant: "destructive" },
  RECOVERY: { label: "Normal", variant: "secondary" },
  CONTROL: { label: "Kendali", variant: "outline" },
}

export function OverviewView() {
  const { snapshot, isControlling, sendDeviceControl } = useDashboard()
  const { kpi, device, telemetry, activities, loans } = snapshot

  const latestHumidity = kpi.latest_humidity
  const latestTemp = kpi.latest_temperature
  const humidityDanger =
    latestHumidity !== null && latestHumidity >= device.humidity_threshold
  const tempDanger =
    latestTemp !== null && latestTemp >= device.temp_threshold

  const recentActivities = activities.slice(0, 7)
  const activeLoans = loans.filter((loan) => loan.status === "DIPINJAM")

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left (7 cols): Climate gauges & Recharts trend */}
        <Card className="lg:col-span-7 xl:col-span-8">
          <CardHeader>
            <CardTitle>Monitor iklim ruang koleksi</CardTitle>
            <CardDescription>
              Pembacaan sensor DHT11 setiap 5 detik
              {kpi.latest_recorded_at
                ? ` (terakhir ${formatTimeWita(kpi.latest_recorded_at)} WITA)`
                : ""}
            </CardDescription>
            <CardAction>
              <Badge
                variant={device.env_alert_active ? "destructive" : "secondary"}
              >
                {device.env_alert_active ? "Status: Bahaya" : "Status: Normal"}
              </Badge>
            </CardAction>
          </CardHeader>
          <CardContent className="gap-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2.5 rounded-lg border border-border/80 bg-muted/35 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                    <DropIcon className="size-4 text-chart-1" />
                    Kelembapan relatif
                  </span>
                  <Badge variant={humidityDanger ? "destructive" : "outline"}>
                    {humidityDanger
                      ? "Melewati batas"
                      : `Batas >= ${device.humidity_threshold.toFixed(0)}%`}
                  </Badge>
                </div>
                <div className="flex items-baseline gap-1.5 font-heading text-3xl font-semibold tracking-tight tabular-nums">
                  {latestHumidity !== null ? latestHumidity.toFixed(1) : "—"}
                  <span className="text-base font-normal text-muted-foreground">
                    % RH
                  </span>
                </div>
                <Progress
                  value={
                    latestHumidity !== null ? Math.min(latestHumidity, 100) : 0
                  }
                  aria-label="Kelembapan relatif"
                  className={
                    humidityDanger
                      ? "**:data-[slot=progress-indicator]:bg-destructive"
                      : undefined
                  }
                />
              </div>

              <div className="flex flex-col gap-2.5 rounded-lg border border-border/80 bg-muted/35 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                    <ThermometerIcon className="size-4 text-chart-2" />
                    Suhu ruangan
                  </span>
                  <Badge variant={tempDanger ? "destructive" : "outline"}>
                    {tempDanger
                      ? "Melewati batas"
                      : `Batas >= ${device.temp_threshold.toFixed(0)} °C`}
                  </Badge>
                </div>
                <div className="flex items-baseline gap-1.5 font-heading text-3xl font-semibold tracking-tight tabular-nums">
                  {latestTemp !== null ? latestTemp.toFixed(1) : "—"}
                  <span className="text-base font-normal text-muted-foreground">
                    °C
                  </span>
                </div>
                <Progress
                  value={
                    latestTemp !== null
                      ? Math.min(Math.max((latestTemp / 50) * 100, 0), 100)
                      : 0
                  }
                  aria-label="Suhu ruangan"
                  className={
                    tempDanger
                      ? "**:data-[slot=progress-indicator]:bg-destructive"
                      : undefined
                  }
                />
              </div>
            </div>

            <Separator />

            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>Riwayat 30 pembacaan terakhir</span>
                <span>Garis putus-putus menandakan ambang batas alarm</span>
              </div>
              <TelemetryChart
                data={telemetry}
                humidityThreshold={device.humidity_threshold}
                tempThreshold={device.temp_threshold}
              />
            </div>
          </CardContent>
        </Card>

        {/* Right (5 cols / 4 cols on xl): Hardware twin & operational details */}
        <Card className="lg:col-span-5 xl:col-span-4">
          <CardHeader>
            <CardTitle>Status perangkat ESP32</CardTitle>
            <CardDescription>
              Pratinjau OLED 0.96&quot; dan kontrol cepat aktuator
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
              latestTemperature={latestTemp}
              latestHumidity={latestHumidity}
            />

            <Separator />

            <div className="flex flex-col gap-2.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Mode pembacaan</span>
                <Badge
                  variant={
                    device.mode === "REGISTRASI" ? "default" : "secondary"
                  }
                >
                  {device.mode === "REGISTRASI"
                    ? device.registration_target === "MEMBER"
                      ? `Reg. e-KTP (${device.mode_remaining_seconds} dtk)`
                      : device.registration_target === "BOOK"
                        ? `Reg. Buku (${device.mode_remaining_seconds} dtk)`
                        : `Registrasi (${device.mode_remaining_seconds} dtk)`
                    : "Transaksi"}
                </Badge>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Ambang batas aktif</span>
                <span className="font-mono text-xs font-medium tabular-nums">
                  {device.humidity_threshold.toFixed(0)}% RH /{" "}
                  {device.temp_threshold.toFixed(0)} °C
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Status buzzer</span>
                <span className="font-medium">
                  {device.mute_alarm
                    ? "Disenyapkan"
                    : device.env_alert_active
                      ? "Alarm aktif"
                      : "Siaga"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">UID terakhir</span>
                <span className="font-mono text-xs font-medium">
                  {formatUidSpaced(device.last_scanned_uid)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Terakhir terlihat</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {formatDateTimeWita(device.last_seen_at)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Bot Telegram</span>
                <span className="text-xs font-medium">
                  {device.telegram_configured ? "Terhubung" : "Mode lokal"}
                </span>
              </div>
            </div>

            <Separator />

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-muted-foreground">
                  Ubah mode cepat
                </span>
                {device.mode === "REGISTRASI" ? (
                  <span className="font-mono text-primary tabular-nums">
                    Sisa {device.mode_remaining_seconds} dtk
                  </span>
                ) : null}
              </div>
              <ToggleGroup
                variant="outline"
                spacing={0}
                value={[
                  device.mode === "REGISTRASI"
                    ? device.registration_target === "BOOK"
                      ? "REG_BOOK"
                      : "REG_MEMBER"
                    : "TRANSAKSI",
                ]}
                disabled={isControlling}
                className="w-full"
                onValueChange={(nextValues) => {
                  const selected = nextValues[0] as QuickModeOption | undefined
                  const currentOption: QuickModeOption =
                    device.mode === "REGISTRASI"
                      ? device.registration_target === "BOOK"
                        ? "REG_BOOK"
                        : "REG_MEMBER"
                      : "TRANSAKSI"
                  if (!selected || selected === currentOption) {
                    return
                  }
                  if (selected === "TRANSAKSI") {
                    void sendDeviceControl(
                      { mode: "TRANSAKSI", registration_target: null },
                      "Mode transaksi diaktifkan"
                    )
                    return
                  }
                  const isMember = selected === "REG_MEMBER"
                  void sendDeviceControl(
                    {
                      mode: "REGISTRASI",
                      registration_target: isMember ? "MEMBER" : "BOOK",
                    },
                    isMember
                      ? "Mode registrasi e-KTP aktif (60 detik)"
                      : "Mode registrasi buku aktif (60 detik)"
                  )
                }}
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
            </div>
          </CardContent>
          <CardFooter className="mt-auto flex-wrap gap-2 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isControlling}
              onClick={() =>
                sendDeviceControl(
                  { test_buzzer: true },
                  "Perintah uji buzzer dikirim",
                  "ESP32 akan membunyikan buzzer pada sinkronisasi berikutnya."
                )
              }
            >
              {isControlling ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <SpeakerHighIcon data-icon="inline-start" />
              )}
              Uji buzzer
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isControlling}
              onClick={() => {
                const nextMute = !device.mute_alarm
                void sendDeviceControl(
                  { mute_alarm: nextMute },
                  nextMute
                    ? "Buzzer alarm disenyapkan"
                    : "Buzzer alarm diaktifkan"
                )
              }}
            >
              {device.mute_alarm ? (
                <SpeakerHighIcon data-icon="inline-start" />
              ) : (
                <SpeakerSlashIcon data-icon="inline-start" />
              )}
              {device.mute_alarm ? "Aktifkan alarm" : "Senyapkan alarm"}
            </Button>

            <Button
              variant="secondary"
              size="sm"
              render={<Link href="/perangkat" />}
              nativeButton={false}
            >
              <SlidersHorizontalIcon data-icon="inline-start" />
              Atur perangkat
            </Button>
          </CardFooter>
        </Card>
      </div>

      {/* Horizontal Collection Summary Strip */}
      <div className="grid grid-cols-2 gap-4 rounded-xl border border-border bg-card px-5 py-4 md:flex md:items-center md:justify-between">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">Anggota e-KTP</span>
          <span className="font-heading text-2xl font-semibold tabular-nums">
            {kpi.total_members}
          </span>
        </div>

        <Separator orientation="vertical" className="hidden h-10 md:block" />

        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">Koleksi buku</span>
          <div className="flex items-baseline gap-2">
            <span className="font-heading text-2xl font-semibold tabular-nums">
              {kpi.total_books}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {kpi.available_books} tersedia
            </span>
          </div>
        </div>

        <Separator orientation="vertical" className="hidden h-10 md:block" />

        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">Sedang dipinjam</span>
          <span className="font-heading text-2xl font-semibold tabular-nums">
            {kpi.active_loans}
          </span>
        </div>

        <Separator orientation="vertical" className="hidden h-10 md:block" />

        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">
            Melewati jatuh tempo
          </span>
          <div className="flex items-center gap-2">
            <span className="font-heading text-2xl font-semibold tabular-nums">
              {kpi.overdue_loans}
            </span>
            {kpi.overdue_loans > 0 ? (
              <Badge variant="destructive">Perlu perhatian</Badge>
            ) : (
              <Badge variant="secondary">Terkendali</Badge>
            )}
          </div>
        </div>
      </div>

      {/* Bottom 12-col split: Recent Activity + Active Loans */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <CardHeader>
            <CardTitle>Aktivitas terkini</CardTitle>
            <CardDescription>
              Pemindaian kartu e-KTP, sirkulasi buku, peringatan iklim, dan
              kendali alat
            </CardDescription>
            <CardAction>
              <Button
                variant="outline"
                size="sm"
                render={<Link href="/sirkulasi" />}
                nativeButton={false}
              >
                Lihat sirkulasi
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            {recentActivities.length === 0 ? (
              <Empty className="min-h-44 border border-dashed">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <BellRingingIcon />
                  </EmptyMedia>
                  <EmptyTitle>Belum ada aktivitas tercatat</EmptyTitle>
                  <EmptyDescription>
                    Tempelkan e-KTP atau tag buku pada modul RFID-RC522 untuk melihat
                    log transaksi secara langsung.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-24">Waktu</TableHead>
                    <TableHead className="w-24">Kategori</TableHead>
                    <TableHead>Peristiwa</TableHead>
                    <TableHead>Keterangan</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentActivities.map((activity) => {
                    const meta = ACTIVITY_LABELS[activity.category]
                    return (
                      <TableRow key={activity.id}>
                        <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                          {formatTimeWita(activity.created_at)}
                        </TableCell>
                        <TableCell>
                          <Badge variant={meta.variant}>{meta.label}</Badge>
                        </TableCell>
                        <TableCell className="font-medium">
                          {activity.title}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {activity.detail}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-5">
          <CardHeader>
            <CardTitle>Pinjaman aktif ({activeLoans.length})</CardTitle>
            <CardDescription>
              Daftar buku yang sedang berada di tangan peminjam
            </CardDescription>
            <CardAction>
              <Button
                variant="outline"
                size="sm"
                render={<Link href="/sirkulasi" />}
                nativeButton={false}
              >
                Kelola
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            {activeLoans.length === 0 ? (
              <Empty className="min-h-44 border border-dashed">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <BooksIcon />
                  </EmptyMedia>
                  <EmptyTitle>Semua buku berada di rak</EmptyTitle>
                  <EmptyDescription>
                    Saat ini tidak ada buku yang sedang dipinjam anggota.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Buku &amp; peminjam</TableHead>
                    <TableHead>Jatuh tempo</TableHead>
                    <TableHead className="text-right">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {activeLoans.slice(0, 6).map((loan) => (
                    <TableRow key={loan.id}>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <span className="font-medium">{loan.book_judul}</span>
                          <span className="text-xs text-muted-foreground">
                            {loan.member_nama} ({loan.book_kode_rak})
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground tabular-nums">
                        {formatDateShortWita(loan.due_at)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge
                          variant={loan.is_overdue ? "destructive" : "default"}
                        >
                          {loan.is_overdue
                            ? `Lewat ${loan.overdue_days} hr`
                            : "Aktif"}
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
    </div>
  )
}
