import Link from "next/link"

export default function TariffsAndConditionsPage() {
  return (
    <main className="mx-auto max-w-4xl px-6 py-24">
      <Link href="/" className="text-sm text-gray-400 hover:text-white">← На главную</Link>
      <div className="mt-8 rounded-xl border border-amber-500/30 bg-amber-500/5 p-6">
        <p className="text-sm font-semibold text-amber-300">Коммерческие условия находятся в подготовке</p>
        <p className="mt-2 text-sm leading-relaxed text-gray-300">
          StartTechPro использует проектную модель оказания услуг. До начала работ стороны согласуют техническое задание,
          состав результата, этапы, стоимость, сроки, порядок оплаты, критерии приёмки и условия сопровождения.
        </p>
      </div>
      <h1 className="mt-10 text-3xl font-bold text-white">Порядок работы и расчёта стоимости</h1>
      <div className="mt-8 space-y-6 text-sm leading-relaxed text-gray-300">
        <section>
          <h2 className="mb-2 text-lg font-semibold text-white">1. Диагностика</h2>
          <p>Уточняем бизнес-цель, пользователей, процессы, ограничения, данные и необходимые интеграции. Результат — краткое описание задачи и открытых вопросов.</p>
        </section>
        <section>
          <h2 className="mb-2 text-lg font-semibold text-white">2. Проектирование и оценка</h2>
          <p>Согласуем границы решения, архитектурный подход, этапы, риски, сроки, стоимость и критерии приёмки. Разработка начинается после письменного согласования объёма.</p>
        </section>
        <section>
          <h2 className="mb-2 text-lg font-semibold text-white">3. Разработка и контроль качества</h2>
          <p>Работа ведётся итерациями. AI-инструменты могут использоваться для ускорения анализа, проектирования и разработки, но не заменяют инженерную проверку и приёмку.</p>
        </section>
        <section>
          <h2 className="mb-2 text-lg font-semibold text-white">4. Внешние расходы</h2>
          <p>Домены, хостинг, лицензии, платные API и иные внешние расходы указываются отдельно. Они не подключаются и не списываются без предварительного согласования с заказчиком.</p>
        </section>
        <section>
          <h2 className="mb-2 text-lg font-semibold text-white">5. Сопровождение</h2>
          <p>Техническая поддержка, мониторинг, резервное копирование, время реакции и SLA определяются отдельным соглашением. Неподтверждённые уровни доступности не обещаются.</p>
        </section>
      </div>
      <div className="mt-10">
        <Link href="/contacts" className="inline-flex rounded-full bg-gradient-to-r from-violet-600 to-cyan-600 px-8 py-3 text-white">Запросить индивидуальную оценку</Link>
      </div>
    </main>
  )
}
