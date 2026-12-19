import Link from "next/link"

export default function NewProjectPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-24">
      <div className="glass rounded-2xl p-8 neon-border">
        <div className="mb-3 text-sm text-[#D4AF37]">Старт проекта</div>
        <h1 className="mb-4 text-3xl font-bold text-white">Сначала согласуем задачу и результат</h1>
        <p className="mb-6 text-sm leading-relaxed text-gray-400">
          Автоматическое создание и публикация проектов пока не включены: интеграции хостинга, DNS и выпуска
          проходят проверку. Мы не будем создавать фиктивный проект или списывать средства за неподключённую инфраструктуру.
        </p>
        <ol className="mb-8 list-decimal space-y-2 pl-5 text-sm text-gray-300">
          <li>Расскажите о бизнес-задаче и пользователях.</li>
          <li>Мы подготовим границы решения, этапы, сроки и смету.</li>
          <li>После согласования начнём работу и будем показывать проверяемые результаты.</li>
        </ol>
        <div className="flex flex-wrap gap-3">
          <Link href="/contacts" className="rounded-full bg-gradient-to-r from-violet-600 to-cyan-600 px-7 py-3 text-sm font-semibold text-white">Обсудить проект</Link>
          <Link href="/dashboard" className="rounded-full border border-white/15 px-7 py-3 text-sm text-gray-300">Вернуться в кабинет</Link>
        </div>
      </div>
    </main>
  )
}
