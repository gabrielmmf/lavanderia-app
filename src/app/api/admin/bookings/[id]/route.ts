import { NextResponse } from "next/server"
import { isAdminRequest } from "@/lib/admin-auth"
import { adminErrorResponse, unauthorizedResponse } from "@/lib/admin-api"
import { adminDeleteBooking } from "@/lib/admin-service"

/** Apaga qualquer agendamento, inclusive um já efetivado. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isAdminRequest(request)) return unauthorizedResponse()
  try {
    const { id } = await params
    await adminDeleteBooking(id)
    return NextResponse.json({ success: true })
  } catch (error) {
    return adminErrorResponse(error)
  }
}
