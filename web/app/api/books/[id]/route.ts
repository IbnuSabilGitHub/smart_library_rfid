import {
  handleApiError,
  jsonNoStore,
  parsePositiveIntId,
} from "@/lib/api-utils"
import { deleteBook } from "@/lib/library-service"

export const dynamic = "force-dynamic"

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const bookId = parsePositiveIntId(id)
    deleteBook(bookId)
    return jsonNoStore({ ok: true, id: bookId })
  } catch (error) {
    return handleApiError(error)
  }
}
