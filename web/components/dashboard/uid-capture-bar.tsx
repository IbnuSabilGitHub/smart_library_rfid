"use client"

import {
  CheckCircleIcon,
  ScanIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react"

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
        "Pemindaian dihentikan",
        "Alat kembali siap untuk peminjaman dan pengembalian buku."
      )
      return
    }

    const regTitle =
      myTarget === "MEMBER"
        ? "Pemindai e-KTP aktif (60 detik)"
        : "Pemindai stiker buku aktif (60 detik)"

    await sendDeviceControl(
      { mode: "REGISTRASI", registration_target: myTarget },
      regTitle,
      `Silakan tempelkan ${targetLabel} pada alat pemindai.`
    )
  }

  async function handleResetCapturedUid() {
    await sendDeviceControl(
      { clear_reg_capture: true },
      "Hasil pindaian dihapus",
      "Klik Mulai pindai untuk memindai kartu atau stiker lain."
    )
  }

  const stepTitle =
    myTarget === "MEMBER"
      ? "Langkah 1: Pindai kartu e-KTP"
      : "Langkah 1: Pindai stiker buku"
  const stepDescription =
    myTarget === "MEMBER"
      ? "Aktifkan pemindai, lalu tempelkan kartu e-KTP mahasiswa ke alat."
      : "Aktifkan pemindai, lalu tempelkan stiker buku ke alat."

  const buttonLabel = isRegActiveForMe
    ? `Hentikan pemindaian (${device.mode_remaining_seconds} dtk)`
    : isRegActiveForOther
      ? myTarget === "MEMBER"
        ? "Alihkan ke pindai e-KTP"
        : "Alihkan ke pindai buku"
      : myTarget === "MEMBER"
        ? "Mulai pindai e-KTP"
        : "Mulai pindai buku"

  return (
    <Card>
      <CardHeader>
        <CardTitle>{stepTitle}</CardTitle>
        <CardDescription>{stepDescription}</CardDescription>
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
            {buttonLabel}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {hasCapturedForMe ? (
          <div className="flex flex-col gap-3 rounded-lg border border-primary/35 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <CheckCircleIcon
                weight="duotone"
                className="mt-0.5 size-5 shrink-0 text-primary"
              />
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">
                    {myTarget === "MEMBER"
                      ? "Kartu e-KTP berhasil terbaca"
                      : "Stiker buku berhasil terbaca"}
                  </span>
                  <Badge variant="outline" className="font-mono text-xs">
                    ID: {formatUidSpaced(device.reg_captured_uid)}
                  </Badge>
                  {device.reg_captured_at ? (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      pukul {formatTimeWita(device.reg_captured_at)} WITA
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground">
                  Kode kartu sudah otomatis masuk ke formulir di bawah.
                  Lanjutkan mengisi data.
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isControlling}
              onClick={handleResetCapturedUid}
            >
              Pindai ulang
            </Button>
          </div>
        ) : isRegActiveForMe ? (
          <div className="flex flex-col gap-2 rounded-lg border border-primary/30 bg-muted/35 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default" className="tabular-nums">
                Menunggu kartu ({device.mode_remaining_seconds} dtk)
              </Badge>
              <span className="text-sm font-medium">
                Tempelkan {targetLabel} pada alat pemindai sekarang...
              </span>
            </div>
            {showLiveRejection ? (
              <p className="text-xs font-medium text-destructive">
                Pemindaian ditolak: {device.last_oled_title ?? "Tidak sesuai"}
                {device.last_oled_detail ? ` (${device.last_oled_detail})` : ""}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Pemindai otomatis kembali ke mode normal setelah 60 detik.
              </p>
            )}
          </div>
        ) : isRegActiveForOther ? (
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/35 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">
                {device.registration_target === "MEMBER"
                  ? "Sedang memindai e-KTP"
                  : device.registration_target === "BOOK"
                    ? "Sedang memindai buku"
                    : "Sedang mode pindai"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Pemindai sedang aktif untuk keperluan lain. Klik tombol di kanan
              atas untuk mengalihkan ke halaman ini.
            </p>
          </div>
        ) : !device.online ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
            <WarningCircleIcon className="mt-0.5 size-4 shrink-0 text-destructive" />
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-medium text-destructive">
                Alat pemindai sedang tidak terhubung
              </span>
              <p className="text-xs text-muted-foreground">
                Pastikan alat sudah menyala, lalu klik tombol Mulai pindai di
                kanan atas untuk mendaftarkan {targetLabel}.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-1 rounded-lg border border-dashed border-border bg-muted/25 p-4">
            <span className="text-xs font-medium">
              Siap memindai {targetLabel}
            </span>
            <p className="text-xs text-muted-foreground">
              Klik tombol Mulai pindai di kanan atas, lalu tempelkan{" "}
              {targetLabel} ke alat pemindai.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
