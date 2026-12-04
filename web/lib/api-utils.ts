import { NextResponse } from "next/server"

import { ServiceError } from "@/lib/library-service"

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
}

export function jsonNoStore(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: NO_STORE_HEADERS })
}

export async function readJsonObject(
  request: Request
): Promise<Record<string, unknown>> {
  let parsed: unknown
  try {
    parsed = await request.json()
  } catch {
    throw new ServiceError(
      400,
      "INVALID_JSON",
      "Body permintaan harus berupa JSON yang valid."
    )
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new ServiceError(
      400,
      "INVALID_BODY",
      "Body permintaan harus berupa objek JSON."
    )
  }

  return parsed as Record<string, unknown>
}

export function parsePositiveIntId(raw: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new ServiceError(400, "INVALID_ID", "ID harus berupa bilangan bulat positif.")
  }
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new ServiceError(400, "INVALID_ID", "ID harus lebih besar dari nol.")
  }
  return value
}

export function handleApiError(error: unknown) {
  if (error instanceof ServiceError) {
    return jsonNoStore(
      { ok: false, error: error.code, message: error.message },
      error.status
    )
  }

  console.error("[API Error]", error)
  return jsonNoStore(
    {
      ok: false,
      error: "INTERNAL_ERROR",
      message: "Terjadi kesalahan internal pada server.",
    },
    500
  )
}
