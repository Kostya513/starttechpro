import { NextResponse } from "next/server"
import { createServerSupabase } from "../../../../lib/supabase-server"

/**
 * Self-service project creation remains unavailable until the complete
 * provisioning lifecycle is real, verified, and separately approved.
 *
 * Do not create a project row and then call a disabled provisioner: that leaves
 * a permanent "provisioning" record without infrastructure or an execution plan.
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
        error: "Самостоятельное создание и развёртывание проектов временно недоступно: безопасный процесс provisioning ещё не реализован.",
        code: "PROVISIONING_UNAVAILABLE",
        contactUrl: "/contacts",
      },
      { status: 503 }
    )
  } catch (error) {
    console.error("[Projects API] Provisioning availability check failed:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}
