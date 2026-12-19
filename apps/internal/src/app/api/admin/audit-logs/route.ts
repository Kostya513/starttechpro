import { NextResponse } from "next/server"
import { createServiceClient } from "@/lib/supabase-admin"
import { requireAdmin } from "@/lib/admin-auth"

type AuditLogRow = {
  id: string
  user_id: string | null
  action: string
  resource_type: string | null
  resource_id: string | null
  details: Record<string, unknown> | null
  ip_address: string | null
  user_agent: string | null
  created_at: string
}

export async function GET() {
  const auth = await requireAdmin()
  if (!auth.ok) return NextResponse.json({ error: "Недостаточно прав" }, { status: auth.status })
  try {
    const supabase = createServiceClient()
    const { data: logs, error } = await supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(500)
    if (error) return NextResponse.json({ error: "Не удалось загрузить журнал аудита" }, { status: 500 })
    const rows = (logs || []) as AuditLogRow[]
    return NextResponse.json({ logs: rows.map((l) => ({
      id: l.id, userId: l.user_id, action: l.action, resourceType: l.resource_type,
      resourceId: l.resource_id, details: l.details, ipAddress: l.ip_address,
      userAgent: l.user_agent, createdAt: l.created_at,
    })) })
  } catch (error) {
    console.error("[Admin API] Audit logs error:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}
