import { NextResponse } from "next/server"
import { createServerSupabase, createServiceClient } from "@/lib/supabase-server"
import { randomUUID } from "crypto"

const MIN_AMOUNT = 10000
const MAX_AMOUNT = 50000000

export async function POST(request: Request) {
  try {
    if (process.env.ENABLE_SELF_SERVICE_BILLING !== "true") {
      return NextResponse.json({ error: "Самостоятельные платежи временно отключены. Стоимость проекта и порядок оплаты согласуются индивидуально." }, { status: 503 })
    }

    const supabase = await createServerSupabase()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 })

    const body = await request.json()
    const amount = body?.amount
    if (!Number.isSafeInteger(amount) || amount < MIN_AMOUNT || amount > MAX_AMOUNT) {
      return NextResponse.json({ error: "Сумма должна быть от 100 до 500 000 ₽" }, { status: 400 })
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

    const requestedKey = body?.idempotencyKey
    const paymentIdempotenceKey = typeof requestedKey === "string" && /^[a-zA-Z0-9_-]{16,64}$/.test(requestedKey)
      ? requestedKey
      : randomUUID()
    const rubles = (amount / 100).toFixed(2)
    const auth = Buffer.from(`${shopId}:${secretKey}`).toString("base64")

    const providerResponse = await fetch("https://api.yookassa.ru/v3/payments", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotence-Key": paymentIdempotenceKey,
        "Authorization": `Basic ${auth}`,
      },
      body: JSON.stringify({
        amount: { value: rubles, currency: "RUB" },
        confirmation: { type: "redirect", return_url: returnUrl },
        description: `Пополнение кошелька StartTechPro на ${rubles} ₽`,
        capture: true,
        metadata: { user_id: user.id, type: "wallet_topup" },
        receipt: {
          customer: { email: user.email },
          items: [{
            description: "Пополнение кошелька StartTechPro",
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

    if (!providerResponse.ok) {
      const details = await providerResponse.text()
      console.error("[Topup API] YooKassa error:", details)
      return NextResponse.json({ error: "Не удалось создать платёж" }, { status: 502 })
    }

    const payment = await providerResponse.json()
    const service = createServiceClient()
    const { error: saveError } = await service.from("payments").insert({
      user_id: user.id,
      yookassa_id: payment.id,
      amount,
      currency: "RUB",
      status: "pending",
      description: `Пополнение кошелька StartTechPro на ${rubles} ₽`,
      metadata: { payment_type: "wallet_topup", idempotence_key: paymentIdempotenceKey },
    })

    if (saveError) {
      console.error("[Topup API] Payment persistence error:", saveError)
      return NextResponse.json({ error: "Платёж создан провайдером, но не удалось сохранить его статус. Обратитесь в поддержку с ID " + payment.id }, { status: 503 })
    }

    return NextResponse.json({
      paymentId: payment.id,
      confirmationUrl: payment.confirmation?.confirmation_url,
      amount,
    })
  } catch (error) {
    console.error("[Topup API] Error:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}
