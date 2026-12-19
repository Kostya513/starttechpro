import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = {
  title: "Процесс разработки",
  description: "Как StartTechPro анализирует, проектирует, разрабатывает и проверяет цифровые решения.",
}

const stages = [
  { title: "Анализ", description: "Уточняем бизнес-цель, пользователей, процессы, ограничения и критерии успеха." },
  { title: "Архитектура", description: "Определяем границы решения, модель данных, интеграции, безопасность и план реализации." },
  { title: "Дизайн и разработка", description: "Создаём интерфейсы и функциональность итерациями. AI-инструменты могут ускорять отдельные задачи." },
  { title: "QA и приёмка", description: "Проверяем согласованные сценарии, ошибки, доступы и критерии приёмки." },
  { title: "Выпуск и сопровождение", description: "Организуем передачу и выпуск при наличии проверенной инфраструктуры; поддержку согласуем отдельно." },
]

export default function EcosystemPage() {
  return (
    <main className="pt-24">
      <section className="px-6 py-20 text-center">
        <div className="mx-auto max-w-3xl">
          <div className="mb-4 inline-flex rounded-full border border-violet-500/30 bg-white/[0.05] px-4 py-2 text-sm text-white">Метод работы</div>
          <h1 className="mb-6 text-5xl font-bold text-white font-manrope">Инженерный процесс с AI-усилением.</h1>
          <p className="text-xl text-gray-400">
            AI — инструмент команды, а не замена ответственности. Каждый этап имеет понятный результат,
            контрольную точку и согласование с заказчиком.
          </p>
        </div>
      </section>
      <section className="px-6 pb-24">
        <div className="mx-auto grid max-w-5xl gap-5 md:grid-cols-2">
          {stages.map((stage, index) => (
            <article key={stage.title} className="premium-card p-7">
              <div className="mb-3 text-sm font-semibold text-[#D4AF37]">Этап {index + 1}</div>
              <h2 className="mb-2 text-xl font-bold text-white">{stage.title}</h2>
              <p className="text-sm leading-relaxed text-gray-400">{stage.description}</p>
            </article>
          ))}
        </div>
        <div className="mt-10 text-center">
          <Link href="/contacts" className="inline-flex rounded-full bg-gradient-to-r from-violet-600 to-cyan-600 px-8 py-3 text-sm font-semibold text-white">Обсудить проект</Link>
        </div>
      </section>
    </main>
  )
}
