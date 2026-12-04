import { handleApiError, jsonNoStore, readJsonObject } from "@/lib/api-utils"
import { processTelemetry, verifyDeviceApiKey } from "@/lib/library-service"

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
    const temperature = Number(body.temperature)
    const humidity = Number(body.humidity)

    const result = processTelemetry(temperature, humidity)
    return jsonNoStore({ ok: true, ...result })
  } catch (error) {
    return handleApiError(error)
  }
}
