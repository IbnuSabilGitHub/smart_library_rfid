"use client"

import * as React from "react"
import {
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
  CardAction,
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
import type { MemberRecord } from "@/lib/types"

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
  const [memberSearch, setMemberSearch] = React.useState("")
  const [deletingId, setDeletingId] = React.useState<number | null>(null)

  React.useEffect(() => {
    return subscribeRegScan((scan) => {
      if (scan.registrationTarget && scan.registrationTarget !== "MEMBER") {
        return
      }

      if (scan.tagType && scan.tagType !== "EKTP") {
        const sakInfo = scan.sak ? ` (SAK ${scan.sak})` : ""
        const msg =
          scan.tagType === "STICKER"
            ? `Tag ${formatUidSpaced(scan.uid)} terdeteksi sebagai Stiker Buku${sakInfo}, bukan kartu e-KTP. Daftarkan melalui menu Manajemen Buku.`
            : `Tag ${formatUidSpaced(scan.uid)} terdeteksi sebagai kartu/tag non-standar${sakInfo}, bukan e-KTP 7-byte (SAK 0x20).`
        setMemberError(msg)
        toast.add({
          type: "error",
          title:
            scan.tagType === "STICKER"
              ? "Jenis tag tidak cocok (Stiker Buku)"
              : "Tag non-standar ditolak",
          description: msg,
        })
        return
      }

      if (scan.action === "DENIED") {
        const msg = `UID ${formatUidSpaced(scan.uid)} sudah terdaftar (${scan.oledDetail ?? "data sudah ada"}). Gunakan kartu e-KTP yang belum terdaftar.`
        setMemberError(msg)
        toast.add({
          type: "error",
          title: "UID sudah terdaftar",
          description: msg,
        })
        return
      }

      setMemberError(null)
      toast.add({
        type: "info",
        title: "UID e-KTP tertangkap dari RFID-RC522",
        description: `${formatUidSpaced(scan.uid)} otomatis dimasukkan ke formulir anggota.`,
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
      setMemberError("Tidak dapat menghubungi server Next.js.")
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
        description: "Tidak dapat menghubungi server Next.js.",
      })
    } finally {
      setDeletingId(null)
    }
  }

  const normalizedSearch = memberSearch.trim().toLowerCase()
  const filteredMembers = members.filter((m) => {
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5 xl:col-span-4">
          <CardHeader>
            <CardTitle>Tambah anggota e-KTP</CardTitle>
            <CardDescription>
              Memetakan UID serial fisik e-KTP ke identitas mahasiswa tanpa
              menyimpan data kependudukan terenkripsi.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-1">
            <form
              onSubmit={handleCreateMember}
              className="flex h-full flex-col justify-between gap-4"
            >
              <FieldGroup className="gap-4">
                <Field data-invalid={Boolean(memberError)}>
                  <FieldLabel htmlFor="member-uid-input">UID e-KTP</FieldLabel>
                  <Input
                    id="member-uid-input"
                    placeholder="Wajib scan e-KTP pada RFID-RC522"
                    className="cursor-not-allowed bg-muted/40 font-mono uppercase placeholder:normal-case"
                    value={memberUid}
                    readOnly
                    aria-invalid={Boolean(memberError)}
                    required
                  />
                  <FieldDescription>
                    Terisi otomatis setelah scan e-KTP pada Mode Registrasi
                    e-KTP (input manual dinonaktifkan).
                  </FieldDescription>
                </Field>

                <Field data-invalid={Boolean(memberError)}>
                  <FieldLabel htmlFor="member-name-input">
                    Nama mahasiswa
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
              Batas kuota aktif maksimal {maxActiveLoans} buku per mahasiswa
            </CardDescription>
            <CardAction>
              <InputGroup className="w-48 sm:w-56">
                <InputGroupAddon>
                  <MagnifyingGlassIcon />
                </InputGroupAddon>
                <InputGroupInput
                  type="search"
                  placeholder="Cari nama, NIM, UID..."
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                />
              </InputGroup>
            </CardAction>
          </CardHeader>
          <CardContent>
            {filteredMembers.length === 0 ? (
              <Empty className="min-h-56 border border-dashed">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <UsersIcon />
                  </EmptyMedia>
                  <EmptyTitle>Belum ada anggota terdaftar</EmptyTitle>
                  <EmptyDescription>
                    Tambahkan data mahasiswa melalui formulir di samping.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Mahasiswa</TableHead>
                    <TableHead>UID e-KTP</TableHead>
                    <TableHead>Kuota</TableHead>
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
                        <TableCell className="font-mono text-xs">
                          {formatUidSpaced(member.uid_ktp)}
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
                            {member.active_loan_count}/{maxActiveLoans} aktif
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
