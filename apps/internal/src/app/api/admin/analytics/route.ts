import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { getPlatformMetrics, getDailyMetrics, getTopPages, getTrafficSources } from "@/lib/analytics"

export async function GET() {
  const auth = await requireAdmin()
  if (!auth.ok) return NextResponse.json({ error: "Недостаточно прав" }, { status: auth.status })

  try {
    const [metrics, daily, topPages, trafficSources] = await Promise.all([
      getPlatformMetrics(),
      getDailyMetrics(30),
      getTopPages(30),
      getTrafficSources(30),
    ])

    return NextResponse.json({
      metrics,
      daily,
      topPages,
      trafficSources,
      generatedAt: new Date().toISOString(),
    })
  } catch (error) {
    console.error("[Admin Analytics API] Error:", error)
    return NextResponse.json({ error: "Не удалось загрузить аналитику" }, { status: 500 })
  }
}
