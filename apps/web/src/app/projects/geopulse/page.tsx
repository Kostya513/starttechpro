import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = {
  title: "Геопульс — концепция",
  description: "Концепция образовательной экосистемы. Исследовательское направление StartTechPro.",
}

export default function ProjectPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-28">
      <div className="mb-4 inline-flex rounded-full border border-amber-500/30 bg-amber-500/5 px-4 py-2 text-sm text-amber-200">Концепция / исследование</div>
      <h1 className="mb-3 text-4xl font-bold text-white">Геопульс</h1>
      <h2 className="mb-6 text-lg text-[#D4AF37]">Концепция образовательной экосистемы</h2>
      <p className="mb-8 text-sm leading-relaxed text-gray-300">Идея цифровой среды, которая связывает географические объекты с образовательными материалами и контекстными знаниями. Функциональность, данные, источники и правовая модель требуют отдельной проверки.</p>
      <p className="mb-8 rounded-xl border border-white/10 bg-white/[0.03] p-5 text-sm leading-relaxed text-gray-400">
        Эта страница описывает направление продуктовой проработки, а не подтверждённый коммерческий релиз.
        Не заявляются готовность к эксплуатации, пользователи, показатели прогресса, гарантированные результаты или доступность функций,
        пока они не подтверждены демонстрацией и приёмочными испытаниями.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link href="/contacts" className="inline-flex rounded-full bg-gradient-to-r from-violet-600 to-cyan-600 px-7 py-3 text-sm font-semibold text-white">Обсудить похожую задачу</Link>
        <Link href="/projects" className="inline-flex rounded-full border border-white/15 px-7 py-3 text-sm text-gray-300">Все направления</Link>
      </div>
    </main>
  )
}
