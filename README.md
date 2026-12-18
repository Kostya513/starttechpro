# StartTechPro

**StartTechPro — AI-усиленная цифровая студия для проектирования, разработки и сопровождения бизнес-сервисов.**

Репозиторий содержит публичный сайт, клиентский портал, внутреннее рабочее пространство и заготовки оркестрации. Это активная разработка, а не подтверждённая production-ready платформа.

## Продуктовая модель

Первый коммерческий этап строится вокруг управляемой проектной поставки:

1. Диагностика бизнес-задачи.
2. Согласование scope, архитектуры, сроков, стоимости и критериев приёмки.
3. Разработка итерациями с AI-ускорением и человеческим review.
4. QA и приёмка.
5. Контролируемая передача и выпуск при наличии проверенной инфраструктуры.
6. Сопровождение по отдельному соглашению.

Публичные страницы описывают компетенции и концепции. Концептуальные проекты не являются подтверждёнными коммерческими релизами.

## Текущие ограничения

До отдельной реализации и проверки в production не включать:
- самостоятельное создание и развёртывание проектов;
- автоматическую регистрацию доменов и выпуск через Vercel/Cloudflare;
- AI-агентов, возвращающих демонстрационные ответы как реальные результаты;
- self-service пополнение кошелька и подписки;
- партнёрские выплаты, инвестиционные предложения и White-label лицензии;
- публичную регистрацию до заполнения и юридической проверки документов.

В production код намеренно блокирует mock-провижининг, mock-домены, mock-хостинг и симуляцию LLM. Отсутствие реальной интеграции должно приводить к явной ошибке, а не к фиктивному успешному результату.

## Архитектура monorepo

- `apps/web` — публичный сайт и первичный контакт.
- `apps/portal` — клиентский кабинет, финансовая история и поддержка.
- `apps/internal` — внутренняя операционная панель.
- `packages/orchestrator` — финансовая логика, provisioning-контракты, домены, hosting и AI orchestration.
- `packages/ui` — общие UI-компоненты.
- `packages/config` — общие конфигурации.
- `supabase/migrations` — последовательные миграции PostgreSQL и RLS.

## Технологический стек

- Node.js 22+, npm workspaces, Turborepo 2.
- Next.js 15, React 19, TypeScript.
- Supabase: PostgreSQL, Auth, RLS.
- YooKassa: платёжный адаптер (требует тестирования в merchant sandbox).
- Vercel / DNS providers: production adapters ещё не подключены.
- AI providers: интерфейсы оркестрации существуют, фактический вызов LLM в текущем orchestrator не реализован.

## Быстрый старт и команды

```bash
npm ci
npm run dev
npm run typecheck
npm run lint
npm run build
```

CI workflow находится в `.github/workflows/ci.yml`. Успешный запуск должен быть подтверждён в GitHub Actions; наличие workflow само по себе не является подтверждением успешной сборки.

## Переменные окружения

Общие:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — только server-side, никогда не использовать в браузерном коде.
- `ADMIN_EMAILS` — точный allowlist администраторов.

Платежи:
- `YOOKASSA_SHOP_ID`
- `YOOKASSA_SECRET_KEY`
- `YOOKASSA_VAT_CODE`
- `NEXT_PUBLIC_SITE_URL`

Для локальных тестов mock-провижининга требуется явный флаг `ALLOW_MOCK_PROVISIONING=true`. Никогда не устанавливайте его в production.

Feature flags, которые по умолчанию должны оставаться выключенными:
- `NEXT_PUBLIC_ENABLE_PUBLIC_REGISTRATION=true` — показать форму регистрации после юридической проверки. Дополнительно проверьте настройки Supabase Auth: скрытый UI не отключает прямую регистрацию через Auth API.
- `NEXT_PUBLIC_ENABLE_CONTACT_FORM=true` и server-side `ENABLE_CONTACT_INTAKE=true` — включить сбор обращений только после проверки оператора, правового основания, регионов хранения и обработчиков.
- `ENABLE_SELF_SERVICE_BILLING=true` — включить платежные endpoints только после проверки оферты, цен, чеков, возвратов и тестовых сценариев.
- `ENABLE_PARTNER_PROGRAM=true` — включить партнёрские коды и начисления только после отдельного договора, налоговой и payout-проверки.

