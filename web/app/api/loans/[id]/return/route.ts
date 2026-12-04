import {
  handleApiError,
  jsonNoStore,
  parsePositiveIntId,
} from "@/lib/api-utils"
import { returnLoanById } from "@/lib/library-service"

export const dynamic = "force-dynamic"

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const loanId = parsePositiveIntId(id)
    const loan = returnLoanById(loanId)
    return jsonNoStore({ ok: true, loan })
  } catch (error) {
    return handleApiError(error)
  }
}
