import { handleApiError, jsonNoStore } from "@/lib/api-utils"
import { syncDevice, verifyDeviceApiKey } from "@/lib/library-service"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  if (!verifyDeviceApiKey(request)) {
    return jsonNoStore(
      { ok: false, error: "UNAUTHORIZED", message: "Header X-API-Key tidak valid." },
      401
    )
  }

  try {
    const payload = syncDevice()
    return jsonNoStore(payload)
  } catch (error) {
    return handleApiError(error)
  }
}
