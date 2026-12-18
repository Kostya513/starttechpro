import { NextResponse } from "next/server"
import { createServerSupabase, createServiceClient } from "@/lib/supabase"
import { PLANS, type PlanId } from "@/lib/plans"
import { randomUUID } from "crypto"

export async function POST(request: Request) {
  try {
    if (process.env.NODE_ENV === "production" && process.env.ENABLE_SELF_SERVICE_BILLING !== "true") {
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
    if (!user.email) return NextResponse.json({ error: "Для оплаты необходим подтверждённый email" }, { status: 400 })

    const shopId = process.env.YOOKASSA_SHOP_ID
    const secretKey = process.env.YOOKASSA_SECRET_KEY
    if (!shopId || !secretKey) return NextResponse.json({ error: "Платёжная система не настроена" }, { status: 503 })

    const plan = PLANS[planId]
    const amount = plan.price
    const rubles = (amount / 100).toFixed(2)
    const idempotenceKey = randomUUID()
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://starttechpro.ru"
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
        confirmation: { type: "redirect", return_url: `${siteUrl}/dashboard/billing?payment=return` },
        description: `Подписка StartTechPro ${plan.name}`,
        metadata: { user_id: user.id, plan_id: planId, type: "subscription" },
        receipt: {
          customer: { email: user.email },
          items: [{
            description: `Подписка StartTechPro ${plan.name}`,
            quantity: "1.00",
            amount: { value: rubles, currency: "RUB" },
            vat_code: Number(process.env.YOOKASSA_VAT_CODE || 1),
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
