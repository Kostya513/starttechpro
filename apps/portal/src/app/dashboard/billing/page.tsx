"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { createClient } from "@/lib/supabase"

interface WalletData {
  balance: number
  refundDebt: number
  subscriptionTier: string
  nextBillingDate: string | null
  isBlocked: boolean
  readOnlySince: string | null
}

interface Transaction {
  id: string
  type: string
  amount: number
  currency: string
  balanceAfter: number
  description: string
  createdAt: string
}

const labels: Record<string, string> = {
  topup: "Пополнение",
  subscription_deduction: "Подписка",
  infrastructure_purchase: "Инфраструктура",
  ai_usage: "AI-услуги",
  payout: "Выплата",
  refund: "Возврат",
  refund_debt_repayment: "Погашение задолженности по возврату",
  partner_commission: "Партнёрская комиссия",
  royalty_deduction: "Роялти",
  investment_dividend: "Дивиденды",
}

export default function BillingPage() {
  const router = useRouter()
  const [paymentReturned, setPaymentReturned] = useState(false)
  const [loading, setLoading] = useState(true)
  const [wallet, setWallet] = useState<WalletData | null>(null)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [loadError, setLoadError] = useState("")

  useEffect(() => {
    const load = async () => {
      setPaymentReturned(new URLSearchParams(window.location.search).get("payment") === "return")
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        router.push("/login")
        return
      }

      try {
        const [walletResponse, transactionsResponse] = await Promise.all([
          fetch("/api/wallet/balance"),
          fetch("/api/wallet/transactions?limit=50"),
        ])

        if (walletResponse.ok) {
          setWallet(await walletResponse.json())
        } else {
          setLoadError("Не удалось загрузить состояние кошелька.")
        }

        if (transactionsResponse.ok) {
          const data = await transactionsResponse.json()
          setTransactions(data.transactions || [])
        }
      } catch {
        setLoadError("Не удалось загрузить финансовую информацию.")
      } finally {
        setLoading(false)
      }
    }
    void load()
  }, [router])

  const handleLogout = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push("/login")
    router.refresh()
  }

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-white/50">Загрузка...</div>
  }

  return (
    <div className="min-h-screen">
      <header className="glass-dark sticky top-0 z-50">
        <nav className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <Link href="/dashboard" className="text-sm text-white/70 hover:text-[#D4AF37]">← Дашборд</Link>
          <button onClick={handleLogout} className="text-sm text-white/50 hover:text-red-400">Выйти</button>
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10">
        <h1 className="mb-2 text-3xl font-bold text-white">Финансовая информация</h1>
        <p className="mb-8 text-sm text-gray-400">История операций и сведения по ранее проведённым платежам.</p>

        {paymentReturned && (
          <div className="mb-6 rounded-lg border border-yellow-500/30 bg-yellow-500/5 p-4 text-sm text-yellow-200">
            Возврат со страницы платёжной системы не подтверждает оплату. Если у вас есть вопрос по платежу, обратитесь в поддержку.
          </div>
        )}
        {loadError && <div className="mb-6 rounded-lg border border-red-500/30 bg-red-500/5 p-4 text-sm text-red-300">{loadError}</div>}
        {(wallet?.refundDebt ?? 0) > 0 && (
          <div className="mb-6 rounded-lg border border-yellow-500/30 bg-yellow-500/5 p-4 text-sm text-yellow-200">
            По результатам возврата платежа сформировалась задолженность {((wallet?.refundDebt || 0) / 100).toLocaleString("ru-RU")} ₽.
            Будущие поступления будут автоматически направляться на её погашение; расходование средств кошелька ограничено до полного погашения.
          </div>
        )}

        <section className="glass rounded-xl p-6 neon-border">
          <div className="text-sm text-white/60">Баланс кошелька</div>
          <div className="mt-1 text-4xl font-bold shimmer-text">
            {wallet ? (wallet.balance / 100).toLocaleString("ru-RU") : "—"} ₽
          </div>
          <p className="mt-4 text-sm leading-relaxed text-gray-400">
            Самостоятельное пополнение и подписки временно отключены. StartTechPro переходит на проектную модель:
            объём работ, смета и порядок оплаты согласуются до начала проекта. Никаких новых списаний через этот раздел не выполняется.
          </p>
          <Link href="/contacts" className="mt-5 inline-flex rounded-full bg-gradient-to-r from-violet-600 to-cyan-600 px-6 py-3 text-sm font-semibold text-white">
            Запросить расчёт проекта
          </Link>
        </section>

        {(wallet?.isBlocked || wallet?.readOnlySince) && (
          <div className="mt-6 rounded-lg border border-yellow-500/30 bg-yellow-500/5 p-4 text-sm text-yellow-200">
            На аккаунте есть ограничение доступа. Обратитесь в поддержку для проверки состояния и согласования дальнейших действий.
          </div>
        )}

        <section className="mt-10">
          <h2 className="mb-4 text-xl font-semibold text-white">История операций</h2>
          <div className="glass overflow-hidden rounded-xl neon-border">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-violet-500/20">
                    <th className="px-4 py-3 text-left text-xs text-white/50">Дата</th>
                    <th className="px-4 py-3 text-left text-xs text-white/50">Операция</th>
                    <th className="px-4 py-3 text-left text-xs text-white/50">Описание</th>
                    <th className="px-4 py-3 text-right text-xs text-white/50">Сумма</th>
                    <th className="px-4 py-3 text-right text-xs text-white/50">Баланс после</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.length === 0 ? (
                    <tr><td colSpan={5} className="px-4 py-8 text-center text-xs text-white/40">История операций пуста</td></tr>
                  ) : transactions.map((tx) => {
                    const credit = ["topup", "partner_commission", "investment_dividend"].includes(tx.type)
                    return (
                      <tr key={tx.id} className="border-b border-violet-500/10 last:border-0">
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-white/40">{new Date(tx.createdAt).toLocaleString("ru-RU")}</td>
                        <td className="px-4 py-3 text-xs text-white/70">{labels[tx.type] || tx.type}</td>
                        <td className="px-4 py-3 text-xs text-white/70">{tx.description}</td>
                        <td className={`px-4 py-3 text-right text-xs font-medium ${credit ? "text-emerald-300" : "text-red-300"}`}>
                          {credit ? "+" : "−"}{(tx.amount / 100).toLocaleString("ru-RU")} ₽
                        </td>
                        <td className="px-4 py-3 text-right text-xs text-white/70">{(tx.balanceAfter / 100).toLocaleString("ru-RU")} ₽</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <div className="mt-8 text-sm text-gray-400">
          Вопрос по ранее проведённой операции? <Link href="/dashboard/support" className="text-[#D4AF37] underline">Напишите в поддержку</Link>.
        </div>
      </main>
    </div>
  )
}
