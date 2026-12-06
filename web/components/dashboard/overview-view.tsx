"use client"

import dynamic from "next/dynamic"
import Link from "next/link"
import {
  BellRingingIcon,
  BookOpenIcon,
  BooksIcon,
  DropIcon,
  SlidersHorizontalIcon,
  ThermometerIcon,
  UserPlusIcon,
} from "@phosphor-icons/react"

import { useDashboard } from "@/components/dashboard/dashboard-provider"
import {
  formatDateShortWita,
  formatTimeShortWita,
  formatTimeWita,
} from "@/components/dashboard/formatters"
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { ActivityCategory } from "@/lib/types"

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
  BORROW: { label: "Dipinjam", variant: "default" },
  RETURN: { label: "Dikembalikan", variant: "secondary" },
  LATE_RETURN: { label: "Terlambat", variant: "destructive" },
  DENIED: { label: "Ditolak", variant: "destructive" },
  REGISTER: { label: "Pendaftaran", variant: "outline" },
  ALERT: { label: "Peringatan", variant: "destructive" },
  RECOVERY: { label: "Kembali aman", variant: "secondary" },
  CONTROL: { label: "Pengaturan", variant: "outline" },
}

export function OverviewView() {
  const { snapshot } = useDashboard()
  const { kpi, device, telemetry, activities, loans } = snapshot

  const latestHumidity = kpi.latest_humidity
  const latestTemp = kpi.latest_temperature
  const humidityDanger =
    latestHumidity !== null && latestHumidity >= device.humidity_threshold
  const tempDanger =
    latestTemp !== null && latestTemp >= device.temp_threshold

  const recentActivities = activities.slice(0, 8)
  const sortedActiveLoans = loans
    .filter((loan) => loan.status === "DIPINJAM")
    .sort((a, b) => {
      if (a.is_overdue !== b.is_overdue) {
        return Number(b.is_overdue) - Number(a.is_overdue)
      }
      return Date.parse(a.due_at) - Date.parse(b.due_at)
    })

  return (
    <div className="flex flex-col gap-6">
      {/* Top Scannable Summary Strip */}
      <div className="grid grid-cols-2 gap-4 rounded-xl border border-border bg-card px-5 py-4 md:flex md:items-center md:justify-between">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">Sedang dipinjam</span>
          <div className="flex items-baseline gap-2">
            <span className="font-heading text-2xl font-semibold tabular-nums">
              {kpi.active_loans}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              dari {kpi.total_books} buku
            </span>
          </div>
        </div>

        <Separator orientation="vertical" className="hidden h-10 md:block" />

        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">
            Lewat jatuh tempo
          </span>
          <div className="flex items-center gap-2">
            <span className="font-heading text-2xl font-semibold tabular-nums">
              {kpi.overdue_loans}
            </span>
            <Badge variant={kpi.overdue_loans > 0 ? "destructive" : "secondary"}>
              {kpi.overdue_loans > 0 ? "Perlu perhatian" : "Aman"}
            </Badge>
          </div>
        </div>

        <Separator orientation="vertical" className="hidden h-10 md:block" />

        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">
            Anggota terdaftar
          </span>
          <div className="flex items-baseline gap-2">
            <span className="font-heading text-2xl font-semibold tabular-nums">
              {kpi.total_members}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              Maks. {device.max_active_loans} buku
            </span>
          </div>
        </div>

        <Separator orientation="vertical" className="hidden h-10 md:block" />

        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">Kondisi ruangan</span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-heading text-lg font-semibold tabular-nums sm:text-xl">
              {latestTemp !== null && latestHumidity !== null
                ? `${latestTemp.toFixed(1)} °C / ${latestHumidity.toFixed(0)}%`
                : "Belum ada data"}
            </span>
            <Badge
              variant={device.env_alert_active ? "destructive" : "secondary"}
            >
              {device.env_alert_active ? "Waspada" : "Aman"}
            </Badge>
          </div>
        </div>
      </div>

      {/* Main Split: Room Condition + Active Loans */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7 xl:col-span-8">
          <CardHeader>
            <CardTitle>Kondisi ruang buku</CardTitle>
            <CardDescription>
              Pantauan suhu dan kelembapan ruang penyimpanan koleksi
              {kpi.latest_recorded_at
                ? ` (diperbarui ${formatTimeShortWita(kpi.latest_recorded_at)} WITA)`
                : ""}
            </CardDescription>
            <CardAction>
              <div className="flex items-center gap-2">
                <Badge
                  variant={device.env_alert_active ? "destructive" : "secondary"}
                >
                  {device.env_alert_active ? "Perlu perhatian" : "Kondisi aman"}
                </Badge>
                <Button
                  variant="outline"
                  size="sm"
                  render={<Link href="/pengaturan" />}
                  nativeButton={false}
                >
                  <SlidersHorizontalIcon data-icon="inline-start" />
                  <span className="hidden sm:inline">Atur batas</span>
                </Button>
              </div>
            </CardAction>
          </CardHeader>
          <CardContent className="gap-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2.5 rounded-lg border border-border/80 bg-muted/35 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                    <DropIcon className="size-4 text-chart-1" />
                    Kelembapan
                  </span>
                  <Badge variant={humidityDanger ? "destructive" : "outline"}>
                    {humidityDanger
                      ? "Melewati batas"
                      : `Batas maks. ${device.humidity_threshold.toFixed(0)}%`}
                  </Badge>
                </div>
                <div className="flex items-baseline gap-1 font-heading text-3xl font-semibold tracking-tight tabular-nums">
                  {latestHumidity !== null ? latestHumidity.toFixed(1) : "—"}
                  <span className="text-base font-normal text-muted-foreground">
                    %
                  </span>
                </div>
                <Progress
                  value={
                    latestHumidity !== null ? Math.min(latestHumidity, 100) : 0
                  }
                  aria-label="Kelembapan ruangan"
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
                    Suhu ruang
                  </span>
                  <Badge variant={tempDanger ? "destructive" : "outline"}>
                    {tempDanger
                      ? "Melewati batas"
                      : `Batas maks. ${device.temp_threshold.toFixed(0)} °C`}
                  </Badge>
                </div>
                <div className="flex items-baseline gap-1 font-heading text-3xl font-semibold tracking-tight tabular-nums">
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

            <TelemetryChart
              data={snapshot.telemetry_chart ?? telemetry}
              humidityThreshold={device.humidity_threshold}
              tempThreshold={device.temp_threshold}
            />
          </CardContent>
        </Card>

        <Card className="lg:col-span-5 xl:col-span-4">
          <CardHeader>
            <CardTitle>Pinjaman aktif ({sortedActiveLoans.length})</CardTitle>
            <CardDescription>
              Buku yang sedang dipinjam, diurutkan dari yang perlu perhatian
            </CardDescription>
            <CardAction>
              <Button
                variant="outline"
                size="sm"
                render={<Link href="/peminjaman" />}
                nativeButton={false}
              >
                Kelola
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            {sortedActiveLoans.length === 0 ? (
              <Empty className="min-h-56 border border-dashed">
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
              <div className="divide-y divide-border rounded-lg border border-border/80">
                {sortedActiveLoans.slice(0, 6).map((loan) => (
                  <div
                    key={loan.id}
                    className="flex items-start justify-between gap-3 px-3.5 py-3"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-sm font-medium leading-snug">
                        {loan.book_judul}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {loan.member_nama} ({loan.book_kode_rak})
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        Jatuh tempo {formatDateShortWita(loan.due_at)}
                      </span>
                    </div>
                    <Badge
                      variant={loan.is_overdue ? "destructive" : "default"}
                      className="shrink-0"
                    >
                      {loan.is_overdue
                        ? `Terlambat ${loan.overdue_days} hr`
                        : "Aktif"}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
          <CardFooter className="mt-auto flex-wrap gap-2 border-t pt-4">
            <Button
              variant="outline"
              size="sm"
              render={<Link href="/anggota" />}
              nativeButton={false}
            >
              <UserPlusIcon data-icon="inline-start" />
              Daftarkan anggota
            </Button>
            <Button
              variant="outline"
              size="sm"
              render={<Link href="/buku" />}
              nativeButton={false}
            >
              <BookOpenIcon data-icon="inline-start" />
              Tambah buku
            </Button>
          </CardFooter>
        </Card>
      </div>

      {/* Bottom Row: Plain-Language Recent Activity */}
      <Card>
        <CardHeader>
          <CardTitle>Aktivitas terbaru</CardTitle>
          <CardDescription>
            Catatan peminjaman, pengembalian, pendaftaran, dan peringatan
            ruangan
          </CardDescription>
          <CardAction>
            <Button
              variant="outline"
              size="sm"
              render={<Link href="/peminjaman" />}
              nativeButton={false}
            >
              Lihat peminjaman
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
                  Aktivitas akan tercatat otomatis saat anggota meminjam atau
                  mengembalikan buku di alat pemindai.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-24">Waktu</TableHead>
                  <TableHead className="w-28">Kategori</TableHead>
                  <TableHead>Kejadian</TableHead>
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
    </div>
  )
}
