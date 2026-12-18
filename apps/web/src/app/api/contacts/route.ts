import { NextResponse } from "next/server"
import { createServiceClient } from "@/lib/supabase"

export async function POST(request: Request) {
  try {
    if (process.env.NODE_ENV === "production" && process.env.ENABLE_CONTACT_INTAKE !== "true") {
      return NextResponse.json({ error: "Форма обращений временно отключена." }, { status: 503 })
    }

    const body = await request.json()
    if (typeof body?.website === "string" && body.website.trim()) {
      return NextResponse.json({ success: true }, { status: 201 })
    }
    const name = typeof body?.name === "string" ? body.name.trim() : ""
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : ""
    const phone = typeof body?.phone === "string" ? body.phone.trim() : ""
    const message = typeof body?.message === "string" ? body.message.trim() : ""

    if (!name || name.length > 120 || !email || email.length > 254 || !message || message.length > 5000) {
      return NextResponse.json({ error: "Проверьте имя, email и сообщение. Допустимая длина сообщения — до 5 000 символов." }, { status: 400 })
    }
    if (phone.length > 40) return NextResponse.json({ error: "Некорректный телефон" }, { status: 400 })

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(email)) return NextResponse.json({ error: "Некорректный email" }, { status: 400 })
    if (body?.acceptedPrivacy !== true) {
      return NextResponse.json({ error: "Необходимо согласие на обработку данных для ответа на обращение." }, { status: 400 })
    }

    const service = createServiceClient()
    const { error } = await service.from("contact_requests").insert({
      name,
      email,
      phone: phone || null,
      message,
      source: "website",
      status: "new",
      metadata: {
        privacy_consent: true,
        privacy_consent_at: new Date().toISOString(),
        privacy_version: typeof body.privacyVersion === "string" ? body.privacyVersion.slice(0, 32) : "unspecified",
      },
    })

    if (error) {
      console.error("[Contacts API] Insert error:", error)
      return NextResponse.json({ error: "Ошибка отправки сообщения" }, { status: 500 })
    }

    return NextResponse.json({
      success: true,
      message: "Сообщение отправлено. Мы свяжемся с вами в ближайшее время.",
    }, { status: 201 })
  } catch (error) {
    console.error("[Contacts API] Error:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}
