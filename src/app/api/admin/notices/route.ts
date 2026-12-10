import { NextResponse } from "next/server"
import { isAdminRequest } from "@/lib/admin-auth"
import { adminErrorResponse, unauthorizedResponse } from "@/lib/admin-api"
import { createNotice, listNotices } from "@/lib/admin-service"

export async function GET(request: Request) {
  if (!isAdminRequest(request)) return unauthorizedResponse()
  try {
    return NextResponse.json(await listNotices())
  } catch (error) {
    return adminErrorResponse(error)
  }
}

export async function POST(request: Request) {
  if (!isAdminRequest(request)) return unauthorizedResponse()
  try {
    const body = (await request.json()) as { message?: unknown }
    return NextResponse.json(await createNotice(body.message))
  } catch (error) {
    return adminErrorResponse(error)
  }
}
