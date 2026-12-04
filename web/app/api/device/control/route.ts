import { handleApiError, jsonNoStore, readJsonObject } from "@/lib/api-utils"
import {
  ServiceError,
  updateDeviceControl,
  type DeviceControlInput,
} from "@/lib/library-service"
import type { DeviceMode } from "@/lib/types"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  try {
    const body = await readJsonObject(request)
    const input: DeviceControlInput = {}

    if (body.mode !== undefined) {
      if (body.mode !== "TRANSAKSI" && body.mode !== "REGISTRASI") {
        throw new ServiceError(
          400,
          "INVALID_MODE",
          "Mode perangkat harus TRANSAKSI atau REGISTRASI."
        )
      }
      input.mode = body.mode as DeviceMode
    }

    if (body.mute_alarm !== undefined) {
      if (typeof body.mute_alarm !== "boolean") {
        throw new ServiceError(
          400,
          "INVALID_MUTE",
          "Nilai mute_alarm harus boolean."
        )
      }
      input.mute_alarm = body.mute_alarm
    }

    if (body.test_buzzer !== undefined) {
      if (typeof body.test_buzzer !== "boolean") {
        throw new ServiceError(
          400,
          "INVALID_TEST_BUZZER",
          "Nilai test_buzzer harus boolean."
        )
      }
      input.test_buzzer = body.test_buzzer
    }

    if (body.humidity_threshold !== undefined) {
      input.humidity_threshold = Number(body.humidity_threshold)
    }

    if (body.temp_threshold !== undefined) {
      input.temp_threshold = Number(body.temp_threshold)
    }

    if (body.clear_last_scan !== undefined) {
      input.clear_last_scan = Boolean(body.clear_last_scan)
    }

    if (Object.keys(input).length === 0) {
      throw new ServiceError(
        400,
        "EMPTY_CONTROL",
        "Minimal satu parameter kendali harus dikirim."
      )
    }

    const device = updateDeviceControl(input, "Dashboard")
    return jsonNoStore({ ok: true, device })
  } catch (error) {
    return handleApiError(error)
  }
}
