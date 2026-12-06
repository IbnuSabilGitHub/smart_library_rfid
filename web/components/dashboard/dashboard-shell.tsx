"use client"

import * as React from "react"
import { usePathname } from "next/navigation"
import {
  ArrowsClockwiseIcon,
  SpeakerHighIcon,
  SpeakerSlashIcon,
  WarningIcon,
  WifiHighIcon,
  WifiSlashIcon,
} from "@phosphor-icons/react"

import { AppSidebar } from "@/components/dashboard/app-sidebar"
import {
  DashboardProvider,
  useDashboard,
} from "@/components/dashboard/dashboard-provider"
import { ThemeToggle } from "@/components/dashboard/theme-toggle"
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { Spinner } from "@/components/ui/spinner"
import { TooltipProvider } from "@/components/ui/tooltip"
import type { DashboardSnapshot } from "@/lib/types"

const PAGE_TITLES: Record<string, { title: string; description: string }> = {
  "/": {
    title: "Beranda",
    description:
      "Ringkasan peminjaman, kondisi ruang buku, dan aktivitas terbaru",
  },
  "/peminjaman": {
    title: "Peminjaman",
    description:
      "Pantau buku yang sedang dipinjam, perpanjang, atau catat pengembalian",
  },
  "/anggota": {
    title: "Anggota",
    description:
      "Daftarkan e-KTP mahasiswa dan kelola daftar anggota perpustakaan",
  },
  "/buku": {
    title: "Koleksi Buku",
    description:
      "Daftarkan buku baru, atur lokasi rak, dan cek ketersediaan koleksi",
  },
  "/pengaturan": {
    title: "Pengaturan",
    description:
      "Atur lama peminjaman, batas buku per anggota, dan batas aman ruang buku",
  },
  "/teknis": {
    title: "Diagnostik & Uji Alat",
    description:
      "Panel teknis untuk layar OLED, uji buzzer, simulasi terlambat, Telegram, dan log sensor",
  },
}

function DashboardShellContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { snapshot, isRefreshing, isControlling, refreshNow, sendDeviceControl } =
    useDashboard()
  const { device, kpi } = snapshot

  const currentMeta = PAGE_TITLES[pathname] ?? PAGE_TITLES["/"]

  async function handleBannerMuteToggle() {
    const nextMute = !device.mute_alarm
    await sendDeviceControl(
      { mute_alarm: nextMute },
      nextMute ? "Suara alarm disenyapkan" : "Suara alarm diaktifkan kembali"
    )
  }

  const tempHigh =
    kpi.latest_temperature !== null &&
    kpi.latest_temperature >= device.temp_threshold
  const humHigh =
    kpi.latest_humidity !== null &&
    kpi.latest_humidity >= device.humidity_threshold

  const alertTitle =
    tempHigh && humHigh
      ? "Suhu dan kelembapan ruang buku melewati batas aman"
      : tempHigh
        ? "Suhu ruang buku terlalu tinggi"
        : humHigh
          ? "Kelembapan ruang buku terlalu tinggi"
          : "Kondisi ruang buku melewati batas aman"

  const scanPillLabel =
    device.registration_target === "MEMBER"
      ? `Memindai e-KTP (${device.mode_remaining_seconds} dtk)`
      : device.registration_target === "BOOK"
        ? `Memindai Buku (${device.mode_remaining_seconds} dtk)`
        : `Mode Pindai (${device.mode_remaining_seconds} dtk)`

  return (
    <>
      <AppSidebar />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-card/85 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <SidebarTrigger />
            <Separator orientation="vertical" className="h-4" />
            <div className="flex min-w-0 flex-col">
              <h1 className="truncate font-heading text-base font-semibold tracking-tight sm:text-lg">
                {currentMeta.title}
              </h1>
              <p className="hidden truncate text-xs text-muted-foreground lg:block">
                {currentMeta.description}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Badge variant={device.online ? "default" : "outline"}>
              {device.online ? (
                <WifiHighIcon data-icon="inline-start" />
              ) : (
                <WifiSlashIcon data-icon="inline-start" />
              )}
              <span className="hidden sm:inline">
                {device.online ? "Alat Siap" : "Alat Terputus"}
              </span>
              <span className="sm:hidden">
                {device.online ? "Siap" : "Terputus"}
              </span>
            </Badge>

            {device.mode === "REGISTRASI" ? (
              <Badge
                variant="secondary"
                className="hidden tabular-nums sm:inline-flex"
              >
                {scanPillLabel}
              </Badge>
            ) : null}

            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Muat ulang data"
              title="Muat ulang sekarang"
              onClick={() => refreshNow(true)}
              disabled={isRefreshing}
            >
              {isRefreshing ? <Spinner /> : <ArrowsClockwiseIcon />}
            </Button>

            <ThemeToggle />
          </div>
        </header>

        <div className="flex w-full flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
          {device.env_alert_active ? (
            <Alert
              variant="destructive"
              className="has-data-[slot=alert-action]:pr-4 sm:has-data-[slot=alert-action]:pr-52"
            >
              <WarningIcon />
              <AlertTitle>{alertTitle}</AlertTitle>
              <AlertDescription>
                Suhu saat ini{" "}
                {kpi.latest_temperature !== null
                  ? `${kpi.latest_temperature.toFixed(1)} °C`
                  : "—"}{" "}
                (batas {device.temp_threshold.toFixed(0)} °C) dan kelembapan{" "}
                {kpi.latest_humidity !== null
                  ? `${kpi.latest_humidity.toFixed(1)}%`
                  : "—"}{" "}
                (batas {device.humidity_threshold.toFixed(0)}%). Periksa
                pendingin atau sirkulasi udara ruangan.
              </AlertDescription>
              <AlertAction className="static col-start-2 mt-2 justify-self-start sm:absolute sm:top-3 sm:right-3 sm:mt-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleBannerMuteToggle}
                  disabled={isControlling}
                >
                  {isControlling ? (
                    <Spinner data-icon="inline-start" />
                  ) : device.mute_alarm ? (
                    <SpeakerHighIcon data-icon="inline-start" />
                  ) : (
                    <SpeakerSlashIcon data-icon="inline-start" />
                  )}
                  {device.mute_alarm
                    ? "Aktifkan suara alarm"
                    : "Senyapkan suara alarm"}
                </Button>
              </AlertAction>
            </Alert>
          ) : null}

          {children}
        </div>
      </SidebarInset>
    </>
  )
}

export function DashboardShell({
  initialData,
  children,
}: {
  initialData: DashboardSnapshot
  children: React.ReactNode
}) {
  return (
    <DashboardProvider initialData={initialData}>
      <TooltipProvider>
        <SidebarProvider>
          <DashboardShellContent>{children}</DashboardShellContent>
        </SidebarProvider>
      </TooltipProvider>
    </DashboardProvider>
  )
}
