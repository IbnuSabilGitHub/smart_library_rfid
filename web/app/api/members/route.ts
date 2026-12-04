import {
  handleApiError,
  jsonNoStore,
  parsePositiveIntId,
  readJsonObject,
} from "@/lib/api-utils"
import {
  createMember,
  deleteMember,
  listMembers,
  ServiceError,
} from "@/lib/library-service"

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    return jsonNoStore({ ok: true, members: listMembers() })
  } catch (error) {
    return handleApiError(error)
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJsonObject(request)
    const uidKtp = typeof body.uid_ktp === "string" ? body.uid_ktp : ""
    const nama = typeof body.nama === "string" ? body.nama : ""
    const nim = typeof body.nim === "string" ? body.nim : ""

    const member = createMember({ uid_ktp: uidKtp, nama, nim })
    return jsonNoStore({ ok: true, member }, 201)
  } catch (error) {
    return handleApiError(error)
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    let rawId = searchParams.get("id")

    if (!rawId) {
      const body = await readJsonObject(request).catch(() => null)
      if (body && body.id !== undefined) {
        rawId = String(body.id)
      }
    }

    if (!rawId) {
      throw new ServiceError(400, "MISSING_ID", "Parameter id anggota wajib diisi.")
    }

    const memberId = parsePositiveIntId(rawId)
    deleteMember(memberId)
    return jsonNoStore({ ok: true, id: memberId })
  } catch (error) {
    return handleApiError(error)
  }
}
