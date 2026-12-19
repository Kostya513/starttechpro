# CONNECTOR — предварительный технический аудит разрыва с текущим кодом

Версия: 0.1  
Дата: 18.12.2026  
Ветка: `connector/architecture-foundation`  
Проверенная вершина ветки: `d6dc96d00f0dbf14a81235ca727c4cfd1aebdee0`  
Базовый код: `f389ea58ead0473652b1361253a689ea38b5cfb6`  
Статус: предварительный статический аудит; production-код не изменялся.

## 1. Резюме

CONNECTOR должен быть интегрирован в существующий StartTechPro как общий application/control layer. Текущая кодовая база уже содержит полезные доменные и инфраструктурные заделы, но не содержит реализованного универсального CONNECTOR runtime.

Фактическая структура:
- `apps/web` — публичная поверхность;
- `apps/portal` — клиентская поверхность и API проектов, кошелька, поддержки, уведомлений и платежей;
- `apps/internal` — внутренняя административная поверхность;
- `packages/orchestrator` — смешанный пакет orchestration, billing, provisioning, hosting/domain;
- `packages/ui` и `packages/config` — общие пакеты;
- `supabase/migrations` — текущая схема данных, включая финансовый контур и RLS.

**Главный вывод:** не следует создавать новый автономный CONNECTOR backend рядом с текущим приложением. Необходимо выделить доменные/application boundaries внутри существующего monorepo, постепенно перевести существующие поверхности на общие contracts и отделить старые адаптеры от целевого ядра.

## 2. Критерии статусов

- **Implemented** — поведение реально реализовано, сохраняет состояние и подтверждается тестами/интеграцией.
- **Partial** — часть поведения существует, но отсутствуют важные свойства или полный lifecycle.
- **Scaffold / UI-only** — типы, конфигурации, экран или заглушка без подтверждённого runtime.
- **Legacy** — существующая реализация сохраняется как действующий/исторический домен, но не является целевой архитектурой.
- **Absent** — реализация не обнаружена в просмотренных каталогах и файлах.
- **Not verified** — для вывода необходим более широкий аудит или реальная среда.

Наличие интерфейса TypeScript, страницы UI, таблицы БД или теста вспомогательной функции само по себе не доказывает наличие production-capability.

## 3. Матрица CONNECTOR → текущий код

