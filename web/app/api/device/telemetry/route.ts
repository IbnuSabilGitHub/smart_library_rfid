import { handleApiError, jsonNoStore, readJsonObject } from "@/lib/api-utils"
import {
  processTelemetry,
  ServiceError,
  verifyDeviceApiKey,
} from "@/lib/library-service"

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
    if (
      typeof body.temperature !== "number" ||
      !Number.isFinite(body.temperature)
    ) {
      throw new ServiceError(
        400,
        "INVALID_TEMPERATURE",
        "Nilai suhu harus berupa angka valid."
      )
    }
    if (typeof body.humidity !== "number" || !Number.isFinite(body.humidity)) {
      throw new ServiceError(
        400,
        "INVALID_HUMIDITY",
        "Nilai kelembapan harus berupa angka valid."
      )
    }

    const result = processTelemetry(body.temperature, body.humidity)
    return jsonNoStore({ ok: true, ...result })
  } catch (error) {
    return handleApiError(error)
  }
}
