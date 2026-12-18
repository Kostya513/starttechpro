# StartTechPro — аудит концепции и готовности к рынку

Дата: 18 декабря 2026 г.  
Репозиторий: Kostya513/starttechpro  
Исходная ветка: ecosystem-v1  
Рабочая ветка: market-readiness/strategy-and-remediation  
Этап: статический аудит продукта, публичного обещания, коммерческой модели, архитектуры и launch blockers.  
Статус: первичный аудит завершён; требуется последующая реализация и runtime/production-проверка.

## 1. Резюме

Репозиторий описывает амбициозную экосистему цифрового производства: публичный сайт, клиентский портал, внутреннюю операционную панель, Supabase, биллинг и пакет оркестрации. Но текущее публичное обещание шире фактически реализованной системы. Критические производственные операции частично заменены mock-реализациями, интерфейсы содержат статические демонстрационные данные, а коммерческие и юридические тексты обещают функции и уровни сервиса, которые кодом и эксплуатационными доказательствами не подтверждены.

Наиболее жизнеспособный путь — начать с управляемой AI-усиленной цифровой студии: проектирование, разработка, тестирование, выпуск и сопровождение бизнес-систем. AI-агенты должны ускорять внутреннее производство; клиент покупает результат и ответственность, а не число агентов.

Текущий статус не соответствует заявлению «готовый продукт к выходу на рынок». До публичного платного запуска необходимы устранение security/payment blockers, сужение MVP, синхронизация коммерческих условий с реальным функционалом, правовая проверка, тестирование и эксплуатационная подготовка.

## 2. Сильные стороны

- Разделение на public web, customer portal и internal workspace.
- Выделение общей оркестрации в отдельный пакет.
- Использование TypeScript strict, Next.js, Supabase и миграций БД.
- Предусмотрены базовые сущности проектов, платежей, кошельков, подписок, версий, задач, агентов, аудита и поддержки.
- Есть попытка построить human-in-the-loop, журналирование и rollback.
- Существуют основы клиентского пути: регистрация, кабинет, проекты и биллинг.

Это хороший архитектурный эскиз, но не подтверждение production-readiness.

## 3. Критические концептуальные разрывы

### 3.1 Неясно, что именно покупает клиент

README и главная страница обещают «цифровую фабрику», платформу-оркестратор и полный автономный цикл от идеи до деплоя. Тарифы, оферта и клиентский портал одновременно описывают подписочный SaaS с кошельком, AI-токенами, хостингом и регистрацией доменов. Страницы Prompt Studio, партнёрства, инвестиций и White Label вводят marketplace/финансовые модели.

Это несколько разных продуктов с разными покупателями, циклами продаж, обязательствами и правовыми режимами. Их нельзя выводить на рынок одним неопределённым предложением.

### 3.2 Публичное обещание не подтверждено кодом

- Главная страница помечает Geopulse, BUILDVERSE и Prompt Studio как релизы v1.0 без ссылок на работающие демонстрации в карточках.
- Прогресс проектов SynergyMind и ConnectSphere отображается статическими процентами.
- Публичные страницы проектов содержат широкие утверждения о готовности, интеграциях, агентах, отраслевых стандартах и пилотах, не подтверждённые в просмотренном репозитории.
- Страница экосистемы говорит о пяти агентах, кодовая конфигурация содержит роли ANALYST, ARCHITECT, DESIGNER, COPYWRITER, DEVELOPER, QA, PUBLISHER (семь), а некоторые блоки сайта называют пять или шесть.
- В коде orchestrator вызов LLM заменён строковой симуляцией; mock-реализации Git, AI, hosting, DNS и уведомлений возвращают успех без внешнего действия.

Рекомендация: до подтверждения реальных кейсов и production-интеграций убрать формулировки «релиз», «готово», «работает 24/7», неподтверждённые проценты и гарантии. Разделить кейсы, пилоты и концепции.

### 3.3 Слишком широкий первый релиз

Одновременно заявлены custom software, AI app factory, marketplace, escrow, инвестиции, crowdfunding, revenue share, white-label, партнерская программа, хостинг, домены, аналитика и AI-token billing. Это чрезмерный scope для текущего уровня реализации.

