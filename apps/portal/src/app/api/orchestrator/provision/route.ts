import { NextResponse } from "next/server"
import { createServerSupabase } from "@/lib/supabase-server"

/**
 * Provisioning remains unavailable until real provider adapters and an
 * explicitly approved live execution/charging contract are implemented.
 * Authentication is retained; no project or financial data is mutated.
 */
export async function POST() {
  try {
    const supabase = await createServerSupabase()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: "Не авторизован" }, { status: 401 })
    }

    return NextResponse.json(
      {
        error: "Автоматическое развёртывание временно недоступно: реальные интеграции провайдеров ещё не подключены.",
        code: "PROVISIONING_UNAVAILABLE",
      },
      { status: 503 }
    )
  } catch (error) {
    console.error("[Orchestrator API] Provision availability check failed:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}
