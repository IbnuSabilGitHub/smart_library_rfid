import { handleApiError, jsonNoStore } from "@/lib/api-utils"
import { getDashboardSnapshot } from "@/lib/library-service"

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    const snapshot = getDashboardSnapshot()
    return jsonNoStore(snapshot)
  } catch (error) {
    return handleApiError(error)
  }
}
