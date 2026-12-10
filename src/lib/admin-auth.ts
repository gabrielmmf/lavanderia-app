import { createHash, createHmac, timingSafeEqual } from "node:crypto"

/**
 * Autenticação do painel administrativo.
 *
 * Só a administração do prédio entra aqui — moradores continuam sem login.
 * O acesso é por uma senha única (`ADMIN_PASSWORD`); quem entra recebe um
 * cookie de sessão assinado com `ADMIN_SESSION_SECRET`.
 *
 * Tudo falha fechado: sem as duas variáveis, ou com valores curtos demais, o
 * painel fica desativado e nenhuma senha é aceita. Não existe senha padrão.
 */

export const ADMIN_COOKIE_NAME = "lavanderia_admin_session"

/** Senhas menores que isso desativam o painel: são fáceis de adivinhar. */
export const MIN_ADMIN_PASSWORD_LENGTH = 12

/** Segredos menores que isso desativam o painel: a assinatura ficaria fraca. */
export const MIN_SESSION_SECRET_LENGTH = 32

/** Quanto tempo a sessão dura antes de pedir a senha de novo. */
export const ADMIN_SESSION_HOURS = 12

/** Tentativas erradas permitidas por IP dentro de `LOGIN_WINDOW_MINUTES`. */
export const MAX_LOGIN_ATTEMPTS = 5
export const LOGIN_WINDOW_MINUTES = 15

const SESSION_MS = ADMIN_SESSION_HOURS * 60 * 60 * 1000
const LOGIN_WINDOW_MS = LOGIN_WINDOW_MINUTES * 60 * 1000

type AdminConfig = { password: string; secret: string }

/** Lê a configuração do painel; `null` quando ele está desativado. */
export function getAdminConfig(): AdminConfig | null {
  const password = process.env.ADMIN_PASSWORD ?? ""
  const secret = process.env.ADMIN_SESSION_SECRET ?? ""
  if (password.length < MIN_ADMIN_PASSWORD_LENGTH) return null
  if (secret.length < MIN_SESSION_SECRET_LENGTH) return null
  return { password, secret }
}

export function isAdminPanelEnabled(): boolean {
  return getAdminConfig() !== null
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest()
}

/**
 * Compara a senha digitada com `ADMIN_PASSWORD` em tempo constante. Os dois
 * lados passam por SHA-256 antes, para que o tamanho da senha também não vaze.
 */
export function checkAdminPassword(provided: unknown): boolean {
  const config = getAdminConfig()
  if (!config || typeof provided !== "string") return false
  return timingSafeEqual(sha256(provided), sha256(config.password))
}

/**
 * A assinatura cobre o vencimento e um hash da senha atual: trocar
 * `ADMIN_PASSWORD` derruba todas as sessões abertas, sem precisar de banco.
 */
function sign(expiresAt: number, config: AdminConfig): string {
  return createHmac("sha256", config.secret)
    .update(`admin:${expiresAt}:${sha256(config.password).toString("hex")}`)
    .digest("hex")
}

/** Cria o valor do cookie de sessão; `null` se o painel está desativado. */
export function createAdminSession(now: number = Date.now()): string | null {
  const config = getAdminConfig()
  if (!config) return null
  const expiresAt = now + SESSION_MS
  return `${expiresAt}.${sign(expiresAt, config)}`
}

export function verifyAdminSession(
  token: string | undefined | null,
  now: number = Date.now()
): boolean {
  const config = getAdminConfig()
  if (!config || !token) return false

  const [expiresRaw, signature, ...rest] = token.split(".")
  if (rest.length > 0 || !expiresRaw || !signature) return false
  if (!/^\d+$/.test(expiresRaw)) return false

  const expiresAt = Number(expiresRaw)
  if (expiresAt <= now) return false

  const expected = Buffer.from(sign(expiresAt, config))
  const provided = Buffer.from(signature)
  if (provided.length !== expected.length) return false
  return timingSafeEqual(provided, expected)
}

/** Lê um cookie do header `Cookie` de uma requisição. */
export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie")
  if (!header) return undefined
  for (const part of header.split(";")) {
    const index = part.indexOf("=")
    if (index === -1) continue
    if (part.slice(0, index).trim() === name) {
      return decodeURIComponent(part.slice(index + 1).trim())
    }
  }
  return undefined
}

/** A requisição traz uma sessão de admin válida? Toda rota de admin chama isto. */
export function isAdminRequest(request: Request): boolean {
  return verifyAdminSession(readCookie(request, ADMIN_COOKIE_NAME))
}

/** Opções do cookie de sessão, usadas pelo login e pelo logout. */
export function adminCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    // `strict` impede que outro site dispare ações do painel com o cookie
    // do admin (CSRF): o navegador só manda o cookie em navegação do próprio app.
    sameSite: "strict" as const,
    path: "/",
    maxAge: maxAgeSeconds,
  }
}

export const ADMIN_SESSION_MAX_AGE_SECONDS = SESSION_MS / 1000

// ── Limite de tentativas ──────────────────────────────────────────────────

/*
 * Contador em memória, por IP. Na Vercel cada instância tem o seu, então o
 * limite é aproximado — ele torna a força bruta lenta, não impossível. A
 * proteção principal é a senha longa exigida por `MIN_ADMIN_PASSWORD_LENGTH`.
 * Guardar as tentativas no banco seria mais preciso, mas cada tentativa
 * acordaria o compute do Neon, que é justamente o recurso escasso.
 */
const failedAttempts = new Map<string, { count: number; firstAt: number }>()

/** IP de quem fez a requisição, como a Vercel informa. */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")
  return forwarded?.split(",")[0]?.trim() || "desconhecido"
}

/** Minutos até poder tentar de novo, ou 0 se o IP ainda pode tentar. */
export function loginBlockedMinutes(ip: string, now: number = Date.now()): number {
  const entry = failedAttempts.get(ip)
  if (!entry) return 0
  const elapsed = now - entry.firstAt
  if (elapsed >= LOGIN_WINDOW_MS) {
    failedAttempts.delete(ip)
    return 0
  }
  if (entry.count < MAX_LOGIN_ATTEMPTS) return 0
  return Math.ceil((LOGIN_WINDOW_MS - elapsed) / 60000)
}

export function registerFailedLogin(ip: string, now: number = Date.now()): void {
  const entry = failedAttempts.get(ip)
  if (!entry || now - entry.firstAt >= LOGIN_WINDOW_MS) {
    failedAttempts.set(ip, { count: 1, firstAt: now })
    return
  }
  entry.count += 1
}

export function clearFailedLogins(ip: string): void {
  failedAttempts.delete(ip)
}

/** Só para testes: zera o contador entre um caso e outro. */
export function resetLoginAttempts(): void {
  failedAttempts.clear()
}
