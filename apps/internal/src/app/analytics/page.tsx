"use client"

import { useEffect, useState } from "react"

interface AnalyticsMetrics {
  totalUsers: number
  activeUsers: number
  newUsers: number
  totalProjects: number
  activeProjects: number
  mrr: number
  subscriptions: number
  revenue: number
  pageViews: number
  conversions: number
  conversionRate: number
  errors: number
  avgSessionDuration: number
}
interface DailyMetric {
  date: string
  pageViews: number
  uniqueVisitors: number
  conversions: number
  revenue: number
}
interface TopPage { path: string; views: number; avgTime: number }
interface TrafficSource { source: string; visitors: number; percentage: number }

export default function AnalyticsPage() {
  const [metrics, setMetrics] = useState<AnalyticsMetrics | null>(null)
  const [daily, setDaily] = useState<DailyMetric[]>([])
  const [topPages, setTopPages] = useState<TopPage[]>([])
  const [trafficSources, setTrafficSources] = useState<TrafficSource[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  useEffect(() => {
    const load = async () => {
      try {
        const response = await fetch("/api/admin/analytics", { cache: "no-store" })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const data = await response.json()
        setMetrics(data.metrics)
        setDaily(data.daily || [])
        setTopPages(data.topPages || [])
        setTrafficSources(data.trafficSources || [])
      } catch (err) {
        setError(String(err))
      } finally {
        setLoading(false)
      }
    }
    void load()
  }, [])

  const formatCurrency = (kopecks: number) =>
    new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 0 })
      .format((kopecks || 0) / 100)

  if (loading) return <div className="p-6 text-sm text-white/50">Загрузка аналитики...</div>
  if (error || !metrics) {
    return <div className="p-6 text-sm text-red-300">Аналитика недоступна: {error || "Нет данных"}</div>
  }

  const cards = [
    { label: "Всего пользователей", value: metrics.totalUsers.toLocaleString("ru-RU") },
    { label: "Профили обновлялись за 30 дней", value: metrics.activeUsers.toLocaleString("ru-RU") },
    { label: "Новые пользователи за 30 дней", value: metrics.newUsers.toLocaleString("ru-RU") },
    { label: "Всего проектов", value: metrics.totalProjects.toLocaleString("ru-RU") },
    { label: "Активные проекты", value: metrics.activeProjects.toLocaleString("ru-RU") },
    { label: "Завершённые платежи за 30 дней", value: formatCurrency(metrics.revenue) },
    { label: "Оценочный MRR", value: formatCurrency(metrics.mrr) },
    { label: "Активные подписки", value: metrics.subscriptions.toLocaleString("ru-RU") },
  ]

  const maxViews = Math.max(...daily.map((item) => item.pageViews), 1)
  const maxConversions = Math.max(...daily.map((item) => item.conversions), 1)

  return (
    <main className="p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">Аналитика</h1>
        <p className="mt-1 text-sm text-white/50">Данные из БД и платёжного реестра за последние 30 дней.</p>
      </div>

      <div className="mb-6 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-xs leading-relaxed text-amber-100">
        MRR — расчётная оценка по активным записям подписок, а не подтверждённая выручка.
        Денежная выручка ниже считается по завершённым платежам. Метрики LTV, churn и retention не показываются,
        поскольку корректная когортная модель пока не реализована.
      </div>

      <section className="mb-8 grid gap-4 md:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="glass rounded-xl p-5 neon-border">
            <div className="text-2xl font-bold text-[#D4AF37]">{card.value}</div>
            <div className="mt-1 text-xs text-white/60">{card.label}</div>
          </div>
        ))}
      </section>

      <section className="mb-8 grid gap-6 md:grid-cols-2">
        <div className="glass rounded-xl p-6 neon-border">
          <h2 className="mb-4 text-sm font-semibold text-white">Просмотры по дням</h2>
          {daily.length === 0 ? <p className="py-8 text-center text-xs text-white/40">Нет событий за период.</p> : (
            <div className="space-y-2">
              {daily.slice(-14).map((point) => (
                <div key={point.date} className="flex items-center gap-3 text-xs">
                  <span className="w-24 shrink-0 text-white/40">{point.date}</span>
                  <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/5">
                    <div className="h-full rounded-full bg-gradient-to-r from-violet-600 to-cyan-500" style={{ width: `${point.pageViews / maxViews * 100}%` }} />
                  </div>
                  <span className="w-12 text-right text-white/60">{point.pageViews}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="glass rounded-xl p-6 neon-border">
          <h2 className="mb-4 text-sm font-semibold text-white">Конверсии по дням</h2>
          {daily.length === 0 ? <p className="py-8 text-center text-xs text-white/40">Нет событий за период.</p> : (
            <div className="space-y-2">
              {daily.slice(-14).map((point) => (
                <div key={point.date} className="flex items-center gap-3 text-xs">
                  <span className="w-24 shrink-0 text-white/40">{point.date}</span>
                  <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/5">
                    <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-500" style={{ width: `${point.conversions / maxConversions * 100}%` }} />
                  </div>
                  <span className="w-12 text-right text-white/60">{point.conversions}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <div className="glass rounded-xl p-6 neon-border">
          <h2 className="mb-4 text-sm font-semibold text-white">Популярные страницы</h2>
          {topPages.length === 0 ? <p className="text-xs text-white/40">Нет данных.</p> : topPages.slice(0, 10).map((page) => (
            <div key={page.path} className="flex justify-between gap-4 border-b border-white/5 py-2 text-xs last:border-0">
              <span className="truncate text-white/70">{page.path}</span>
              <span className="shrink-0 text-white/50">{page.views}</span>
            </div>
          ))}
        </div>
        <div className="glass rounded-xl p-6 neon-border">
          <h2 className="mb-4 text-sm font-semibold text-white">Источники трафика</h2>
          {trafficSources.length === 0 ? <p className="text-xs text-white/40">Нет данных.</p> : trafficSources.slice(0, 10).map((source) => (
            <div key={source.source} className="flex justify-between gap-4 border-b border-white/5 py-2 text-xs last:border-0">
              <span className="text-white/70">{source.source}</span>
              <span className="shrink-0 text-white/50">{source.visitors} · {source.percentage.toFixed(1)}%</span>
            </div>
          ))}
        </div>
      </section>
    </main>
  )
}