Рекомендация: MVP — клиентская диагностика, согласование scope/сметы, delivery workflow, клиентский кабинет, QA/acceptance, controlled release и сопровождение. Остальное — отдельные фазы после подтверждения спроса.

## 4. Рыночная позиция

В 2026 году генерация приложений по текстовому запросу уже является сильным предложением Lovable, Replit, Bolt и других платформ. Поэтому StartTechPro не должен конкурировать только обещанием «напишите идею — AI создаст приложение».

Дифференциация должна быть в:
- решении реальных бизнес-процессов, а не только генерации UI;
- работе с legacy-системами и внешними интеграциями;
- проверке требований, архитектуры и безопасности;
- человеческой ответственности и приёмке;
- владении кодом и прозрачной передаче результата;
- эксплуатации, поддержке и дальнейшем развитии.

Рыночные ориентиры (публичные материалы, проверены 18.12.2026):
- Forrester, Agentic Development Platforms Vendor Landscape, Q3 2026: https://www.forrester.com/blogs/launching-the-agentic-development-platforms-vendor-landscape-q3-2026/
- Everest Group, Software Engineering Services: Time to Rethink the Portfolio Playbook, декабрь 2026: https://www.everestgrp.com/blogs/software-engineering-services-time-to-rethink-the-portfolio-playbook/
- Сравнение AI app builders (вторичный обзор, не первичный источник): https://lovable.dev/guides/bolt-vs-replit-vs-lovable

## 5. Коммерческая модель — противоречия

- Оферта обещает публикацию проекта до 15 минут после списания средств. Код не обеспечивает реальную production-оркестрацию, а hosting/domain APIs используют mock.
- В оферте указана стоимость публикации 1 389 ₽, но pricing calculator использует другие закупочные цены/наценки и отдельно тарифы хостинга/доменов.
- Планы подписки указаны как 9 900 / 29 900 / 99 000 ₽ в месяц в текстах, но объект PLANS и SUBSCRIPTION_PLANS хранят 9900 / 29900 / 99000 в единицах, трактуемых платежным кодом как копейки, то есть 99 / 299 / 990 ₽. Это потенциальная ошибка в 100 раз.
- Разные endpoints создают платежи разными способами и с разными payload/receipt-структурами.
- Не определены реальные квоты проектов, AI-лимиты, storage, поддержка, SLA, отмена/возврат, превышение лимитов и переменные инфраструктурные расходы.
- Обязательная подписка за вход в разработку неочевидна для заказчика custom software.

Рекомендация: проектная смета и этапные платежи за разработку; добровольное сопровождение; внешние расходы и AI — прозрачные согласованные лимиты. До финансовой сверки не публиковать текущие тарифы как утверждённые цены.

## 6. Технические launch blockers, обнаруженные статическим просмотром

### Критические

1. apps/portal/src/app/register/page.tsx: компонент помечен use client, но создаёт Supabase client с SUPABASE_SERVICE_ROLE_KEY прямо в клиентском коде. Service role secret нельзя передавать браузеру. Сохранение согласий должно выполняться серверным endpoint с проверкой сессии и фиксацией версии документов/времени/доказательства согласия.
2. apps/internal/src/middleware.ts: проверяет только факт аутентификации. Роль/allowlist администратора не проверяется; любой зарегистрированный пользователь потенциально может открыть внутреннюю зону.
3. apps/internal/src/app/api/admin/tasks/route.ts и agents/route.ts: используют service client без серверной проверки роли вызывающего пользователя. Middleware не заменяет авторизацию каждого API handler.
4. apps/portal/src/app/api/yookassa/webhook/route.ts: в комментарии прямо указано, что подпись/IP не проверяются; webhook принимает payment.succeeded и изменяет баланс.
5. Webhook не имеет видимой атомарной идемпотентной обработки события/платежа. Повторное уведомление может повторно начислить баланс.
6. supabase/migrations/001_financial_architecture.sql: политика Users update own wallet позволяет владельцу обновлять собственную строку кошелька, в том числе баланс и поля блокировки, если запрос идёт напрямую через Supabase.
7. apps/portal/src/app/api/projects/create/route.ts: создаёт ID вида proj_..., но projects.id в миграции 001 — UUID. Вставка может завершиться ошибкой; ошибка вставки лишь логируется, после чего продолжается provisioning.
8. packages/orchestrator/src/hosting.ts и src/domain.ts: production path всё равно возвращает mock API; внешние операции не исполняются.
9. packages/orchestrator/src/orchestrator.ts: callAgent возвращает симулированный текст, а не результат LLM. Human-review workflow имеет только локальное in-memory состояние и не является durable workflow.

