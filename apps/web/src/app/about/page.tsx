import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = {
  title: "О StartTechPro",
  description: "StartTechPro — команда и инженерный процесс для создания цифровых решений под задачи бизнеса.",
}

export default function AboutPage() {
  return (
    <main className="pt-24">
      <section className="px-6 py-24 text-center">
        <div className="mx-auto max-w-4xl">
          <div className="mb-4 inline-flex rounded-full border border-violet-500/30 bg-white/[0.05] px-4 py-2 text-sm text-white">О StartTechPro</div>
          <h1 className="mb-6 text-5xl font-bold text-white font-manrope">Технологии должны решать реальные задачи.</h1>
          <p className="mx-auto max-w-3xl text-xl leading-relaxed text-gray-400">
            StartTechPro развивает модель AI-усиленной цифровой студии: помогаем бизнесу определить задачу,
            спроектировать решение, реализовать его итерациями и проверить результат перед передачей.
          </p>
        </div>
      </section>
      <section className="border-t border-violet-500/20 px-6 py-20">
        <div className="mx-auto grid max-w-6xl gap-6 md:grid-cols-3">
          {[
            { title: "Прозрачность", text: "Объём, сроки, стоимость, зависимости и критерии приёмки согласуются до начала реализации." },
            { title: "Ответственность", text: "AI-инструменты помогают специалистам, но не заменяют review, QA и ответственность за результат." },
            { title: "Контроль клиента", text: "Заказчик понимает статус работ, принимает ключевые решения и получает согласованные результаты." },
          ].map((item) => (
            <article key={item.title} className="premium-card p-7">
              <h2 className="mb-3 text-xl font-bold text-white">{item.title}</h2>
              <p className="text-sm leading-relaxed text-gray-400">{item.text}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="px-6 py-20 text-center">
        <h2 className="mb-4 text-3xl font-bold text-white">Есть задача для цифрового решения?</h2>
        <p className="mb-8 text-sm text-gray-400">Расскажите о процессе, который хотите улучшить. Начнём с диагностики.</p>
        <Link href="/contacts" className="inline-flex rounded-full bg-gradient-to-r from-violet-600 to-cyan-600 px-8 py-3 text-sm font-semibold text-white">Связаться с нами</Link>
      </section>
    </main>
  )
}
