import { NextResponse } from "next/server"
import { isAdminRequest } from "@/lib/admin-auth"
import { adminErrorResponse, unauthorizedResponse } from "@/lib/admin-api"
import { deleteNotice, setNoticeActive } from "@/lib/admin-service"

type Params = { params: Promise<{ id: string }> }

export async function PATCH(request: Request, { params }: Params) {
  if (!isAdminRequest(request)) return unauthorizedResponse()
  try {
    const { id } = await params
    const body = (await request.json()) as { isActive?: unknown }
    return NextResponse.json(await setNoticeActive(id, body.isActive))
  } catch (error) {
    return adminErrorResponse(error)
  }
}

export async function DELETE(request: Request, { params }: Params) {
  if (!isAdminRequest(request)) return unauthorizedResponse()
  try {
    const { id } = await params
    await deleteNotice(id)
    return NextResponse.json({ success: true })
  } catch (error) {
    return adminErrorResponse(error)
  }
}
