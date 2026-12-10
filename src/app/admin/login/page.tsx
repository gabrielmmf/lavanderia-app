import type { Metadata } from "next"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { ADMIN_COOKIE_NAME, isAdminPanelEnabled, verifyAdminSession } from "@/lib/admin-auth"
import { AdminLoginForm } from "@/components/admin/AdminLoginForm"

export const metadata: Metadata = {
  title: "Acesso administrativo — Lavanderia",
  robots: { index: false, follow: false },
}

export default async function AdminLoginPage() {
  const cookieStore = await cookies()
  if (verifyAdminSession(cookieStore.get(ADMIN_COOKIE_NAME)?.value)) {
    redirect("/admin")
  }
  return <AdminLoginForm enabled={isAdminPanelEnabled()} />
}
