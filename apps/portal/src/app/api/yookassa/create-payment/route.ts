import { NextResponse } from "next/server"
import { createServerSupabase, createServiceClient } from "@/lib/supabase-server"
import { PLANS, type PlanId } from "@/lib/plans"
import { randomUUID } from "crypto"

export async function POST(request: Request) {
  try {
    if (process.env.ENABLE_SELF_SERVICE_BILLING !== "true") {
      return NextResponse.json({ error: "Самостоятельные платежи временно отключены. Стоимость проекта и порядок оплаты согласуются индивидуально." }, { status: 503 })
    }

    const supabase = await createServerSupabase()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 })

    const body = await request.json()
    const planId = body?.planId as PlanId
    const type = body?.type
    if (type !== "subscription" || !planId || !Object.prototype.hasOwnProperty.call(PLANS, planId)) {
      return NextResponse.json({ error: "Недопустимый тип платежа или тариф" }, { status: 400 })
    }
    const shopId = process.env.YOOKASSA_SHOP_ID
    const secretKey = process.env.YOOKASSA_SECRET_KEY
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL
    const vatCode = Number(process.env.YOOKASSA_VAT_CODE)
    if (!shopId || !secretKey || !siteUrl || !user.email || !user.email_confirmed_at ||
        !Number.isSafeInteger(vatCode) || vatCode <= 0) {
      return NextResponse.json({ error: "Платёжная система, подтверждённый email, URL возврата или налоговые настройки не готовы" }, { status: 503 })
    }
    let returnUrl: string
    try {
      const parsedSiteUrl = new URL(siteUrl)
      if (parsedSiteUrl.protocol !== "https:") throw new Error("HTTPS required")
      returnUrl = new URL("/dashboard/billing?payment=return", parsedSiteUrl).toString()
    } catch {
      return NextResponse.json({ error: "Некорректный NEXT_PUBLIC_SITE_URL" }, { status: 503 })
    }

    const plan = PLANS[planId]
    const amount = plan.price
    const rubles = (amount / 100).toFixed(2)
    const requestedKey = body?.idempotencyKey
    const idempotenceKey = typeof requestedKey === "string" && /^[a-zA-Z0-9_-]{16,64}$/.test(requestedKey)
      ? requestedKey
      : randomUUID()
    const auth = Buffer.from(`${shopId}:${secretKey}`).toString("base64")

    const response = await fetch("https://api.yookassa.ru/v3/payments", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotence-Key": idempotenceKey,
        "Authorization": `Basic ${auth}`,
      },
      body: JSON.stringify({
        amount: { value: rubles, currency: "RUB" },
        capture: true,
        confirmation: { type: "redirect", return_url: returnUrl },
        description: `Подписка StartTechPro ${plan.name}`,
        metadata: { user_id: user.id, plan_id: planId, type: "subscription" },
        receipt: {
          customer: { email: user.email },
          items: [{
            description: `Подписка StartTechPro ${plan.name}`,
            quantity: "1.00",
            amount: { value: rubles, currency: "RUB" },
            vat_code: vatCode,
            payment_mode: "full_payment",
            payment_subject: "service",
          }],
        },
      }),
      cache: "no-store",
    })

    if (!response.ok) {
      console.error("[Create payment] YooKassa error:", await response.text())
      return NextResponse.json({ error: "Ошибка создания платежа" }, { status: 502 })
    }

    const payment = await response.json()
    const service = createServiceClient()
    const { error: saveError } = await service.from("payments").insert({
      user_id: user.id,
      yookassa_id: payment.id,
      amount,
      currency: "RUB",
      status: "pending",
      plan_id: planId,
      description: `Подписка StartTechPro ${plan.name}`,
      metadata: { payment_type: "subscription", idempotence_key: idempotenceKey },
    })

    if (saveError) {
      console.error("[Create payment] Persistence error:", saveError)
      return NextResponse.json({ error: "Не удалось сохранить платёж. Обратитесь в поддержку с ID " + payment.id }, { status: 503 })
    }

    return NextResponse.json({
      id: payment.id,
      status: payment.status,
      confirmation_url: payment.confirmation?.confirmation_url,
    })
  } catch (error) {
    console.error("[Create payment] Error:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}
