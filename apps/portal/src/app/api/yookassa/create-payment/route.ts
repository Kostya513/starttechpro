import { createHash } from "crypto"
import { NextResponse } from "next/server"
import { logSafeError } from "@/lib/safe-log"
import { createServerSupabase, createServiceClient } from "@/lib/supabase-server"
import { PLANS, type PlanId } from "@/lib/plans"
import { formatYooKassaAmount, isValidPaymentIdempotencyKey, parseYooKassaAmount } from "@/lib/yookassa-money"
import { checkPrincipalLifecycle } from "@/lib/principal-lifecycle"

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
  created_at: string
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

    const service = createServiceClient()
    const lifecycle = await checkPrincipalLifecycle(service, user.id)
    if (!lifecycle.allowed) return NextResponse.json({ error: "Операции аккаунта ограничены", code: lifecycle.code }, { status: lifecycle.status })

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
      .update(`starttechpro:${user.id}:subscription:${idempotencyKey}`)
      .digest("hex")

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
        description: `Подписка StartTechPro ${plan.name}`,
        idempotency_key: idempotencyKey,
        provider_idempotence_key: providerIdempotenceKey,
        metadata: {
          payment_type: "subscription",
          idempotency_key: idempotencyKey,
          provider_idempotence_key: providerIdempotenceKey,
        },
      })
      .select("id,user_id,amount,currency,status,plan_id,yookassa_id,confirmation_url,idempotency_key,provider_idempotence_key,metadata,created_at")
      .single()

    if (insertError) {
      if (insertError.code !== "23505") {
        logSafeError("[Create payment] Intent persistence error", undefined)
        return NextResponse.json({ error: "Не удалось зарегистрировать платёжное намерение" }, { status: 503 })
      }

      const { data: existingIntent, error: existingError } = await service
        .from("payments")
        .select("id,user_id,amount,currency,status,plan_id,yookassa_id,confirmation_url,idempotency_key,provider_idempotence_key,metadata,created_at")
        .eq("user_id", user.id)
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle()

      if (existingError || !existingIntent) {
        logSafeError("[Create payment] Idempotent intent lookup failed", undefined)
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

    if (intent.status === "completed") {
      return NextResponse.json({
        id: intent.yookassa_id,
        status: "succeeded",
        alreadyProcessed: true,
      })
    }

    if (intent.status !== "pending") {
      return NextResponse.json({ error: "Платёж с этим ключом уже завершён или отменён. Для новой попытки используйте новый ключ." }, { status: 409 })
    }

    const auth = Buffer.from(shopId + ":" + secretKey).toString("base64")

    // Never POST again when a provider ID is already linked: YooKassa idempotency
    // keys expire after 24 hours. Retrieve the existing canonical payment instead.
    if (intent.yookassa_id) {
      const existingResponse = await fetch("https://api.yookassa.ru/v3/payments/" + encodeURIComponent(intent.yookassa_id), {
        headers: { Authorization: "Basic " + auth },
        cache: "no-store",
      })
      if (!existingResponse.ok) {
        logSafeError("[Payment retry] Could not retrieve linked provider payment", undefined, existingResponse.status)
        return NextResponse.json({ error: "Не удалось проверить существующий платёж. Повторите позже с тем же Idempotency-Key." }, { status: 502 })
      }

      const existingPayment = await existingResponse.json()
      if (
        existingPayment.id !== intent.yookassa_id ||
        parseYooKassaAmount(existingPayment.amount?.value) !== intent.amount ||
        existingPayment.amount?.currency !== "RUB" ||
        existingPayment.metadata?.user_id !== user.id ||
        existingPayment.metadata?.type !== "subscription" ||
        existingPayment.metadata?.payment_intent_key !== idempotencyKey || existingPayment.metadata?.plan_id !== planId
      ) {
        logSafeError("[Payment retry] Linked provider payment does not match local intent", undefined)
        return NextResponse.json({ error: "Существующий платёж не совпадает с платёжным намерением; требуется сверка поддержки" }, { status: 409 })
      }

      const providerPatch: Record<string, unknown> = {
        provider_status: existingPayment.status,
        confirmation_url: existingPayment.confirmation?.confirmation_url || intent.confirmation_url || null,
      }
      if (existingPayment.status === "canceled") {
        providerPatch.status = "failed"
        providerPatch.failure_reason = existingPayment.cancellation_details?.reason || "canceled"
      }

      const { error: stateError } = await service
        .from("payments")
        .update(providerPatch)
        .eq("id", intent.id)
        .eq("status", "pending")

      if (stateError) {
        logSafeError("[Payment retry] Could not persist canonical provider state", undefined)
        return NextResponse.json({ error: "Не удалось сохранить состояние существующего платежа" }, { status: 503 })
      }

      if (existingPayment.status === "canceled") {
        return NextResponse.json({ error: "Платёж отменён. Для новой попытки используйте новый Idempotency-Key." }, { status: 409 })
      }

      return NextResponse.json({
        id: existingPayment.id,
        status: existingPayment.status,
        confirmation_url: existingPayment.confirmation?.confirmation_url || intent.confirmation_url || null,
        ...(existingPayment.status === "succeeded" ? { settlementPending: true } : {}),
        
      })
    }

    // YooKassa remembers Idempotence-Key for 24 hours only. Do not risk creating
    // a second payment if a previous provider response could not be linked for too long.
    const intentCreatedAt = Date.parse(intent.created_at)
    if (!Number.isFinite(intentCreatedAt) || Date.now() - intentCreatedAt >= 23 * 60 * 60 * 1000) {
      return NextResponse.json({
        error: "Не удалось безопасно восстановить платёж в пределах срока идемпотентности провайдера. Нужна ручная сверка; не создавайте новый платёж.",
      }, { status: 409 })
    }

    const stableProviderKey = intent.provider_idempotence_key || providerIdempotenceKey
    const response = await fetch("https://api.yookassa.ru/v3/payments", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotence-Key": stableProviderKey,
        Authorization: `Basic ${auth}`,
      },
      body: JSON.stringify({
        amount: { value: rubles, currency: "RUB" },
        capture: true,
        confirmation: { type: "redirect", return_url: returnUrl },
        description: `Подписка StartTechPro ${plan.name}`,
        metadata: {
          user_id: user.id,
          plan_id: planId,
          type: "subscription",
          payment_intent_key: idempotencyKey,
        },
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
      logSafeError("[Create payment] YooKassa error", undefined, response.status)
      return NextResponse.json({ error: "Ошибка создания платежа. Повторите запрос с тем же Idempotency-Key." }, { status: 502 })
    }

    const payment = await response.json()
    if (typeof payment.id !== "string" || typeof payment.status !== "string") {
      logSafeError("[Create payment] Invalid YooKassa response", undefined)
      return NextResponse.json({ error: "Провайдер вернул некорректный ответ; платёж будет восстановлен повторным запросом с тем же ключом" }, { status: 502 })
    }

    if (intent.yookassa_id && intent.yookassa_id !== payment.id) {
      logSafeError("[Create payment] Provider idempotency mismatch", undefined)
      return NextResponse.json({ error: "Конфликт идентификатора платежа; требуется сверка поддержки" }, { status: 409 })
    }

    // Link only an unlinked pending intent. A webhook may have attached and
    // settled this payment already; never overwrite its canonical provider state.
    const { data: linkedIntent, error: saveError } = await service
      .from("payments")
      .update({
        yookassa_id: payment.id,
        confirmation_url: payment.confirmation?.confirmation_url || null,
        provider_status: payment.status,
      })
      .eq("id", intent.id)
      .eq("status", "pending")
      .is("yookassa_id", null)
      .select("id,yookassa_id,status,provider_status,confirmation_url")
      .maybeSingle()

    if (saveError) {
      logSafeError("[Create payment] Provider payment exists but local linkage failed", undefined)
      return NextResponse.json({ error: "Платёж создан у провайдера, но его связь с намерением не сохранена. Повторите запрос с тем же Idempotency-Key." }, { status: 503 })
    }

    let resolved = linkedIntent
    if (!resolved) {
      const { data: currentIntent, error: currentIntentError } = await service
        .from("payments")
        .select("id,yookassa_id,status,provider_status,confirmation_url")
        .eq("id", intent.id)
        .maybeSingle()

      if (currentIntentError || !currentIntent) {
        logSafeError("[Create payment] Could not reload payment after concurrent webhook update", undefined)
        return NextResponse.json({ error: "Не удалось подтвердить состояние созданного платежа. Повторите запрос с тем же Idempotency-Key." }, { status: 503 })
      }

      if (currentIntent.yookassa_id !== payment.id) {
        logSafeError("[Create payment] Local payment was linked to a different provider payment", undefined)
        return NextResponse.json({ error: "Конфликт идентификатора платежа; требуется сверка поддержки" }, { status: 409 })
      }
      resolved = currentIntent
    }

    if (resolved.status === "failed") {
      return NextResponse.json({ error: "Платёж отменён. Для новой попытки используйте новый Idempotency-Key." }, { status: 409 })
    }

    return NextResponse.json({
      id: payment.id,
      status: resolved.status === "completed" ? "succeeded" : "pending",
      providerStatus: resolved.provider_status || payment.status,
      confirmation_url: resolved.confirmation_url || payment.confirmation?.confirmation_url || null,
      ...(resolved.status === "completed" ? { alreadyProcessed: true } : {}),
      ...(resolved.provider_status === "succeeded" && resolved.status !== "completed" ? { settlementPending: true } : {}),
    })
  } catch (error) {
    logSafeError("[Create payment] Error", undefined)
    return NextResponse.json({ error: "Внутренняя ошибка сервера. При повторе используйте тот же Idempotency-Key." }, { status: 500 })
  }
}
