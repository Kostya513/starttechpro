"use client"

import { useEffect, useState } from "react"
import { createClient } from "@/lib/supabase"

interface Task {
  id: string
  title: string
  status: string
  priority: string
  createdAt: string
}
interface Execution {
  id: string
  agentName: string
  status: string
  createdAt: string
  errorMessage?: string | null
}
interface AuditLog {
  id: string
  action: string
  resourceType?: string | null
  createdAt: string
}

export default function InternalDashboard() {
  const [loading, setLoading] = useState(true)
  const [tasks, setTasks] = useState<Task[]>([])
  const [executions, setExecutions] = useState<Execution[]>([])
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [errors, setErrors] = useState<string[]>([])

  useEffect(() => {
    const load = async () => {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        window.location.assign("/login")
        return
      }

      const endpoints = [
        { key: "tasks", url: "/api/admin/tasks" },
        { key: "agents", url: "/api/admin/agents" },
        { key: "audit", url: "/api/admin/audit-logs" },
      ] as const

      const results = await Promise.all(endpoints.map(async (endpoint) => {
        try {
          const response = await fetch(endpoint.url, { cache: "no-store" })
          if (!response.ok) throw new Error(`${endpoint.key}: HTTP ${response.status}`)
          return { key: endpoint.key, data: await response.json(), error: null }
        } catch (error) {
          return { key: endpoint.key, data: null, error: String(error) }
        }
      }))

      const failed = results.filter((result) => result.error).map((result) => result.error as string)
      setErrors(failed)

      for (const result of results) {
        if (!result.data) continue
        if (result.key === "tasks") setTasks(result.data.tasks || [])
        if (result.key === "agents") setExecutions(result.data.executions || [])
        if (result.key === "audit") setLogs(result.data.logs || [])
      }
      setLoading(false)
    }
    void load()
  }, [])

  if (loading) {
    return <div className="flex min-h-[60vh] items-center justify-center text-sm text-white/50">Загрузка операционных данных...</div>
  }

  const openTasks = tasks.filter((task) => !["done", "completed", "resolved", "closed"].includes(task.status))
  const runningExecutions = executions.filter((execution) => ["running", "in_progress", "pending"].includes(execution.status))
  const failedExecutions = executions.filter((execution) => ["failed", "error"].includes(execution.status))

  const cards = [
    { label: "Задачи в системе", value: tasks.length },
    { label: "Открытые задачи", value: openTasks.length },
    { label: "Активные запуски агентов", value: runningExecutions.length },
    { label: "Ошибки запусков", value: failedExecutions.length },
  ]

  return (
    <main className="p-6">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white">Операционная панель</h1>
        <p className="mt-2 text-sm text-white/50">Показаны только данные, полученные из внутренних API. Отсутствующие интеграции не подменяются демонстрационными показателями.</p>
      </div>

      {errors.length > 0 && (
        <div className="mb-6 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-amber-200">
          Часть данных недоступна: {errors.join("; ")}
        </div>
      )}

      <section className="mb-8 grid gap-4 md:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="glass rounded-xl p-5 neon-border">
            <div className="text-2xl font-bold text-[#D4AF37]">{card.value}</div>
            <div className="mt-1 text-xs text-white/60">{card.label}</div>
          </div>
        ))}
      </section>

      <section className="mb-8 grid gap-6 lg:grid-cols-2">
        <div className="glass rounded-xl p-6 neon-border">
          <h2 className="mb-4 text-lg font-semibold text-white">Последние задачи</h2>
          {tasks.length === 0 ? (
            <p className="text-sm text-white/40">Задачи пока не зарегистрированы.</p>
          ) : (
            <div className="space-y-3">
              {tasks.slice(0, 8).map((task) => (
                <div key={task.id} className="flex items-start justify-between gap-4 border-b border-white/5 pb-3 last:border-0">
                  <div>
                    <div className="text-sm text-white">{task.title}</div>
                    <div className="mt-1 text-xs text-white/40">{new Date(task.createdAt).toLocaleString("ru-RU")}</div>
                  </div>
                  <div className="shrink-0 text-xs text-white/50">{task.status} · {task.priority}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass rounded-xl p-6 neon-border">
          <h2 className="mb-4 text-lg font-semibold text-white">Последние запуски агентов</h2>
          {executions.length === 0 ? (
            <p className="text-sm text-white/40">Запуски агентов не зарегистрированы. Реальные production LLM-вызовы пока не подключены.</p>
          ) : (
            <div className="space-y-3">
              {executions.slice(0, 8).map((execution) => (
                <div key={execution.id} className="border-b border-white/5 pb-3 last:border-0">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm text-white">{execution.agentName}</span>
                    <span className="text-xs text-white/50">{execution.status}</span>
                  </div>
                  {execution.errorMessage && <p className="mt-1 text-xs text-red-300">{execution.errorMessage}</p>}
                  <div className="mt-1 text-xs text-white/40">{new Date(execution.createdAt).toLocaleString("ru-RU")}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="glass rounded-xl p-6 neon-border">
        <h2 className="mb-4 text-lg font-semibold text-white">Журнал действий</h2>
        {logs.length === 0 ? (
          <p className="text-sm text-white/40">Записи аудита пока отсутствуют.</p>
        ) : (
          <div className="space-y-3">
            {logs.slice(0, 12).map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-white/5 pb-3 last:border-0">
                <div className="text-sm text-white/80">{log.action}{log.resourceType ? ` · ${log.resourceType}` : ""}</div>
                <div className="text-xs text-white/40">{new Date(log.createdAt).toLocaleString("ru-RU")}</div>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  )
}
