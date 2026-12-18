"use client"

import { useEffect, useState } from "react"

interface ConfigStatus {
  core: Record<string, boolean>
  payments: Record<string, boolean>
  ai: Record<string, boolean>
  operations: Record<string, boolean>
  launchFlags: Record<string, boolean>
  generatedAt: string
}

const sections: Array<{ key: keyof Omit<ConfigStatus, "generatedAt">; title: string; labels: Record<string, string> }> = [
  { key: "core", title: "Базовая инфраструктура", labels: {
    supabaseUrl: "Supabase URL", supabaseAnonKey: "Supabase public key",
    serviceRoleKey: "Supabase service-role key (server only)", adminAllowlist: "Admin email allowlist",
  } },
  { key: "payments", title: "Платежи", labels: {
    yookassaShopId: "YooKassa Shop ID", yookassaSecret: "YooKassa secret",
    selfServiceBillingEnabled: "Self-service billing feature flag",
  } },
  { key: "ai", title: "AI-провайдеры", labels: {
    openAiKeyPresent: "OpenAI key present", anthropicKeyPresent: "Anthropic key present",
    yandexKeyPresent: "Yandex key present", productionLlmAdapter: "Production LLM adapter implemented",
  } },
  { key: "operations", title: "Эксплуатация", labels: {
    sentryDsn: "Sentry DSN", axiomToken: "Axiom token", hostingAdapter: "Production hosting adapter",
    dnsAdapter: "Production DNS adapter", automatedBackups: "Automated backups", automatedRecovery: "Automated recovery",
  } },
  { key: "launchFlags", title: "Публичные функции", labels: {
    publicRegistration: "Public registration", publicContactForm: "Contact intake",
    selfServiceBilling: "Self-service billing", partnerProgram: "Partner program",
  } },
]

export default function InternalSettingsPage() {
  const [config, setConfig] = useState<ConfigStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  useEffect(() => {
    const load = async () => {
      try {
        const response = await fetch("/api/admin/config", { cache: "no-store" })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        setConfig(await response.json())
      } catch (err) {
        setError(String(err))
      } finally {
        setLoading(false)
      }
    }
    void load()
  }, [])

  if (loading) return <div className="p-6 text-sm text-white/50">Проверка конфигурации...</div>
  if (error || !config) return <div className="p-6 text-sm text-red-300">Не удалось получить статус конфигурации: {error}</div>

  return (
    <main className="p-6">
      <h1 className="mb-2 text-2xl font-bold text-white">Состояние конфигурации</h1>
      <p className="mb-6 text-xs text-white/50">Показывается только наличие переменных и статус реализации. Секретные значения не раскрываются.</p>
      <div className="space-y-6">
        {sections.map((section) => (
          <section key={section.key} className="glass rounded-xl p-6 neon-border">
            <h2 className="mb-4 text-lg font-semibold text-white">{section.title}</h2>
            <div className="space-y-3">
              {Object.entries(section.labels).map(([key, label]) => {
                const enabled = Boolean(config[section.key][key])
                return (
                  <div key={key} className="flex flex-wrap items-center justify-between gap-3 border-b border-white/5 pb-3 last:border-0">
                    <span className="text-sm text-white/80">{label}</span>
                    <span className={`text-xs ${enabled ? "text-emerald-300" : "text-amber-300"}`}>
                      {enabled ? "Настроено / включено" : "Не настроено / отключено"}
                    </span>
                  </div>
                )
              })}
            </div>
          </section>
        ))}
      </div>
      <p className="mt-6 text-[11px] text-white/30">Обновлено: {new Date(config.generatedAt).toLocaleString("ru-RU")}. Реализация production adapters проверяется отдельно; наличие API-ключа не означает готовность интеграции.</p>
    </main>
  )
}
