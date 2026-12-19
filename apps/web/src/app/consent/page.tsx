import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = {
  title: "Согласие на обработку данных — проект документа",
  description: "Проект согласия на обработку персональных данных StartTechPro, требующий юридической проверки.",
}

export default function ConsentPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-24">
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-6">
        <p className="text-sm font-semibold text-amber-300">Проект документа — сбор согласий пока отключён</p>
        <h1 className="mt-4 text-3xl font-bold text-white">Согласие на обработку персональных данных</h1>
        <p className="mt-4 text-sm leading-relaxed text-gray-300">
          Форма согласия должна быть приведена в соответствие с фактическими целями и составом обработки,
          оператором данных, получателями, сроками хранения, процедурами отзыва и используемой инфраструктурой.
        </p>
        <p className="mt-3 text-sm leading-relaxed text-gray-300">
          Не предоставляйте через эту страницу специальные категории персональных данных или сведения,
          которые не нужны для первичного обращения.
        </p>
        <Link href="/contacts" className="mt-6 inline-flex rounded-full bg-gradient-to-r from-violet-600 to-cyan-600 px-7 py-3 text-sm font-semibold text-white">
          Связаться с нами
        </Link>
      </div>
    </main>
  )
}
