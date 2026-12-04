"use client"

import * as React from "react"
import {
  BookOpenIcon,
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

export function BooksView() {
  const { snapshot, refreshNow, subscribeRegScan } = useDashboard()
  const { books } = snapshot

  const [bookUid, setBookUid] = React.useState("")
  const [bookTitle, setBookTitle] = React.useState("")
  const [bookRack, setBookRack] = React.useState("")
  const [bookError, setBookError] = React.useState<string | null>(null)
  const [savingBook, setSavingBook] = React.useState(false)
  const [statusFilter, setStatusFilter] = React.useState<BookFilter>("SEMUA")
  const [bookSearch, setBookSearch] = React.useState("")
  const [deletingId, setDeletingId] = React.useState<number | null>(null)

  React.useEffect(() => {
    return subscribeRegScan((uid) => {
      setBookUid(uid)
      setBookError(null)
      toast.add({
        type: "info",
        title: "UID tag buku tertangkap dari PN532",
        description: `${formatUidSpaced(uid)} otomatis dimasukkan ke formulir buku.`,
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
        description: `"${data.book?.judul}" (${data.book?.kode_rak}) berstatus TERSEDIA.`,
      })
      setBookUid("")
      setBookTitle("")
      setBookRack("")
      await refreshNow(false)
    } catch {
      setBookError("Tidak dapat menghubungi server Next.js.")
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
        description: "Tidak dapat menghubungi server Next.js.",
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
      <UidCaptureBar
        targetLabel="stiker RFID buku"
        onUseUid={(uid) => {
          setBookUid(uid)
          setBookError(null)
        }}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5 xl:col-span-4">
          <CardHeader>
            <CardTitle>Tambah koleksi buku</CardTitle>
            <CardDescription>
              Daftarkan stiker RFID 13,56 MHz yang ditempel pada buku koleksi
              Perpustakaan UMKT.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-1">
            <form
              onSubmit={handleCreateBook}
              className="flex h-full flex-col justify-between gap-4"
            >
              <FieldGroup className="gap-4">
                <Field data-invalid={Boolean(bookError)}>
                  <FieldLabel htmlFor="book-uid-input">UID tag buku</FieldLabel>
                  <Input
                    id="book-uid-input"
                    placeholder="Contoh: A1B2C3D4"
                    className="font-mono uppercase placeholder:normal-case"
                    value={bookUid}
                    onChange={(e) => setBookUid(e.target.value)}
                    aria-invalid={Boolean(bookError)}
                    required
                  />
                  <FieldDescription>
                    UID unik tag MIFARE/NTAG pada sampul dalam buku.
                  </FieldDescription>
                </Field>

                <Field data-invalid={Boolean(bookError)}>
                  <FieldLabel htmlFor="book-title-input">Judul buku</FieldLabel>
                  <Input
                    id="book-title-input"
                    placeholder="Contoh: Internet of Things dengan ESP32"
                    value={bookTitle}
                    onChange={(e) => setBookTitle(e.target.value)}
                    aria-invalid={Boolean(bookError)}
                    required
                  />
                </Field>

                <Field data-invalid={Boolean(bookError)}>
                  <FieldLabel htmlFor="book-rack-input">Kode rak</FieldLabel>
                  <Input
                    id="book-rack-input"
                    placeholder="Contoh: RAK-TI-01"
                    className="font-mono uppercase placeholder:normal-case"
                    value={bookRack}
                    onChange={(e) => setBookRack(e.target.value)}
                    aria-invalid={Boolean(bookError)}
                    required
                  />
                  {bookError ? <FieldError>{bookError}</FieldError> : null}
                </Field>
              </FieldGroup>

              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={savingBook}>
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
              Status ketersediaan fisik dan posisi rak buku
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

              <InputGroup className="sm:w-56">
                <InputGroupAddon>
                  <MagnifyingGlassIcon />
                </InputGroupAddon>
                <InputGroupInput
                  type="search"
                  placeholder="Cari judul, rak, UID..."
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
                  <EmptyTitle>Belum ada koleksi buku</EmptyTitle>
                  <EmptyDescription>
                    Daftarkan stiker RFID buku melalui formulir di samping.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Judul &amp; rak</TableHead>
                    <TableHead>UID tag</TableHead>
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
                            <span className="font-mono text-xs text-muted-foreground">
                              {book.kode_rak}
                              {book.current_borrower_name
                                ? ` (${book.current_borrower_name})`
                                : ""}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {formatUidSpaced(book.uid_buku)}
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
    </div>
  )
}
