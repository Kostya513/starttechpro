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

No runtime or CI test is claimed as passed. GitHub reports no workflow runs/check-runs for the branch commit currently inspected.
