"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function AdminLoginForm({ enabled }: { enabled: boolean }) {
  const router = useRouter()
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    setLoading(true)
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      })
      if (res.ok) {
        router.replace("/admin")
        router.refresh()
        return
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      setError(data.error ?? "Não foi possível entrar")
    } catch {
      setError("Sem conexão. Tente novamente.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen bg-muted flex items-center justify-center p-4 safe-area-padding">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <CardTitle>Acesso administrativo</CardTitle>
          <CardDescription>Studio 733 - Lavanderia</CardDescription>
        </CardHeader>
        {enabled ? (
          <form onSubmit={handleSubmit}>
            <CardContent className="space-y-4">
              {error && (
                <p role="alert" className="text-sm text-destructive font-medium text-center">
                  {error}
                </p>
              )}
              <div className="space-y-2">
                <Label htmlFor="admin-password">Senha</Label>
                <Input
                  id="admin-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </CardContent>
            <CardFooter className="pt-4">
              <Button className="w-full" type="submit" disabled={loading}>
                {loading ? "Entrando..." : "Entrar"}
              </Button>
            </CardFooter>
          </form>
        ) : (
          <CardContent>
            <p className="text-sm text-muted-foreground text-center">
              O painel administrativo não está configurado neste ambiente.
            </p>
          </CardContent>
        )}
      </Card>
    </main>
  )
}
