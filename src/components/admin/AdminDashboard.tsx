"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { LogOut, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { BookingList } from "@/components/booking/BookingList"
import { MACHINE_NUMBERS, MAX_NOTICE_LENGTH } from "@/lib/booking-rules"
import { formatDateTimeBR } from "@/lib/date-utils"

type Notice = { id: string; message: string; isActive: boolean; createdAt: string }
type Maintenance = {
  id: string
  machineNumber: number
  startTime: string
  endTime: string
  reason: string | null
}
type AffectedBooking = { apartmentNumber: string; startTime: string; endTime: string }

const selectClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"

async function readError(res: Response): Promise<string> {
  const data = (await res.json().catch(() => ({}))) as { error?: string }
  return data.error ?? "Algo deu errado. Tente novamente."
}

export function AdminDashboard() {
  const router = useRouter()
  const [reload, setReload] = useState(0)
  const [notices, setNotices] = useState<Notice[]>([])
  const [maintenances, setMaintenances] = useState<Maintenance[]>([])
  const [message, setMessage] = useState("")
  const [machine, setMachine] = useState(String(MACHINE_NUMBERS[0]))
  const [start, setStart] = useState("")
  const [end, setEnd] = useState("")
  const [reason, setReason] = useState("")
  const [feedback, setFeedback] = useState("")

  useEffect(() => {
    let cancelled = false
    Promise.all([fetch("/api/admin/notices"), fetch("/api/admin/maintenances")])
      .then(async ([noticesRes, maintenancesRes]) => {
        if (noticesRes.status === 401 || maintenancesRes.status === 401) {
          router.replace("/admin/login")
          return
        }
        const [n, m] = await Promise.all([noticesRes.json(), maintenancesRes.json()])
        if (cancelled) return
        if (Array.isArray(n)) setNotices(n)
        if (Array.isArray(m)) setMaintenances(m)
      })
      .catch(() => {
        if (!cancelled) setFeedback("Não foi possível carregar os dados do painel.")
      })
    return () => {
      cancelled = true
    }
  }, [reload, router])

  const refresh = () => setReload((r) => r + 1)

  async function send(url: string, init: RequestInit): Promise<Response | null> {
    const res = await fetch(url, {
      ...init,
      headers: { "Content-Type": "application/json", ...init.headers },
    })
    if (res.status === 401) {
      router.replace("/admin/login")
      return null
    }
    if (!res.ok) {
      setFeedback(await readError(res))
      return null
    }
    setFeedback("")
    return res
  }

  async function handleLogout() {
    await fetch("/api/admin/logout", { method: "POST" })
    router.replace("/admin/login")
    router.refresh()
  }

  async function handleCreateNotice(e: React.FormEvent) {
    e.preventDefault()
    const res = await send("/api/admin/notices", {
      method: "POST",
      body: JSON.stringify({ message }),
    })
    if (res) {
      setMessage("")
      refresh()
    }
  }

  async function handleToggleNotice(notice: Notice) {
    if (
      await send(`/api/admin/notices/${notice.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !notice.isActive }),
      })
    ) {
      refresh()
    }
  }

  async function handleDeleteNotice(notice: Notice) {
    if (!confirm("Apagar este aviso?")) return
    if (await send(`/api/admin/notices/${notice.id}`, { method: "DELETE" })) refresh()
  }

  async function handleCreateMaintenance(e: React.FormEvent) {
    e.preventDefault()
    const res = await send("/api/admin/maintenances", {
      method: "POST",
      body: JSON.stringify({
        machineNumber: Number(machine),
        startTime: new Date(start).toISOString(),
        endTime: new Date(end).toISOString(),
        reason,
      }),
    })
    if (!res) return
    const { affectedBookings } = (await res.json()) as { affectedBookings: AffectedBooking[] }
    setStart("")
    setEnd("")
    setReason("")
    if (affectedBookings.length > 0) {
      const list = affectedBookings
        .map((b) => `Ap ${b.apartmentNumber}: ${formatDateTimeBR(b.startTime)}`)
        .join("; ")
      setFeedback(
        `Interdição criada. Já havia ${affectedBookings.length} agendamento(s) nesse período, que continuam valendo — avise os moradores ou apague pelo calendário abaixo: ${list}.`
      )
    }
    refresh()
  }

  async function handleDeleteMaintenance(maintenance: Maintenance) {
    if (!confirm("Remover esta interdição? A máquina volta a aceitar agendamentos.")) return
    if (await send(`/api/admin/maintenances/${maintenance.id}`, { method: "DELETE" })) refresh()
  }

  return (
    <main className="min-h-screen bg-muted p-4 pt-6 sm:p-6 pb-8 safe-area-padding">
      <div className="max-w-4xl mx-auto space-y-4 sm:space-y-6">
        <Card className="rounded-xl">
          <CardContent className="p-4 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
            <h1 className="text-xl sm:text-2xl font-bold">Painel administrativo</h1>
            <Button variant="outline" onClick={handleLogout}>
              <LogOut className="h-4 w-4" /> Sair
            </Button>
          </CardContent>
        </Card>

        {feedback && (
          <p role="status" className="rounded-xl border bg-background p-4 text-sm">
            {feedback}
          </p>
        )}

        <Card className="rounded-xl">
          <CardHeader>
            <CardTitle>Avisos</CardTitle>
            <CardDescription>
              Avisos ativos aparecem no topo da tela principal para todos os moradores.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleCreateNotice} className="space-y-2">
              <Label htmlFor="notice-message">Novo aviso</Label>
              <textarea
                id="notice-message"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={MAX_NOTICE_LENGTH}
                required
                rows={3}
                placeholder="Ex.: Falta de água prevista para amanhã das 9h às 14h"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  {message.length}/{MAX_NOTICE_LENGTH}
                </span>
                <Button type="submit">Publicar aviso</Button>
              </div>
            </form>

            <ul className="divide-y">
              {notices.map((notice) => (
                <li key={notice.id} className="py-3 flex items-start gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm whitespace-pre-line break-words">{notice.message}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {notice.isActive ? "Ativo" : "Oculto"} · criado em{" "}
                      {formatDateTimeBR(notice.createdAt)}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => handleToggleNotice(notice)}>
                    {notice.isActive ? "Ocultar" : "Mostrar"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDeleteNotice(notice)}
                    aria-label="Apagar aviso"
                    className="text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
              {notices.length === 0 && (
                <li className="py-3 text-sm text-muted-foreground">Nenhum aviso publicado.</li>
              )}
            </ul>
          </CardContent>
        </Card>

        <Card className="rounded-xl">
          <CardHeader>
            <CardTitle>Interditar máquina</CardTitle>
            <CardDescription>
              Durante a interdição a máquina não aceita novos agendamentos. Agendamentos que já
              existem no período não são apagados automaticamente.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleCreateMaintenance} className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="maintenance-machine">Máquina</Label>
                <select
                  id="maintenance-machine"
                  value={machine}
                  onChange={(e) => setMachine(e.target.value)}
                  className={selectClass}
                >
                  {MACHINE_NUMBERS.map((n) => (
                    <option key={n} value={n}>
                      Máquina {n}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="maintenance-reason">Motivo (opcional)</Label>
                <Input
                  id="maintenance-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Ex.: conserto do motor"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="maintenance-start">Início</Label>
                <Input
                  id="maintenance-start"
                  type="datetime-local"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="maintenance-end">Fim</Label>
                <Input
                  id="maintenance-end"
                  type="datetime-local"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                  required
                />
              </div>
              <div className="sm:col-span-2 flex justify-end">
                <Button type="submit">Interditar</Button>
              </div>
            </form>

            <ul className="divide-y">
              {maintenances.map((m) => (
                <li key={m.id} className="py-3 flex items-start gap-3">
                  <div className="flex-1 min-w-0 text-sm">
                    <strong>Máquina {m.machineNumber}</strong> — {formatDateTimeBR(m.startTime)} até{" "}
                    {formatDateTimeBR(m.endTime)}
                    {m.reason && <p className="text-xs text-muted-foreground mt-1">{m.reason}</p>}
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDeleteMaintenance(m)}
                    aria-label="Remover interdição"
                    className="text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
              {maintenances.length === 0 && (
                <li className="py-3 text-sm text-muted-foreground">
                  Nenhuma máquina interditada.
                </li>
              )}
            </ul>
          </CardContent>
        </Card>

        <p className="text-sm text-muted-foreground px-1">
          No calendário abaixo você pode apagar qualquer agendamento, inclusive um já efetivado.
          Isso devolve a vaga no limite semanal do apartamento.
        </p>
        <BookingList isAdmin />
      </div>
    </main>
  )
}
