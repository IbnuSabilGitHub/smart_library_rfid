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
import type { RegistrationTarget } from "@/lib/types"

interface UidCaptureBarProps {
  targetLabel: string
  expectedTagType: "EKTP" | "STICKER"
}

export function UidCaptureBar({
  targetLabel,
  expectedTagType,
}: UidCaptureBarProps) {
  const { snapshot, isControlling, sendDeviceControl } = useDashboard()
  const { device } = snapshot

  const myTarget: RegistrationTarget =
    expectedTagType === "EKTP" ? "MEMBER" : "BOOK"
  const hasCapturedForMe = Boolean(
    device.reg_captured_uid && device.reg_captured_target === myTarget
  )
  const isRegActiveForMe =
    device.mode === "REGISTRASI" && device.registration_target === myTarget
  const isRegActiveForOther =
    device.mode === "REGISTRASI" && device.registration_target !== myTarget
  const showLiveRejection = Boolean(
    isRegActiveForMe &&
      !hasCapturedForMe &&
      device.last_scan_action === "DENIED" &&
      device.last_scanned_at
  )

  async function handleToggleRegistrationMode() {
    if (isRegActiveForMe) {
      await sendDeviceControl(
        { mode: "TRANSAKSI", registration_target: null },
        "Kembali ke mode transaksi"
      )
      return
    }

    const regTitle =
      myTarget === "MEMBER"
        ? "Mode registrasi e-KTP aktif (60 detik)"
        : "Mode registrasi buku aktif (60 detik)"

    await sendDeviceControl(
      { mode: "REGISTRASI", registration_target: myTarget },
      regTitle,
      `Tempelkan ${targetLabel} pada pembaca RFID-RC522 untuk mengisi UID otomatis.`
    )
  }

  async function handleResetCapturedUid() {
    await sendDeviceControl(
      { clear_reg_capture: true },
      "Tangkapan UID direset",
      "Silakan aktifkan mode registrasi lalu pindai ulang."
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Pemindai UID wajib scan (RFID-RC522)</CardTitle>
        <CardDescription>
          Pendaftaran hanya menerima UID dari pemindaian {targetLabel} pada Mode
          Registrasi {myTarget === "MEMBER" ? "e-KTP" : "Buku"}.
        </CardDescription>
        <CardAction>
          <Button
            type="button"
            variant={isRegActiveForMe ? "secondary" : "default"}
            onClick={handleToggleRegistrationMode}
            disabled={isControlling}
          >
            {isControlling ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <ScanIcon data-icon="inline-start" />
            )}
            {isRegActiveForMe
              ? `Kembali ke mode transaksi (${device.mode_remaining_seconds} dtk)`
              : isRegActiveForOther
                ? `Alihkan ke registrasi ${myTarget === "MEMBER" ? "e-KTP" : "buku"}`
                : `Aktifkan registrasi ${myTarget === "MEMBER" ? "e-KTP" : "buku"}`}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {hasCapturedForMe ? (
          <div className="flex flex-col gap-3 rounded-lg border border-primary/35 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  UID tertangkap di Mode Registrasi
                </span>
                <Badge variant="default">
                  {myTarget === "MEMBER"
                    ? "e-KTP siap didaftarkan"
                    : "Stiker siap didaftarkan"}
                </Badge>
                <Badge variant="secondary">
                  {expectedTagType === "EKTP" ? "e-KTP" : "Stiker Buku"}
                  {device.reg_captured_sak ? ` (${device.reg_captured_sak})` : ""}
                </Badge>
              </div>
              <div className="flex flex-wrap items-baseline gap-3">
                <span className="font-mono text-lg font-semibold tracking-wide">
                  {formatUidSpaced(device.reg_captured_uid)}
                </span>
                {device.reg_captured_at ? (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    pukul {formatTimeWita(device.reg_captured_at)} WITA
                  </span>
                ) : null}
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isControlling}
              onClick={handleResetCapturedUid}
            >
              Reset UID
            </Button>
          </div>
        ) : isRegActiveForMe ? (
          <div className="flex flex-col gap-2 rounded-lg border border-primary/30 bg-muted/35 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Mode Registrasi {myTarget === "MEMBER" ? "e-KTP" : "Buku"} aktif
              </span>
              <Badge variant="default" className="tabular-nums">
                Menunggu tap ({device.mode_remaining_seconds} dtk)
              </Badge>
            </div>
            <p className="text-sm font-medium">
              Tempelkan {targetLabel} pada pembaca RFID-RC522...
            </p>
            {showLiveRejection ? (
              <p className="text-xs font-medium text-destructive">
                Scan ditolak alat: {device.last_oled_title ?? "Tidak sesuai"}
                {device.last_oled_detail ? ` — ${device.last_oled_detail}` : ""}
              </p>
            ) : null}
          </div>
        ) : isRegActiveForOther ? (
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/35 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">
                {device.registration_target === null
                  ? "Mode Reg. Umum"
                  : `Aktif di Reg. ${device.registration_target === "MEMBER" ? "e-KTP" : "Buku"}`}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Mode registrasi sedang aktif di halaman lain. Klik tombol di atas
              untuk mengalihkan ke registrasi{" "}
              {myTarget === "MEMBER" ? "e-KTP" : "buku"}.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/35 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">Mode transaksi</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Belum ada UID tertangkap. Klik &ldquo;Aktifkan registrasi{" "}
              {myTarget === "MEMBER" ? "e-KTP" : "buku"}&rdquo; lalu tempelkan{" "}
              {targetLabel} pada pembaca RFID-RC522.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
