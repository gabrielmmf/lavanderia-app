import { afterEach, beforeEach, describe, expect, it } from "vitest"
import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_HOURS,
  LOGIN_WINDOW_MINUTES,
  MAX_LOGIN_ATTEMPTS,
  checkAdminPassword,
  clearFailedLogins,
  clientIp,
  createAdminSession,
  getAdminConfig,
  isAdminRequest,
  loginBlockedMinutes,
  registerFailedLogin,
  resetLoginAttempts,
  verifyAdminSession,
} from "./admin-auth"

const PASSWORD = "senha-forte-do-predio"
const SECRET = "x".repeat(40)
const ORIGINAL = { ...process.env }
const NOW = Date.UTC(2026, 11, 10, 12, 0)
const HOUR = 60 * 60 * 1000

beforeEach(() => {
  process.env.ADMIN_PASSWORD = PASSWORD
  process.env.ADMIN_SESSION_SECRET = SECRET
  resetLoginAttempts()
})

afterEach(() => {
  process.env.ADMIN_PASSWORD = ORIGINAL.ADMIN_PASSWORD
  process.env.ADMIN_SESSION_SECRET = ORIGINAL.ADMIN_SESSION_SECRET
  if (ORIGINAL.ADMIN_PASSWORD === undefined) delete process.env.ADMIN_PASSWORD
  if (ORIGINAL.ADMIN_SESSION_SECRET === undefined) delete process.env.ADMIN_SESSION_SECRET
})

describe("getAdminConfig (falha fechado)", () => {
  it("fica desativado sem ADMIN_PASSWORD", () => {
    delete process.env.ADMIN_PASSWORD
    expect(getAdminConfig()).toBeNull()
  })

  it("fica desativado sem ADMIN_SESSION_SECRET", () => {
    delete process.env.ADMIN_SESSION_SECRET
    expect(getAdminConfig()).toBeNull()
  })

  it("fica desativado com senha curta demais", () => {
    process.env.ADMIN_PASSWORD = "admin"
    expect(getAdminConfig()).toBeNull()
  })

  it("fica desativado com segredo curto demais", () => {
    process.env.ADMIN_SESSION_SECRET = "curto"
    expect(getAdminConfig()).toBeNull()
  })

  it("não existe senha padrão: sem configuração, nem 'admin' entra", () => {
    delete process.env.ADMIN_PASSWORD
    delete process.env.ADMIN_SESSION_SECRET
    expect(checkAdminPassword("admin")).toBe(false)
    expect(checkAdminPassword("")).toBe(false)
    expect(createAdminSession(NOW)).toBeNull()
  })
})

describe("checkAdminPassword", () => {
  it("aceita a senha certa", () => {
    expect(checkAdminPassword(PASSWORD)).toBe(true)
  })

  it("recusa senha errada, vazia ou de outro tipo", () => {
    expect(checkAdminPassword("senha-errada")).toBe(false)
    expect(checkAdminPassword("")).toBe(false)
    expect(checkAdminPassword(undefined)).toBe(false)
    expect(checkAdminPassword(123)).toBe(false)
  })
})

describe("sessão", () => {
  it("aceita a sessão recém-criada", () => {
    const token = createAdminSession(NOW)
    expect(verifyAdminSession(token, NOW + 1000)).toBe(true)
  })

  it(`expira depois de ${ADMIN_SESSION_HOURS} horas`, () => {
    const token = createAdminSession(NOW)
    expect(verifyAdminSession(token, NOW + ADMIN_SESSION_HOURS * HOUR - 1)).toBe(true)
    expect(verifyAdminSession(token, NOW + ADMIN_SESSION_HOURS * HOUR)).toBe(false)
  })

  it("recusa token com vencimento adulterado", () => {
    const token = createAdminSession(NOW)!
    const [, signature] = token.split(".")
    const forged = `${NOW + 1000 * HOUR}.${signature}`
    expect(verifyAdminSession(forged, NOW)).toBe(false)
  })

  it("recusa token assinado com outro segredo", () => {
    const token = createAdminSession(NOW)
    process.env.ADMIN_SESSION_SECRET = "y".repeat(40)
    expect(verifyAdminSession(token, NOW)).toBe(false)
  })

  it("trocar a senha derruba as sessões abertas", () => {
    const token = createAdminSession(NOW)
    process.env.ADMIN_PASSWORD = "outra-senha-bem-longa"
    expect(verifyAdminSession(token, NOW)).toBe(false)
  })

  it("recusa lixo", () => {
    for (const junk of [undefined, null, "", "abc", "1.2.3", "x.y", `${NOW + HOUR}.`]) {
      expect(verifyAdminSession(junk, NOW)).toBe(false)
    }
  })

  it("isAdminRequest lê o cookie da requisição", () => {
    const token = createAdminSession()!
    const ok = new Request("https://example.com/api/admin/notices", {
      headers: { cookie: `outro=1; ${ADMIN_COOKIE_NAME}=${token}` },
    })
    const without = new Request("https://example.com/api/admin/notices")
    expect(isAdminRequest(ok)).toBe(true)
    expect(isAdminRequest(without)).toBe(false)
  })
})

describe("limite de tentativas", () => {
  const ip = "200.1.2.3"

  it(`bloqueia depois de ${MAX_LOGIN_ATTEMPTS} erros e libera depois de ${LOGIN_WINDOW_MINUTES} minutos`, () => {
    for (let i = 0; i < MAX_LOGIN_ATTEMPTS - 1; i++) registerFailedLogin(ip, NOW)
    expect(loginBlockedMinutes(ip, NOW)).toBe(0)

    registerFailedLogin(ip, NOW)
    expect(loginBlockedMinutes(ip, NOW)).toBe(LOGIN_WINDOW_MINUTES)
    expect(loginBlockedMinutes("outro-ip", NOW)).toBe(0)

    expect(loginBlockedMinutes(ip, NOW + LOGIN_WINDOW_MINUTES * 60 * 1000)).toBe(0)
  })

  it("um login certo zera o contador", () => {
    for (let i = 0; i < MAX_LOGIN_ATTEMPTS; i++) registerFailedLogin(ip, NOW)
    clearFailedLogins(ip)
    expect(loginBlockedMinutes(ip, NOW)).toBe(0)
  })

  it("usa o primeiro IP do x-forwarded-for", () => {
    const request = new Request("https://example.com", {
      headers: { "x-forwarded-for": "200.1.2.3, 10.0.0.1" },
    })
    expect(clientIp(request)).toBe("200.1.2.3")
  })
})
