import { NextResponse } from "next/server"

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "smart-library-umkt-web",
    preset: "b7PaZO816h",
    style: "base-vega",
    base: "base",
    timestamp: new Date().toISOString(),
  })
}
