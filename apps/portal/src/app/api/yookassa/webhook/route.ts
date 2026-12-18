import { createHash } from "crypto"
import { NextResponse } from "next/server"
import { createServiceClient } from "@/lib/supabase-server"
import { isValidPaymentIdempotencyKey, parseYooKassaAmount } from "@/lib/yookassa-money"

type StoredPayment = {
  id: string
  user_id: string
  amount: number
  currency: string
  status: string
  plan_id: string | null
  yookassa_id: string | null
  idempotency_key: string | null
  metadata: Record<string, unknown> | null
}

const PAYMENT_EVENTS = ["payment.succeeded", "payment.canceled", "payment.waiting_for_capture"]

const REFUND_EVENTS = ["refund.succeeded", "refund.canceled"]

type ProviderRefund = {
  id: string
  payment_id: string
  status: string
  amount: { value: string | number; currency: string }
  receipt_registration?: "pending" | "succeeded" | "canceled"
  metadata?: Record<string, unknown>
  cancellation_details?: { reason?: string }
}

type RefundIntentRecord = {
  id: string
  payment_id: string
  yookassa_refund_id: string | null
  amount: number
  currency: string
  status: string
  receipt_registration_status: string | null
  metadata: Record<string, unknown> | null
}

async function handleRefundNotification(refundId: string, auth: string) {
  const providerResponse = await fetch("https://api.yookassa.ru/v3/refunds/" + encodeURIComponent(refundId), {
    headers: { Authorization: "Basic " + auth },
    cache: "no-store",
  })
  if (!providerResponse.ok) {
    console.error("[YooKassa webhook] Could not verify refund:", refundId, providerResponse.status)
    return NextResponse.json({ error: "Refund verification failed" }, { status: 502 })
  }

  const refund = await providerResponse.json() as ProviderRefund
  if (refund.id !== refundId) return NextResponse.json({ error: "Refund ID mismatch" }, { status: 400 })

  const providerAmount = parseYooKassaAmount(refund.amount?.value)
  const service = createServiceClient()
  const refundSelect = "id,payment_id,yookassa_refund_id,amount,currency,status,receipt_registration_status,metadata"
  let intent: RefundIntentRecord | null = null

  const { data: byProviderId, error: lookupError } = await service
    .from("payment_refunds")
    .select(refundSelect)
    .eq("yookassa_refund_id", refundId)
    .maybeSingle()

  if (lookupError) {
    console.error("[YooKassa webhook] Refund lookup failed:", lookupError)
    return NextResponse.json({ error: "Refund lookup failed" }, { status: 500 })
  }
  intent = byProviderId as RefundIntentRecord | null

  if (!intent && typeof refund.metadata?.refund_intent_id === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(refund.metadata.refund_intent_id)) {
    const { data: recovered, error: recoveryError } = await service
      .from("payment_refunds")
      .select(refundSelect)
      .eq("id", refund.metadata.refund_intent_id)
      .maybeSingle()

    if (recoveryError) {
      console.error("[YooKassa webhook] Refund intent recovery lookup failed:", recoveryError)
      return NextResponse.json({ error: "Refund recovery lookup failed" }, { status: 500 })
    }
    intent = recovered as RefundIntentRecord | null
  }

  if (!intent) {
    // Refunds can also be initiated manually in the YooKassa merchant cabinet.
    // Create a local audit intent for such provider-originated refunds so the
    // financial ledger is reconciled through the same atomic settlement path.
    const { data: originalPayment, error: originalPaymentError } = await service
      .from("payments")
      .select("id,user_id,amount,currency,status,provider_status,refunded_amount,yookassa_id,metadata")
      .eq("yookassa_id", refund.payment_id)
      .maybeSingle()

    if (originalPaymentError) {
      console.error("[YooKassa webhook] External refund payment lookup failed:", originalPaymentError)
      return NextResponse.json({ error: "Original payment lookup failed" }, { status: 500 })
    }
    if (!originalPayment || providerAmount === null || refund.amount?.currency !== originalPayment.currency) {
      console.error("[YooKassa webhook] Unknown external refund notification:", refundId)
      return NextResponse.json({ error: "Unknown refund" }, { status: 404 })
    }

    const externalKey = "external-refund-" + refundId
    const externalProviderKey = createHash("sha256").update("external-refund:" + refundId).digest("hex")
    const { data: externalIntent, error: externalIntentError } = await service.rpc("create_yookassa_refund_intent", {
      p_payment_id: originalPayment.id,
      p_amount: providerAmount,
      p_idempotency_key: externalKey,
      p_provider_idempotence_key: externalProviderKey,
      p_reason: "Внешний возврат из кабинета YooKassa",
    })

    if (externalIntentError || !externalIntent) {
      console.error("[YooKassa webhook] Could not register external refund:", externalIntentError)
      return NextResponse.json({ error: "External refund registration failed" }, { status: 500 })
    }

    intent = externalIntent as RefundIntentRecord
    const { error: externalAttachError } = await service
      .from("payment_refunds")
      .update({
        yookassa_refund_id: refundId,
        provider_status: refund.status,
        ...(refund.receipt_registration ? { receipt_registration_status: refund.receipt_registration } : {}),
        metadata: { ...(intent.metadata || {}), source: "external_provider" },
      })
      .eq("id", intent.id)

    if (externalAttachError) {
      console.error("[YooKassa webhook] Could not attach external refund:", refundId, externalAttachError)
      return NextResponse.json({ error: "External refund persistence failed" }, { status: 500 })
    }
    intent.yookassa_refund_id = refundId
    intent.metadata = { ...(intent.metadata || {}), source: "external_provider" }
  }

  const { data: payment, error: paymentError } = await service
    .from("payments")
    .select("id,user_id,amount,currency,status,provider_status,plan_id,yookassa_id,metadata")
    .eq("id", intent.payment_id)
    .maybeSingle()

  if (paymentError) {
    console.error("[YooKassa webhook] Refund's original payment lookup failed:", paymentError)
    return NextResponse.json({ error: "Original payment lookup failed" }, { status: 500 })
  }

  if (!payment) {
    return NextResponse.json({ error: "Original payment not found" }, { status: 404 })
  }

  const originalPaymentResponse = await fetch("https://api.yookassa.ru/v3/payments/" + encodeURIComponent(refund.payment_id), {
    headers: { Authorization: "Basic " + auth },
    cache: "no-store",
  })
  if (!originalPaymentResponse.ok) {
    console.error("[YooKassa webhook] Could not verify original payment for refund:", refund.payment_id, originalPaymentResponse.status)
    return NextResponse.json({ error: "Original payment verification failed" }, { status: 502 })
  }
  const originalPayment = await originalPaymentResponse.json()

  if (
    originalPayment.id !== payment.yookassa_id ||
    originalPayment.status !== "succeeded" ||
    originalPayment.paid !== true ||
    parseYooKassaAmount(originalPayment.amount?.value) !== payment.amount ||
    originalPayment.amount?.currency !== payment.currency ||
    originalPayment.metadata?.user_id !== payment.user_id ||
    originalPayment.metadata?.type !== payment.metadata?.payment_type ||
    (payment.metadata?.payment_type === "subscription" && originalPayment.metadata?.plan_id !== payment.plan_id)
  ) {
    console.error("[YooKassa webhook] Original payment data mismatch for refund:", refundId)
    return NextResponse.json({ error: "Original payment data mismatch" }, { status: 409 })
  }

  if (
    refund.payment_id !== payment.yookassa_id ||
    providerAmount === null ||
    providerAmount !== intent.amount ||
    refund.amount?.currency !== intent.currency ||
    (typeof refund.metadata?.refund_intent_id === "string" && refund.metadata.refund_intent_id !== intent.id) ||
    (intent.metadata?.source !== "external_provider" && refund.metadata?.refund_intent_id !== intent.id) ||
    (intent.yookassa_refund_id && intent.yookassa_refund_id !== refundId)
  ) {
    console.error("[YooKassa webhook] Refund data mismatch:", refundId)
    return NextResponse.json({ error: "Refund data mismatch" }, { status: 409 })
  }

  const refundPatch: Record<string, unknown> = {
    yookassa_refund_id: refundId,
    provider_status: refund.status,
    ...(refund.receipt_registration ? { receipt_registration_status: refund.receipt_registration } : {}),
  }
  if (refund.status === "canceled") {
    refundPatch.status = "canceled"
    refundPatch.failure_reason = refund.cancellation_details?.reason || "canceled"
  }

  const { error: attachError } = await service
    .from("payment_refunds")
    .update(refundPatch)
    .eq("id", intent.id)

  if (attachError) {
    console.error("[YooKassa webhook] Could not persist canonical refund state:", refundId, attachError)
    return NextResponse.json({ error: "Refund state persistence failed" }, { status: 500 })
  }

  if (refund.status === "canceled") {
    return NextResponse.json({ ok: true, canceled: true, receiptRegistration: refund.receipt_registration || null })
  }

  if (refund.status === "pending") {
    return NextResponse.json({ ok: true, pending: true, receiptRegistration: refund.receipt_registration || null }, { status: 202 })
  }

  if (refund.status !== "succeeded") {
    return NextResponse.json({ error: "Unknown refund status" }, { status: 502 })
  }

  const { data: processed, error: processError } = await service.rpc("process_yookassa_refund", {
    p_refund_intent_id: intent.id,
    p_yookassa_refund_id: refundId,
    p_provider_payment_id: payment.yookassa_id,
    p_amount: intent.amount,
    p_currency: intent.currency,
  })

  if (processError) {
    console.error("[YooKassa webhook] Atomic refund settlement failed:", refundId, processError)
    return NextResponse.json({ error: "Refund processing failed" }, { status: 500 })
  }

  if (refund.receipt_registration === "canceled") {
    console.error("[YooKassa webhook] Refund succeeded but fiscal receipt registration failed; manual fiscal follow-up is required:", refundId)
  }

  return NextResponse.json({
    ok: true,
    processed: processed === true,
    receiptRegistration: refund.receipt_registration || null,
    receiptActionRequired: refund.receipt_registration === "canceled",
  })
}

