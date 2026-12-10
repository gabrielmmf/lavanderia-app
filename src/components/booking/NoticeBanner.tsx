"use client"

import { useEffect, useState } from "react"
import { Megaphone } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"

type Notice = { id: string; message: string }

/** Avisos ativos publicados pela administração, no topo da tela principal. */
export function NoticeBanner() {
  const [notices, setNotices] = useState<Notice[]>([])

  useEffect(() => {
    let cancelled = false
    fetch("/api/notices")
      .then((res) => (res.ok ? res.json() : []))
      .then((data: unknown) => {
        if (!cancelled && Array.isArray(data)) setNotices(data as Notice[])
      })
      .catch(() => {
        // Sem avisos é melhor que quebrar a tela de agendamento.
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (notices.length === 0) return null

  return (
    <div className="space-y-2" aria-label="Avisos da administração">
      {notices.map((notice) => (
        <Card key={notice.id} className="rounded-xl border-primary/30 bg-primary/5">
          <CardContent className="p-4 flex gap-3 items-start">
            <Megaphone className="h-5 w-5 shrink-0 text-primary mt-0.5" aria-hidden />
            <div className="min-w-0">
              <p className="text-sm font-semibold">Aviso da administração</p>
              <p className="text-sm whitespace-pre-line break-words">{notice.message}</p>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
