import { NextResponse } from "next/server"
import { createServerSupabase } from "@/lib/supabase-server"
import { provisionProject } from "../../../../../../../packages/orchestrator/src/provisioner"

/**
 * Authenticated provisioning endpoint.
 * The caller's identity and project ownership are verified server-side.
 */
export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabase()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 })

    if (process.env.NODE_ENV === "production" || process.env.ALLOW_MOCK_PROVISIONING !== "true") {
      return NextResponse.json({ error: "Автоматическое развёртывание пока недоступно." }, { status: 503 })
    }

    const body = await request.json()
    const projectId = typeof body?.projectId === "string" ? body.projectId : ""
    if (!projectId) return NextResponse.json({ error: "Не указан проект" }, { status: 400 })

    const { data: project, error: projectError } = await supabase
      .from("projects")
      .select("id, name, type, user_id, status, custom_domain")
      .eq("id", projectId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (projectError || !project) return NextResponse.json({ error: "Проект не найден" }, { status: 404 })
    if (!["draft", "failed", "provisioning"].includes(project.status)) {
      return NextResponse.json({ error: "Проект нельзя повторно запустить в текущем состоянии" }, { status: 409 })
    }

    const result = await provisionProject({
      userId: user.id,
      projectId: project.id,
      projectName: project.name,
      projectType: project.type,
      planId: "starter",
      customDomain: project.custom_domain || undefined,
    })

    if (!result.success) {
      if (result.balanceCheck && !result.balanceCheck.canPublish) {
        return NextResponse.json({
          error: result.error || "Недостаточно средств",
          insufficientBalance: true,
          balanceCheck: result.balanceCheck,
        }, { status: 402 })
      }
      return NextResponse.json({ error: result.error || "Provisioning failed" }, { status: 500 })
    }

    return NextResponse.json(result)
  } catch (error) {
    console.error("[Orchestrator API] Provision error:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}
