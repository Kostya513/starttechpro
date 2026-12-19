import { NextResponse } from "next/server"
import { randomBytes } from "crypto"
import { createServerSupabase, createServiceClient } from "@/lib/supabase-server"
import { checkPrincipalLifecycle } from "@/lib/principal-lifecycle"

export async function GET() {
  try {
    if (process.env.ENABLE_SELF_SERVICE_BILLING !== "true" || process.env.ENABLE_PARTNER_PROGRAM !== "true") {
      return NextResponse.json({ error: "Партнёрская программа пока не принимает новых участников." }, { status: 503 })
    }

    const authClient = await createServerSupabase()
    const { data: { user }, error: authError } = await authClient.auth.getUser()
    if (authError || !user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 })

    const serviceClient = createServiceClient()

    const { data: initialPartnerCode, error: codeError } = await serviceClient
      .from("partner_codes")
      .select("referral_code, commission_rate, is_active")
      .eq("partner_id", user.id)
      .maybeSingle()

    if (codeError) {
      console.error("[Partner API] Code lookup failed:", codeError)
      return NextResponse.json({ error: "Не удалось загрузить партнёрский код" }, { status: 500 })
    }

    let partnerCode = initialPartnerCode
    if (!partnerCode) {
      const lifecycle = await checkPrincipalLifecycle(serviceClient, user.id)
      if (!lifecycle.allowed) return NextResponse.json({ error: "Операции аккаунта ограничены", code: lifecycle.code }, { status: lifecycle.status })
      const candidate = `stp_${randomBytes(8).toString("hex")}`
      const { error: insertError } = await serviceClient.from("partner_codes").insert({
        partner_id: user.id,
        referral_code: candidate,
        commission_rate: 20,
        is_active: true,
      })

      if (insertError && insertError.code !== "23505") {
        console.error("[Partner API] Code creation failed:", insertError)
        return NextResponse.json({ error: "Не удалось создать партнёрский код" }, { status: 500 })
      }

      const refreshed = await serviceClient
        .from("partner_codes")
        .select("referral_code, commission_rate, is_active")
        .eq("partner_id", user.id)
        .maybeSingle()

      if (refreshed.error || !refreshed.data) {
        console.error("[Partner API] Code reload failed:", refreshed.error)
        return NextResponse.json({ error: "Не удалось получить партнёрский код" }, { status: 500 })
      }
      partnerCode = refreshed.data
    }

    if (!partnerCode.is_active) {
      return NextResponse.json({ error: "Партнёрская программа для аккаунта приостановлена" }, { status: 403 })
    }

    const { data: referrals, error: refError } = await serviceClient
      .from("partner_referrals")
      .select("id, referred_user_id, commission_rate, lifetime_earnings, status, created_at")
      .eq("partner_id", user.id)
      .order("created_at", { ascending: false })
      .limit(500)

    if (refError) {
      console.error("[Partner API] Referrals query failed:", refError)
      return NextResponse.json({ error: "Не удалось загрузить рефералов" }, { status: 500 })
    }

    const { data: wallet, error: walletError } = await serviceClient
      .from("user_wallets")
      .select("balance")
      .eq("user_id", user.id)
      .maybeSingle()

    if (walletError) {
      console.error("[Partner API] Wallet query failed:", walletError)
      return NextResponse.json({ error: "Не удалось загрузить баланс" }, { status: 500 })
    }

    type PartnerReferralRow = {
      id: string
      referred_user_id: string
      commission_rate: number
      lifetime_earnings: number | null
      status: string
      created_at: string
    }
    const referralRows: PartnerReferralRow[] = Array.isArray(referrals)
      ? referrals as unknown as PartnerReferralRow[]
      : []
    const referralCode = partnerCode.referral_code
    const activeReferrals = referralRows.filter((r: PartnerReferralRow) => r.status === "active").length
    const totalEarnings = referralRows.reduce((sum: number, r: PartnerReferralRow) => sum + (r.lifetime_earnings || 0), 0)

    return NextResponse.json({
      referralCode,
      referralLink: `https://starttechpro.ru/register?ref=${encodeURIComponent(referralCode)}`,
      totalEarnings,
      activeReferrals,
      balance: wallet?.balance || 0,
      commissionRate: partnerCode.commission_rate,
      referrals: referralRows.map((r: PartnerReferralRow) => ({
        id: r.id,
        referredUserId: r.referred_user_id,
        commissionRate: r.commission_rate,
        lifetimeEarnings: r.lifetime_earnings,
        status: r.status,
        createdAt: r.created_at,
      })),
    })
  } catch (error) {
    console.error("[Partner API] Error:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}