## Административные возвраты YooKassa

Операция возврата доступна только аутентифицированным администраторам из точного allowlist `ADMIN_EMAILS`:

- `POST /api/yookassa/refund`
- Header: `Idempotency-Key` (16–64 символа).
- JSON body: `paymentId` (локальный UUID платежа), `amount` (целое число копеек), необязательный `reason`.
- Возврат резервируется в БД до вызова YooKassa; повтор запроса использует тот же ключ.
- Частичный возврат должен быть не меньше 1 ₽ и сопровождается фискальным чеком с `YOOKASSA_VAT_CODE` и email покупателя. Полный возврат использует исходный чек.
- При недостатке средств на кошельке возврат создаёт непогашаемый расходованием долг; будущие пополнения и комиссии гасят его до появления доступного баланса.

Не включать возвраты в публичный интерфейс до проверки кассовой схемы, налогового режима и полного тестового цикла в кабинете YooKassa.

## Миграции Supabase

Применять последовательно в staging, затем после проверки — в production:

1. `001_financial_architecture.sql`
2. `002_legal_compliance.sql`
3. `003_payments_subscriptions.sql`
4. `004_project_versions.sql`
5. `005_analytics.sql`
6. `006_admin_tables.sql`
7. `007_support_tickets.sql`
8. `008_security_payment_hardening.sql`
9. `009_partner_referral_attribution.sql`
10. `010_welcome_notification_idempotency.sql`
11. `011_contact_intake_rate_limit.sql`
12. `012_payment_intent_idempotency.sql`
13. `013_yookassa_refund_lifecycle.sql`
14. `014_yookassa_refund_receipt_status.sql`
15. `015_refund_debt_ledger_type.sql`
16. `016_refund_operation_receipt_semantics.sql`

Миграции 008–016 добавляют ограничения доступа к финансовым и проектным данным, атомарные операции кошелька, платёжный settlement, серверную атрибуцию рефералов, устойчивую регистрацию платёжных намерений с идемпотентностью, полный учёт возвратов, сторнирование партнёрских комиссий, погашение задолженности кошелька отдельный статус фискального чека возврата и раздельный учёт погашения задолженности от самого возврата и однозначную классификацию полного/частичного возврата для фискализации. Применять их к production можно только после staging-прогона, backup и проверки схемы/грантов.

## Release gates

- Заполнить реальные реквизиты оператора; удалить placeholders и тестовые идентификаторы.
- Провести юридическую проверку оферты, политики ПДн, согласий, cookie/analytics и платёжных условий.
- Подтвердить фактические регионы хранения основной БД, логов и резервных копий, а также основания передачи данных обработчикам.
- Отключить public signups в Supabase до готовности legal pack.
- Применить и проверить миграции 001–014 на staging.
- Прогнать YooKassa: success, canceled, pending, duplicate webhook, mismatch amount/currency/metadata, database failure, full/partial refund, refund receipt, external refund and wallet debt repayment.
- Подключить и проверить реальные LLM, hosting, DNS, deployment, monitoring, backup/restore adapters.
- Проверить изоляцию пользователей, admin allowlist, RLS и отсутствие service-role ключей в browser bundle.
- Запустить typecheck, lint, build и интеграционные тесты; проверить GitHub Actions.
- Подтвердить ручной delivery-процесс, критерии приёмки, поддержку и экономику проекта.

Подробности: `docs/SECURITY_DEPLOYMENT_CHECKLIST.md`, `docs/PRODUCT_STRATEGY.md`, `docs/MARKET_READINESS_AUDIT.md`.

**Статус:** подготовка к ограниченному управляемому пилоту. Не принимать оплату за автоматический self-service продукт до закрытия release gates.
