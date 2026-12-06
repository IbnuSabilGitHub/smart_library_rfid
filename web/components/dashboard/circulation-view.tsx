"use client"

import * as React from "react"
import Link from "next/link"
import {
  ArrowCounterClockwiseIcon,
  BooksIcon,
  MagnifyingGlassIcon,
  PlusIcon,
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
  const { snapshot, refreshNow } = useDashboard()
  const { loans, kpi, device } = snapshot

  const [filter, setFilter] = React.useState<LoanFilter>("SEMUA")
  const [query, setQuery] = React.useState("")
  const [busyLoanId, setBusyLoanId] = React.useState<number | null>(null)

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
        title: `Masa pinjam diperpanjang (+${device.loan_duration_days} hari)`,
        description: `"${loan.book_judul}" untuk ${loan.member_nama} kini jatuh tempo ${formatDateShortWita(data.loan?.due_at ?? loan.due_at)}.`,
      })
      await refreshNow(false)
    } catch {
      toast.add({
        type: "error",
        title: "Koneksi gagal",
        description:
          "Tidak dapat terhubung ke server. Coba lagi sebentar lagi.",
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
        description:
          "Tidak dapat terhubung ke server. Coba lagi sebentar lagi.",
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
          Terlambat ({loan.overdue_days} hr)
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
      {/* Consistent 4-Metric Summary Strip */}
      <div className="grid grid-cols-2 gap-4 rounded-xl border border-border bg-card px-5 py-4 md:flex md:items-center md:justify-between">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">Sedang dipinjam</span>
          <span className="font-heading text-2xl font-semibold tabular-nums">
            {kpi.active_loans}
          </span>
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
            Sudah dikembalikan
          </span>
          <span className="font-heading text-2xl font-semibold tabular-nums">
            {returnedCount}
          </span>
        </div>

        <Separator orientation="vertical" className="hidden h-10 md:block" />

        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">Aturan berlaku</span>
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-semibold tabular-nums">
              {device.loan_duration_days} hari, maks. {device.max_active_loans}{" "}
              buku
            </span>
            <Button
              variant="ghost"
              size="sm"
              render={<Link href="/pengaturan" />}
              nativeButton={false}
            >
              Ubah
            </Button>
          </div>
        </div>
      </div>

      {/* Main Circulation Table */}
      <Card>
        <CardHeader>
          <CardTitle>Daftar peminjaman &amp; pengembalian</CardTitle>
          <CardDescription>
            Kelola buku yang sedang dipinjam, perpanjang masa pinjam, atau
            catat pengembalian.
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
                placeholder="Cari nama, NIM, judul buku, atau rak..."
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
                <EmptyTitle>Tidak ada data peminjaman</EmptyTitle>
                <EmptyDescription>
                  {loans.length === 0
                    ? "Belum ada transaksi peminjaman. Tempelkan kartu e-KTP lalu stiker buku di alat pemindai."
                    : "Tidak ada data yang cocok dengan filter atau kata kunci pencarian."}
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
