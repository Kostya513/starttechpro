import { NextRequest, NextResponse } from "next/server"
import { createServerSupabase } from "@/lib/supabase-server"

/**
 * GET /api/analytics/[projectId]?period=7d|30d|90d
 * Counts are queried server-side with COUNT rather than loading an unbounded
 * event collection into a serverless function.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const supabase = await createServerSupabase()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) return NextResponse.json({ error: "Не авторизован" }, { status: 401 })

    const { data: project, error: projectError } = await supabase
      .from("projects").select("id").eq("id", id).eq("user_id", user.id).maybeSingle()
    if (projectError) {
      console.error("[Analytics API] Project lookup failed:", projectError)
      return NextResponse.json({ error: "Не удалось проверить проект" }, { status: 500 })
    }
    if (!project) return NextResponse.json({ error: "Проект не найден" }, { status: 404 })

    const url = new URL(request.url)
    const period = url.searchParams.get("period") || "30d"
    const daysByPeriod: Record<string, number> = { "7d": 7, "30d": 30, "90d": 90 }
    const days = daysByPeriod[period]
    if (!days) return NextResponse.json({ error: "Недопустимый период аналитики" }, { status: 400 })

    const now = new Date()
    const startDate = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
    const startIso = startDate.toISOString()
    const endIso = now.toISOString()
    const startDay = startIso.slice(0, 10)
    const endDay = endIso.slice(0, 10)

    const [pageViews, conversions, errors, apiCalls, aiRequests, snapshotsResult] = await Promise.all([
      supabase.from("analytics_events").select("id", { count: "exact", head: true }).eq("project_id", id).eq("event_type", "page_view").gte("created_at", startIso).lte("created_at", endIso),
      supabase.from("analytics_events").select("id", { count: "exact", head: true }).eq("project_id", id).eq("event_type", "conversion").gte("created_at", startIso).lte("created_at", endIso),
      supabase.from("analytics_events").select("id", { count: "exact", head: true }).eq("project_id", id).eq("event_type", "error").gte("created_at", startIso).lte("created_at", endIso),
      supabase.from("analytics_events").select("id", { count: "exact", head: true }).eq("project_id", id).eq("event_type", "api_call").gte("created_at", startIso).lte("created_at", endIso),
      supabase.from("analytics_events").select("id", { count: "exact", head: true }).eq("project_id", id).eq("event_type", "ai_request").gte("created_at", startIso).lte("created_at", endIso),
      supabase.from("analytics_snapshots").select("date, page_views, unique_visitors, conversions, errors, avg_session_duration_seconds, bounce_rate, top_pages, traffic_sources").eq("project_id", id).gte("date", startDay).lte("date", endDay).order("date", { ascending: true }),
    ])

    const queryResults = [pageViews, conversions, errors, apiCalls, aiRequests, snapshotsResult]
    const failed = queryResults.find((result) => result.error)
    if (failed?.error) {
      console.error("[Analytics API] Data query failed:", failed.error)
      return NextResponse.json({ error: "Не удалось загрузить аналитику" }, { status: 500 })
    }

    const totalPageViews = pageViews.count || 0
    const totalConversions = conversions.count || 0
    const snapshots = snapshotsResult.data || []
    const daily = snapshots.map((s) => ({
      date: s.date, pageViews: s.page_views, uniqueVisitors: s.unique_visitors,
      conversions: s.conversions, errors: s.errors,
      avgSessionDuration: s.avg_session_duration_seconds, bounceRate: s.bounce_rate,
    }))

    return NextResponse.json({
      period,
      total: {
        pageViews: totalPageViews, conversions: totalConversions,
        errors: errors.count || 0, apiCalls: apiCalls.count || 0,
        aiRequests: aiRequests.count || 0,
        conversionRate: totalPageViews > 0 ? ((totalConversions / totalPageViews) * 100).toFixed(2) : "0.00",
      },
      daily,
      topPages: snapshots[snapshots.length - 1]?.top_pages || [],
      trafficSources: snapshots[snapshots.length - 1]?.traffic_sources || [],
    })
  } catch (error) {
    console.error("[Analytics API] Error:", error)
    return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 })
  }
}