| Подсистема | Текущие точки кода | Статус | Фактический разрыв | Целевое решение |
|---|---|---|---|---|
| CONNECTOR CORE | `apps/*`, `packages/orchestrator/src` | Absent | Нет единого task lifecycle, application service layer, event model и общего контекста корреляции | Ввести Core как доменный/application слой, не отдельное приложение |
| AI ENGINE | `packages/orchestrator/src/orchestrator.ts` | Scaffold | Нет intent pipeline, context policy, decomposition engine и result evaluator; `callAgent` — dev mock, production закрыт ошибкой | Реализовать отдельные сервисы intent/context/planning/evaluation |
| MODEL ROUTER | `packages/orchestrator/src/interfaces.ts`, `types.ts`, `agents.ts` | Scaffold | Есть общий `IAIProvider` и перечисление провайдеров, но нет реальных provider adapters, capability registry, policy-aware routing, fallback и metering | Ввести ModelProviderPort, registry, policy-based router и contract tests |
| ORCHESTRATOR | `packages/orchestrator/src/orchestrator.ts` | Partial / demo | Последовательная цепочка; singleton; состояние и Map-память в RAM; нет durable state, retry budget, checkpoints, cancellation, parallel graph и recovery | Заменить orchestration ядро на durable state machine поверх Repository/Queue ports |
| AGENT MANAGEMENT | `agents.ts`, `apps/internal/.../api/admin/agents` | Scaffold / read-only history | Роли и prompt presets статичны; admin endpoint читает `agent_executions`, но это не registry версий, tools, grants и runtime | Сохранить presets как seed; добавить versioned agent registry, tool schemas, ceilings, budgets и run lifecycle |
| COMPUTER USE | Просмотренные каталоги | Absent | Не обнаружены local runtime, screen/UI inspection, input/file/browser controllers или verifier | Реализовать Local Agent + Computer Use как внутренний capability-контур StartTechPro, с общей identity/task/policy/audit; включить минимальный безопасный сценарий в первый hybrid vertical slice |
| DEVICE MANAGEMENT | Просмотренные каталоги и миграции 001–016 | Absent | Нет pairing, device identity, heartbeat, capabilities, revoke и command delivery | Device Registry + outbound gateway + typed command protocol |
| INTEGRATIONS | `interfaces.ts`, `domain.ts`, `hosting.ts`, `mock-apis.ts` | Partial / legacy scaffold | Есть интерфейсы и mock-адаптеры доменов/хостинга; нет подтверждённых production adapters и общего manifest/scopes/revoke lifecycle | Ввести IntegrationPort и manifests; старые domain/hosting adapters изолировать |
| AUTOMATION | Просмотренные каталоги | Absent | Нет versioned workflow definitions/runs, triggers, branches, approvals и replay protection | Строить после durable task runtime, на его execution primitives |
| WORKSPACE | `apps/portal/src/app/dashboard`, projects API, `projects` schema | Partial | Есть клиентский кабинет и проекты; нет общего workspace/files/artifacts model, versioning, provenance и local references | Эволюционировать существующий portal/project domain в Workspace, не заменять его |
| MEMORY | `orchestrator.ts` | Scaffold | Только локальные Map; нет persistence, provenance, scope, retention, consent или inspect/export/delete | Ввести scoped Memory service после Identity/Workspace/Policy contracts |
| SECURITY | middleware, `admin-auth.ts`, Supabase RLS, migrations 008–016 | Partial / legacy | Есть auth, admin allowlist и усиленный финансовый контур; нет универсальных action grants, approvals, device policy и emergency stop | Сохранить текущие auth/RLS/finance invariants; добавить Policy/Approval/Audit services |
| MONITORING | `apps/internal/src/app/orchestrator/page.tsx`, admin APIs, `audit_logs` | Partial | Экран показывает исторические строки `agent_executions`; нет distributed traces, task timeline, queue/device/provider health и доказательств postcondition | Построить monitoring на событиях реального runtime, не на UI-агрегациях |
| USER INTERFACE | `apps/web`, `apps/portal`, `apps/internal`, `packages/ui` | Implemented surfaces / CONNECTOR UI absent | Три поверхности уже существуют, но CONNECTOR task composer, approvals, devices, integrations и unified monitoring отсутствуют | Сохранить три поверхности; внедрять общие CONNECTOR capabilities по ролям и контекстам |

## 4. Критические архитектурные наблюдения

### 4.1 Смешение доменов в orchestrator package

`packages/orchestrator` одновременно содержит:
- агентскую последовательность;
- billing/wallet operations;
- project provisioning;
- домены/DNS;
- hosting/deployment;
- прямой Supabase service client.

Например, `provisioner.ts` импортирует `checkBeforePublish`, `deductFromWallet`, доменные и hosting-функции и `createServiceClient`. Это создаёт сильную связность между исполнением проекта, финансами, провайдерами и хранилищем.

**Решение:** не переносить этот пакет целиком в CONNECTOR Core. Разделить по bounded contexts: Projects/Provisioning, Billing, Intelligence/Orchestration, Integrations. Сначала определить contracts и зависимости; перемещать код только после тестов совместимости.

### 4.2 Provisioning нельзя считать действующим runtime

В `provisioner.ts` production-ветка явно отключает автоматическое развёртывание. В локальном mock-пути отдельные шаги помечаются завершёнными без реального внешнего действия; rollback-функция в просмотренном коде записывает сообщения в лог, но не выполняет фактическую компенсацию внешних эффектов.

**Решение:** сохранить fail-closed поведение. Не подключать provisioning к автономному CONNECTOR и не отображать его как реальную capability до появления настоящих adapters, durable step state, идемпотентности, компенсаций и E2E-приёмки.

### 4.3 Существующая авторизация — важный legacy boundary

