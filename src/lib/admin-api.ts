import { NextResponse } from "next/server"
import { errorResponse } from "./api-errors"
import { BookingNotFoundError } from "./booking-rules"
import { AdminResourceNotFoundError } from "./admin-service"

/** Resposta padrão para quem chama uma rota de admin sem sessão válida. */
export function unauthorizedResponse() {
  return NextResponse.json(
    { error: "Entre no painel administrativo para continuar", code: "Unauthorized" },
    { status: 401 }
  )
}

/** Traduz os erros do `admin-service` em status HTTP. */
export function adminErrorResponse(error: unknown) {
  if (error instanceof AdminResourceNotFoundError || error instanceof BookingNotFoundError) {
    return errorResponse(error, 404)
  }
  return errorResponse(error, 400)
}
