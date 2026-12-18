import { NextResponse } from "next/server"
import { createServiceClient } from "@/lib/supabase-server"

export async function POST(request: Request) {
  try {
    const notification = await request.json()
    const event = notification?.event
    const paymentId = notification?.object?.id

    if (typeof event !== "string" || typeof paymentId !== "string" || !paymentId) {
      return NextResponse.json({ error: "Invalid notification" }, { status: 400 })
    }

    if (!["payment.succeeded", "payment.canceled", "payment.waiting_for_capture"].includes(event)) {
      return NextResponse.json({ ok: true, ignored: true })
    }

    const shopId = process.env.YOOKASSA_SHOP_ID
    const secretKey = process.env.YOOKASSA_SECRET_KEY
    if (!shopId || !secretKey) {
      console.error("[YooKassa webhook] Credentials are not configured")
      return NextResponse.json({ error: "Webhook is not configured" }, { status: 503 })
    }

    // YooKassa notifications are not trusted as payment proof.
    // Fetch canonical payment state directly from YooKassa over authenticated TLS.
    const auth = Buffer.from(`${shopId}:${secretKey}`).toString("base64")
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

    const service = createServiceClient()
    const { data: stored, error: lookupError } = await service
      .from("payments")
      .select("user_id, amount, currency, status, plan_id, metadata")
      .eq("yookassa_id", paymentId)
      .maybeSingle()

    if (lookupError) {
      console.error("[YooKassa webhook] Payment lookup failed:", lookupError)
      return NextResponse.json({ error: "Payment lookup failed" }, { status: 500 })
    }
    if (!stored) {
      console.error("[YooKassa webhook] Unknown payment notification:", paymentId)
      return NextResponse.json({ error: "Unknown payment" }, { status: 404 })
    }

    if (payment.status === "canceled") {
      await service.from("payments").update({ status: "failed" }).eq("yookassa_id", paymentId).eq("status", "pending")
      return NextResponse.json({ ok: true })
    }

    if (payment.status !== "succeeded" || payment.paid !== true) {
      return NextResponse.json({ ok: true, pending: true })
    }

    const providerAmount = Math.round(Number(payment.amount?.value) * 100)
    const providerCurrency = payment.amount?.currency
    const metadata = payment.metadata || {}
    const paymentType = stored.metadata?.payment_type

    if (
      !Number.isSafeInteger(providerAmount) ||
      providerAmount !== stored.amount ||
      providerCurrency !== stored.currency ||
      metadata.user_id !== stored.user_id ||
      metadata.type !== paymentType ||
      (paymentType === "subscription" && metadata.plan_id !== stored.plan_id)
    ) {
      console.error("[YooKassa webhook] Payment data mismatch:", paymentId)
      return NextResponse.json({ error: "Payment data mismatch" }, { status: 409 })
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

    return NextResponse.json({ ok: true, processed: processed === true })
  } catch (error) {
    console.error("[YooKassa webhook] Error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
