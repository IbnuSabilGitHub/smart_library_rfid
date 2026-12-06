"use client"

import * as React from "react"
import Link from "next/link"
import {
  SlidersHorizontalIcon,
  ThermometerIcon,
  WrenchIcon,
} from "@phosphor-icons/react"

import { useDashboard } from "@/components/dashboard/dashboard-provider"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

const DURATION_PRESETS = [3, 7, 14] as const
const QUOTA_PRESETS = [1, 2, 3, 5] as const

export function SettingsView() {
  const { snapshot, isControlling, sendDeviceControl } = useDashboard()
  const { device } = snapshot

  const [durationOverride, setDurationOverride] = React.useState<number | null>(
    null
  )
  const [quotaOverride, setQuotaOverride] = React.useState<number | null>(null)
  const [humOverride, setHumOverride] = React.useState<number | null>(null)
  const [tempOverride, setTempOverride] = React.useState<number | null>(null)

  const durationDraft = durationOverride ?? device.loan_duration_days
  const quotaDraft = quotaOverride ?? device.max_active_loans
  const policyDirty =
    durationDraft !== device.loan_duration_days ||
    quotaDraft !== device.max_active_loans

  const humDraft = Math.min(80, humOverride ?? device.humidity_threshold)
  const tempDraft = tempOverride ?? device.temp_threshold
  const thresholdsDirty =
    Math.abs(humDraft - device.humidity_threshold) >= 0.1 ||
    Math.abs(tempDraft - device.temp_threshold) >= 0.1

  const showResetDefaults =
    device.humidity_threshold !== 70 ||
    device.temp_threshold !== 35 ||
    humDraft !== 70 ||
    tempDraft !== 35

  async function handleSavePolicy(event: React.FormEvent) {
    event.preventDefault()
    const ok = await sendDeviceControl(
      {
        loan_duration_days: durationDraft,
        max_active_loans: quotaDraft,
      },
      "Aturan peminjaman disimpan",
      `Lama pinjam standar ${durationDraft} hari, maksimal ${quotaDraft} buku per anggota.`
    )
    if (ok) {
      setDurationOverride(null)
      setQuotaOverride(null)
    }
  }

  async function handleSaveThresholds(event: React.FormEvent) {
    event.preventDefault()
    const ok = await sendDeviceControl(
      {
        humidity_threshold: humDraft,
        temp_threshold: tempDraft,
      },
      "Batas aman ruang buku disimpan",
      `Alarm aktif jika kelembapan mencapai ${humDraft.toFixed(0)}% atau suhu mencapai ${tempDraft.toFixed(0)} °C.`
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
      "Batas aman dikembalikan ke standar",
      "Kelembapan maksimal 70% dan suhu maksimal 35 °C."
    )
    if (ok) {
      setHumOverride(null)
      setTempOverride(null)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Circulation Policy */}
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <SlidersHorizontalIcon className="size-4 text-primary" />
              Aturan peminjaman
            </CardTitle>
            <CardDescription>
              Atur lama peminjaman standar dan batas maksimal buku yang boleh
              dipinjam bersamaan.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-1">
            <form
              onSubmit={handleSavePolicy}
              className="flex h-full flex-col justify-between gap-5"
            >
              <FieldGroup className="gap-5">
                <Field>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor="settings-duration-input">
                      Lama pinjam standar (hari)
                    </FieldLabel>
                    <Input
                      id="settings-duration-input"
                      type="number"
                      min={1}
                      max={30}
                      step={1}
                      value={durationDraft}
                      onChange={(e) => {
                        const parsed = Number(e.target.value)
                        if (Number.isFinite(parsed)) {
                          setDurationOverride(
                            Math.min(Math.max(Math.round(parsed), 1), 30)
                          )
                        }
                      }}
                      disabled={isControlling}
                      className="h-8 w-20 text-right font-mono tabular-nums"
                    />
                  </div>
                  <div className="flex">
                    <ToggleGroup
                      variant="outline"
                      size="sm"
                      spacing={0}
                      value={
                        DURATION_PRESETS.some((d) => d === durationDraft)
                          ? [String(durationDraft)]
                          : []
                      }
                      onValueChange={(next) => {
                        const picked = next[0]
                        if (picked) {
                          setDurationOverride(Number(picked))
                        }
                      }}
                      disabled={isControlling}
                    >
                      {DURATION_PRESETS.map((days) => (
                        <ToggleGroupItem key={days} value={String(days)}>
                          {days} hari
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </div>
                  <FieldDescription>
                    Berlaku untuk peminjaman baru. Pinjaman yang sedang berjalan
                    tidak berubah.
                  </FieldDescription>
                </Field>

                <Field>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor="settings-quota-input">
                      Maksimal buku per anggota
                    </FieldLabel>
                    <Input
                      id="settings-quota-input"
                      type="number"
                      min={1}
                      max={10}
                      step={1}
                      value={quotaDraft}
                      onChange={(e) => {
                        const parsed = Number(e.target.value)
                        if (Number.isFinite(parsed)) {
                          setQuotaOverride(
                            Math.min(Math.max(Math.round(parsed), 1), 10)
                          )
                        }
                      }}
                      disabled={isControlling}
                      className="h-8 w-20 text-right font-mono tabular-nums"
                    />
                  </div>
                  <div className="flex">
                    <ToggleGroup
                      variant="outline"
                      size="sm"
                      spacing={0}
                      value={
                        QUOTA_PRESETS.some((q) => q === quotaDraft)
                          ? [String(quotaDraft)]
                          : []
                      }
                      onValueChange={(next) => {
                        const picked = next[0]
                        if (picked) {
                          setQuotaOverride(Number(picked))
                        }
                      }}
                      disabled={isControlling}
                    >
                      {QUOTA_PRESETS.map((quota) => (
                        <ToggleGroupItem key={quota} value={String(quota)}>
                          {quota} buku
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </div>
                  <FieldDescription>
                    Jumlah maksimal buku yang boleh dipinjam bersamaan oleh satu
                    anggota.
                  </FieldDescription>
                </Field>
              </FieldGroup>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                <span className="text-xs text-muted-foreground">
                  Berlaku saat ini:{" "}
                  <strong className="text-foreground tabular-nums">
                    {device.loan_duration_days} hari, maks.{" "}
                    {device.max_active_loans} buku
                  </strong>
                </span>
                <Button type="submit" disabled={!policyDirty || isControlling}>
                  {isControlling ? <Spinner data-icon="inline-start" /> : null}
                  Simpan aturan
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Right: Room Climate Thresholds & Alarm Mute */}
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ThermometerIcon className="size-4 text-primary" />
              Batas aman ruang buku &amp; alarm
            </CardTitle>
            <CardDescription>
              Alarm berbunyi otomatis jika suhu atau kelembapan ruangan melebihi
              batas.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col justify-between gap-5">
            <Field orientation="horizontal">
              <div className="flex flex-1 flex-col gap-0.5">
                <FieldLabel htmlFor="settings-mute-alarm-switch">
                  Senyapkan suara alarm sementara
                </FieldLabel>
                <FieldDescription>
                  Matikan bunyi alarm ruangan untuk sementara waktu tanpa
                  mengubah batas aman.
                </FieldDescription>
              </div>
              <Switch
                id="settings-mute-alarm-switch"
                checked={device.mute_alarm}
                disabled={isControlling}
                onCheckedChange={(checked) => {
                  void sendDeviceControl(
                    { mute_alarm: checked },
                    checked
                      ? "Suara alarm disenyapkan"
                      : "Suara alarm diaktifkan kembali"
                  )
                }}
              />
            </Field>

            <Separator />

            <form
              onSubmit={handleSaveThresholds}
              className="flex flex-1 flex-col justify-between gap-5"
            >
              <FieldGroup className="gap-5">
                <Field>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor="settings-humidity-threshold">
                      Kelembapan maksimal (%)
                    </FieldLabel>
                    <Input
                      id="settings-humidity-threshold"
                      type="number"
                      min={30}
                      max={80}
                      step={1}
                      value={humDraft}
                      onChange={(e) => {
                        const parsed = Number(e.target.value)
                        if (Number.isFinite(parsed)) {
                          setHumOverride(
                            Math.min(Math.max(Math.round(parsed), 30), 80)
                          )
                        }
                      }}
                      className="h-8 w-20 text-right font-mono tabular-nums"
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
                    aria-label="Kelembapan maksimal"
                  />
                  <FieldDescription>
                    Disarankan 65–70% agar kertas buku tidak lembap atau
                    berjamur.
                  </FieldDescription>
                </Field>

                <Field>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor="settings-temp-threshold">
                      Suhu maksimal (°C)
                    </FieldLabel>
                    <Input
                      id="settings-temp-threshold"
                      type="number"
                      min={15}
                      max={50}
                      step={1}
                      value={tempDraft}
                      onChange={(e) => {
                        const parsed = Number(e.target.value)
                        if (Number.isFinite(parsed)) {
                          setTempOverride(
                            Math.min(Math.max(Math.round(parsed), 15), 50)
                          )
                        }
                      }}
                      className="h-8 w-20 text-right font-mono tabular-nums"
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
                    aria-label="Suhu maksimal"
                  />
                  <FieldDescription>
                    Disarankan 30–35 °C agar ruangan tetap nyaman untuk koleksi
                    buku.
                  </FieldDescription>
                </Field>
              </FieldGroup>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                <Button
                  type="submit"
                  disabled={!thresholdsDirty || isControlling}
                >
                  {isControlling ? <Spinner data-icon="inline-start" /> : null}
                  Simpan batas aman
                </Button>
                {showResetDefaults ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={handleResetDefaults}
                    disabled={isControlling}
                  >
                    Kembalikan standar (70% / 35°C)
                  </Button>
                ) : null}
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Subtle footer shortcut to technical / developer tools */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 sm:items-center">
          <WrenchIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground sm:mt-0" />
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-medium">
              Pengaturan lanjutan &amp; uji perangkat
            </span>
            <span className="text-xs text-muted-foreground">
              Perlu memeriksa layar alat, menguji bunyi alarm, atau simulasi
              keterlambatan?
            </span>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          render={<Link href="/teknis" />}
          nativeButton={false}
          className="w-fit shrink-0"
        >
          Buka Diagnostik &amp; Uji Alat
        </Button>
      </div>
    </div>
  )
}
