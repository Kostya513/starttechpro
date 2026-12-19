import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = {
  title: "Партнёрство",
  description: "Технологическое и коммерческое сотрудничество со StartTechPro на основе отдельных согласованных проектов.",
}

export default function PartnersPage() {
  return (
    <main className="pt-24">
      <section className="px-6 py-20 text-center">
        <div className="mx-auto max-w-3xl">
          <div className="mb-4 inline-flex rounded-full border border-violet-500/30 bg-white/[0.05] px-4 py-2 text-sm text-white">Партнёрство</div>
          <h1 className="mb-6 text-5xl font-bold text-white font-manrope">Сотрудничество вокруг реальных задач.</h1>
          <p className="mx-auto max-w-2xl text-xl text-gray-400">
            Рассматриваем технологические, интеграционные и коммерческие партнёрства в рамках конкретных проектов.
            Формат, роли, ответственность и экономика фиксируются до начала совместной работы.
          </p>
        </div>
      </section>
      <section className="px-6 pb-20">
        <div className="mx-auto grid max-w-6xl gap-6 md:grid-cols-3">
          {[
            { title: "Технологическое", text: "Интеграции, API, инфраструктура и совместная проверка технических решений." },
            { title: "Экспертное", text: "Предметная экспертиза, исследование процессов и проверка решений на стороне отраслевых специалистов." },
            { title: "Коммерческое", text: "Совместная работа с клиентами и поставка согласованных цифровых решений." },
          ].map((item) => (
            <article key={item.title} className="premium-card p-6">
              <h2 className="mb-3 text-xl font-semibold text-white">{item.title}</h2>
              <p className="text-sm leading-relaxed text-gray-400">{item.text}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="border-t border-violet-500/20 px-6 py-20 text-center">
        <div className="mx-auto max-w-3xl">
          <h2 className="mb-4 text-3xl font-bold text-white">Условия определяются отдельно</h2>
          <p className="mb-8 text-sm leading-relaxed text-gray-400">
            На этой странице не предлагаются инвестиции, доли, гарантированная доходность, автоматические выплаты,
            совместное владение интеллектуальной собственностью или публичная реферальная комиссия.
            Такие модели могут обсуждаться только после отдельной юридической и финансовой проверки и заключения договора.
          </p>
          <Link href="/contacts" className="inline-flex rounded-full bg-gradient-to-r from-violet-600 to-cyan-600 px-8 py-3 text-white">Обсудить сотрудничество</Link>
        </div>
      </section>
    </main>
  )
}
