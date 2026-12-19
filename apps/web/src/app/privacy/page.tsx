import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = {
  title: "Политика обработки данных — проект документа",
  description: "Проект политики обработки персональных данных StartTechPro, требующий юридической и технической проверки.",
}

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-24">
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-6">
        <p className="text-sm font-semibold text-amber-300">Проект документа — не подтверждение юридического соответствия</p>
        <h1 className="mt-4 text-3xl font-bold text-white">Политика обработки персональных данных</h1>
        <p className="mt-4 text-sm leading-relaxed text-gray-300">
          Текущая редакция требует заполнения сведений об операторе, проверки фактической архитектуры обработки данных,
          регионов хранения основной базы и резервных копий, списка обработчиков, трансграничных передач,
          сроков хранения и процедур реализации прав субъектов данных.
        </p>
        <p className="mt-3 text-sm leading-relaxed text-gray-300">
          До завершения юридической и технической проверки регистрация и платная обработка данных в production
          должны оставаться отключёнными. Нельзя считать размещение этого проекта документа подтверждением соответствия закону.
        </p>
        <Link href="/contacts" className="mt-6 inline-flex rounded-full bg-gradient-to-r from-violet-600 to-cyan-600 px-7 py-3 text-sm font-semibold text-white">
          Связаться с нами
        </Link>
      </div>
    </main>
  )
}
