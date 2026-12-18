import Link from "next/link"

export default function PartnerPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-24">
      <div className="glass rounded-xl p-8 neon-border">
        <h1 className="mb-4 text-3xl font-bold text-white">Партнёрская программа</h1>
        <p className="mb-6 text-sm leading-relaxed text-gray-400">
          Программа находится в подготовке. Вознаграждения, условия начисления, выплаты, налоги и договорная модель
          должны быть согласованы до подключения участников. Сейчас мы не обещаем процент комиссии или автоматические выплаты.
        </p>
        <Link href="/contacts" className="inline-flex rounded-full bg-gradient-to-r from-violet-600 to-cyan-600 px-7 py-3 text-sm font-semibold text-white">Обсудить сотрудничество</Link>
      </div>
    </main>
  )
}
