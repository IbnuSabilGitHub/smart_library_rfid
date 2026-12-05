import {
  handleApiError,
  jsonNoStore,
  parsePositiveIntId,
  readJsonObject,
} from "@/lib/api-utils"
import { extendLoanDueDate } from "@/lib/library-service"

export const dynamic = "force-dynamic"

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const loanId = parsePositiveIntId(id)
    const body: Record<string, unknown> = await readJsonObject(request).catch(
      () => ({})
    )
    const days =
      typeof body.days === "number" && Number.isFinite(body.days)
        ? body.days
        : undefined

    const loan = extendLoanDueDate(loanId, days)
    return jsonNoStore({ ok: true, loan })
  } catch (error) {
    return handleApiError(error)
  }
}
