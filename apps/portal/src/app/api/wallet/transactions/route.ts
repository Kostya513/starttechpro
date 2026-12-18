import { NextResponse } from "next/server"
import { createServerSupabase, createServiceClient } from "@/lib/supabase-server"

const MAX_LIMIT = 100
const MAX_OFFSET = 100000

export async function GET(request: Request) {
  try {
    const supabase = await createServerSupabase()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 })

    const { searchParams } = new URL(request.url)
    const rawLimit = Number(searchParams.get("limit") ?? 50)
    const rawOffset = Number(searchParams.get("offset") ?? 0)
    if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > MAX_LIMIT ||
        !Number.isInteger(rawOffset) || rawOffset < 0 || rawOffset > MAX_OFFSET) {
      return NextResponse.json({ error: "Некорректные параметры пагинации" }, { status: 400 })
    }

    const type = searchParams.get("type")
    const allowedTypes = new Set([
      "topup", "subscription_deduction", "infrastructure_purchase", "ai_usage",
      "payout", "refund", "refund_debt_repayment", "partner_commission", "royalty_deduction", "investment_dividend",
    ])
    if (type && !allowedTypes.has(type)) {
      return NextResponse.json({ error: "Недопустимый тип транзакции" }, { status: 400 })
    }

    const serviceClient = createServiceClient()
    let query = serviceClient
      .from("wallet_transactions")
      .select("id, type, amount, currency, balance_after, description, metadata, created_at", { count: "exact" })
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .range(rawOffset, rawOffset + rawLimit - 1)

    if (type) query = query.eq("type", type)

    const { data: transactions, error, count } = await query
    if (error) {
      console.error("[Wallet Transactions API] Query error:", error)
      return NextResponse.json({ error: "Не удалось загрузить историю операций" }, { status: 500 })
    }

    type WalletTransactionRow = {
      id: string
      type: string
      amount: number
      currency: string
      balance_after: number
      description: string
      metadata: Record<string, unknown> | null
      created_at: string
    }
    const rows: WalletTransactionRow[] = Array.isArray(transactions)
      ? transactions as unknown as WalletTransactionRow[]
      : []
    return NextResponse.json({
      transactions: rows.map((t: WalletTransactionRow) => ({
        id: t.id, type: t.type, amount: t.amount, currency: t.currency,
        balanceAfter: t.balance_after, description: t.description,
        metadata: t.metadata, createdAt: t.created_at,
      })),
      total: count ?? 0,
      limit: rawLimit,
      offset: rawOffset,
    })
  } catch (error) {
    console.error("[Wallet Transactions API] Error:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}
