import Link from "next/link"

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-24">
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-6">
        <p className="text-sm font-semibold text-amber-300">Документ находится в подготовке и не является публичной офертой</p>
        <h1 className="mt-4 text-3xl font-bold text-white">Договорные условия StartTechPro</h1>
        <p className="mt-4 text-sm leading-relaxed text-gray-300">
          До начала платных работ стороны должны согласовать и подписать документ с достоверными реквизитами исполнителя,
          предметом договора, объёмом и результатом работ, стоимостью, сроками, этапами оплаты, порядком приёмки,
          правами на результаты интеллектуальной деятельности и условиями обработки персональных данных.
        </p>
        <p className="mt-3 text-sm leading-relaxed text-gray-300">
          На этой странице намеренно не публикуются неподтверждённые тарифы, сроки, гарантии доступности или реквизиты.
          Платежи и публичная регистрация будут включены после юридической проверки и заполнения документов.
        </p>
        <Link href="/contacts" className="mt-6 inline-flex rounded-full bg-gradient-to-r from-violet-600 to-cyan-600 px-7 py-3 text-sm font-semibold text-white">
          Связаться с командой
        </Link>
      </div>
    </main>
  )
}