### Высокий приоритет

- apps/portal/src/app/api/wallet/topup/route.ts: сумма принимается из тела запроса без строгой серверной схемы, верхнего лимита и привязки к разрешённым продуктам/ценам; idempotence key строится из Date.now().
- apps/portal/src/app/api/yookassa/create-payment/route.ts: type принимается от клиента, а amount для topup берётся из цены подписки; цена/назначение платежа не разделены должным образом.
- apps/portal/src/app/dashboard/new-project/page.tsx: клиент передаёт userId, хотя сервер обязан определять пользователя из сессии; стоимость 1 389 ₽ захардкожена.
- apps/portal/src/app/dashboard/billing/page.tsx: после ?success=true интерфейс показывает, что средства уже зачислены, хотя URL возврата не является подтверждением платежа.
- В миграциях для ряда таблиц присутствуют политики FOR INSERT/FOR UPDATE для владельца без детального ограничения полей и серверных бизнес-инвариантов. Требуется полный RLS-аудит.
- analytics_events собирает IP и user-agent; нужны минимизация, retention и законное основание.
- В legal/privacy.md утверждается, что хранение в Frankfurt/Warsaw соответствует требованиям локализации РФ. Такое утверждение нельзя считать верным без фактической схемы размещения и юридической проверки.
- Юридические документы содержат placeholders [ФИО], [номер], [адрес]; оферта содержит утверждения о НДС, SLA, фискализации, сроках хранения и правах, которые требуют проверки юристом/бухгалтером.
- Согласие на маркетинговую рассылку необязательно в UI, но регистрационный код сохраняет accepted_newsletter_at как null/дата. Нужно хранить версии документов, отдельные цели и события отзыва.
- Код содержит признаки статических демо-данных во внутренней панели; такие показатели нельзя выдавать за live-аналитику.

### Архитектура и качество

- Root package.json не содержит workspaces, хотя приложения зависят от @starttechpro/ui через wildcard, а управление монорепозиторием построено на Turbo. Нужно проверить воспроизводимость установки и корректно определить workspace package manager.
- Root tsconfig.json ссылается только на apps/web и packages/ui, не включает portal, internal и orchestrator как build references.
- В package scripts нет общего test script; в просмотренных manifests нет явной тестовой инфраструктуры.
- README.md описывает часть API и модулей, но не является актуальной спецификацией продуктовых обещаний.
- Не обнаружено подтверждённых GitHub Actions workflow runs/status checks для последнего commit (статусный endpoint вернул пустой список). Это не доказывает отсутствие workflow-файлов, но CI-проверки не подтверждены.
- В packages/orchestrator/src/provisioner.ts rollback в просмотренной части логирует операции, а не гарантирует реальные компенсационные действия.

## 7. Предлагаемая последовательность приведения в соответствие

### P0 — безопасность и финансовая целостность
- Удалить любой путь передачи service-role secret в клиентский bundle.
- Перенести фиксацию согласий в защищённый server endpoint.
- Ввести централизованную server-side проверку admin role для каждой internal страницы и API.
- Запретить прямое обновление баланса пользователем; все изменения — через атомарные серверные RPC/транзакции.
- Сделать webhook проверяемым, идемпотентным, атомарным и сверять сумму/валюту/платёж с сохранённой записью.
- Исправить формат ID проектов и не игнорировать ошибку создания записи.
- Убрать ложное подтверждение платежа по redirect URL.

### P1 — продуктовая целостность
- Утвердить единое описание StartTechPro и основной сегмент клиентов.
- Убрать из основного предложения неготовые marketplace/investment/white-label функции.
- Синхронизировать роли агентов и их статусы.
- Убрать неподтверждённые кейсы, проценты, сроки и SLA.
- Переписать публичные страницы, тарифы, FAQ, онбординг и README в соответствии с MVP.
- Сформировать реальные пакеты услуг, сметы, этапы, критерии приёмки и сопровождение.

