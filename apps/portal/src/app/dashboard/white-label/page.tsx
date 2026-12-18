import Link from "next/link"

export default function WhiteLabelPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-24">
      <div className="glass rounded-xl p-8 neon-border">
        <h1 className="mb-4 text-3xl font-bold text-white">White-label решения</h1>
        <p className="mb-6 text-sm leading-relaxed text-gray-400">
          Самостоятельная покупка White-label лицензии и запуск отдельной копии платформы пока недоступны.
          Инфраструктура, изоляция арендаторов, лицензирование, сопровождение и SLA требуют отдельной проверки и согласования.
        </p>
        <Link href="/contacts" className="inline-flex rounded-full bg-gradient-to-r from-violet-600 to-cyan-600 px-7 py-3 text-sm font-semibold text-white">Обсудить индивидуальный формат</Link>
      </div>
    </main>
  )
}
