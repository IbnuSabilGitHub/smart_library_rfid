import {
  handleApiError,
  jsonNoStore,
  parsePositiveIntId,
} from "@/lib/api-utils"
import { deleteMember } from "@/lib/library-service"

export const dynamic = "force-dynamic"

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const memberId = parsePositiveIntId(id)
    deleteMember(memberId)
    return jsonNoStore({ ok: true, id: memberId })
  } catch (error) {
    return handleApiError(error)
  }
}