### P2 — реальный производственный цикл
- Реализовать или выключить AI provider adapter; mock должен быть только в development/test.
- Реализовать или выключить реальный hosting/domain/Git provisioning.
- Ввести durable job orchestration, очереди, retries, idempotency, audit, timeout и компенсационные действия.
- Добавить human review/approval и хранение артефактов в БД/Storage.
- Разделить preview и production deployment.
- Реализовать наблюдаемость, error reporting, backups и recovery.

### P3 — качество и эксплуатация
- Воспроизводимая установка монорепозитория.
- CI: lint, typecheck, unit/integration tests, build, migration checks, dependency/security scanning.
- E2E критических сценариев: signup, consent, login, create project, quote approval, payment, webhook, refund, admin access, deployment.
- Load/performance, accessibility, backup restore, incident drills.
- Документы privacy/offer/cookies/terms пройти юридическую проверку для конкретной страны, юрлица, места хранения данных и платёжной модели.

## 8. Что нельзя честно объявить готовым на основании одного репозитория

Нельзя подтвердить: product-market fit, спрос, продажи, production deployments, фактическое размещение БД, географию персональных данных, реальное исполнение платежей, SLA, uptime, backup/restore, юридическую допустимость инвестиционных и escrow-схем, или то, что публичные кейсы реально работают.

Для этого нужны внешние доказательства: клиентские интервью и платные пилоты, конфигурации инфраструктуры, результаты CI, runtime-тесты, мониторинг, юридическая проверка и реальные acceptance records.

## 9. Стратегическое решение

Рекомендуемая концепция закреплена в docs/PRODUCT_STRATEGY.md.

StartTechPro должен выйти сначала как управляемая AI-усиленная цифровая студия с клиентской платформой, а не как универсальный автономный SaaS/маркетплейс/инвестиционная экосистема. Это сохраняет амбицию и большую часть полезной архитектуры, но сокращает первый рынок до проверяемой услуги, которую можно качественно поставить и поддерживать.

## 10. Ограничения текущего аудита

Аудит основан на статическом просмотре исходников и документов через GitHub. Приложения не запускались, зависимости не устанавливались, сборка/тесты не исполнялись, Supabase и YooKassa не подключались, продакшен-среда не проверялась. Поэтому это обоснованный технический и продуктовый аудит репозитория, но не сертификат безопасности или подтверждение готовности к реальному запуску.


## 11. P0 remediation status — 18.12.2026

The first remediation batch has been committed to `market-readiness/strategy-and-remediation` and is available for review in draft PR #1.

Implemented in code:
- Internal middleware and each existing admin API route now require an explicit email allowlist via `ADMIN_EMAILS`; unset/empty configuration denies access.
- Browser registration no longer creates a service-role Supabase client. Signup metadata is consumed by the database trigger; consent timestamps are generated by PostgreSQL and document version fields are stored.
- Authenticated users no longer have direct UPDATE permission on wallet rows. Consent evidence columns are not user-editable.
- YooKassa payment creation stores pending payment records and validates top-up amounts on the server.
- Webhook handling retrieves canonical payment state from YooKassa, matches the provider payment to the stored user/amount/currency/type/plan, and invokes a service-role-only transactional RPC.
- The RPC locks the payment row and applies wallet/subscription changes and ledger entries in one database transaction, making repeated successful notifications idempotent for the same payment.
- Project creation now uses UUIDs consistent with the database schema and aborts if the project row cannot be inserted.
- Billing UI no longer treats the return redirect as proof of successful payment.

Still required before this can be considered closed:
- Set `ADMIN_EMAILS` in the deployment environment and verify administrator/non-administrator access.
- Apply migration 008 to a staging database, inspect grants/RLS/function ownership, and run rollback/recovery rehearsal.
- Run YooKassa test-shop scenarios including duplicate webhook, canceled, pending, wrong amount, wrong currency, wrong metadata and DB failure.
- Run dependency installation, lint, typecheck, test and production build for every workspace.
- Review all other service-role usages and all public write policies across every migration and API route.
- Confirm receipt/VAT/tax configuration with the merchant's accountant.
- Run a security review before production.

