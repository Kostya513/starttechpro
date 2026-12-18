import { NextResponse } from "next/server"
import { createServerSupabase, createServiceClient } from "@/lib/supabase-server"
import { provisionProject } from "../../../../../../../packages/orchestrator/src/provisioner"

const DOMAIN_LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/

function isValidDomain(value: string): boolean {
  if (value.length > 253 || value.endsWith(".")) return false
  const labels = value.toLowerCase().split(".")
  return labels.length >= 2 && labels.every((label) => DOMAIN_LABEL.test(label))
}

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabase()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 })

    if (process.env.NODE_ENV === "production" || process.env.ALLOW_MOCK_PROVISIONING !== "true") {
      return NextResponse.json({
        error: "Самостоятельное развёртывание пока недоступно. Опишите задачу команде StartTechPro для индивидуальной оценки.",
        contactUrl: "/contacts",
      }, { status: 503 })
    }

    const body = await request.json()
    const { projectName, projectType, description, customDomain } = body
    type ProjectType = "website" | "platform" | "ai-agent" | "telegram-bot" | "mobile" | "other"
    const allowedTypes: ProjectType[] = ["website", "platform", "ai-agent", "telegram-bot", "mobile", "other"]

    if (typeof projectName !== "string" || !projectName.trim() || projectName.trim().length > 120 ||
        typeof projectType !== "string" || !allowedTypes.includes(projectType as ProjectType)) {
      return NextResponse.json({ error: "Укажите корректное название и тип проекта" }, { status: 400 })
    }
    if (description !== undefined && (typeof description !== "string" || description.length > 10000)) {
      return NextResponse.json({ error: "Описание должно быть текстом не длиннее 10 000 символов" }, { status: 400 })
    }
    if (customDomain !== undefined && customDomain !== null &&
        (typeof customDomain !== "string" || !isValidDomain(customDomain.trim()))) {
      return NextResponse.json({ error: "Укажите корректное доменное имя без протокола и пути" }, { status: 400 })
    }

    // ID and lifecycle fields are generated/controlled by the database and server.
    const validatedProjectType = projectType as ProjectType
    const serviceClient = createServiceClient()
    const { data: createdProject, error: insertError } = await serviceClient
      .from("projects")
      .insert({
        user_id: user.id,
        name: projectName.trim(),
        type: validatedProjectType,
        description: typeof description === "string" ? description.trim() : "",
      })
      .select("id")
      .single()

    if (insertError || !createdProject) {
      console.error("[Projects API] Project insert failed:", insertError)
      return NextResponse.json({ error: "Не удалось создать запись проекта" }, { status: 500 })
    }

    const provisionResult = await provisionProject({
      userId: user.id,
      projectId: createdProject.id,
      projectName: projectName.trim(),
      projectType: validatedProjectType,
      planId: "starter",
      customDomain: typeof customDomain === "string" ? customDomain.trim().toLowerCase() : undefined,
    })

    if (!provisionResult.success) {
      if (provisionResult.balanceCheck && !provisionResult.balanceCheck.canPublish) {
        return NextResponse.json({
          error: provisionResult.error || "Недостаточно средств",
          redirectToBilling: true,
          balanceCheck: provisionResult.balanceCheck,
          projectId: createdProject.id,
        }, { status: 402 })
      }
      return NextResponse.json({
        error: provisionResult.error || "Ошибка создания инфраструктуры",
        projectId: createdProject.id,
      }, { status: 503 })
    }

    // The provisioner is the only component allowed to advance project lifecycle state.
    return NextResponse.json({
      success: true,
      projectId: createdProject.id,
      subdomain: provisionResult.subdomain,
      deploymentUrl: provisionResult.deploymentResult?.deploymentUrl,
      projectUrl: provisionResult.hostingResult?.projectUrl,
    })
  } catch (error) {
    console.error("[Projects API] Error:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}
