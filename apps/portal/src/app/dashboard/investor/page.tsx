import Link from "next/link"

export default function InvestorPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-24">
      <div className="glass rounded-xl p-8 neon-border">
        <h1 className="mb-4 text-3xl font-bold text-white">Инвестиционные предложения</h1>
        <p className="mb-6 text-sm leading-relaxed text-gray-400">
          StartTechPro не принимает инвестиции через личный кабинет. Доли, доходность, возврат капитала и участие
          в проектах не предлагаются без отдельной юридической структуры, финансовой модели и договора.
        </p>
        <Link href="/contacts" className="inline-flex rounded-full bg-gradient-to-r from-violet-600 to-cyan-600 px-7 py-3 text-sm font-semibold text-white">Связаться с командой</Link>
      </div>
    </main>
  )
}
