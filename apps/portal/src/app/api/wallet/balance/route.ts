import { NextResponse } from "next/server"
import { createServerSupabase, createServiceClient } from "@/lib/supabase-server"

export async function GET() {
  try {
    const supabase = await createServerSupabase()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: "Не авторизован" }, { status: 401 })
    }

    const serviceClient = createServiceClient()

    const { data: wallet, error } = await serviceClient
      .from("user_wallets")
      .select("*")
      .eq("user_id", user.id)
      .single()

    if (error || !wallet) {
      // A read endpoint must not create financial state as a side effect.
      console.error("[Wallet API] Wallet lookup failed", error)
      return NextResponse.json({ error: "Кошелёк не найден или временно недоступен" }, { status: 503 })
    }

    return NextResponse.json({
      balance: wallet.balance,
      refundDebt: wallet.refund_debt,
      subscriptionTier: wallet.subscription_tier,
      nextBillingDate: wallet.subscription_next_billing_date,
      isBlocked: wallet.is_blocked,
      readOnlySince: wallet.read_only_since,
    })
  } catch (error) {
    console.error("[Wallet API] Error:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}