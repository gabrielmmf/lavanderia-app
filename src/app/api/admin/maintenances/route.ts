import { NextResponse } from "next/server"
import { isAdminRequest } from "@/lib/admin-auth"
import { adminErrorResponse, unauthorizedResponse } from "@/lib/admin-api"
import { createMaintenance, listUpcomingMaintenances } from "@/lib/admin-service"

export async function GET(request: Request) {
  if (!isAdminRequest(request)) return unauthorizedResponse()
  try {
    return NextResponse.json(await listUpcomingMaintenances())
  } catch (error) {
    return adminErrorResponse(error)
  }
}

export async function POST(request: Request) {
  if (!isAdminRequest(request)) return unauthorizedResponse()
  try {
    const body = (await request.json()) as Record<string, unknown>
    const result = await createMaintenance({
      machineNumber: Number(body.machineNumber),
      startTime: new Date(String(body.startTime)),
      endTime: new Date(String(body.endTime)),
      reason: typeof body.reason === "string" ? body.reason : null,
    })
    return NextResponse.json(result)
  } catch (error) {
    return adminErrorResponse(error)
  }
}
