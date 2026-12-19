import { NextResponse } from "next/server"
import { createServiceClient } from "@/lib/supabase-admin"
import { requireAdmin } from "@/lib/admin-auth"

type AdminProfileRow = {
  id: string
  full_name: string | null
  email: string | null
  created_at: string
  updated_at: string
}
type AdminWalletRow = {
  user_id: string
  subscription_tier: string
  is_blocked: boolean
}
type AdminProjectRow = { user_id: string }

export async function GET() {
  const auth = await requireAdmin()
  if (!auth.ok) return NextResponse.json({ error: "Недостаточно прав" }, { status: auth.status })

  try {
    const service = createServiceClient()
    const [profilesResult, walletsResult, projectsResult] = await Promise.all([
      service.from("profiles").select("id, full_name, email, created_at, updated_at").order("created_at", { ascending: false }).limit(500),
      service.from("user_wallets").select("user_id, subscription_tier, is_blocked").limit(10000),
      service.from("projects").select("user_id").limit(10000),
    ])

    const failure = profilesResult.error || walletsResult.error || projectsResult.error
    if (failure) {
      console.error("[Admin Users API] Query failed:", failure)
      return NextResponse.json({ error: "Не удалось загрузить пользователей" }, { status: 500 })
    }

    const profiles = (profilesResult.data || []) as AdminProfileRow[]
    const wallets = (walletsResult.data || []) as AdminWalletRow[]
    const projects = (projectsResult.data || []) as AdminProjectRow[]
    const walletByUser = new Map<string, AdminWalletRow>(wallets.map((wallet) => [wallet.user_id, wallet]))
    const projectsByUser = new Map<string, number>()
    for (const project of projects) {
      projectsByUser.set(project.user_id, (projectsByUser.get(project.user_id) || 0) + 1)
    }

    return NextResponse.json({
      users: profiles.map((profile) => {
        const wallet = walletByUser.get(profile.id)
        return {
          id: profile.id,
          name: profile.full_name || "—",
          email: profile.email || "—",
          plan: wallet?.subscription_tier || "—",
          projects: projectsByUser.get(profile.id) || 0,
          blocked: wallet?.is_blocked || false,
          registeredAt: profile.created_at,
          updatedAt: profile.updated_at,
        }
      }),
      truncated: profiles.length === 500,
    })
  } catch (error) {
    console.error("[Admin Users API] Error:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}
