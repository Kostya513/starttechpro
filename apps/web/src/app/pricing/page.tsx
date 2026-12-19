import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = {
  title: "Стоимость разработки",
  description: "Стоимость StartTechPro определяется после диагностики задачи и согласования объёма работ.",
}

const steps = [
  { title: "Диагностика", description: "Разбираем бизнес-задачу, пользователей, текущие процессы и ограничения." },
  { title: "План и оценка", description: "Согласуем состав решения, этапы, сроки, критерии приёмки и смету." },
  { title: "Разработка и QA", description: "Реализуем решение итерациями с инженерной проверкой и демонстрациями." },
  { title: "Передача и сопровождение", description: "Передаём согласованные результаты и отдельно оформляем поддержку, если она нужна." },
]

export default function PricingPage() {
  return (
    <div className="pt-24">
      <section className="px-6 py-20 text-center">
        <div className="mx-auto max-w-3xl">
          <div className="mb-4 inline-flex items-center rounded-full bg-white/[0.05] border border-violet-500/30 px-4 py-2 text-sm text-white">Стоимость услуг</div>
          <h1 className="mb-6 text-5xl font-bold md:text-6xl text-white font-manrope">Оплата за согласованный результат.</h1>
          <p className="mx-auto max-w-2xl text-xl text-gray-400 font-inter">
            Мы работаем по проектной модели. Цена зависит от задачи, объёма, интеграций, требований безопасности и критериев приёмки.
            Не предлагаем обязательную подписку до того, как определена реальная потребность.
          </p>
          <Link href="/contacts" className="mt-10 inline-flex rounded-full bg-gradient-to-r from-violet-600 to-cyan-600 px-8 py-3 text-white font-medium hover:opacity-90">
            Обсудить задачу
          </Link>
        </div>
      </section>
      <section className="px-6 pb-24">
        <div className="mx-auto max-w-5xl">
          <h2 className="mb-8 text-center text-3xl font-bold text-white font-manrope">Как формируется стоимость</h2>
          <div className="grid gap-6 md:grid-cols-2">
            {steps.map((step, index) => (
              <div key={step.title} className="premium-card p-6">
                <div className="mb-3 text-sm text-[#D4AF37]">Этап {index + 1}</div>
                <h3 className="mb-2 text-xl font-semibold text-white">{step.title}</h3>
                <p className="text-sm leading-relaxed text-gray-400">{step.description}</p>
              </div>
            ))}
          </div>
          <div className="mt-8 rounded-xl border border-violet-500/20 bg-white/[0.03] p-6 text-sm leading-relaxed text-gray-400">
            Внешние сервисы, лицензии, хостинг, домены и AI-провайдеры учитываются в смете отдельно.
            Никакие дополнительные расходы и регулярные платежи не подключаются без предварительного согласования.
            Поддержка и SLA оформляются отдельным соглашением.
          </div>
        </div>
      </section>
    </div>
  )
}