Portal и Internal используют `@supabase/ssr`, Supabase Auth и отдельные server/service clients. Internal дополнительно проверяет `ADMIN_EMAILS` на сервере. Финансовые RPC и RLS усилены отдельными миграциями.

**Решение:** не заменять авторизацию в рамках создания CONNECTOR Core. Ввести IdentityPort/AuthorizationPort и временный legacy adapter поверх текущего механизма. Смена Identity Provider и перенос пользователей/сессий — отдельный ADR и миграционный проект.

### 4.4 Текущая модель данных не равна целевой модели CONNECTOR

В существующей схеме уже есть users через `auth.users`, profiles, projects, wallets, transactions, payments, tasks, agent_executions и audit_logs. В просмотренных миграциях не обнаружена полноценная универсальная модель Account/Membership/Workspace/Device/ExecutionPlan/Approval/Integration/Artifact/Memory.

Большая часть доменных объектов исторически привязана к `user_id`. В CONNECTOR потребуются account/tenant scope и membership semantics, но добавлять их без анализа всех RLS policies и финансовых FK нельзя.

**Решение:** сначала canonical domain model и mapping; затем отдельные миграции с backfill, constraint validation, RLS tests и rollback strategy. Никаких массовых переименований или удаления старых таблиц.

### 4.5 Административные Tasks и Agent Executions не являются CONNECTOR runtime

`tasks` — операционные задачи панели; `agent_executions` — журнал запусков агентов. Admin API предоставляет CRUD/чтение для этих таблиц. Это полезные существующие домены и источники наблюдаемости, но их семантика не покрывает durable task orchestration, attempts, approvals, checkpoints и artifacts.

**Решение:** не переиспользовать таблицу `tasks` под новое значение без миграционного дизайна. Сопоставить AdminTask и ConnectorTask как разные агрегаты; при необходимости связать их явным relation.

### 4.6 CI не охватывает новую архитектурную ветку автоматически

Текущий workflow `.github/workflows/ci.yml` запускается на push в `ecosystem-v1` и PR, направленных в `ecosystem-v1`. Ветка `connector/architecture-foundation` не входит в push trigger. Успешный CI run 380 относится к базовому commit `f389ea58...`, а не к текущему CONNECTOR commit.

**Решение:** CI trigger для `connector/architecture-foundation` и PR этой ветки добавлен в `.github/workflows/ci.yml`; первый run должен быть проверен до runtime implementation. Release target не меняется, ветка не сливается. Каждый vertical slice должен иметь отдельные unit, contract, integration и E2E gates.

## 5. Интеграционные инварианты

1. `apps/web`, `apps/portal`, `apps/internal` остаются существующими продуктовым поверхностями.
2. Один canonical Task lifecycle; не создавать параллельные несвязанные task systems.
3. Billing, payment, refund и ledger остаются отдельным финансовым bounded context; CONNECTOR не может обходить его API.
4. Supabase остаётся legacy persistence/auth adapter до отдельного migration plan; не подключать новые внешние сервисы на этом этапе.
5. Яндекс — целевое направление инфраструктурного исследования, но не разрешение подключать сервисы или SDK.
6. Firebase не выбран.
7. Никакие credentials, облачные ресурсы или внешние интеграции не создаются в рамках этого аудита.
8. UI отображает только capability, подтверждённую работающим backend и наблюдаемыми доказательствами.
9. Все внешние эффекты проходят policy check, idempotency, audit и verification.
10. Не удалять и не переписывать существующий финансовый код без отдельного плана и регрессионных доказательств.

## 6. Рекомендуемая последовательность интеграции

### Этап A — Architecture contracts (до runtime)

- Зафиксировать bounded contexts и ownership существующих доменов.
- Определить canonical identifiers, account/tenant scope и связи legacy user_id.
- Спроектировать Task/Plan/Step/Attempt/Approval/Artifact/Event schemas.
- Описать IdentityPort, AuthorizationPort, RepositoryPort, QueuePort, RealtimePort, ModelProviderPort, IntegrationPort и DeviceGatewayPort.
- Зафиксировать error taxonomy, idempotency, event versioning, audit context и lifecycle transition rules.
- Добавить CI trigger для integration branch и минимальный contract-test harness.

