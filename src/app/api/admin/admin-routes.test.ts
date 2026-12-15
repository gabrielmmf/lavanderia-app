import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const service = vi.hoisted(() => ({
  listNotices: vi.fn(),
  createNotice: vi.fn(),
  setNoticeActive: vi.fn(),
  deleteNotice: vi.fn(),
  listUpcomingMaintenances: vi.fn(),
  createMaintenance: vi.fn(),
  deleteMaintenance: vi.fn(),
  adminDeleteBooking: vi.fn(),
}))

vi.mock("@/lib/admin-service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin-service")>()),
  ...service,
}))
vi.mock("@/lib/prisma", () => ({ prisma: {} }))

const { ADMIN_COOKIE_NAME, MAX_LOGIN_ATTEMPTS, createAdminSession, resetLoginAttempts } =
  await import("@/lib/admin-auth")
const login = await import("./login/route")
const logout = await import("./logout/route")
const notices = await import("./notices/route")
const notice = await import("./notices/[id]/route")
const maintenances = await import("./maintenances/route")
const maintenance = await import("./maintenances/[id]/route")
const booking = await import("./bookings/[id]/route")

const ORIGINAL = { ...process.env }
const PASSWORD = "senha-forte-do-predio"
const params = { params: Promise.resolve({ id: "x1" }) }

function req(path: string, init: RequestInit & { session?: boolean } = {}) {
  const headers = new Headers(init.headers)
  if (init.session) headers.set("cookie", `${ADMIN_COOKIE_NAME}=${createAdminSession()}`)
  return new Request(`https://example.com${path}`, { ...init, headers })
}

function loginRequest(password: unknown, ip = "200.1.2.3") {
  return req("/api/admin/login", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({ password }),
  })
}

beforeEach(() => {
  process.env.ADMIN_PASSWORD = PASSWORD
  process.env.ADMIN_SESSION_SECRET = "s".repeat(40)
  resetLoginAttempts()
  for (const fn of Object.values(service)) fn.mockReset().mockResolvedValue([])
})

afterEach(() => {
  for (const key of ["ADMIN_PASSWORD", "ADMIN_SESSION_SECRET"] as const) {
    if (ORIGINAL[key] === undefined) delete process.env[key]
    else process.env[key] = ORIGINAL[key]
  }
})

describe("rotas de admin sem sessão", () => {
  const calls: [string, () => Promise<Response>][] = [
    ["GET /notices", () => notices.GET(req("/api/admin/notices"))],
    ["POST /notices", () => notices.POST(req("/api/admin/notices", { method: "POST", body: "{}" }))],
    ["PATCH /notices/:id", () => notice.PATCH(req("/api/admin/notices/x1", { method: "PATCH", body: "{}" }), params)],
    ["DELETE /notices/:id", () => notice.DELETE(req("/api/admin/notices/x1", { method: "DELETE" }), params)],
    ["GET /maintenances", () => maintenances.GET(req("/api/admin/maintenances"))],
    ["POST /maintenances", () => maintenances.POST(req("/api/admin/maintenances", { method: "POST", body: "{}" }))],
    ["DELETE /maintenances/:id", () => maintenance.DELETE(req("/api/admin/maintenances/x1", { method: "DELETE" }), params)],
    ["DELETE /bookings/:id", () => booking.DELETE(req("/api/admin/bookings/x1", { method: "DELETE" }), params)],
  ]

  it.each(calls)("%s responde 401 e não toca o banco", async (_name, call) => {
    const response = await call()
    expect(response.status).toBe(401)
    for (const fn of Object.values(service)) expect(fn).not.toHaveBeenCalled()
  })

  it("um cookie forjado também é recusado", async () => {
    const response = await notices.GET(
      req("/api/admin/notices", { headers: { cookie: `${ADMIN_COOKIE_NAME}=9999999999999.abc` } })
    )
    expect(response.status).toBe(401)
  })
})

describe("rotas de admin com sessão", () => {
  it("lista avisos", async () => {
    service.listNotices.mockResolvedValue([{ id: "n1" }])
    const response = await notices.GET(req("/api/admin/notices", { session: true }))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual([{ id: "n1" }])
  })

  it("apaga agendamento pelo admin", async () => {
    const response = await booking.DELETE(
      req("/api/admin/bookings/x1", { method: "DELETE", session: true }),
      params
    )
    expect(response.status).toBe(200)
    expect(service.adminDeleteBooking).toHaveBeenCalledWith("x1")
  })

  it("traduz 'não encontrado' em 404", async () => {
    const { AdminResourceNotFoundError } = await import("@/lib/admin-service")
    service.deleteNotice.mockRejectedValue(new AdminResourceNotFoundError("Aviso não encontrado"))
    const response = await notice.DELETE(
      req("/api/admin/notices/x1", { method: "DELETE", session: true }),
      params
    )
    expect(response.status).toBe(404)
  })
})

describe("POST /api/admin/login", () => {
  it("com a senha certa, devolve o cookie de sessão httpOnly", async () => {
    const response = await login.POST(loginRequest(PASSWORD))
    expect(response.status).toBe(200)
    const cookie = response.headers.get("set-cookie") ?? ""
    expect(cookie).toContain(`${ADMIN_COOKIE_NAME}=`)
    expect(cookie.toLowerCase()).toContain("httponly")
    expect(cookie.toLowerCase()).toContain("samesite=strict")
  })

  it("com a senha errada, responde 401 sem cookie", async () => {
    const response = await login.POST(loginRequest("errada"))
    expect(response.status).toBe(401)
    expect(response.headers.get("set-cookie")).toBeNull()
  })

  it(`bloqueia o IP depois de ${MAX_LOGIN_ATTEMPTS} erros, mesmo com a senha certa`, async () => {
    for (let i = 0; i < MAX_LOGIN_ATTEMPTS; i++) await login.POST(loginRequest("errada"))
    const blocked = await login.POST(loginRequest(PASSWORD))
    expect(blocked.status).toBe(429)
    expect((await blocked.json()).error).toMatch(/Tente de novo em \d+ minutos/)

    const otherIp = await login.POST(loginRequest(PASSWORD, "200.9.9.9"))
    expect(otherIp.status).toBe(200)
  })

  it("sem configuração, responde 503 e não aceita 'admin'", async () => {
    delete process.env.ADMIN_PASSWORD
    const response = await login.POST(loginRequest("admin"))
    expect(response.status).toBe(503)
    expect(response.headers.get("set-cookie")).toBeNull()
  })
})

describe("POST /api/admin/logout", () => {
  it("apaga o cookie", async () => {
    const response = await logout.POST()
    const cookie = response.headers.get("set-cookie") ?? ""
    expect(cookie).toContain(`${ADMIN_COOKIE_NAME}=;`)
    expect(cookie).toMatch(/Max-Age=0/i)
  })
})
