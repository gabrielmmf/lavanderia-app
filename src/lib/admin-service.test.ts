import { beforeEach, describe, expect, it, vi } from "vitest"
import { prismaMock, resetPrismaMock } from "./test-utils/prisma-mock"

vi.mock("./prisma", () => ({ prisma: prismaMock }))

const {
  AdminResourceNotFoundError,
  adminDeleteBooking,
  createMaintenance,
  createNotice,
  deleteMaintenance,
  listActiveNotices,
  listUpcomingMaintenances,
  setNoticeActive,
} = await import("./admin-service")
const { BookingNotFoundError, BookingValidationError, MAX_NOTICE_LENGTH } = await import(
  "./booking-rules"
)

const NOW = new Date(2026, 11, 10, 10, 0)

beforeEach(() => {
  resetPrismaMock()
})

describe("avisos", () => {
  it("cria o aviso sem espaços nas pontas", async () => {
    prismaMock.notice.create.mockResolvedValue({ id: "n1" })
    await createNotice("  Falta de água amanhã  ")
    expect(prismaMock.notice.create).toHaveBeenCalledWith({
      data: { message: "Falta de água amanhã" },
    })
  })

  it("recusa aviso vazio ou que não é texto", async () => {
    await expect(createNotice("   ")).rejects.toBeInstanceOf(BookingValidationError)
    await expect(createNotice(undefined)).rejects.toBeInstanceOf(BookingValidationError)
    expect(prismaMock.notice.create).not.toHaveBeenCalled()
  })

  it(`recusa aviso com mais de ${MAX_NOTICE_LENGTH} caracteres`, async () => {
    await expect(createNotice("a".repeat(MAX_NOTICE_LENGTH))).resolves.toBeUndefined()
    await expect(createNotice("a".repeat(MAX_NOTICE_LENGTH + 1))).rejects.toThrow(
      new RegExp(`máximo é ${MAX_NOTICE_LENGTH}`)
    )
  })

  it("o morador só vê avisos ativos", async () => {
    await listActiveNotices()
    expect(prismaMock.notice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { isActive: true } })
    )
  })

  it("ativar/ocultar exige booleano e aviso existente", async () => {
    await expect(setNoticeActive("n1", "sim")).rejects.toBeInstanceOf(BookingValidationError)

    prismaMock.notice.findUnique.mockResolvedValue(null)
    await expect(setNoticeActive("n1", false)).rejects.toBeInstanceOf(AdminResourceNotFoundError)

    prismaMock.notice.findUnique.mockResolvedValue({ id: "n1" })
    await setNoticeActive("n1", false)
    expect(prismaMock.notice.update).toHaveBeenCalledWith({
      where: { id: "n1" },
      data: { isActive: false },
    })
  })
})

describe("interdição de máquinas", () => {
  const valid = {
    machineNumber: 2,
    startTime: new Date(2026, 11, 11, 8, 0),
    endTime: new Date(2026, 11, 11, 18, 0),
    reason: "  conserto  ",
  }

  it("cria a interdição e devolve os agendamentos já existentes no período", async () => {
    prismaMock.maintenance.create.mockResolvedValue({ id: "m1" })
    prismaMock.booking.findMany.mockResolvedValue([{ id: "b1", apartmentNumber: "101" }])

    const result = await createMaintenance(valid, NOW)

    expect(prismaMock.maintenance.create).toHaveBeenCalledWith({
      data: {
        machineNumber: 2,
        startTime: valid.startTime,
        endTime: valid.endTime,
        reason: "conserto",
      },
    })
    expect(result.affectedBookings).toEqual([{ id: "b1", apartmentNumber: "101" }])
    expect(prismaMock.booking.findMany).toHaveBeenCalledWith({
      where: {
        machineNumber: 2,
        startTime: { lt: valid.endTime },
        endTime: { gt: valid.startTime },
      },
      orderBy: { startTime: "asc" },
    })
    // Os agendamentos existentes não são apagados.
    expect(prismaMock.booking.delete).not.toHaveBeenCalled()
  })

  it("recusa máquina inexistente, período invertido, datas inválidas ou já passado", async () => {
    const cases = [
      { ...valid, machineNumber: 4 },
      { ...valid, endTime: valid.startTime },
      { ...valid, startTime: new Date("lixo") },
      { ...valid, startTime: new Date(2026, 11, 9, 8, 0), endTime: new Date(2026, 11, 9, 9, 0) },
    ]
    for (const data of cases) {
      await expect(createMaintenance(data, NOW)).rejects.toBeInstanceOf(BookingValidationError)
    }
    expect(prismaMock.maintenance.create).not.toHaveBeenCalled()
  })

  it("recusa interdição sobreposta na mesma máquina", async () => {
    prismaMock.maintenance.findFirst.mockResolvedValue({ id: "m0" })
    await expect(createMaintenance(valid, NOW)).rejects.toThrow(/sobrepõe/)
    expect(prismaMock.maintenance.create).not.toHaveBeenCalled()
  })

  it("lista só as interdições que ainda não terminaram", async () => {
    await listUpcomingMaintenances(NOW)
    expect(prismaMock.maintenance.findMany).toHaveBeenCalledWith({
      where: { endTime: { gt: NOW } },
      orderBy: { startTime: "asc" },
    })
  })

  it("remover interdição inexistente é 'não encontrado'", async () => {
    prismaMock.maintenance.findUnique.mockResolvedValue(null)
    await expect(deleteMaintenance("m1")).rejects.toBeInstanceOf(AdminResourceNotFoundError)
  })
})

describe("adminDeleteBooking", () => {
  it("apaga mesmo um agendamento já efetivado", async () => {
    prismaMock.booking.findUnique.mockResolvedValue({
      id: "b1",
      startTime: new Date(2026, 11, 1, 8, 0),
      endTime: new Date(2026, 11, 1, 10, 0),
    })
    await adminDeleteBooking("b1")
    expect(prismaMock.booking.delete).toHaveBeenCalledWith({ where: { id: "b1" } })
  })

  it("agendamento inexistente é 'não encontrado'", async () => {
    prismaMock.booking.findUnique.mockResolvedValue(null)
    await expect(adminDeleteBooking("b1")).rejects.toBeInstanceOf(BookingNotFoundError)
  })
})
