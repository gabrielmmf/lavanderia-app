import { NextResponse } from "next/server"
import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_MAX_AGE_SECONDS,
  adminCookieOptions,
  checkAdminPassword,
  clearFailedLogins,
  clientIp,
  createAdminSession,
  isAdminPanelEnabled,
  loginBlockedMinutes,
  registerFailedLogin,
} from "@/lib/admin-auth"

export async function POST(request: Request) {
  if (!isAdminPanelEnabled()) {
    return NextResponse.json(
      { error: "O painel administrativo não está configurado neste ambiente", code: "AdminDisabled" },
      { status: 503 }
    )
  }

  const ip = clientIp(request)
  const blockedMinutes = loginBlockedMinutes(ip)
  if (blockedMinutes > 0) {
    return NextResponse.json(
      {
        error: `Muitas tentativas erradas. Tente de novo em ${blockedMinutes} ${blockedMinutes > 1 ? "minutos" : "minuto"}.`,
        code: "TooManyAttempts",
      },
      { status: 429 }
    )
  }

  let password: unknown
  try {
    password = ((await request.json()) as { password?: unknown }).password
  } catch {
    password = undefined
  }

  if (!checkAdminPassword(password)) {
    registerFailedLogin(ip)
    return NextResponse.json({ error: "Senha incorreta", code: "InvalidPassword" }, { status: 401 })
  }

  clearFailedLogins(ip)
  const session = createAdminSession()
  const response = NextResponse.json({ success: true })
  if (session) {
    response.cookies.set(ADMIN_COOKIE_NAME, session, adminCookieOptions(ADMIN_SESSION_MAX_AGE_SECONDS))
  }
  return response
}
