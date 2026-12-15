import { NextResponse } from "next/server"
import { isAdminRequest } from "@/lib/admin-auth"
import { adminErrorResponse, unauthorizedResponse } from "@/lib/admin-api"
import { deleteMaintenance } from "@/lib/admin-service"

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isAdminRequest(request)) return unauthorizedResponse()
  try {
    const { id } = await params
    await deleteMaintenance(id)
    return NextResponse.json({ success: true })
  } catch (error) {
    return adminErrorResponse(error)
  }
}
