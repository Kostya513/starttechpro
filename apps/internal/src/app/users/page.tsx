"use client"

import { useEffect, useMemo, useState } from "react"

interface AdminUser {
  id: string
  name: string
  email: string
  plan: string
  projects: number
  blocked: boolean
  registeredAt: string
  updatedAt: string
}

export default function UsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [query, setQuery] = useState("")

  useEffect(() => {
    const load = async () => {
      try {
        const response = await fetch("/api/admin/users", { cache: "no-store" })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const data = await response.json()
        setUsers(data.users || [])
      } catch (err) {
        setError(String(err))
      } finally {
        setLoading(false)
      }
    }
    void load()
  }, [])

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return users
    return users.filter((user) =>
      user.name.toLowerCase().includes(normalized) ||
      user.email.toLowerCase().includes(normalized) ||
      user.id.toLowerCase().includes(normalized)
    )
  }, [users, query])

  if (loading) return <div className="p-6 text-sm text-white/50">Загрузка пользователей...</div>
  if (error) return <div className="p-6 text-sm text-red-300">Не удалось загрузить пользователей: {error}</div>

  return (
    <main className="p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Пользователи</h1>
          <p className="mt-1 text-xs text-white/40">Показаны реальные профили из базы данных (не более 500 записей).</p>
        </div>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Поиск по имени, email или ID"
          className="glass rounded-lg px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none"
        />
      </div>

      <div className="mb-4 text-xs text-white/50">Найдено: {filtered.length}</div>
      {filtered.length === 0 ? (
        <div className="glass rounded-xl p-8 text-center text-sm text-white/40">Пользователи не найдены.</div>
      ) : (
        <div className="glass overflow-hidden rounded-xl neon-border">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-violet-500/20">
                  <th className="px-4 py-3 text-left text-xs text-white/50">Пользователь</th>
                  <th className="px-4 py-3 text-left text-xs text-white/50">Email</th>
                  <th className="px-4 py-3 text-left text-xs text-white/50">Тариф</th>
                  <th className="px-4 py-3 text-right text-xs text-white/50">Проекты</th>
                  <th className="px-4 py-3 text-left text-xs text-white/50">Статус</th>
                  <th className="px-4 py-3 text-left text-xs text-white/50">Регистрация</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((user) => (
                  <tr key={user.id} className="border-b border-violet-500/10 last:border-0">
                    <td className="px-4 py-3">
                      <div className="text-sm text-white">{user.name}</div>
                      <div className="mt-1 font-mono text-[10px] text-white/30">{user.id.slice(0, 12)}…</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-white/60">{user.email}</td>
                    <td className="px-4 py-3 text-xs text-white/60">{user.plan}</td>
                    <td className="px-4 py-3 text-right text-xs text-white/60">{user.projects}</td>
                    <td className="px-4 py-3 text-xs">
                      {user.blocked ? <span className="text-red-300">Ограничен</span> : <span className="text-emerald-300">Без блокировки кошелька</span>}
                    </td>
                    <td className="px-4 py-3 text-xs text-white/40">{new Date(user.registeredAt).toLocaleDateString("ru-RU")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </main>
  )
}
