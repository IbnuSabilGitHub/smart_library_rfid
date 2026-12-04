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
import { DashboardProvider, useDashboard } from "@/components/dashboard/dashboard-provider"
import { formatTimeWita } from "@/components/dashboard/formatters"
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
    title: "Ringkasan",
    description: "Kondisi ruang koleksi, status perangkat, dan aktivitas terkini",
  },
  "/perangkat": {
    title: "Perangkat & Alarm",
    description: "Pratinjau OLED ESP32, kendali buzzer, mode RFID, dan ambang batas",
  },
  "/sirkulasi": {
    title: "Sirkulasi",
    description: "Riwayat peminjaman, pengembalian, dan simulasi keterlambatan",
  },
  "/anggota": {
    title: "Anggota e-KTP",
    description: "Pemetaan UID e-KTP mahasiswa dan pemantauan kuota pinjam",
  },
  "/buku": {
    title: "Koleksi Buku",
    description: "Pendaftaran tag RFID buku dan status ketersediaan rak",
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
      nextMute ? "Buzzer alarm disenyapkan" : "Buzzer alarm diaktifkan kembali"
    )
  }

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
                {device.online ? "ESP32 Online" : "ESP32 Offline"}
              </span>
              <span className="sm:hidden">
                {device.online ? "Online" : "Offline"}
              </span>
            </Badge>

            {device.mode === "REGISTRASI" ? (
              <Badge variant="secondary" className="hidden tabular-nums sm:inline-flex">
                Registrasi ({device.mode_remaining_seconds} dtk)
              </Badge>
            ) : null}

            <span className="hidden text-xs text-muted-foreground tabular-nums xl:inline">
              Sinkron {formatTimeWita(snapshot.generated_at)} WITA
            </span>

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
              className="has-data-[slot=alert-action]:pr-4 sm:has-data-[slot=alert-action]:pr-48"
            >
              <WarningIcon />
              <AlertTitle>
                Peringatan kondisi ruang koleksi melewati ambang batas
              </AlertTitle>
              <AlertDescription>
                Pembacaan terakhir: suhu{" "}
                {kpi.latest_temperature !== null
                  ? `${kpi.latest_temperature.toFixed(1)} °C`
                  : "—"}{" "}
                (batas {device.temp_threshold.toFixed(0)} °C) dan kelembapan{" "}
                {kpi.latest_humidity !== null
                  ? `${kpi.latest_humidity.toFixed(1)}% RH`
                  : "—"}{" "}
                (batas {device.humidity_threshold.toFixed(0)}% RH).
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
                  {device.mute_alarm ? "Bunyikan buzzer" : "Senyapkan buzzer"}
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
