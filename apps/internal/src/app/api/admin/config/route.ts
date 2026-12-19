import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"

export async function GET() {
  const auth = await requireAdmin()
  if (!auth.ok) return NextResponse.json({ error: "Недостаточно прав" }, { status: auth.status })

  return NextResponse.json({
    core: {
      supabaseUrl: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
      supabaseAnonKey: Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
      serviceRoleKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
      adminAllowlist: Boolean(process.env.ADMIN_EMAILS?.trim()),
    },
    payments: {
      yookassaShopId: Boolean(process.env.YOOKASSA_SHOP_ID),
      yookassaSecret: Boolean(process.env.YOOKASSA_SECRET_KEY),
      selfServiceBillingEnabled: process.env.ENABLE_SELF_SERVICE_BILLING === "true",
    },
    ai: {
      openAiKeyPresent: Boolean(process.env.OPENAI_API_KEY),
      anthropicKeyPresent: Boolean(process.env.ANTHROPIC_API_KEY),
      yandexKeyPresent: Boolean(process.env.YANDEX_API_KEY),
      productionLlmAdapter: false,
    },
    operations: {
      sentryDsn: Boolean(process.env.SENTRY_DSN),
      axiomToken: Boolean(process.env.AXIOM_TOKEN),
      hostingAdapter: false,
      dnsAdapter: false,
      automatedBackups: false,
      automatedRecovery: false,
    },
    launchFlags: {
      publicRegistration: process.env.NEXT_PUBLIC_ENABLE_PUBLIC_REGISTRATION === "true",
      publicContactForm: process.env.NEXT_PUBLIC_ENABLE_CONTACT_FORM === "true" && process.env.ENABLE_CONTACT_INTAKE === "true",
      selfServiceBilling: process.env.ENABLE_SELF_SERVICE_BILLING === "true",
      partnerProgram: process.env.ENABLE_PARTNER_PROGRAM === "true",
    },
    generatedAt: new Date().toISOString(),
  })
}