At the time of the initial audit, no runtime or CI test had been confirmed. Subsequent remediation work added CI and passed the current automated checks; this does not establish staging or production readiness.


## 12. Повторная проверка и результаты итерации 2

Дата обновления: 18.12.2026. Все изменения внесены в рабочую ветку `market-readiness/strategy-and-remediation`; основная ветка не менялась.

### 12.1. Дополнительные технические находки

1. **Production использовал mock-провайдеры.** Фабрики доменов/хостинга возвращали mock даже в production, а orchestrator генерировал фиктивный текст вместо LLM-вызова. Теперь production определяется по `NODE_ENV`; mock domain/hosting и simulated LLM в production завершаются явной ошибкой. Provisioner также блокирует production provisioning до появления реальных адаптеров, до списания средств.
2. **Финансовые списания были неатомарными.** Обновление баланса и запись ledger выполнялись раздельно. Добавлены service-role-only RPC для атомарного списания и пополнения, блокировка кошелька на время операции и idempotency key для повторных задач.
3. **Платёжный settlement не включал историю подписки и партнёрское вознаграждение.** Settlement YooKassa теперь проверяет соответствие сохранённого плана, записывает subscription history и, при наличии активного реферала, начисляет комиссию в той же транзакции.
4. **Реферальный путь был функционально неполным.** Код не принадлежал отдельной сущности партнёра, а привязка при signup могла потеряться при email confirmation. Миграция 009 добавляет стабильные partner codes, серверную атрибуцию из signup metadata и блокировку повторной привязки пользователя.
5. **Ограничение project column grants ломало старый create API.** API согласован с новыми правами: ID создаёт БД, клиент может вставить только пользовательские поля, lifecycle/deployment поля меняет только сервер.
6. **Публичная аналитика загружала массив событий.** Счётчики заменены на exact COUNT, период запроса валидируется, ошибки запросов не маскируются.
7. **История кошелька не ограничивала pagination.** Добавлены валидация limit/offset и whitelist типов транзакций.
8. **Поддержка и контакты.** Поля тикета ограничены, статус/приоритет задаются БД; контактная форма валидирует payload и сохраняет отметку согласия на обработку обращения.

### 12.2. Выравнивание публичного обещания с реальной поставкой

- Главная страница больше не объявляет концепции публичными релизами, не показывает неподтверждённые проценты прогресса и не обещает автономную работу пяти агентов.
- Страницы продуктов и процесса описывают компетенции и управляемую поставку, а не гарантированные технологические функции.
- Детальные страницы восьми продуктовых направлений маркированы как концепции/исследования.
- Убраны неподтверждённые фиксированные тарифы и заменены проектной моделью с индивидуальной сметой.
- Убраны публичные обещания инвестиционной доходности, долей, совместного владения IP, marketplace и автоматических партнёрских выплат.
- В кабинете отключены ссылки на неподготовленные инвестиционные, White-label, партнёрские и AI-editor сценарии; страницы модулей показывают честный статус.
- Самостоятельное создание проектов, self-service платежи и партнёрский кабинет закрыты в production до включения соответствующих проверенных функций.
- Регистрация закрыта feature flag по умолчанию; контактная форма также gated до подтверждения правовой модели обработки данных.
- Публичные страницы условий, политики и согласия больше не показывают фиктивные реквизиты как реальные; документы явно помечены как проекты, требующие проверки.

### 12.3. Инфраструктура качества

- Добавлены npm workspaces и TypeScript scripts для workspace packages.
- Конфигурация Turbo переведена на формат `tasks` для Turbo 2.
- Добавлен GitHub Actions workflow: install, typecheck, lint, build.

Наличие workflow не равно успешной проверке. Успешный GitHub Actions run подтверждён для текущего HEAD: установка зависимостей, TypeScript validation, unit tests, lint и production build прошли. Локальная сборка, runtime-тесты Supabase, применение миграций на staging и YooKassa-платежи не подтверждены.

