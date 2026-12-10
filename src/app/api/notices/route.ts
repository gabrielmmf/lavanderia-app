import { NextResponse } from "next/server"
import { errorResponse } from "@/lib/api-errors"
import { listActiveNotices } from "@/lib/admin-service"

/** Avisos ativos da administração, exibidos na tela principal. */
export async function GET() {
  try {
    return NextResponse.json(await listActiveNotices())
  } catch (error) {
    return errorResponse(error, 500)
  }
}
