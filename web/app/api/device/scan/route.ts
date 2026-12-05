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
    const tagType = typeof body.tag_type === "string" ? body.tag_type : null
    const sak = typeof body.sak === "string" ? body.sak : null
    const uidLen =
      typeof body.uid_len === "number" && Number.isFinite(body.uid_len)
        ? body.uid_len
        : null

    const response = processRfidScan(uid, activeMemberUid, {
      tagType,
      sak,
      uidLen,
    })
    return jsonNoStore(response)
  } catch (error) {
    return handleApiError(error)
  }
}