### 12.4. Что всё ещё блокирует коммерческий запуск

**P0 — до публичной регистрации и обработки заявок**
- Указать фактическое юридическое лицо/ИП, регистрационные данные, адрес и контакт ответственного за данные.
- Провести юридическую проверку оферты, privacy policy, consent, newsletter, cookie/analytics и договорной модели.
- Подтвердить фактический регион основной БД, резервных копий, логов и subprocessors; проверить применимость требований локализации и трансграничной передачи.
- Отключить direct signup в настройках Supabase Auth до юридической готовности. Скрытый UI сам по себе не блокирует прямой вызов Supabase Auth API.
- Включать contact intake только после подтверждения правового основания и фактической конфигурации обработки.

**P0 — до приёма оплаты**
- Прогнать миграции 001–014 на staging и проверить grants, RLS, trigger functions, enum types, function ownership и обратимость релиза.
- Провести тестовую матрицу YooKassa, включая duplicate notifications, несовпадение суммы/валюты/metadata, отмену и сбой БД.
- Проверить фискализацию, НДС/ставку налога, режим налогообложения и тексты чеков с бухгалтером.
- Согласовать цену, объём услуги, этапы оплаты, возвраты и права на результаты работ.

**P1 — до self-service платформы**
- Реализовать реальные LLM, Git, hosting, DNS, SSL, monitoring и deployment adapters.
- Реализовать rollback/refund после частично выполненного provisioning, а не только логирование шагов отката.
- Добавить интеграционные/E2E тесты для Supabase/RLS, платежей и пользовательских сценариев; расширить audit events для административных действий и проверить 2FA. Unit-тесты оркестратора уже добавлены в CI.
- Добавить lockfile и добиться воспроизводимой установки зависимостей.
- Подтвердить backup/restore, мониторинг, incident response и support process.

### 12.5. Текущий вердикт

**StartTechPro пока не готов к запуску как self-service AI-платформа с автоматическим производством, хостингом, кошельком и подписками.**

Реалистичный первый выход на рынок — ограниченный concierge pilot: индивидуальная диагностика, согласованная смета, ручное управление разработкой и QA, контролируемая передача результата. Даже этот пилот нельзя открывать для публичного сбора персональных данных и оплаты, пока не закрыты соответствующие юридические и инфраструктурные gates.

Это статический аудит исходников и внесённых изменений. Он не заменяет юридическое заключение, независимый security audit, тестирование на staging и подтверждённые CI/runtime результаты.


Дополнение к итерации 2: добавлена миграция 010 и защита endpoint приветственных уведомлений от повторного вызова, чтобы авторизованный пользователь не мог многократно инициировать Telegram-уведомления администраторам.


## 13. Итерация 3 — достоверность внутренней панели и операционных действий

Дополнительно выявлено и исправлено:

- Главная страница internal-панели показывала статические показатели, не связанные с БД. Заменена на фактические задачи, запуски агентов и audit logs из защищённых API.
- Страница аналитики импортировала service-role analytics module в client bundle и показывала расчётный MRR как фактическую выручку. Аналитика перенесена в server-side admin API, модуль помечен server-only; выручка считается по completed payments, MRR отдельно обозначен как оценка.
- LTV, churn и retention удалены из панели до появления достоверной когортной модели.
- Список пользователей был демонстрационным. Теперь он получает профили, кошельки и число проектов из БД через requireAdmin API.
- Настройки провайдеров были фиктивной формой сохранения. Теперь панель показывает только наличие переменных и реальное состояние feature flags, не раскрывая секреты и не заявляя о готовности адаптеров.
- Удалены неработающие элементы управления, включая фиктивное создание задач и экспорт аудита.
- Welcome notification endpoint теперь допускает только одну попытку запуска на аккаунт, чтобы его нельзя было использовать для многократной рассылки уведомлений администраторам.
- Добавлена защита от циклических реферальных связей.
- Для локального mock provisioning теперь требуется явный `ALLOW_MOCK_PROVISIONING=true`; в production mock-операции недоступны.
- Платёжные endpoints требуют явного `ENABLE_SELF_SERVICE_BILLING=true` в любой среде, подтверждённый email, HTTPS URL возврата и явно заданный налоговый код.
- Удалены неиспользуемые LangChain зависимости до фактической реализации LLM adapter; это также устраняет конфликт peer dependencies при установке.

