import { NextResponse } from "next/server"
import { randomUUID } from "crypto"
import { createServerSupabase } from "@/lib/supabase"
import { provisionProject } from "../../../../../packages/orchestrator/src/provisioner"

/**
 * API создания проекта
 * POST /api/projects/create
 *
 * Вызывает Agent-Provisioner напрямую (без HTTP-прокси):
 * 1. Проверки баланса
 * 2. Создания ветки
 * 3. Регистрации домена
 * 4. Создания хостинг-проекта
 * 5. Деплоя
 */
export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabase()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: "Не авторизован" }, { status: 401 })
    }

    const body = await request.json()
    const { projectName, projectType, description, customDomain } = body

    const allowedTypes = ["website", "platform", "ai-agent", "telegram-bot", "mobile", "other"]
    if (typeof projectName !== "string" || !projectName.trim() || projectName.trim().length > 120 ||
        typeof projectType !== "string" || !allowedTypes.includes(projectType)) {
      return NextResponse.json({ error: "Укажите корректное название и тип проекта" }, { status: 400 })
    }

    // projects.id is UUID in the database schema.
    const projectId = randomUUID()

    const { error: insertError } = await supabase
      .from("projects")
      .insert({
        id: projectId,
        user_id: user.id,
        name: projectName.trim(),
        type: projectType,
        description: typeof description === "string" ? description.slice(0, 10000) : "",
        status: "provisioning",
        created_at: new Date().toISOString(),
      })

    if (insertError) {
      console.error("[Projects API] Project insert failed:", insertError)
      return NextResponse.json({ error: "Не удалось создать запись проекта" }, { status: 500 })
    }

    // Вызываем Agent-Provisioner напрямую (без HTTP-запроса к тому же приложению)
    const provisionResult = await provisionProject({
      userId: user.id,
      projectId,
      projectName,
      projectType,
      planId: "starter",
      customDomain: customDomain || undefined,
    })

    if (!provisionResult.success) {
      if (provisionResult.balanceCheck && !provisionResult.balanceCheck.canPublish) {
        return NextResponse.json({
          error: provisionResult.error || "Недостаточно средств",
          redirectToBilling: true,
          balanceCheck: provisionResult.balanceCheck,
        }, { status: 402 })
      }

      return NextResponse.json({
        error: provisionResult.error || "Ошибка создания инфраструктуры",
      }, { status: 500 })
    }

    // Обновляем статус проекта
    await supabase
      .from("projects")
      .update({
        status: "active",
        subdomain: provisionResult.subdomain,
        vercel_project_id: provisionResult.vercelProjectId,
        deployment_url: provisionResult.deploymentResult?.deploymentUrl,
        updated_at: new Date().toISOString(),
      })
      .eq("id", projectId)

    return NextResponse.json({
      success: true,
      projectId,
      subdomain: provisionResult.subdomain,
      deploymentUrl: provisionResult.deploymentResult?.deploymentUrl,
      projectUrl: provisionResult.hostingResult?.projectUrl,
    })
  } catch (error) {
    console.error("[Projects API] Error:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}