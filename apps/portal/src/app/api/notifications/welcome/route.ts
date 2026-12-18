import { NextResponse } from "next/server"
import { createServerSupabase, createServiceClient } from "@/lib/supabase-server"
import { sendEmail, emailTemplates } from "@/lib/email"
import { sendTelegram, telegramTemplates } from "@/lib/telegram"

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
    const { error: claimError } = await service
      .from("welcome_notification_deliveries")
      .insert({ user_id: user.id, status: "pending" })

    if (claimError) {
      if (claimError.code === "23505") {
        return NextResponse.json({ success: true, alreadyTriggered: true })
      }
      console.error("[Welcome notification] Claim failed:", claimError)
      return NextResponse.json({ error: "Не удалось зарегистрировать отправку уведомления" }, { status: 500 })
    }

    const name = user.user_metadata?.full_name || user.email.split("@")[0] || "Пользователь"
    let emailSentAt: string | null = null
    let adminNotifiedAt: string | null = null
    const errors: string[] = []

    try {
      const result = await sendEmail({ to: user.email, ...emailTemplates.welcome(name) })
      if (result.success) emailSentAt = new Date().toISOString()
      else errors.push("welcome email delivery failed")
    } catch (error) {
      errors.push(`welcome email: ${String(error)}`)
    }

    try {
      await sendTelegram(telegramTemplates.newUser(name, user.email))
      adminNotifiedAt = new Date().toISOString()
    } catch (error) {
      errors.push(`admin notification: ${String(error)}`)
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

    if (updateError) console.error("[Welcome notification] Status update failed:", updateError)

    if (errors.length) {
      console.error("[Welcome notification] Partial delivery:", errors)
      return NextResponse.json({ success: false, status, error: "Не удалось доставить все уведомления" }, { status: 502 })
    }

    return NextResponse.json({ success: true, status })
  } catch (error) {
    console.error("[Welcome notification] Error:", error)
    return NextResponse.json({ error: "Внутренняя ошибка" }, { status: 500 })
  }
}
