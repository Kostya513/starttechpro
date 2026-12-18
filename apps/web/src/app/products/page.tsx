import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = {
  title: "Направления разработки",
  description: "Проектирование и разработка цифровых решений для бизнес-процессов по индивидуальному техническому заданию.",
}

const capabilities = [
  { title: "Веб-сервисы и порталы", description: "Клиентские кабинеты, внутренние системы, корпоративные сайты и сервисы с ролями и доступами." },
  { title: "Интеграции и автоматизация", description: "Связь существующих систем, API, обработка данных и автоматизация повторяющихся операций." },
  { title: "AI-функции", description: "Ассистенты и AI-компоненты для конкретных задач с контролем качества, безопасности и стоимости." },
  { title: "B2B-продукты и MVP", description: "Проектирование и поэтапная реализация цифровых продуктов с проверяемыми критериями приёмки." },
]

export default function ProductsPage() {
  return (
    <main className="pt-24">
      <section className="px-6 py-20 text-center">
        <div className="mx-auto max-w-3xl">
          <div className="mb-4 inline-flex rounded-full border border-violet-500/30 bg-white/[0.05] px-4 py-2 text-sm text-white">Компетенции</div>
          <h1 className="mb-6 text-5xl font-bold text-white font-manrope">Цифровые решения под задачу бизнеса.</h1>
          <p className="text-xl text-gray-400">
            Начинаем с бизнес-цели и ограничений, а не с заранее выбранного технологического стека.
            Состав работ, архитектура, сроки и стоимость определяются после диагностики.
          </p>
        </div>
      </section>
      <section className="px-6 pb-24">
        <div className="mx-auto grid max-w-6xl gap-6 md:grid-cols-2">
          {capabilities.map((item) => (
            <article key={item.title} className="premium-card p-8">
              <h2 className="mb-3 text-2xl font-bold text-white">{item.title}</h2>
              <p className="text-sm leading-relaxed text-gray-400">{item.description}</p>
            </article>
          ))}
        </div>
        <div className="mx-auto mt-10 max-w-4xl rounded-xl border border-violet-500/20 bg-white/[0.03] p-6 text-sm leading-relaxed text-gray-400">
          Перечень — описание направлений компетенций, а не обещание готового типового продукта или фиксированного набора интеграций.
          Любые внешние сервисы, лицензии, требования к доступности и сопровождению включаются в предложение только после проверки реализуемости.
        </div>
        <div className="mt-10 text-center">
          <Link href="/contacts" className="inline-flex rounded-full bg-gradient-to-r from-violet-600 to-cyan-600 px-8 py-3 text-sm font-semibold text-white">Обсудить задачу</Link>
        </div>
      </section>
    </main>
  )
}
