import { NextResponse } from "next/server"
import { createServerSupabase } from "@/lib/supabase-server"

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function GET() {
  try {
    const supabase = await createServerSupabase()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 })

    const [{ data: lifecycle, error: lifecycleError }, { data: requests, error: requestsError }] = await Promise.all([
      supabase.from("principal_lifecycle").select("state,state_changed_at").eq("principal_id", user.id).maybeSingle(),
      supabase.from("account_closure_requests")
        .select("id,status,requested_at,updated_at,withdrawn_at,correlation_id")
        .eq("principal_id", user.id)
        .order("requested_at", { ascending: false })
        .limit(10),
    ])

    if (lifecycleError || requestsError || !lifecycle) {
      return NextResponse.json({ error: "Состояние аккаунта временно недоступно" }, { status: 503 })
    }

    return NextResponse.json({ lifecycle, requests: requests || [] })
  } catch {
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabase()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 })

    const body = await request.json().catch(() => null) as Record<string, unknown> | null
    if (!body || typeof body.action !== "string") {
      return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 })
    }

    if (body.action === "request") {
      if (body.confirm !== true || typeof body.idempotencyKey !== "string" || !UUID_PATTERN.test(body.idempotencyKey)) {
        return NextResponse.json({ error: "Требуется явное подтверждение и UUID Idempotency-Key" }, { status: 400 })
      }

      const { data, error } = await supabase.rpc("request_account_closure", {
        p_idempotency_key: body.idempotencyKey,
        p_confirm: true,
      })
      if (error) {
        const conflict = error.code === "23505" || error.message?.includes("already exists")
        return NextResponse.json(
          { error: conflict ? "Уже существует незавершённый запрос на закрытие" : "Не удалось зарегистрировать запрос", code: conflict ? "CLOSURE_REQUEST_EXISTS" : "CLOSURE_REQUEST_FAILED" },
          { status: conflict ? 409 : 503 }
        )
      }
      return NextResponse.json({ result: Array.isArray(data) ? data[0] : data }, { status: 201 })
    }

    if (body.action === "withdraw") {
      if (typeof body.requestId !== "string" || !UUID_PATTERN.test(body.requestId)) {
        return NextResponse.json({ error: "Некорректный идентификатор запроса" }, { status: 400 })
      }
      const { data, error } = await supabase.rpc("withdraw_account_closure", {
        p_request_id: body.requestId,
      })
      if (error) {
        const notFound = error.code === "P0002"
        return NextResponse.json(
          { error: notFound ? "Запрос не найден" : "Нельзя отозвать запрос в текущем состоянии", code: notFound ? "CLOSURE_REQUEST_NOT_FOUND" : "CLOSURE_WITHDRAWAL_REJECTED" },
          { status: notFound ? 404 : 409 }
        )
      }
      return NextResponse.json({ result: Array.isArray(data) ? data[0] : data })
    }

    return NextResponse.json({ error: "Неизвестное действие" }, { status: 400 })
  } catch {
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}