### Проверка CI

Первый GitHub Actions запуск выявил конфликт peer dependencies при `npm install`, связанный с неиспользуемым `@langchain/community`. Неиспользуемые LangChain зависимости удалены до реализации реального AI adapter.

**Последний подтверждённый CI HEAD `f023124787043f9f67c5647d39998edffa859622`:**
- npm install — passed;
- TypeScript validation — passed;
- Vitest unit tests — passed;
- ESLint — passed;
- production build для web, portal и internal — passed.

В build присутствует non-blocking warning от Supabase SSR dependency (`process.version` в Edge Runtime); сборка завершается успешно. Staging/RLS/payment/runtime проверки не выполнялись.

### Оставшиеся технические ограничения

- Нет committed npm lockfile; установка пока не воспроизводима между сборками.
- Добавлены unit-тесты для финансовых расчётов, чистых функций Live Editor и provisioner helpers; они проходят в CI. Интеграционные/E2E сценарии, SQL/RLS и платежные runtime-тесты ещё не реализованы.
- SQL миграции 008–010 не были применены и проверены на реальной staging БД.
- Server-side rate limit контактной формы реализован миграцией 011 (5 обращений за 10 минут по HMAC-хешу IP); перед production требуется применить и проверить миграцию на staging, а также проверить доверенность proxy IP headers.
- Backup/restore, реальный мониторинг, incident response и rollback/refund после частичного provisioning не подтверждены.


Итерация 3 — дополнительная защита публичной формы: миграция 011 добавляет атомарный rate limit (5 запросов за 10 минут на хешированный IP), а API хранит только HMAC-хеш адреса и отклоняет превышение лимита. Honeypot остаётся дополнительным, но не единственным механизмом защиты.


## 14. Итерация 4 — серверные границы и проверка сборки

- Browser Supabase clients вынесены в клиентские модули без `next/headers`; серверные session/service-role клиенты вынесены в отдельные server-only модули для portal и internal.
- Auth callback переведён на server-only Supabase helper.
- Прямые authenticated INSERT/UPDATE/DELETE для проектов и финансовых таблиц отозваны; проект создаётся серверным API после проверки сессии.
- Исправлены несовместимости типов в partner, wallet, analytics и middleware коде, а также добавлены тесты для pure helper функций.
- Актуальная CI-проверка прошла: install, typecheck, unit tests, lint и production builds.
- Миграции 008–014 всё ещё требуют отдельного применения и проверки на реальном staging; успешный build и локальный PostgreSQL smoke test не подтверждают фактическую схему Supabase, grants, Auth triggers, RLS-поведение и интеграцию YooKassa.


## 12. Payment intent hardening — implementation in progress

- Payment creation must first persist a local pending intent with a per-user idempotency key.
- The same stable provider idempotence key is reused for every YooKassa retry; the key is derived from the user, payment type and client key.
- Provider payment IDs and redirect URLs are linked to the durable intent after provider creation.
- If that linkage fails, a later webhook can recover the intent using the payment intent key echoed in canonical YooKassa metadata, after checking user, amount, currency, payment type and plan.
- Amount conversion is performed using integer minor units and decimal-string parsing rather than floating-point rounding.
- Cancellation and waiting-for-capture webhook updates are checked for database errors; a persistence failure returns a retryable server error.
- Self-service billing remains disabled by default. The corrected plan amounts do not constitute approval to enable billing or publish those prices.

This remediation is code-level only until migration 012 is applied and verified in staging, and the YooKassa test-shop matrix passes.


## 13. Payment and refund hardening — implementation status

