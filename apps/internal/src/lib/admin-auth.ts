import { createServerSupabase } from "@/lib/supabase-server"

export async function requireAdmin() {
  const supabase = await createServerSupabase()
  const { data: { user }, error } = await supabase.auth.getUser()

  if (error || !user) return { ok: false as const, status: 401, user: null }

  const allowedEmails = (process.env.ADMIN_EMAILS || "")
    .split(",").map((email) => email.trim().toLowerCase()).filter(Boolean)

  if (!user.email || !allowedEmails.includes(user.email.toLowerCase())) {
    return { ok: false as const, status: 403, user: null }
  }
  return { ok: true as const, status: 200, user }
}
