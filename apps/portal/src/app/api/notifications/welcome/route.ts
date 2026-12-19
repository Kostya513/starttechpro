import { NextResponse } from "next/server"
import { createServerSupabase, createServiceClient } from "@/lib/supabase-server"
import { sendEmail, emailTemplates } from "@/lib/email"
import { sendTelegram, telegramTemplates } from "@/lib/telegram"
import { logSafeError } from "@/lib/safe-log"
import { checkPrincipalLifecycle } from "@/lib/principal-lifecycle"

/**
 * Send the welcome notification once per account.
 * Repeated authenticated requests cannot repeatedly notify the admin channel.
 */
export async function POST() {
  try {
    const authClient = await createServerSupabase()
    const { data: { user }, error: authError } = await authClient.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: "Не авторизован" }, { status: 401 })
    }
    if (!user.email) {
      return NextResponse.json({ error: "У аккаунта отсутствует email" }, { status: 400 })
    }

    const service = createServiceClient()
    const lifecycle = await checkPrincipalLifecycle(service, user.id)
    if (!lifecycle.allowed) return NextResponse.json({ error: "Операции аккаунта ограничены", code: lifecycle.code }, { status: lifecycle.status })

    const { error: claimError } = await service
      .from("welcome_notification_deliveries")
      .insert({ user_id: user.id, status: "pending" })

    if (claimError) {
      if (claimError.code === "23505") {
        return NextResponse.json({ success: true, alreadyTriggered: true })
      }
      logSafeError("Welcome notification claim failed", claimError)
      return NextResponse.json({ error: "Не удалось зарегистрировать отправку уведомления" }, { status: 500 })
    }

    const name = user.user_metadata?.full_name || user.email.split("@")[0] || "Пользователь"
    let emailSentAt: string | null = null
    let adminNotifiedAt: string | null = null
    const errors: string[] = []

    try {
      const result = await sendEmail({ to: user.email, ...emailTemplates.welcome(name) })
      if (result.success) emailSentAt = new Date().toISOString()
      else errors.push(`welcome_email:${result.errorCode || "DELIVERY_FAILED"}:${result.correlationId}`)
    } catch (error) {
      errors.push("welcome_email:UNEXPECTED_FAILURE")
      logSafeError("Welcome email unexpected failure", error)
    }

    try {
      const result = await sendTelegram(telegramTemplates.newUser())
      if (result.success) adminNotifiedAt = new Date().toISOString()
      else errors.push(`admin_telegram:${result.errorCode || "DELIVERY_FAILED"}:${result.correlationId}`)
    } catch (error) {
      errors.push("admin_telegram:UNEXPECTED_FAILURE")
      logSafeError("Welcome Telegram unexpected failure", error)
    }

    const status = errors.length === 0 ? "sent" : emailSentAt || adminNotifiedAt ? "partial" : "failed"
    const { error: updateError } = await service
      .from("welcome_notification_deliveries")
      .update({
        status,
        email_sent_at: emailSentAt,
        admin_notified_at: adminNotifiedAt,
        last_error: errors.length ? errors.join("; ").slice(0, 1000) : null,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id)

    if (updateError) logSafeError("Welcome notification status update failed", updateError)

    if (errors.length) {
      logSafeError("Welcome notification partial delivery", new Error("PARTIAL_DELIVERY"))
      return NextResponse.json({ success: false, status, error: "Не удалось доставить все уведомления" }, { status: 502 })
    }

    return NextResponse.json({ success: true, status })
  } catch (error) {
    logSafeError("Welcome notification request failed", error)
    return NextResponse.json({ error: "Внутренняя ошибка" }, { status: 500 })
  }
}
