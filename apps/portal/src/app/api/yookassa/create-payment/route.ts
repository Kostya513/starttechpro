import { createHash, randomUUID } from "crypto"
import { NextResponse } from "next/server"
import { createServerSupabase, createServiceClient } from "@/lib/supabase-server"
import { PLANS, type PlanId } from "@/lib/plans"
import { formatYooKassaAmount, isValidPaymentIdempotencyKey } from "@/lib/yookassa-money"

type PaymentIntent = {
  id: string
  user_id: string
  amount: number
  currency: string
  status: string
  plan_id: string | null
  yookassa_id: string | null
  confirmation_url: string | null
  idempotency_key: string | null
  provider_idempotence_key: string | null
  metadata: Record<string, unknown> | null
}

function getIdempotencyKey(request: Request, body: Record<string, unknown>): string | null {
  const headerKey = request.headers.get("Idempotency-Key")
  const bodyKey = body.idempotencyKey
  if (headerKey && bodyKey && headerKey !== bodyKey) return null
  const candidate = headerKey || bodyKey
  return isValidPaymentIdempotencyKey(candidate) ? candidate : null
}

export async function POST(request: Request) {
  try {
    if (process.env.ENABLE_SELF_SERVICE_BILLING !== "true") {
      return NextResponse.json({ error: "Самостоятельные платежи временно отключены. Стоимость проекта и порядок оплаты согласуются индивидуально." }, { status: 503 })
    }

    const supabase = await createServerSupabase()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 })

    const body = await request.json() as Record<string, unknown>
    const planId = body.planId as PlanId
    if (body.type !== "subscription" || typeof planId !== "string" || !Object.prototype.hasOwnProperty.call(PLANS, planId)) {
      return NextResponse.json({ error: "Недопустимый тип платежа или тариф" }, { status: 400 })
    }

    const idempotencyKey = getIdempotencyKey(request, body)
    if (!idempotencyKey) {
      return NextResponse.json({ error: "Передайте стабильный Idempotency-Key (16–64 символа) для безопасного повтора запроса" }, { status: 400 })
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
    const rubles = formatYooKassaAmount(amount)
    const providerIdempotenceKey = createHash("sha256")
      .update(\`starttechpro:\${user.id}:subscription:\${idempotencyKey}\`)
      .digest("hex")
    const service = createServiceClient()

    let intent: PaymentIntent | null = null
    const { data: insertedIntent, error: insertError } = await service
      .from("payments")
      .insert({
        user_id: user.id,
        yookassa_id: null,
        amount,
        currency: "RUB",
        status: "pending",
        plan_id: planId,
        description: \`Подписка StartTechPro \${plan.name}\`,
        idempotency_key: idempotencyKey,
        provider_idempotence_key: providerIdempotenceKey,
        metadata: {
          payment_type: "subscription",
          idempotency_key: idempotencyKey,
          provider_idempotence_key: providerIdempotenceKey,
        },
      })
      .select("id,user_id,amount,currency,status,plan_id,yookassa_id,confirmation_url,idempotency_key,provider_idempotence_key,metadata")
      .single()

    if (insertError) {
      if (insertError.code !== "23505") {
        console.error("[Create payment] Intent persistence error:", insertError)
        return NextResponse.json({ error: "Не удалось зарегистрировать платёжное намерение" }, { status: 503 })
      }

      const { data: existingIntent, error: existingError } = await service
        .from("payments")
        .select("id,user_id,amount,currency,status,plan_id,yookassa_id,confirmation_url,idempotency_key,provider_idempotence_key,metadata")
        .eq("user_id", user.id)
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle()

      if (existingError || !existingIntent) {
        console.error("[Create payment] Idempotent intent lookup failed:", existingError)
        return NextResponse.json({ error: "Не удалось восстановить платёжное намерение" }, { status: 503 })
      }
      intent = existingIntent as PaymentIntent
    } else {
      intent = insertedIntent as PaymentIntent
    }

    if (
      intent.user_id !== user.id ||
      intent.amount !== amount ||
      intent.currency !== "RUB" ||
      intent.plan_id !== planId ||
      intent.metadata?.payment_type !== "subscription"
    ) {
      return NextResponse.json({ error: "Idempotency-Key уже использован для другого платежа" }, { status: 409 })
    }

    if (intent.status !== "pending") {
      return NextResponse.json({ error: "Платёж с этим ключом уже завершён или отменён. Для новой попытки используйте новый ключ." }, { status: 409 })
    }

    const stableProviderKey = intent.provider_idempotence_key || providerIdempotenceKey
    const auth = Buffer.from(\`\${shopId}:\${secretKey}\`).toString("base64")
    const response = await fetch("https://api.yookassa.ru/v3/payments", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotence-Key": stableProviderKey,
        Authorization: \`Basic \${auth}\`,
      },
      body: JSON.stringify({
        amount: { value: rubles, currency: "RUB" },
        capture: true,
        confirmation: { type: "redirect", return_url: returnUrl },
        description: \`Подписка StartTechPro \${plan.name}\`,
        metadata: {
          user_id: user.id,
          plan_id: planId,
          type: "subscription",
          payment_intent_key: idempotencyKey,
        },
        receipt: {
          customer: { email: user.email },
          items: [{
            description: \`Подписка StartTechPro \${plan.name}\`,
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
      const details = await response.text()
      console.error("[Create payment] YooKassa error:", response.status, details)
      return NextResponse.json({ error: "Ошибка создания платежа. Повторите запрос с тем же Idempotency-Key." }, { status: 502 })
    }

    const payment = await response.json()
    if (typeof payment.id !== "string" || typeof payment.status !== "string") {
      console.error("[Create payment] Invalid YooKassa response:", payment)
      return NextResponse.json({ error: "Провайдер вернул некорректный ответ; платёж будет восстановлен повторным запросом с тем же ключом" }, { status: 502 })
    }

    if (intent.yookassa_id && intent.yookassa_id !== payment.id) {
      console.error("[Create payment] Provider idempotency mismatch:", intent.id, payment.id)
      return NextResponse.json({ error: "Конфликт идентификатора платежа; требуется сверка поддержки" }, { status: 409 })
    }

    const { error: saveError } = await service
      .from("payments")
      .update({
        yookassa_id: payment.id,
        confirmation_url: payment.confirmation?.confirmation_url || null,
        provider_status: payment.status,
        provider_idempotence_key: stableProviderKey,
      })
      .eq("id", intent.id)

    if (saveError) {
      console.error("[Create payment] Provider payment exists but local linkage failed:", payment.id, saveError)
      return NextResponse.json({ error: "Платёж создан у провайдера, но его связь с намерением не сохранена. Повторите запрос с тем же Idempotency-Key." }, { status: 503 })
    }

    return NextResponse.json({
      id: payment.id,
      status: payment.status,
      confirmation_url: payment.confirmation?.confirmation_url || intent.confirmation_url || null,
    })
  } catch (error) {
    console.error("[Create payment] Error:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера. При повторе используйте тот же Idempotency-Key." }, { status: 500 })
  }
}
