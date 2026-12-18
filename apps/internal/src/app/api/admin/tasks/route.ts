import { NextResponse } from "next/server"
import { createServiceClient } from "@/lib/supabase-admin"
import { requireAdmin } from "@/lib/admin-auth"

type AdminTaskRow = {
  id: string
  project_id: string | null
  user_id: string | null
  assignee_id: string | null
  title: string
  description: string | null
  status: string
  priority: string
  due_date: string | null
  created_at: string
  updated_at: string
}

export async function GET() {
  const auth = await requireAdmin()
  if (!auth.ok) return NextResponse.json({ error: "Недостаточно прав" }, { status: auth.status })
  try {
    const supabase = createServiceClient()
    const { data: tasks, error } = await supabase.from("tasks").select("*").order("created_at", { ascending: false }).limit(500)
    if (error) return NextResponse.json({ error: "Не удалось загрузить задачи" }, { status: 500 })
    const rows = (tasks || []) as AdminTaskRow[]
    return NextResponse.json({ tasks: rows.map((t) => ({
      id: t.id, projectId: t.project_id, userId: t.user_id, assigneeId: t.assignee_id,
      title: t.title, description: t.description, status: t.status, priority: t.priority,
      dueDate: t.due_date, createdAt: t.created_at, updatedAt: t.updated_at,
    })) })
  } catch (error) {
    console.error("[Admin API] Tasks error:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const auth = await requireAdmin()
  if (!auth.ok) return NextResponse.json({ error: "Недостаточно прав" }, { status: auth.status })
  try {
    const body = await request.json()
    const title = typeof body.title === "string" ? body.title.trim() : ""
    if (!title || title.length > 200) return NextResponse.json({ error: "Название задачи обязательно (до 200 символов)" }, { status: 400 })
    const supabase = createServiceClient()
    const { data, error } = await supabase.from("tasks").insert({
      title, description: typeof body.description === "string" ? body.description.slice(0, 10000) : "",
      priority: ["low", "medium", "high", "critical"].includes(body.priority) ? body.priority : "medium",
      assignee_id: body.assigneeId || null, project_id: body.projectId || null,
      due_date: body.dueDate || null, status: "todo",
    }).select().single()
    if (error) return NextResponse.json({ error: "Не удалось создать задачу" }, { status: 500 })
    return NextResponse.json({ task: data }, { status: 201 })
  } catch (error) {
    console.error("[Admin API] Task create error:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}
