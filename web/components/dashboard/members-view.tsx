"use client"

import * as React from "react"
import {
  CheckCircleIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  TrashIcon,
  UsersIcon,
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
import type { MemberRecord } from "@/lib/types"

type MemberFilter = "SEMUA" | "MEMINJAM" | "PENUH"

export function MembersView() {
  const { snapshot, refreshNow, subscribeRegScan } = useDashboard()
  const { members, device } = snapshot
  const maxActiveLoans = device.max_active_loans

  const memberUid =
    snapshot.device.reg_captured_target === "MEMBER" &&
    snapshot.device.reg_captured_uid
      ? snapshot.device.reg_captured_uid
      : ""
  const [memberName, setMemberName] = React.useState("")
  const [memberNim, setMemberNim] = React.useState("")
  const [memberError, setMemberError] = React.useState<string | null>(null)
  const [savingMember, setSavingMember] = React.useState(false)
  const [memberFilter, setMemberFilter] = React.useState<MemberFilter>("SEMUA")
  const [memberSearch, setMemberSearch] = React.useState("")
  const [deletingId, setDeletingId] = React.useState<number | null>(null)

  React.useEffect(() => {
    return subscribeRegScan((scan) => {
      if (scan.registrationTarget && scan.registrationTarget !== "MEMBER") {
        return
      }

      if (scan.tagType && scan.tagType !== "EKTP") {
        const msg =
          scan.tagType === "STICKER"
            ? "Yang dipindai adalah stiker buku, bukan e-KTP. Tempelkan kartu e-KTP mahasiswa atau buka menu Koleksi Buku."
            : "Kartu tidak dikenali sebagai e-KTP. Gunakan kartu e-KTP yang valid."
        setMemberError(msg)
        toast.add({
          type: "error",
          title:
            scan.tagType === "STICKER"
              ? "Yang dipindai adalah stiker buku"
              : "Kartu tidak dikenali",
          description: msg,
        })
        return
      }

      if (scan.action === "DENIED") {
        const msg = `Kartu e-KTP ini sudah terdaftar (${scan.oledDetail ?? "data sudah ada"}). Gunakan kartu e-KTP yang belum terdaftar.`
        setMemberError(msg)
        toast.add({
          type: "error",
          title: "Kartu e-KTP sudah terdaftar",
          description: msg,
        })
        return
      }

      setMemberError(null)
      toast.add({
        type: "info",
        title: "Kartu e-KTP terbaca",
        description:
          "Silakan isi nama dan NIM mahasiswa lalu klik Simpan anggota.",
      })
    })
  }, [subscribeRegScan])

  async function handleCreateMember(event: React.FormEvent) {
    event.preventDefault()
    setMemberError(null)
    setSavingMember(true)

    try {
      const response = await fetch("/api/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uid_ktp: memberUid,
          nama: memberName,
          nim: memberNim,
        }),
      })
      const data = (await response.json()) as {
        ok?: boolean
        member?: MemberRecord
        message?: string
      }

      if (!response.ok || !data.ok) {
        setMemberError(data.message ?? "Gagal menyimpan data anggota.")
        return
      }

      toast.add({
        type: "success",
        title: "Anggota berhasil disimpan",
        description: `${data.member?.nama} (${data.member?.nim}) siap meminjam buku.`,
      })
      setMemberName("")
      setMemberNim("")
      await refreshNow(false)
    } catch {
      setMemberError(
        "Tidak dapat terhubung ke server. Coba lagi sebentar lagi."
      )
    } finally {
      setSavingMember(false)
    }
  }

  async function handleDeleteMember(member: MemberRecord) {
    setDeletingId(member.id)
    try {
      const response = await fetch(`/api/members/${member.id}`, {
        method: "DELETE",
      })
      const data = (await response.json()) as {
        ok?: boolean
        message?: string
      }
      if (!response.ok || !data.ok) {
        toast.add({
          type: "error",
          title: "Tidak dapat menghapus anggota",
          description: data.message ?? "Gagal menghapus anggota.",
        })
        return
      }
      toast.add({
        type: "success",
        title: "Anggota dihapus",
        description: `${member.nama} telah dihapus dari daftar.`,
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

  const normalizedSearch = memberSearch.trim().toLowerCase()
  const filteredMembers = members.filter((m) => {
    if (memberFilter === "MEMINJAM" && m.active_loan_count === 0) {
      return false
    }
    if (memberFilter === "PENUH" && m.active_loan_count < maxActiveLoans) {
      return false
    }
    if (!normalizedSearch) {
      return true
    }
    return (
      m.nama.toLowerCase().includes(normalizedSearch) ||
      m.nim.toLowerCase().includes(normalizedSearch) ||
      m.uid_ktp.toLowerCase().includes(normalizedSearch)
    )
  })

  return (
    <div className="flex flex-col gap-6">
      <UidCaptureBar
        targetLabel="kartu e-KTP mahasiswa"
        expectedTagType="EKTP"
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <Card className="lg:col-span-5 xl:col-span-4">
          <CardHeader>
            <CardTitle>Langkah 2: Isi data anggota</CardTitle>
            <CardDescription>
              Lengkapi nama dan NIM setelah e-KTP berhasil dipindai.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={handleCreateMember}
              className="flex flex-col gap-5"
            >
              <FieldGroup className="gap-4">
                <Field data-invalid={Boolean(memberError)}>
                  <FieldLabel>Kartu e-KTP</FieldLabel>
                  {memberUid ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/35 bg-primary/5 px-3 py-2.5">
                      <span className="flex items-center gap-2 text-sm font-medium">
                        <CheckCircleIcon
                          weight="duotone"
                          className="size-4 text-primary"
                        />
                        Kartu e-KTP siap didaftarkan
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {formatUidSpaced(memberUid)}
                      </span>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-border bg-muted/25 px-3 py-2.5 text-xs text-muted-foreground">
                      Belum ada kartu dipindai. Klik Mulai pindai e-KTP di
                      bagian atas.
                    </div>
                  )}
                </Field>

                <Field data-invalid={Boolean(memberError)}>
                  <FieldLabel htmlFor="member-name-input">
                    Nama lengkap mahasiswa
                  </FieldLabel>
                  <Input
                    id="member-name-input"
                    placeholder="Contoh: Ahmad Fauzan"
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    aria-invalid={Boolean(memberError)}
                    required
                  />
                </Field>

                <Field data-invalid={Boolean(memberError)}>
                  <FieldLabel htmlFor="member-nim-input">NIM</FieldLabel>
                  <Input
                    id="member-nim-input"
                    placeholder="Contoh: 2311102441001"
                    className="font-mono tabular-nums"
                    value={memberNim}
                    onChange={(e) => setMemberNim(e.target.value)}
                    aria-invalid={Boolean(memberError)}
                    required
                  />
                  {memberError ? <FieldError>{memberError}</FieldError> : null}
                </Field>
              </FieldGroup>

              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={savingMember || !memberUid}>
                  {savingMember ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <PlusIcon data-icon="inline-start" />
                  )}
                  Simpan anggota
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7 xl:col-span-8">
          <CardHeader>
            <CardTitle>Daftar anggota ({members.length})</CardTitle>
            <CardDescription>
              Setiap anggota dapat meminjam hingga {maxActiveLoans} buku
              sekaligus.
            </CardDescription>
          </CardHeader>
          <CardContent className="gap-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <ToggleGroup
                variant="outline"
                spacing={0}
                value={[memberFilter]}
                onValueChange={(next) => {
                  const picked = next[0] as MemberFilter | undefined
                  if (picked) {
                    setMemberFilter(picked)
                  }
                }}
              >
                <ToggleGroupItem value="SEMUA">Semua</ToggleGroupItem>
                <ToggleGroupItem value="MEMINJAM">Meminjam</ToggleGroupItem>
                <ToggleGroupItem value="PENUH">Kuota penuh</ToggleGroupItem>
              </ToggleGroup>

              <InputGroup className="sm:w-72">
                <InputGroupAddon>
                  <MagnifyingGlassIcon />
                </InputGroupAddon>
                <InputGroupInput
                  type="search"
                  placeholder="Cari nama, NIM, atau kode..."
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                />
              </InputGroup>
            </div>

            {filteredMembers.length === 0 ? (
              <Empty className="min-h-56 border border-dashed">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <UsersIcon />
                  </EmptyMedia>
                  <EmptyTitle>
                    {members.length === 0
                      ? "Belum ada anggota terdaftar"
                      : "Tidak ada anggota yang cocok"}
                  </EmptyTitle>
                  <EmptyDescription>
                    {members.length === 0
                      ? "Pindai kartu e-KTP mahasiswa lalu isi formulir di samping."
                      : "Coba ubah filter atau kata kunci pencarian Anda."}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Anggota</TableHead>
                    <TableHead>Kartu</TableHead>
                    <TableHead>Pinjaman</TableHead>
                    <TableHead className="text-right">Hapus</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredMembers.map((member) => {
                    const isDeleting = deletingId === member.id
                    const hasActive = member.active_loan_count > 0
                    return (
                      <TableRow key={member.id}>
                        <TableCell>
                          <div className="flex flex-col gap-0.5">
                            <span className="font-medium">{member.nama}</span>
                            <span className="font-mono text-xs text-muted-foreground tabular-nums">
                              {member.nim}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col items-start gap-0.5">
                            <Badge variant="outline">e-KTP aktif</Badge>
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {formatUidSpaced(member.uid_ktp)}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              member.active_loan_count >= maxActiveLoans
                                ? "destructive"
                                : member.active_loan_count > 0
                                  ? "default"
                                  : "secondary"
                            }
                          >
                            {member.active_loan_count}/{maxActiveLoans} buku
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
                                  disabled={hasActive || isDeleting}
                                  aria-label={`Hapus anggota ${member.nama}`}
                                  title={
                                    hasActive
                                      ? "Tidak dapat dihapus selama masih ada pinjaman aktif"
                                      : `Hapus ${member.nama}`
                                  }
                                />
                              }
                            >
                              {isDeleting ? <Spinner /> : <TrashIcon />}
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>
                                  Hapus data anggota?
                                </AlertDialogTitle>
                                <AlertDialogDescription>
                                  Data mahasiswa {member.nama} ({member.nim})
                                  beserta riwayat peminjaman yang sudah selesai
                                  akan dihapus permanen.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Batal</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => handleDeleteMember(member)}
                                >
                                  Hapus anggota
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