export async function POST(request: Request) {
  try {
    const notification = await request.json()
    const event = notification?.event
    const paymentId = notification?.object?.id

    if (typeof event !== "string" || typeof paymentId !== "string" || !paymentId) {
      return NextResponse.json({ error: "Invalid notification" }, { status: 400 })
    }

    if (!PAYMENT_EVENTS.includes(event) && !REFUND_EVENTS.includes(event)) {
      return NextResponse.json({ ok: true, ignored: true })
    }

    const shopId = process.env.YOOKASSA_SHOP_ID
    const secretKey = process.env.YOOKASSA_SECRET_KEY
    if (!shopId || !secretKey) {
      console.error("[YooKassa webhook] Credentials are not configured")
      return NextResponse.json({ error: "Webhook is not configured" }, { status: 503 })
    }

    const auth = Buffer.from(`${shopId}:${secretKey}`).toString("base64")

    if (REFUND_EVENTS.includes(event)) {
      return handleRefundNotification(paymentId, auth)
    }

    // Notifications are only hints. Verify the canonical provider object over authenticated TLS.
    const providerResponse = await fetch(`https://api.yookassa.ru/v3/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Basic ${auth}` },
      cache: "no-store",
    })
    if (!providerResponse.ok) {
      console.error("[YooKassa webhook] Could not verify payment:", paymentId, providerResponse.status)
      return NextResponse.json({ error: "Payment verification failed" }, { status: 502 })
    }

    const payment = await providerResponse.json()
    if (payment.id !== paymentId) return NextResponse.json({ error: "Payment ID mismatch" }, { status: 400 })

    const providerAmount = parseYooKassaAmount(payment.amount?.value)
    const providerCurrency = payment.amount?.currency
    const metadata = payment.metadata || {}
    const service = createServiceClient()
    const paymentSelect = "id,user_id,amount,currency,status,plan_id,yookassa_id,idempotency_key,metadata"

    let stored: StoredPayment | null = null
    const { data: byProviderId, error: lookupError } = await service
      .from("payments")
      .select(paymentSelect)
      .eq("yookassa_id", paymentId)
      .maybeSingle()

    if (lookupError) {
      console.error("[YooKassa webhook] Payment lookup failed:", lookupError)
      return NextResponse.json({ error: "Payment lookup failed" }, { status: 500 })
    }
    stored = byProviderId as StoredPayment | null

    // Recovery path: the provider may have created the payment while the API process
    // failed before linking its ID. The signed-in user's durable intent key is echoed
    // in provider metadata, so this webhook can safely attach the canonical payment.
    if (!stored && typeof metadata.user_id === "string" && isValidPaymentIdempotencyKey(metadata.payment_intent_key)) {
      const { data: intent, error: intentError } = await service
        .from("payments")
        .select(paymentSelect)
        .eq("user_id", metadata.user_id)
        .eq("idempotency_key", metadata.payment_intent_key)
        .maybeSingle()

      if (intentError) {
        console.error("[YooKassa webhook] Intent recovery lookup failed:", intentError)
        return NextResponse.json({ error: "Payment recovery lookup failed" }, { status: 500 })
      }

      if (intent) {
        const expectedType = intent.metadata?.payment_type
        if (
          providerAmount === null ||
          providerAmount !== intent.amount ||
          providerCurrency !== intent.currency ||
          metadata.type !== expectedType ||
          (expectedType === "subscription" && metadata.plan_id !== intent.plan_id) ||
          (intent.yookassa_id && intent.yookassa_id !== paymentId)
        ) {
          console.error("[YooKassa webhook] Recovered intent does not match provider payment:", paymentId)
          return NextResponse.json({ error: "Payment data mismatch" }, { status: 409 })
        }

        if (!intent.yookassa_id) {
          const { error: attachError } = await service
            .from("payments")
            .update({
              yookassa_id: paymentId,
              confirmation_url: payment.confirmation?.confirmation_url || null,
              provider_status: payment.status,
            })
            .eq("id", intent.id)
            .is("yookassa_id", null)

          if (attachError) {
            console.error("[YooKassa webhook] Could not attach recovered payment:", paymentId, attachError)
            return NextResponse.json({ error: "Payment recovery persistence failed" }, { status: 500 })
          }
        }

        const { data: attached, error: attachedError } = await service
          .from("payments")
          .select(paymentSelect)
          .eq("yookassa_id", paymentId)
          .maybeSingle()

        if (attachedError) {
          console.error("[YooKassa webhook] Recovered payment verification failed:", attachedError)
          return NextResponse.json({ error: "Payment recovery verification failed" }, { status: 500 })
        }
        stored = attached as StoredPayment | null
      }
    }

    if (!stored) {
      console.error("[YooKassa webhook] Unknown payment notification:", paymentId)
      return NextResponse.json({ error: "Unknown payment" }, { status: 404 })
    }

    const paymentType = stored.metadata?.payment_type
    if (
      providerAmount === null ||
      providerAmount !== stored.amount ||
      providerCurrency !== stored.currency ||
      metadata.user_id !== stored.user_id ||
      metadata.type !== paymentType ||
      (paymentType === "subscription" && metadata.plan_id !== stored.plan_id)
    ) {
      console.error("[YooKassa webhook] Payment data mismatch:", paymentId)
      return NextResponse.json({ error: "Payment data mismatch" }, { status: 409 })
    }

    if (payment.status === "canceled") {
      const { error: cancelError } = await service
        .from("payments")
        .update({
          status: "failed",
          provider_status: "canceled",
          failure_reason: payment.cancellation_details?.reason || "canceled",
        })
        .eq("yookassa_id", paymentId)
        .eq("status", "pending")

      if (cancelError) {
        console.error("[YooKassa webhook] Could not persist canceled payment:", paymentId, cancelError)
        return NextResponse.json({ error: "Payment cancellation persistence failed" }, { status: 500 })
      }
      return NextResponse.json({ ok: true })
    }

    if (payment.status === "waiting_for_capture") {
      const { error: captureError } = await service
        .from("payments")
        .update({ provider_status: "waiting_for_capture" })
        .eq("yookassa_id", paymentId)
        .eq("status", "pending")

      if (captureError) {
        console.error("[YooKassa webhook] Could not persist capture state:", paymentId, captureError)
        return NextResponse.json({ error: "Payment state persistence failed" }, { status: 500 })
      }
      return NextResponse.json({ ok: true, pending: true })
    }

    if (payment.status !== "succeeded" || payment.paid !== true) {
      return NextResponse.json({ ok: true, pending: true })
    }

    const { data: processed, error: processError } = await service.rpc("process_yookassa_payment", {
      p_payment_id: paymentId,
      p_user_id: stored.user_id,
      p_amount: stored.amount,
      p_currency: stored.currency,
      p_payment_type: paymentType,
      p_plan_id: stored.plan_id,
      p_payment_method: payment.payment_method?.type || null,
    })

    if (processError) {
      console.error("[YooKassa webhook] Atomic processing failed:", processError)
      return NextResponse.json({ error: "Payment processing failed" }, { status: 500 })
    }

    const { error: providerStatusError } = await service
      .from("payments")
      .update({ provider_status: "succeeded" })
      .eq("yookassa_id", paymentId)

    if (providerStatusError) {
      console.error("[YooKassa webhook] Settlement succeeded but provider status update failed:", paymentId, providerStatusError)
      return NextResponse.json({ error: "Payment status persistence failed" }, { status: 500 })
    }

    return NextResponse.json({ ok: true, processed: processed === true })
  } catch (error) {
    console.error("[YooKassa webhook] Error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
