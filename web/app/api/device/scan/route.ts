import { handleApiError, jsonNoStore, readJsonObject } from "@/lib/api-utils"
import { processRfidScan, verifyDeviceApiKey } from "@/lib/library-service"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  if (!verifyDeviceApiKey(request)) {
    return jsonNoStore(
      { ok: false, error: "UNAUTHORIZED", message: "Header X-API-Key tidak valid." },
      401
    )
  }

  try {
    const body = await readJsonObject(request)
    const uid = typeof body.uid === "string" ? body.uid : ""
    const activeMemberUid =
      typeof body.active_member_uid === "string"
        ? body.active_member_uid
        : null

    const response = processRfidScan(uid, activeMemberUid)
    return jsonNoStore(response)
  } catch (error) {
    return handleApiError(error)
  }
}