- Payment intents are persisted before provider calls. Client keys are scoped per user and provider keys are deterministic; linked payments are retrieved rather than recreated, and unlinked intents are not retried beyond a conservative provider-idempotency window.
- Webhooks verify canonical YooKassa payment/refund objects. A failed local provider-ID link can be recovered from provider metadata; refunds initiated in the merchant cabinet can be recorded through the same settlement path.
- Refund intents reserve the refundable remainder under a row lock. Full and partial refunds settle atomically and idempotently; wallet top-up refunds debit available funds and create non-spendable debt for any shortfall; future credits repay that debt before becoming spendable.
- Subscription refunds reverse partner commissions proportionally and cancel only the subscription period linked to the refunded payment. Partial refunds include the configured fiscal receipt; full refunds rely on the original receipt. The billing history displays refunds as debits and exposes outstanding refund debt.
- Migration 013 backfills provider success evidence for legacy completed payments and links matching active subscriptions to their latest completed payment.
- Migration 014 persists YooKassa fiscal receipt registration state independently from refund settlement status.
- The admin refund endpoint is restricted to the exact `ADMIN_EMAILS` allowlist, checks same-origin browser requests, and records the initiating and retrying administrator IDs in refund metadata. Self-service billing remains disabled by default.

These are repository-level changes only. Migrations 012–016 have not been applied to a real Supabase staging project, no YooKassa merchant test-shop payment/refund cycle has been executed, and no real Supabase concurrency test has been run. Those remain release gates.


## 14. Reproducible dependency installation

- Generated and committed the npm workspace lockfile at the repository root.
- CI pins npm 10.0.0 to match the root `packageManager` declaration and installs with `npm ci`, not a floating `npm install`.
- The committed lockfile was generated with lifecycle scripts disabled; future dependency updates must regenerate and review the lockfile before changing the manifests.

The lockfile is committed and CI uses `npm ci`; dependency updates must regenerate and review the lockfile in a trusted development workflow. No privileged pull-request workflow writes to the repository. Production dependency scanning and periodic update policy remain release-maintenance tasks.


## 15. YooKassa refund receipt status

- Partial refunds send a receipt object; full refunds omit it, matching YooKassa's documented 54-FZ receipt flow.
- Persist the provider's `receipt_registration` state separately from the money-transfer status because a refund can be financially successful while receipt registration still needs follow-up.
- A canceled receipt registration is surfaced to the admin caller and logged as a manual fiscal follow-up requirement.
- The local PostgreSQL smoke test verifies the receipt status remains independently auditable after refund settlement.

Source: YooKassa receipt guidance, checked 18.12.2026: https://yookassa.ru/developers/payment-acceptance/receipts/54fz/yoomoney/refunds


## 16. Refund debt ledger separation and subscription amount consistency

- Migration 015 adds the dedicated `refund_debt_repayment` transaction type. Provider refund transfers remain recorded as `refund`; future wallet credits that repay a refund shortfall are recorded separately and cannot inflate refund totals.
- Wallet history API, portal labels and orchestrator transaction types expose the new ledger category.
- Subscription renewal amounts in the orchestrator now use the same minor-unit values as portal plan definitions (9,900 / 29,900 / 99,000 RUB represented as 990,000 / 2,990,000 / 9,900,000 kopecks).
- Unit tests assert the canonical minor-unit subscription values. SQL smoke tests assert both the debt-repayment amount and that the original refund ledger remains exactly equal to the provider refund amount.

These changes are repository-level only. Migration 015 is exercised by the PostgreSQL CI smoke test; it has not been applied to a real Supabase staging project. Self-service billing remains disabled by default.


## 17. Runtime and fiscal receipt semantics

- CI and the repository runtime floor now use Node.js 22, matching the engine requirement of the resolved Supabase JS packages in the committed lockfile. The previous Node.js 20 install emitted EBADENGINE warnings.
- Migration 016 makes `full_refund` describe the current refund operation, while `cumulative_full_refund` describes whether the sum of refunds now returns the entire payment. Existing refund-intent metadata is backfilled without losing the cumulative marker.
- The refund API decides whether to send receipt data from the amount of the current refund operation versus the original payment amount. It no longer relies on a cumulative marker that could incorrectly classify the final partial installment as a full refund.
- Unit tests cover full versus partial operation classification; PostgreSQL smoke tests cover the final partial installment and a one-shot full refund.

Official YooKassa 54-FZ guidance distinguishes full refunds (receipt data omitted) from partial refunds (receipt object required): https://yookassa.ru/developers/payment-acceptance/receipts/54fz/yoomoney/refunds
