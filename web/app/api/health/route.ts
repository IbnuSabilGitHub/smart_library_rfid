import { jsonNoStore } from "@/lib/api-utils"
import { getDb } from "@/lib/db"
import { isTelegramConfigured } from "@/lib/telegram"

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    const db = getDb()
    db.prepare("SELECT 1 AS ok").get()

    return jsonNoStore({
      ok: true,
      service: "smart-library-umkt-web",
      database: "sqlite-wal",
      telegram_configured: isTelegramConfigured(),
      timestamp: new Date().toISOString(),
    })
  } catch (error) {
    console.error("[Health Check Error]", error)
    return jsonNoStore(
      {
        ok: false,
        service: "smart-library-umkt-web",
        error: "DATABASE_UNAVAILABLE",
      },
      500
    )
  }
}
