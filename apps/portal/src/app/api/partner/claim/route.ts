import { NextResponse } from "next/server"
import { createServerSupabase, createServiceClient } from "@/lib/supabase-server"
import { checkPrincipalLifecycle } from "@/lib/principal-lifecycle"

export async function POST(request: Request) {
  try {
    const authClient = await createServerSupabase()
    const { data: { user }, error: authError } = await authClient.auth.getUser()
    if (authError || !user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 })

    const body = await request.json()
    const referralCode = typeof body?.referralCode === "string" ? body.referralCode.trim() : ""
    if (!referralCode || referralCode.length > 128) {
      return NextResponse.json({ error: "Некорректный реферальный код" }, { status: 400 })
    }

    const serviceClient = createServiceClient()
    const lifecycle = await checkPrincipalLifecycle(serviceClient, user.id)
    if (!lifecycle.allowed) return NextResponse.json({ error: "Операции аккаунта ограничены", code: lifecycle.code }, { status: lifecycle.status })

    const { data: code, error: codeError } = await serviceClient
      .from("partner_codes")
      .select("partner_id, commission_rate")
      .eq("referral_code", referralCode)
      .eq("is_active", true)
      .maybeSingle()

    if (codeError) {
      console.error("[Partner Claim API] Code lookup failed:", codeError)
      return NextResponse.json({ error: "Не удалось проверить реферальный код" }, { status: 500 })
    }
    if (!code) return NextResponse.json({ error: "Реферальный код не найден" }, { status: 404 })
    if (code.partner_id === user.id) return NextResponse.json({ error: "Нельзя использовать собственный реферальный код" }, { status: 400 })

    const partnerLifecycle = await checkPrincipalLifecycle(serviceClient, code.partner_id)
    if (!partnerLifecycle.allowed) {
      return NextResponse.json({ error: "Партнёрский аккаунт временно не принимает новые привязки" }, { status: 403 })
    }

    const { error: insertError } = await serviceClient.from("partner_referrals").insert({
      partner_id: code.partner_id,
      referred_user_id: user.id,
      commission_rate: code.commission_rate,
      referral_code: referralCode,
      lifetime_earnings: 0,
      status: "active",
    })

    if (insertError) {
      if (insertError.code === "23505") return NextResponse.json({ error: "Пользователь уже привязан к партнёру" }, { status: 409 })
      console.error("[Partner Claim API] Insert error:", insertError)
      return NextResponse.json({ error: "Не удалось сохранить реферальную привязку" }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("[Partner Claim API] Error:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}
