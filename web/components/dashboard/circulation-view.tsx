"use client"

import * as React from "react"
import {
  ArrowCounterClockwiseIcon,
  BooksIcon,
  ClockCountdownIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  SlidersHorizontalIcon,
} from "@phosphor-icons/react"

import { useDashboard } from "@/components/dashboard/dashboard-provider"
import {
  formatDateShortWita,
  formatDateTimeWita,
} from "@/components/dashboard/formatters"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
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
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/ui/spinner"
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

type LoanFilter = "SEMUA" | "DIPINJAM" | "TERLAMBAT" | "DIKEMBALIKAN"

export function CirculationView() {
  const { snapshot, isControlling, sendDeviceControl, refreshNow } =
    useDashboard()
  const { loans, kpi, device } = snapshot

  const [filter, setFilter] = React.useState<LoanFilter>("SEMUA")
  const [query, setQuery] = React.useState("")
  const [busyLoanId, setBusyLoanId] = React.useState<number | null>(null)
  const [durationOverride, setDurationOverride] = React.useState<number | null>(
    null
  )
  const [quotaOverride, setQuotaOverride] = React.useState<number | null>(null)

  const durationDraft = durationOverride ?? device.loan_duration_days
  const quotaDraft = quotaOverride ?? device.max_active_loans
  const policyDirty =
    durationDraft !== device.loan_duration_days ||
    quotaDraft !== device.max_active_loans

  async function handleSavePolicy(event: React.FormEvent) {
    event.preventDefault()
    const ok = await sendDeviceControl(
      {
        loan_duration_days: durationDraft,
        max_active_loans: quotaDraft,
      },
      "Kebijakan sirkulasi disimpan",
      `Durasi pinjam baru ${durationDraft} hari, kuota maksimal ${quotaDraft} buku aktif.`
    )
    if (ok) {
      setDurationOverride(null)
      setQuotaOverride(null)
    }
  }

  const normalizedQuery = query.trim().toLowerCase()

  const returnedCount = loans.filter(
    (l) => l.status === "DIKEMBALIKAN" || l.status === "TERLAMBAT"
  ).length

  const filteredLoans = loans.filter((loan) => {
    if (filter === "DIPINJAM" && loan.status !== "DIPINJAM") {
      return false
    }
    if (
      filter === "TERLAMBAT" &&
      loan.status !== "TERLAMBAT" &&
      !(loan.status === "DIPINJAM" && loan.is_overdue)
    ) {
      return false
    }
    if (filter === "DIKEMBALIKAN" && loan.status !== "DIKEMBALIKAN") {
      return false
    }

    if (!normalizedQuery) {
      return true
    }

    return (
      loan.member_nama.toLowerCase().includes(normalizedQuery) ||
      loan.member_nim.toLowerCase().includes(normalizedQuery) ||
      loan.book_judul.toLowerCase().includes(normalizedQuery) ||
      loan.book_kode_rak.toLowerCase().includes(normalizedQuery)
    )
  })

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
        description: "Tidak dapat menghubungi server Next.js.",
      })
    } finally {
      setBusyLoanId(null)
    }
  }

  async function handleExtendLoan(loan: LoanRecord) {
    setBusyLoanId(loan.id)
    try {
      const response = await fetch(`/api/loans/${loan.id}/extend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days: device.loan_duration_days }),
      })
      const data = (await response.json()) as {
        ok?: boolean
        loan?: LoanRecord
        message?: string
      }

      if (!response.ok || !data.ok) {
        toast.add({
          type: "error",
          title: "Perpanjangan gagal",
          description: data.message ?? "Tidak dapat memperpanjang jatuh tempo.",
        })
        return
      }

      toast.add({
        type: "success",
        title: `Jatuh tempo diperpanjang (+${device.loan_duration_days} hari)`,
        description: `"${loan.book_judul}" untuk ${loan.member_nama} kini jatuh tempo ${formatDateShortWita(data.loan?.due_at ?? loan.due_at)}.`,
      })
      await refreshNow(false)
    } catch {
      toast.add({
        type: "error",
        title: "Koneksi gagal",
        description: "Tidak dapat menghubungi server Next.js.",
      })
    } finally {
      setBusyLoanId(null)
    }
  }

  async function handleReturnLoan(loan: LoanRecord) {
    setBusyLoanId(loan.id)
    try {
      const response = await fetch(`/api/loans/${loan.id}/return`, {
        method: "POST",
      })
      const data = (await response.json()) as {
        ok?: boolean
        loan?: LoanRecord
        message?: string
      }

      if (!response.ok || !data.ok) {
        toast.add({
          type: "error",
          title: "Pengembalian gagal",
          description: data.message ?? "Gagal memproses pengembalian.",
        })
        return
      }

      const returnedLate = data.loan?.status === "TERLAMBAT"
      toast.add({
        type: returnedLate ? "warning" : "success",
        title: returnedLate
          ? `Dikembalikan terlambat (${data.loan?.overdue_days ?? 1} hari)`
          : "Buku berhasil dikembalikan",
        description: `"${loan.book_judul}" kembali tersedia di rak ${loan.book_kode_rak}.`,
      })
      await refreshNow(false)
    } catch {
      toast.add({
        type: "error",
        title: "Koneksi gagal",
        description: "Tidak dapat menghubungi server Next.js.",
      })
    } finally {
      setBusyLoanId(null)
    }
  }

  function renderLoanStatusBadge(loan: LoanRecord) {
    if (loan.status === "TERLAMBAT") {
      return (
        <Badge variant="destructive">
          Terlambat ({loan.overdue_days} hr)
        </Badge>
      )
    }
    if (loan.status === "DIPINJAM" && loan.is_overdue) {
      return (
        <Badge variant="destructive">
          Lewat jatuh tempo ({loan.overdue_days} hr)
        </Badge>
      )
    }
    if (loan.status === "DIPINJAM") {
      return <Badge variant="default">Dipinjam</Badge>
    }
    return <Badge variant="secondary">Dikembalikan</Badge>
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Compact horizontal circulation summary */}
      <div className="grid grid-cols-2 gap-4 rounded-xl border border-border bg-card px-5 py-4 md:flex md:items-center md:justify-between">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">Pinjaman aktif</span>
          <span className="font-heading text-2xl font-semibold tabular-nums">
            {kpi.active_loans}
          </span>
        </div>

        <Separator orientation="vertical" className="hidden h-10 md:block" />

        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">
            Melewati jatuh tempo
          </span>
          <span className="font-heading text-2xl font-semibold tabular-nums">
            {kpi.overdue_loans}
          </span>
        </div>

        <Separator orientation="vertical" className="hidden h-10 md:block" />

        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">
            Riwayat selesai
          </span>
          <span className="font-heading text-2xl font-semibold tabular-nums">
            {returnedCount}
          </span>
        </div>

        <Separator orientation="vertical" className="hidden h-10 md:block" />

        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">Buku tersedia</span>
          <span className="font-heading text-2xl font-semibold tabular-nums">
            {kpi.available_books}/{kpi.total_books}
          </span>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <SlidersHorizontalIcon className="size-4 text-primary" />
            Kebijakan sirkulasi perpustakaan
          </CardTitle>
          <CardDescription>
            Atur durasi peminjaman standar dan batas kuota buku aktif per
            mahasiswa dari dashboard admin.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSavePolicy} className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field>
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel htmlFor="circulation-duration-input">
                    Durasi pinjam bawaan (hari)
                  </FieldLabel>
                  <Input
                    id="circulation-duration-input"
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
                    className="w-24 text-right font-mono tabular-nums"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[3, 7, 14].map((days) => (
                    <Button
                      key={days}
                      type="button"
                      size="sm"
                      variant={durationDraft === days ? "default" : "outline"}
                      className="h-7 px-2.5 font-mono text-xs"
                      disabled={isControlling}
                      onClick={() => setDurationOverride(days)}
                    >
                      {days} hari
                    </Button>
                  ))}
                </div>
                <FieldDescription>
                  Hanya berlaku untuk peminjaman baru. Jatuh tempo pinjaman yang
                  sedang berjalan tidak berubah surut.
                </FieldDescription>
              </Field>

              <Field>
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel htmlFor="circulation-quota-input">
                    Kuota maks. pinjaman aktif (buku)
                  </FieldLabel>
                  <Input
                    id="circulation-quota-input"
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
                    className="w-24 text-right font-mono tabular-nums"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[1, 2, 3, 5].map((quota) => (
                    <Button
                      key={quota}
                      type="button"
                      size="sm"
                      variant={quotaDraft === quota ? "default" : "outline"}
                      className="h-7 px-2.5 font-mono text-xs"
                      disabled={isControlling}
                      onClick={() => setQuotaOverride(quota)}
                    >
                      {quota} buku
                    </Button>
                  ))}
                </div>
                <FieldDescription>
                  Jika kuota diturunkan (misal 3 &rarr; 2), pinjaman aktif yang
                  sudah ada tetap sah dan pengembalian tetap normal, namun
                  pinjam baru diblokir hingga berada di bawah batas baru.
                </FieldDescription>
              </Field>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              <span className="text-xs text-muted-foreground">
                Aturan aktif saat ini:{" "}
                <strong className="font-mono text-foreground tabular-nums">
                  {device.loan_duration_days} hari
                </strong>{" "}
                &bull; maksimal{" "}
                <strong className="font-mono text-foreground tabular-nums">
                  {device.max_active_loans} buku
                </strong>{" "}
                per anggota.
              </span>
              <Button type="submit" size="sm" disabled={!policyDirty || isControlling}>
                {isControlling ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <SlidersHorizontalIcon data-icon="inline-start" />
                )}
                Simpan kebijakan
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sirkulasi peminjaman &amp; pengembalian</CardTitle>
          <CardDescription>
            Kuota maksimal {device.max_active_loans} buku aktif per anggota
            dengan durasi pinjam {device.loan_duration_days} hari. Gunakan
            Simulasi terlambat untuk menguji skenario keterlambatan saat demo.
          </CardDescription>
        </CardHeader>
        <CardContent className="gap-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <ToggleGroup
              variant="outline"
              spacing={0}
              value={[filter]}
              onValueChange={(next) => {
                const picked = next[0] as LoanFilter | undefined
                if (picked) {
                  setFilter(picked)
                }
              }}
            >
              <ToggleGroupItem value="SEMUA">Semua</ToggleGroupItem>
              <ToggleGroupItem value="DIPINJAM">Dipinjam</ToggleGroupItem>
              <ToggleGroupItem value="TERLAMBAT">Terlambat</ToggleGroupItem>
              <ToggleGroupItem value="DIKEMBALIKAN">
                Dikembalikan
              </ToggleGroupItem>
            </ToggleGroup>

            <InputGroup className="sm:max-w-xs">
              <InputGroupAddon>
                <MagnifyingGlassIcon />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                placeholder="Cari nama, NIM, judul, rak..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </InputGroup>
          </div>

          {filteredLoans.length === 0 ? (
            <Empty className="min-h-56 border border-dashed">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BooksIcon />
                </EmptyMedia>
                <EmptyTitle>Tidak ada data sirkulasi</EmptyTitle>
                <EmptyDescription>
                  {loans.length === 0
                    ? "Belum ada transaksi peminjaman. Tap e-KTP lalu tag buku di pembaca RFID."
                    : "Tidak ada transaksi yang cocok dengan filter atau pencarian saat ini."}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Anggota</TableHead>
                  <TableHead>Buku &amp; rak</TableHead>
                  <TableHead>Periode</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLoans.map((loan) => {
                  const isBusy = busyLoanId === loan.id
                  return (
                    <TableRow key={loan.id}>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <span className="font-medium">{loan.member_nama}</span>
                          <span className="font-mono text-xs text-muted-foreground tabular-nums">
                            {loan.member_nim}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <span className="font-medium">{loan.book_judul}</span>
                          <span className="font-mono text-xs text-muted-foreground">
                            {loan.book_kode_rak}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs tabular-nums">
                        <div className="flex flex-col gap-0.5">
                          <span>
                            {formatDateShortWita(loan.borrowed_at)} &ndash;{" "}
                            {formatDateShortWita(loan.due_at)}
                          </span>
                          {loan.returned_at ? (
                            <span className="text-muted-foreground">
                              Kembali: {formatDateTimeWita(loan.returned_at)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">
                              Jatuh tempo {formatDateShortWita(loan.due_at)}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>{renderLoanStatusBadge(loan)}</TableCell>
                      <TableCell className="text-right whitespace-normal">
                        {loan.status === "DIPINJAM" ? (
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isBusy}
                              title={`Perpanjang jatuh tempo +${device.loan_duration_days} hari`}
                              onClick={() => handleExtendLoan(loan)}
                            >
                              {isBusy ? (
                                <Spinner data-icon="inline-start" />
                              ) : (
                                <PlusIcon data-icon="inline-start" />
                              )}
                              Perpanjang (+{device.loan_duration_days} hr)
                            </Button>

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isBusy || loan.is_overdue}
                              title={
                                loan.is_overdue
                                  ? "Peminjaman ini sudah melewati jatuh tempo"
                                  : "Mundurkan jatuh tempo 3 hari untuk uji skenario terlambat"
                              }
                              onClick={() => handleSimulateOverdue(loan)}
                            >
                              {isBusy ? (
                                <Spinner data-icon="inline-start" />
                              ) : (
                                <ClockCountdownIcon data-icon="inline-start" />
                              )}
                              Simulasi terlambat
                            </Button>

                            <AlertDialog>
                              <AlertDialogTrigger
                                render={
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    disabled={isBusy}
                                  />
                                }
                              >
                                <ArrowCounterClockwiseIcon data-icon="inline-start" />
                                Kembalikan
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>
                                    Konfirmasi pengembalian buku
                                  </AlertDialogTitle>
                                  <AlertDialogDescription>
                                    Catat pengembalian untuk &ldquo;
                                    {loan.book_judul}&rdquo; yang dipinjam oleh{" "}
                                    {loan.member_nama}
                                    {loan.is_overdue
                                      ? ` (terlambat ${loan.overdue_days} hari)`
                                      : ""}
                                    ?
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Batal</AlertDialogCancel>
                                  <AlertDialogAction
                                    onClick={() => handleReturnLoan(loan)}
                                  >
                                    Catat pengembalian
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            Selesai
                          </span>
                        )}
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
