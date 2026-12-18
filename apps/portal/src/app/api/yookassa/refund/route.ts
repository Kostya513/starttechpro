import { createHash } from "crypto"
import { NextResponse } from "next/server"
import { createServerSupabase, createServiceClient } from "@/lib/supabase-server"
import { PLANS } from "@/lib/plans"
import {
  formatYooKassaAmount,
  isFullPaymentRefund,
  isValidPaymentIdempotencyKey,
  parseYooKassaAmount,
} from "@/lib/yookassa-money"

type Payment = {
  id: string
  user_id: string
  amount: number
  currency: string
  status: string
  provider_status: string | null
  refunded_amount: number
  yookassa_id: string | null
  plan_id: string | null
  metadata: Record<string, unknown> | null
}

type ProviderRefund = {
  id: string
  payment_id: string
  status: string
  amount: { value: string | number; currency: string }
  receipt_registration?: "pending" | "succeeded" | "canceled"
  metadata?: Record<string, unknown>
  cancellation_details?: { reason?: string }
}

type RefundIntent = {
  id: string
  payment_id: string
  yookassa_refund_id: string | null
  idempotency_key: string
  provider_idempotence_key: string
  amount: number
  currency: string
  status: string
  provider_status: string | null
  receipt_registration_status: string | null
  failure_reason: string | null
  reason: string | null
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

function matchesRefund(refund: ProviderRefund, intent: RefundIntent, payment: Payment): boolean {
  return intent.payment_id === payment.id && refund.id === (intent.yookassa_refund_id || refund.id) &&
    refund.payment_id === payment.yookassa_id &&
    parseYooKassaAmount(refund.amount?.value) === intent.amount &&
    refund.amount?.currency === intent.currency &&
    refund.metadata?.refund_intent_id === intent.id
}

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabase()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 })

    const adminEmails = new Set(
      (process.env.ADMIN_EMAILS || "")
        .split(",")
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean)
    )
    if (!user.email || !user.email_confirmed_at || !adminEmails.has(user.email.toLowerCase())) {
      return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 })
    }

    const body = await request.json() as Record<string, unknown>
    const paymentId = body.paymentId
    const amount = body.amount
    const reason = body.reason
    const idempotencyKey = getIdempotencyKey(request, body)

    if (
      typeof paymentId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(paymentId) ||
      typeof amount !== "number" ||
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      (reason !== undefined && (typeof reason !== "string" || reason.trim().length > 500)) ||
      !idempotencyKey
    ) {
      return NextResponse.json({ error: "Укажите корректные paymentId, сумму в копейках и Idempotency-Key" }, { status: 400 })
    }

    const shopId = process.env.YOOKASSA_SHOP_ID
    const secretKey = process.env.YOOKASSA_SECRET_KEY
    if (!shopId || !secretKey) {
      return NextResponse.json({ error: "Платёжная система не настроена" }, { status: 503 })
    }

    const origin = request.headers.get("origin")
    try {
      const expectedOrigin = process.env.NEXT_PUBLIC_SITE_URL
      if (!origin || !expectedOrigin || new URL(origin).origin !== new URL(expectedOrigin).origin) {
        return NextResponse.json({ error: "Недопустимый источник запроса" }, { status: 403 })
      }
    } catch {
      return NextResponse.json({ error: "Некорректный источник запроса" }, { status: 403 })
    }

    const service = createServiceClient()
    const { data: stored, error: paymentLookupError } = await service
      .from("payments")
      .select("id,user_id,amount,currency,status,provider_status,refunded_amount,yookassa_id,plan_id,metadata")
      .eq("id", paymentId)
      .maybeSingle()

    if (paymentLookupError) {
      console.error("[YooKassa refund] Payment lookup failed:", paymentLookupError)
      return NextResponse.json({ error: "Не удалось загрузить платёж" }, { status: 503 })
    }
    if (!stored) return NextResponse.json({ error: "Платёж не найден" }, { status: 404 })

    const payment = stored as Payment
    const { data: existingIntent, error: existingIntentError } = await service
      .from("payment_refunds")
      .select("amount,status,yookassa_refund_id,id,receipt_registration_status")
      .eq("payment_id", payment.id)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle()

    if (existingIntentError) {
      console.error("[YooKassa refund] Existing refund intent lookup failed:", existingIntentError)
      return NextResponse.json({ error: "Не удалось проверить повторный запрос на возврат" }, { status: 503 })
    }

    if (existingIntent && existingIntent.amount !== amount) {
      return NextResponse.json({ error: "Idempotency-Key уже использован для возврата с другой суммой" }, { status: 409 })
    }

    if (payment.status === "refunded") {
      if (existingIntent?.status === "succeeded") {
        return NextResponse.json({
          refundId: existingIntent.yookassa_refund_id,
          status: "succeeded",
          receiptRegistration: existingIntent.receipt_registration_status || null,
          alreadyProcessed: true,
        })
      }
      return NextResponse.json({ error: "Платёж уже полностью возвращён" }, { status: 409 })
    }

    if (
      payment.status !== "completed" ||
      payment.provider_status !== "succeeded" ||
      !payment.yookassa_id ||
      payment.currency !== "RUB"
    ) {
      return NextResponse.json({ error: "Платёж не находится в состоянии, допускающем возврат" }, { status: 409 })
    }

    const auth = Buffer.from(shopId + ":" + secretKey).toString("base64")
    const providerPaymentResponse = await fetch(
      "https://api.yookassa.ru/v3/payments/" + encodeURIComponent(payment.yookassa_id),
      { headers: { Authorization: "Basic " + auth }, cache: "no-store" }
    )
    if (!providerPaymentResponse.ok) {
      console.error("[YooKassa refund] Could not verify original payment:", payment.yookassa_id, providerPaymentResponse.status)
      return NextResponse.json({ error: "Не удалось проверить исходный платёж у провайдера" }, { status: 502 })
    }

    const providerPayment = await providerPaymentResponse.json()
    const paymentType = payment.metadata?.payment_type
    const providerRefunded = providerPayment.refunded_amount?.value === undefined
      ? 0
      : parseYooKassaAmount(providerPayment.refunded_amount.value)

    const samePendingIntent = !!existingIntent &&
      existingIntent.amount === amount &&
      existingIntent.status === "pending"
    const providerAlreadyReflectsIntent = samePendingIntent &&
      providerRefunded !== null &&
      providerRefunded === payment.refunded_amount + existingIntent.amount

    if (
      providerPayment.id !== payment.yookassa_id ||
      providerPayment.status !== "succeeded" ||
      (providerPayment.refundable !== true && !providerAlreadyReflectsIntent) ||
      parseYooKassaAmount(providerPayment.amount?.value) !== payment.amount ||
      providerPayment.amount?.currency !== payment.currency ||
      providerPayment.metadata?.user_id !== payment.user_id ||
      providerPayment.metadata?.type !== paymentType ||
      (paymentType === "subscription" && providerPayment.metadata?.plan_id !== payment.plan_id) ||
      providerRefunded === null ||
      (providerRefunded !== payment.refunded_amount && !providerAlreadyReflectsIntent)
    ) {
      console.error("[YooKassa refund] Provider and local payment state differ:", payment.id)
      return NextResponse.json({ error: "Состояние платежа у провайдера и в локальном реестре расходится; сначала выполните сверку" }, { status: 409 })
    }

    const providerIdempotenceKey = createHash("sha256")
      .update("starttechpro:refund:" + payment.id + ":" + idempotencyKey)
      .digest("hex")

    const { data: intentData, error: intentError } = await service.rpc("create_yookassa_refund_intent", {
      p_payment_id: payment.id,
      p_amount: amount,
      p_idempotency_key: idempotencyKey,
      p_provider_idempotence_key: providerIdempotenceKey,
      p_reason: typeof reason === "string" ? reason.trim() : null,
    })

    if (intentError || !intentData) {
      console.error("[YooKassa refund] Could not reserve refund intent:", intentError)
      return NextResponse.json({ error: "Не удалось зарезервировать возврат. Проверьте остаток и состояние платежа." }, { status: 409 })
    }

    const intent = intentData as RefundIntent
    const firstRequester = typeof intent.metadata?.requested_by_user_id === "string"
      ? intent.metadata.requested_by_user_id
      : user.id
    const auditMetadata = {
      ...(intent.metadata || {}),
      request_source: "admin_api",
      requested_by_user_id: firstRequester,
      last_requested_by_user_id: user.id,
    }
    const { error: auditMetadataError } = await service
      .from("payment_refunds")
      .update({ metadata: auditMetadata })
      .eq("id", intent.id)

    if (auditMetadataError) {
      console.error("[YooKassa refund] Could not persist refund requester audit metadata:", auditMetadataError)
      return NextResponse.json({ error: "Не удалось сохранить аудит инициатора возврата" }, { status: 503 })
    }
    intent.metadata = auditMetadata

    if (intent.status === "succeeded") {
      return NextResponse.json({
        refundId: intent.yookassa_refund_id,
        status: "succeeded",
        receiptRegistration: intent.receipt_registration_status || null,
        alreadyProcessed: true,
      })
    }
    if (intent.status === "canceled") {
      return NextResponse.json({ error: intent.failure_reason || "Этот возврат отменён. Для новой попытки используйте новый ключ." }, { status: 409 })
    }

    let refund: ProviderRefund
    if (intent.yookassa_refund_id) {
      const existingResponse = await fetch(
        "https://api.yookassa.ru/v3/refunds/" + encodeURIComponent(intent.yookassa_refund_id),
        { headers: { Authorization: "Basic " + auth }, cache: "no-store" }
      )
      if (!existingResponse.ok) {
        console.error("[YooKassa refund] Could not retrieve linked refund:", intent.yookassa_refund_id, existingResponse.status)
        return NextResponse.json({ error: "Не удалось проверить существующий возврат. Повторите позже с тем же ключом." }, { status: 502 })
      }
      refund = await existingResponse.json() as ProviderRefund
    } else {
      const intentCreatedAt = Date.parse(intent.created_at)
      if (!Number.isFinite(intentCreatedAt) || Date.now() - intentCreatedAt >= 23 * 60 * 60 * 1000) {
        return NextResponse.json({
          error: "Истёк безопасный срок восстановления возврата по ключу провайдера. Нужна ручная сверка; не создавайте новый возврат.",
        }, { status: 409 })
      }

      let receipt: Record<string, unknown> | undefined
      if (!isFullPaymentRefund(intent.amount, payment.amount)) {
        const vatCode = Number(process.env.YOOKASSA_VAT_CODE)
        if (!Number.isSafeInteger(vatCode) || vatCode <= 0) {
          return NextResponse.json({ error: "Для частичного возврата не настроен налоговый код чека" }, { status: 503 })
        }

        const { data: accountData, error: accountError } = await service.auth.admin.getUserById(payment.user_id)
        const customerEmail = accountData?.user?.email
        if (accountError || !customerEmail) {
          console.error("[YooKassa refund] Could not load customer email for partial refund receipt:", accountError)
          return NextResponse.json({ error: "Для частичного возврата не удалось получить email покупателя для чека" }, { status: 503 })
        }

        const paymentType = payment.metadata?.payment_type
        const planId = payment.plan_id as keyof typeof PLANS | null
        const itemDescription = paymentType === "subscription" && planId && Object.prototype.hasOwnProperty.call(PLANS, planId)
          ? "Подписка StartTechPro " + PLANS[planId].name
          : "Пополнение кошелька StartTechPro"

        receipt = {
          customer: { email: customerEmail },
          items: [{
            description: itemDescription,
            quantity: "1.00",
            amount: { value: formatYooKassaAmount(intent.amount), currency: intent.currency },
            vat_code: vatCode,
            payment_mode: "full_payment",
            payment_subject: "service",
          }],
        }
      }

      const providerResponse = await fetch("https://api.yookassa.ru/v3/refunds", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotence-Key": intent.provider_idempotence_key,
          Authorization: "Basic " + auth,
        },
        body: JSON.stringify({
          payment_id: payment.yookassa_id,
          amount: { value: formatYooKassaAmount(intent.amount), currency: intent.currency },
          description: (intent.reason || "Возврат платежа StartTechPro").slice(0, 128),
          metadata: { refund_intent_id: intent.id },
          ...(receipt ? { receipt } : {}),
        }),
        cache: "no-store",
      })

      if (!providerResponse.ok) {
        const details = await providerResponse.text()
        console.error("[YooKassa refund] Provider rejected refund request:", providerResponse.status, details)
        if (providerResponse.status === 429 || providerResponse.status >= 500) {
          return NextResponse.json({ error: "Не удалось получить окончательный ответ провайдера. Повторите запрос с тем же Idempotency-Key." }, { status: 502 })
        }

        const { error: rejectSaveError } = await service
          .from("payment_refunds")
          .update({ status: "canceled", provider_status: "request_rejected", failure_reason: details.slice(0, 1000) })
          .eq("id", intent.id)
          .eq("status", "pending")

        if (rejectSaveError) {
          console.error("[YooKassa refund] Could not persist rejected refund:", rejectSaveError)
          return NextResponse.json({ error: "Провайдер отклонил возврат, но состояние не сохранено" }, { status: 503 })
        }
        return NextResponse.json({ error: "Провайдер отклонил возврат" }, { status: 502 })
      }

      refund = await providerResponse.json() as ProviderRefund
    }

    if (!matchesRefund(refund, intent, payment)) {
      console.error("[YooKassa refund] Canonical refund does not match local intent:", intent.id)
      return NextResponse.json({ error: "Данные возврата у провайдера не совпадают с локальным намерением" }, { status: 409 })
    }

    if (intent.yookassa_refund_id && intent.yookassa_refund_id !== refund.id) {
      return NextResponse.json({ error: "Конфликт идентификатора возврата; требуется сверка поддержки" }, { status: 409 })
    }

    const refundPatch: Record<string, unknown> = {
      yookassa_refund_id: refund.id,
      provider_status: refund.status,
      ...(refund.receipt_registration ? { receipt_registration_status: refund.receipt_registration } : {}),
      failure_reason: refund.status === "canceled"
        ? refund.cancellation_details?.reason || "canceled"
        : null,
    }
    if (refund.status === "canceled") refundPatch.status = "canceled"

    const { error: saveRefundError } = await service
      .from("payment_refunds")
      .update(refundPatch)
      .eq("id", intent.id)

    if (saveRefundError) {
      console.error("[YooKassa refund] Provider refund exists but local linkage failed:", refund.id, saveRefundError)
      return NextResponse.json({ error: "Возврат создан у провайдера, но его связь не сохранена. Повторите запрос с тем же ключом." }, { status: 503 })
    }

    if (refund.status === "canceled") {
      return NextResponse.json({
        error: "Провайдер отменил возврат",
        refundId: refund.id,
        receiptRegistration: refund.receipt_registration || null,
      }, { status: 409 })
    }

    if (refund.status === "succeeded") {
      const { data: processed, error: processError } = await service.rpc("process_yookassa_refund", {
        p_refund_intent_id: intent.id,
        p_yookassa_refund_id: refund.id,
        p_provider_payment_id: payment.yookassa_id,
        p_amount: intent.amount,
        p_currency: intent.currency,
      })

      if (processError) {
        console.error("[YooKassa refund] Provider refund succeeded but local settlement failed:", refund.id, processError)
        return NextResponse.json({ error: "Возврат подтверждён провайдером, но локальный расчёт не завершён. Повторите запрос с тем же ключом." }, { status: 500 })
      }

      if (refund.receipt_registration === "canceled") {
        console.error("[YooKassa refund] Refund succeeded but fiscal receipt registration failed; manual fiscal follow-up is required:", refund.id)
      }

      return NextResponse.json({
        refundId: refund.id,
        status: "succeeded",
        processed: processed === true,
        receiptRegistration: refund.receipt_registration || null,
        receiptActionRequired: refund.receipt_registration === "canceled",
      })
    }

    if (refund.status === "pending") {
      return NextResponse.json({
        refundId: refund.id,
        status: "pending",
        receiptRegistration: refund.receipt_registration || null,
      }, { status: 202 })
    }

    return NextResponse.json({ error: "Неизвестный статус возврата провайдера" }, { status: 502 })
  } catch (error) {
    console.error("[YooKassa refund] Error:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера. При повторе используйте тот же Idempotency-Key." }, { status: 500 })
  }
}
