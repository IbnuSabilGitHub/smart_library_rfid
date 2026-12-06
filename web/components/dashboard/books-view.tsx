"use client"

import * as React from "react"
import {
  BookOpenIcon,
  CheckCircleIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react"

import { useDashboard } from "@/components/dashboard/dashboard-provider"
import { formatUidSpaced } from "@/components/dashboard/formatters"
import { UidCaptureBar } from "@/components/dashboard/uid-capture-bar"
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
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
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
import type { BookRecord } from "@/lib/types"

type BookFilter = "SEMUA" | "TERSEDIA" | "DIPINJAM"

const DEFAULT_RACK_PRESETS = [
  { code: "RAK-TI", label: "Teknologi & Komputer" },
  { code: "RAK-AGAMA", label: "Agama" },
  { code: "RAK-MANGA", label: "Manga & Komik" },
  { code: "RAK-SAINS", label: "Sains" },
  { code: "RAK-NOVEL", label: "Novel & Fiksi" },
  { code: "RAK-UMUM", label: "Umum" },
] as const

interface RackOption {
  code: string
  label: string
  count: number
  presetIndex: number
}

export function BooksView() {
  const { snapshot, refreshNow, subscribeRegScan } = useDashboard()
  const { books } = snapshot

  const bookUid =
    snapshot.device.reg_captured_target === "BOOK" &&
    snapshot.device.reg_captured_uid
      ? snapshot.device.reg_captured_uid
      : ""
  const [bookTitle, setBookTitle] = React.useState("")
  const [bookRack, setBookRack] = React.useState("")
  const [bookError, setBookError] = React.useState<string | null>(null)
  const [savingBook, setSavingBook] = React.useState(false)
  const [statusFilter, setStatusFilter] = React.useState<BookFilter>("SEMUA")
  const [bookSearch, setBookSearch] = React.useState("")
  const [deletingId, setDeletingId] = React.useState<number | null>(null)
  const [rackSheetOpen, setRackSheetOpen] = React.useState(false)
  const [rackSheetSearch, setRackSheetSearch] = React.useState("")

  const rackOptions = React.useMemo<RackOption[]>(() => {
    const rackMap = new Map<string, RackOption>()

    DEFAULT_RACK_PRESETS.forEach((preset, idx) => {
      rackMap.set(preset.code, {
        code: preset.code,
        label: preset.label,
        count: 0,
        presetIndex: idx,
      })
    })

    for (const book of books) {
      const code = book.kode_rak.trim().toUpperCase()
      if (!code) {
        continue
      }
      const existing = rackMap.get(code)
      if (existing) {
        existing.count += 1
      } else {
        rackMap.set(code, {
          code,
          label: "Rak tambahan",
          count: 1,
          presetIndex: Number.MAX_SAFE_INTEGER,
        })
      }
    }

    return Array.from(rackMap.values()).sort((a, b) => {
      if (b.count !== a.count) {
        return b.count - a.count
      }
      if (a.presetIndex !== b.presetIndex) {
        return a.presetIndex - b.presetIndex
      }
      return a.code.localeCompare(b.code)
    })
  }, [books])

  const topRackOptions = rackOptions.slice(0, 5)
  const normalizedRackQuery = rackSheetSearch.trim().toUpperCase()
  const filteredSheetRacks = rackOptions.filter(
    (item) =>
      !normalizedRackQuery ||
      item.code.includes(normalizedRackQuery) ||
      item.label.toUpperCase().includes(normalizedRackQuery)
  )
  const hasExactRackMatch =
    Boolean(normalizedRackQuery) &&
    rackOptions.some((item) => item.code === normalizedRackQuery)

  function selectRack(code: string) {
    setBookRack(code)
    setBookError(null)
    setRackSheetOpen(false)
    setRackSheetSearch("")
  }

  React.useEffect(() => {
    return subscribeRegScan((scan) => {
      if (scan.registrationTarget && scan.registrationTarget !== "BOOK") {
        return
      }

      if (scan.tagType && scan.tagType !== "STICKER") {
        const msg =
          scan.tagType === "EKTP"
            ? "Yang dipindai adalah kartu e-KTP, bukan stiker buku. Tempelkan stiker buku atau buka menu Anggota."
            : "Stiker tidak dikenali. Gunakan stiker buku yang valid."
        setBookError(msg)
        toast.add({
          type: "error",
          title:
            scan.tagType === "EKTP"
              ? "Yang dipindai adalah kartu e-KTP"
              : "Stiker tidak dikenali",
          description: msg,
        })
        return
      }

      if (scan.action === "DENIED") {
        const msg = `Stiker buku ini sudah terdaftar (${scan.oledDetail ?? "data sudah ada"}). Gunakan stiker yang belum terdaftar.`
        setBookError(msg)
        toast.add({
          type: "error",
          title: "Stiker buku sudah terdaftar",
          description: msg,
        })
        return
      }

      setBookError(null)
      toast.add({
        type: "info",
        title: "Stiker buku terbaca",
        description:
          "Silakan isi judul buku dan lokasi rak lalu klik Simpan buku.",
      })
    })
  }, [subscribeRegScan])

  async function handleCreateBook(event: React.FormEvent) {
    event.preventDefault()
    setBookError(null)
    setSavingBook(true)

    try {
      const response = await fetch("/api/books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uid_buku: bookUid,
          judul: bookTitle,
          kode_rak: bookRack,
        }),
      })
      const data = (await response.json()) as {
        ok?: boolean
        book?: BookRecord
        message?: string
      }

      if (!response.ok || !data.ok) {
        setBookError(data.message ?? "Gagal menyimpan data buku.")
        return
      }

      toast.add({
        type: "success",
        title: "Buku berhasil ditambahkan",
        description: `"${data.book?.judul}" (${data.book?.kode_rak}) siap dipinjam.`,
      })
      setBookTitle("")
      setBookRack("")
      await refreshNow(false)
    } catch {
      setBookError("Tidak dapat terhubung ke server. Coba lagi sebentar lagi.")
    } finally {
      setSavingBook(false)
    }
  }

  async function handleDeleteBook(book: BookRecord) {
    setDeletingId(book.id)
    try {
      const response = await fetch(`/api/books/${book.id}`, {
        method: "DELETE",
      })
      const data = (await response.json()) as {
        ok?: boolean
        message?: string
      }
      if (!response.ok || !data.ok) {
        toast.add({
          type: "error",
          title: "Tidak dapat menghapus buku",
          description: data.message ?? "Gagal menghapus buku.",
        })
        return
      }
      toast.add({
        type: "success",
        title: "Buku dihapus",
        description: `"${book.judul}" telah dihapus dari koleksi.`,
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
      setDeletingId(null)
    }
  }

  const normalizedSearch = bookSearch.trim().toLowerCase()
  const filteredBooks = books.filter((b) => {
    if (statusFilter !== "SEMUA" && b.status !== statusFilter) {
      return false
    }
    if (!normalizedSearch) {
      return true
    }
    return (
      b.judul.toLowerCase().includes(normalizedSearch) ||
      b.kode_rak.toLowerCase().includes(normalizedSearch) ||
      b.uid_buku.toLowerCase().includes(normalizedSearch)
    )
  })

  return (
    <div className="flex flex-col gap-6">
      <UidCaptureBar targetLabel="stiker buku" expectedTagType="STICKER" />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <Card className="lg:col-span-5 xl:col-span-4">
          <CardHeader>
            <CardTitle>Langkah 2: Isi data buku</CardTitle>
            <CardDescription>
              Lengkapi judul buku dan lokasi rak setelah stiker buku berhasil
              dipindai.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={handleCreateBook}
              className="flex flex-col gap-5"
            >
              <FieldGroup className="gap-4">
                <Field data-invalid={Boolean(bookError)}>
                  <FieldLabel>Stiker buku</FieldLabel>
                  {bookUid ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/35 bg-primary/5 px-3 py-2.5">
                      <span className="flex items-center gap-2 text-sm font-medium">
                        <CheckCircleIcon
                          weight="duotone"
                          className="size-4 text-primary"
                        />
                        Stiker buku siap didaftarkan
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {formatUidSpaced(bookUid)}
                      </span>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-border bg-muted/25 px-3 py-2.5 text-xs text-muted-foreground">
                      Belum ada stiker dipindai. Klik Mulai pindai buku di
                      bagian atas.
                    </div>
                  )}
                </Field>

                <Field data-invalid={Boolean(bookError)}>
                  <FieldLabel htmlFor="book-title-input">Judul buku</FieldLabel>
                  <Input
                    id="book-title-input"
                    placeholder="Contoh: Pemrograman Web Modern"
                    value={bookTitle}
                    onChange={(e) => setBookTitle(e.target.value)}
                    aria-invalid={Boolean(bookError)}
                    required
                  />
                </Field>

                <Field data-invalid={Boolean(bookError)}>
                  <FieldLabel htmlFor="book-rack-input">Lokasi rak</FieldLabel>
                  <Input
                    id="book-rack-input"
                    list="book-rack-suggestions"
                    placeholder="Contoh: RAK-TI"
                    className="font-mono uppercase placeholder:normal-case"
                    value={bookRack}
                    onChange={(e) => setBookRack(e.target.value)}
                    aria-invalid={Boolean(bookError)}
                    required
                  />
                  <datalist id="book-rack-suggestions">
                    {rackOptions.map((item) => (
                      <option
                        key={item.code}
                        value={item.code}
                        label={item.label}
                      />
                    ))}
                  </datalist>
                  <FieldDescription>
                    Pilih salah satu rak di bawah atau ketik kode rak baru.
                  </FieldDescription>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {topRackOptions.map((item) => (
                      <Button
                        key={item.code}
                        type="button"
                        size="sm"
                        variant={
                          bookRack.trim().toUpperCase() === item.code
                            ? "default"
                            : "outline"
                        }
                        title={`${item.label} (${item.count} buku)`}
                        onClick={() => selectRack(item.code)}
                      >
                        <span className="font-mono text-xs">{item.code}</span>
                        {item.count > 0 ? (
                          <span className="text-[11px] opacity-75 tabular-nums">
                            ({item.count})
                          </span>
                        ) : null}
                      </Button>
                    ))}
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setRackSheetOpen(true)}
                    >
                      <MagnifyingGlassIcon data-icon="inline-start" />
                      Semua rak ({rackOptions.length})
                    </Button>
                  </div>
                  {bookError ? <FieldError>{bookError}</FieldError> : null}
                </Field>
              </FieldGroup>

              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={savingBook || !bookUid}>
                  {savingBook ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <PlusIcon data-icon="inline-start" />
                  )}
                  Simpan buku
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7 xl:col-span-8">
          <CardHeader>
            <CardTitle>Daftar koleksi buku ({books.length})</CardTitle>
            <CardDescription>
              Ketersediaan buku dan lokasi rak saat ini.
            </CardDescription>
          </CardHeader>
          <CardContent className="gap-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <ToggleGroup
                variant="outline"
                spacing={0}
                value={[statusFilter]}
                onValueChange={(next) => {
                  const picked = next[0] as BookFilter | undefined
                  if (picked) {
                    setStatusFilter(picked)
                  }
                }}
              >
                <ToggleGroupItem value="SEMUA">Semua</ToggleGroupItem>
                <ToggleGroupItem value="TERSEDIA">Tersedia</ToggleGroupItem>
                <ToggleGroupItem value="DIPINJAM">Dipinjam</ToggleGroupItem>
              </ToggleGroup>

              <InputGroup className="sm:w-72">
                <InputGroupAddon>
                  <MagnifyingGlassIcon />
                </InputGroupAddon>
                <InputGroupInput
                  type="search"
                  placeholder="Cari judul, rak, atau stiker..."
                  value={bookSearch}
                  onChange={(e) => setBookSearch(e.target.value)}
                />
              </InputGroup>
            </div>

            {filteredBooks.length === 0 ? (
              <Empty className="min-h-56 border border-dashed">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <BookOpenIcon />
                  </EmptyMedia>
                  <EmptyTitle>
                    {books.length === 0
                      ? "Belum ada koleksi buku"
                      : "Tidak ada buku yang cocok"}
                  </EmptyTitle>
                  <EmptyDescription>
                    {books.length === 0
                      ? "Pindai stiker buku lalu isi formulir di samping."
                      : "Coba ubah filter atau kata kunci pencarian Anda."}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Judul buku</TableHead>
                    <TableHead>Rak</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Hapus</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredBooks.map((book) => {
                    const isDeleting = deletingId === book.id
                    const isBorrowed = book.status === "DIPINJAM"
                    return (
                      <TableRow key={book.id}>
                        <TableCell>
                          <div className="flex flex-col gap-0.5">
                            <span className="font-medium">{book.judul}</span>
                            {book.current_borrower_name ? (
                              <span className="text-xs text-muted-foreground">
                                Dipinjam oleh {book.current_borrower_name}
                              </span>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="font-mono">
                            {book.kode_rak}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={isBorrowed ? "default" : "secondary"}
                          >
                            {isBorrowed ? "Dipinjam" : "Tersedia"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <AlertDialog>
                            <AlertDialogTrigger
                              render={
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  disabled={isBorrowed || isDeleting}
                                  aria-label={`Hapus buku ${book.judul}`}
                                  title={
                                    isBorrowed
                                      ? "Buku sedang dipinjam dan belum dikembalikan"
                                      : `Hapus ${book.judul}`
                                  }
                                />
                              }
                            >
                              {isDeleting ? <Spinner /> : <TrashIcon />}
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>
                                  Hapus buku dari koleksi?
                                </AlertDialogTitle>
                                <AlertDialogDescription>
                                  Buku &ldquo;{book.judul}&rdquo; (
                                  {book.kode_rak}) beserta riwayat peminjaman
                                  selesai akan dihapus permanen.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Batal</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => handleDeleteBook(book)}
                                >
                                  Hapus buku
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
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

      <Sheet open={rackSheetOpen} onOpenChange={setRackSheetOpen}>
        <SheetContent side="right" className="flex flex-col gap-0 p-0">
          <SheetHeader className="border-b border-border">
            <SheetTitle>Pilih lokasi rak ({rackOptions.length})</SheetTitle>
            <SheetDescription>
              Diurutkan dari rak dengan buku terbanyak. Anda juga bisa mengetik
              kode rak baru.
            </SheetDescription>
          </SheetHeader>
          <div className="flex flex-1 flex-col gap-3 overflow-hidden p-4">
            <InputGroup>
              <InputGroupAddon>
                <MagnifyingGlassIcon />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                placeholder="Cari kode rak atau ketik rak baru..."
                value={rackSheetSearch}
                onChange={(e) => setRackSheetSearch(e.target.value)}
              />
            </InputGroup>

            {normalizedRackQuery.length >= 2 && !hasExactRackMatch ? (
              <Button
                type="button"
                variant="outline"
                className="justify-start font-mono"
                onClick={() => selectRack(normalizedRackQuery)}
              >
                <PlusIcon data-icon="inline-start" />
                Gunakan rak baru &ldquo;{normalizedRackQuery}&rdquo;
              </Button>
            ) : null}

            <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto pr-1">
              {filteredSheetRacks.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  Tidak ada rak yang cocok. Tekan tombol di atas untuk membuat
                  rak baru.
                </p>
              ) : (
                filteredSheetRacks.map((item) => {
                  const isActive =
                    bookRack.trim().toUpperCase() === item.code
                  return (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => selectRack(item.code)}
                      className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors ${
                        isActive
                          ? "border-primary bg-primary/10"
                          : "border-border hover:bg-muted/50"
                      }`}
                    >
                      <div className="flex flex-col gap-0.5">
                        <span className="font-mono text-sm font-semibold">
                          {item.code}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {item.label}
                        </span>
                      </div>
                      <Badge variant="secondary" className="tabular-nums">
                        {item.count} buku
                      </Badge>
                    </button>
                  )
                })
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
