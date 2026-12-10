import { prisma } from "./prisma"
import {
  BookingNotFoundError,
  BookingValidationError,
  MAX_NOTICE_LENGTH,
  isValidMachineNumber,
} from "./booking-rules"

/**
 * Operações do painel administrativo: avisos gerais, interdição de máquinas e
 * exclusão de agendamentos sem as travas do morador.
 *
 * As rotas em `src/app/api/admin/` só chamam este módulo depois de conferir a
 * sessão com `isAdminRequest` — nada aqui verifica permissão.
 */

/** Lançado quando o aviso ou a interdição referenciados não existem. */
export class AdminResourceNotFoundError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "AdminResourceNotFoundError"
  }
}

// ── Avisos ────────────────────────────────────────────────────────────────

/** Avisos ativos, do mais recente para o mais antigo — o que o morador vê. */
export async function listActiveNotices() {
  return prisma.notice.findMany({
    where: { isActive: true },
    orderBy: { createdAt: "desc" },
    select: { id: true, message: true, createdAt: true },
  })
}

/** Todos os avisos, ativos ou não — o que o painel lista. */
export async function listNotices() {
  return prisma.notice.findMany({ orderBy: { createdAt: "desc" } })
}

export async function createNotice(message: unknown) {
  const text = typeof message === "string" ? message.trim() : ""
  if (!text) {
    throw new BookingValidationError("Escreva a mensagem do aviso")
  }
  if (text.length > MAX_NOTICE_LENGTH) {
    throw new BookingValidationError(
      `O aviso tem ${text.length} caracteres — o máximo é ${MAX_NOTICE_LENGTH}`
    )
  }
  return prisma.notice.create({ data: { message: text } })
}

export async function setNoticeActive(id: string, isActive: unknown) {
  if (typeof isActive !== "boolean") {
    throw new BookingValidationError("Informe se o aviso fica ativo ou não")
  }
  const existing = await prisma.notice.findUnique({ where: { id } })
  if (!existing) throw new AdminResourceNotFoundError("Aviso não encontrado")
  return prisma.notice.update({ where: { id }, data: { isActive } })
}

export async function deleteNotice(id: string) {
  const existing = await prisma.notice.findUnique({ where: { id } })
  if (!existing) throw new AdminResourceNotFoundError("Aviso não encontrado")
  return prisma.notice.delete({ where: { id } })
}

// ── Interdição de máquinas ────────────────────────────────────────────────

/** Interdições que ainda não terminaram, da mais próxima para a mais distante. */
export async function listUpcomingMaintenances(now: Date = new Date()) {
  return prisma.maintenance.findMany({
    where: { endTime: { gt: now } },
    orderBy: { startTime: "asc" },
  })
}

export type CreateMaintenanceInput = {
  machineNumber: number
  startTime: Date
  endTime: Date
  reason?: string | null
}

/**
 * Interdita uma máquina num período. Agendamentos que já existem nesse período
 * **não** são apagados — a administração decide o que fazer com eles —, mas
 * são devolvidos para o painel avisar quem precisa ser contatado.
 */
export async function createMaintenance(
  data: CreateMaintenanceInput,
  now: Date = new Date()
) {
  if (!isValidMachineNumber(data.machineNumber)) {
    throw new BookingValidationError("Máquina inválida")
  }
  if (isNaN(data.startTime.getTime()) || isNaN(data.endTime.getTime())) {
    throw new BookingValidationError("Informe o início e o fim da interdição")
  }
  if (data.startTime >= data.endTime) {
    throw new BookingValidationError("O fim da interdição precisa ser depois do início")
  }
  if (data.endTime <= now) {
    throw new BookingValidationError("A interdição precisa terminar no futuro")
  }

  const overlap = {
    machineNumber: data.machineNumber,
    startTime: { lt: data.endTime },
    endTime: { gt: data.startTime },
  }

  const existing = await prisma.maintenance.findFirst({ where: overlap })
  if (existing) {
    throw new BookingValidationError(
      `A máquina ${data.machineNumber} já tem uma interdição que se sobrepõe a esse período`
    )
  }

  const reason = data.reason?.trim() || null
  const maintenance = await prisma.maintenance.create({
    data: {
      machineNumber: data.machineNumber,
      startTime: data.startTime,
      endTime: data.endTime,
      reason,
    },
  })

  const affectedBookings = await prisma.booking.findMany({
    where: overlap,
    orderBy: { startTime: "asc" },
  })

  return { maintenance, affectedBookings }
}

export async function deleteMaintenance(id: string) {
  const existing = await prisma.maintenance.findUnique({ where: { id } })
  if (!existing) throw new AdminResourceNotFoundError("Interdição não encontrada")
  return prisma.maintenance.delete({ where: { id } })
}

// ── Agendamentos ──────────────────────────────────────────────────────────

/**
 * Apaga um agendamento ignorando a trava de "efetivado". É a saída para
 * corrigir um agendamento errado; como consequência, a vaga volta para o
 * limite semanal do apartamento.
 */
export async function adminDeleteBooking(id: string) {
  const booking = await prisma.booking.findUnique({ where: { id } })
  if (!booking) throw new BookingNotFoundError()
  return prisma.booking.delete({ where: { id } })
}