**Gate:** контракты согласованы с текущими API/таблицами и не нарушают финансовые/RLS инварианты.

### Этап B — Core + legacy adapters

- Создать отдельные доменные/application модули без прямых SDK зависимостей.
- Реализовать Supabase legacy adapters только для уже существующих данных и авторизации.
- Ввести единый task service и state machine с тестовым repository adapter.
- Сопоставить текущие проекты и операционные задачи без семантического слияния.
- Добавить transactional outbox только после определения фактического storage/transaction boundary.

**Gate:** API portal/internal работают через application contracts; существующие сценарии проходят regression tests.

### Этап C — Durable orchestration

- Сохранение планов, шагов, попыток, checkpoint и terminal state.
- Worker/queue abstraction, retry policy, cancellation, dead-letter и recovery.
- Реальный model provider adapter только после отдельного выбора и настройки; не подменять mock успешным ответом.
- Usage/cost metering и hard budget enforcement без обхода Billing domain.

**Gate:** задача переживает restart, duplicate delivery не дублирует эффект, все результаты трассируются.

### Этап D — Workspace + artifacts + approvals + hybrid execution contracts

- Развивать существующие Project/Portal поверхности в общие Workspace capabilities StartTechPro, не создавая параллельный CONNECTOR Workspace.
- Добавить artifacts, versions, provenance, ACL, retention и approval records.
- Реализовать exact-action approval и серверную policy evaluation.
- Одновременно определить Device Identity, OS Adapter, Local Agent Gateway и typed Computer Use command contracts.

**Gate:** общие Task/Workspace/Policy contracts доказуемо поддерживают cloud и local execution targets; security boundaries и ownership tests проходят.

### Этап E — First hybrid vertical slice (Local Agent + Computer Use)

- Провести OS spike по security, accessibility APIs, packaging, update, signing и UX consent; выбрать один desktop target.
- Реализовать pairing, device identity, outbound command channel, локальную policy, typed file/UI operations и local verifier.
- Первый сценарий: общая задача StartTechPro → план → разрешённое чтение → локальное взаимодействие с UI/файлами в согласованной области → создание/сохранение артефакта → проверка фактического пути, содержимого и checksum → evidence и timeline.
- Terminal, произвольный shell, финансовые операции и критические внешние эффекты остаются выключенными.

**Gate:** полный hybrid E2E с реальным локальным устройством, проверкой файла, checksum, пути, содержимого, audit, revoke и emergency stop.

### Этап F — Integrations / Automation / multiplatform

Только после устойчивого Core/runtime и security baseline. Каждая интеграция и ОС получает отдельный adapter contract и acceptance suite.

## 7. Обязательные дальнейшие проверки

Этот документ — предварительный статический аудит выбранных центральных файлов, не исчерпывающий line-by-line аудит всего репозитория. До начала production-изменений дополнительно проверить:
- все RLS policies и SQL RPC privileges по таблицам users/projects/tasks/finance;
- все portal/internal API handlers на tenant ownership, schema validation, rate limits и audit;
- реальную семантику create/update project, billing and refund lifecycle;
- зависимости всех пакетов и server/client import boundaries;
- текущие CI jobs, branch protection и coverage;
- UI routes/components на mock metrics и не подтверждённые capabilities;
- все прямые Supabase imports и env references, включая scripts и deployment configuration.

## 8. Текущий результат и следующий шаг

- Архитектурная ветка и документы MTS проверены.
- Основные приложения, API-каталоги, orchestrator package, ключевые auth/billing/provisioning файлы и часть migrations просмотрены.
- Production-код не изменялся.
- CI run 380 подтверждён только на базовом commit `f389ea58...`; текущая docs-ветка отдельного CI результата не имеет.

**Следующий шаг:** завершить углублённый аудит RLS/API/финансовых связей и сформировать canonical domain map + ADR/contract plan. Только после этого — согласовать первый вертикальный срез и приступать к runtime-коду.
