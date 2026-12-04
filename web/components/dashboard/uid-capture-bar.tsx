"use client"

import { ScanIcon } from "@phosphor-icons/react"

import { useDashboard } from "@/components/dashboard/dashboard-provider"
import {
  formatTimeWita,
  formatUidSpaced,
} from "@/components/dashboard/formatters"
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
import { Spinner } from "@/components/ui/spinner"

interface UidCaptureBarProps {
  targetLabel: string
  onUseUid: (uid: string) => void
}

export function UidCaptureBar({ targetLabel, onUseUid }: UidCaptureBarProps) {
  const { snapshot, isControlling, sendDeviceControl } = useDashboard()
  const { device } = snapshot

  async function handleToggleRegistrationMode() {
    const nextMode =
      device.mode === "REGISTRASI" ? "TRANSAKSI" : "REGISTRASI"
    await sendDeviceControl(
      { mode: nextMode },
      nextMode === "REGISTRASI"
        ? "Mode registrasi aktif selama 60 detik"
        : "Kembali ke mode transaksi",
      nextMode === "REGISTRASI"
        ? `Tempelkan ${targetLabel} pada pembaca PN532 untuk mengisi UID otomatis.`
        : undefined
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Pemindai UID otomatis (PN532)</CardTitle>
        <CardDescription>
          Aktifkan mode registrasi selama 60 detik agar pemindaian {targetLabel}{" "}
          langsung mengisi kolom UID di bawah.
        </CardDescription>
        <CardAction>
          <Button
            type="button"
            variant={device.mode === "REGISTRASI" ? "secondary" : "default"}
            onClick={handleToggleRegistrationMode}
            disabled={isControlling}
          >
            {isControlling ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <ScanIcon data-icon="inline-start" />
            )}
            {device.mode === "REGISTRASI"
              ? `Kembali ke mode transaksi (${device.mode_remaining_seconds} dtk)`
              : "Aktifkan mode registrasi"}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/35 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                UID terakhir terbaca
              </span>
              <Badge
                variant={device.mode === "REGISTRASI" ? "default" : "outline"}
              >
                {device.mode === "REGISTRASI"
                  ? "Siap menangkap UID"
                  : "Mode transaksi"}
              </Badge>
            </div>
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="font-mono text-lg font-semibold tracking-wide">
                {formatUidSpaced(device.last_scanned_uid)}
              </span>
              {device.last_scanned_at ? (
                <span className="text-xs text-muted-foreground tabular-nums">
                  pukul {formatTimeWita(device.last_scanned_at)} WITA
                </span>
              ) : null}
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!device.last_scanned_uid}
            onClick={() => {
              if (device.last_scanned_uid) {
                onUseUid(device.last_scanned_uid)
              }
            }}
          >
            Gunakan UID ke formulir
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
