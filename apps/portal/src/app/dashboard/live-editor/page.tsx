import Link from "next/link"

export default function LiveEditorPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-24">
      <div className="glass rounded-xl p-8 neon-border">
        <h1 className="mb-4 text-3xl font-bold text-white">Редактор проекта</h1>
        <p className="mb-6 text-sm leading-relaxed text-gray-400">
          Интерактивное редактирование через AI пока не подключено к реальному LLM-провайдеру и безопасному циклу публикации.
          Демонстрационные ответы и фиктивные статусы не показываются как выполненная работа.
        </p>
        <Link href="/contacts" className="inline-flex rounded-full bg-gradient-to-r from-violet-600 to-cyan-600 px-7 py-3 text-sm font-semibold text-white">Обсудить доработку проекта</Link>
      </div>
    </main>
  )
}
