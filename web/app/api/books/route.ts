import {
  handleApiError,
  jsonNoStore,
  parsePositiveIntId,
  readJsonObject,
} from "@/lib/api-utils"
import {
  createBook,
  deleteBook,
  listBooks,
  ServiceError,
} from "@/lib/library-service"

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    return jsonNoStore({ ok: true, books: listBooks() })
  } catch (error) {
    return handleApiError(error)
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJsonObject(request)
    const uidBuku = typeof body.uid_buku === "string" ? body.uid_buku : ""
    const judul = typeof body.judul === "string" ? body.judul : ""
    const kodeRak = typeof body.kode_rak === "string" ? body.kode_rak : ""

    const book = createBook({ uid_buku: uidBuku, judul, kode_rak: kodeRak })
    return jsonNoStore({ ok: true, book }, 201)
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
      throw new ServiceError(400, "MISSING_ID", "Parameter id buku wajib diisi.")
    }

    const bookId = parsePositiveIntId(rawId)
    deleteBook(bookId)
    return jsonNoStore({ ok: true, id: bookId })
  } catch (error) {
    return handleApiError(error)
  }
}
