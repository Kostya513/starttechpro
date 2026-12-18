# CONNECTOR — аудит доменной модели, API и RLS

Версия: 0.2  
Дата: 18.12.2026  
Ветка: `connector/architecture-foundation`  
Статус: статический аудит исходного кода и миграций; внешняя БД не подключалась, production-код не изменялся.

## 1. Область и ограничения проверки

Проверены:
- все 24 обнаруженных API route handlers в `apps/portal` и `apps/internal`;
- middleware и server-side Supabase clients;
- миграции `001–016`, с углублённым чтением финансовых, административных и security migrations;
- критические маршруты проектов, provisioning, wallet, payments, refunds и webhook.

Проверка не доказывает фактическое состояние внешней БД, production env, PostgREST exposed schemas, runtime headers, branch protection или работу провайдера. SQL выводы основаны на миграциях в репозитории. Все пункты, требующие проверки на реальной среде, явно помечены.

## 2. Canonical Domain Map — существующая система

| Домен | Фактические сущности | Текущий владелец / граница | CONNECTOR mapping |
|---|---|---|---|
| Identity | `auth.users`, `profiles` | Supabase Auth + profile trigger; идентификатор UUID пользователя | Identity principal; legacy adapter, без миграции сейчас |
| Wallet & Finance | `user_wallets`, `wallet_transactions`, `payments`, `payment_refunds` | Финансовый контур; атомарные SQL RPC и service-role операции | Отдельный Billing/Finance bounded context; CONNECTOR только через scoped application port |
| Subscription | `subscriptions`, `subscription_history` | Подписки и периоды оплаты | Billing domain; не смешивать с CONNECTOR permissions или plans |
| Projects | `projects`, `project_versions` | Клиентские проекты; ownership через `user_id` | Существующий Project aggregate; Workspace связывается с ним, но не заменяет его |
| Analytics | `analytics_events`, `analytics_snapshots` | Проектная аналитика | Monitoring/Workspace read models; не считать telemetry execution |
| Operations | `tasks` | Задачи внутренней админ-панели | Legacy AdminTask; не переиспользовать под ConnectorTask |
| Agent history | `agent_executions` | Исторические записи запусков | Legacy execution history; мигрировать/сопоставлять только после установления происхождения и lifecycle |
| Audit | `audit_logs` | Административный аудит | Источник/legacy adapter для Audit service; проверить integrity и append-only semantics |
| Support | `support_tickets`, `contact_requests` | Поддержка и обращения | Отдельный Support domain |
| Partner | `partner_codes`, `partner_referrals` | Реферальная программа | Не смешивать с Agent/Integration registry |
| Investor / White-label | `platform_investors`, `project_investments`, `white_label_licenses` | Отдельные бизнес-домены; часть API feature-gated | Остаются отдельными доменами |
| Provisioning | поля инфраструктуры в `projects`; `packages/orchestrator/src/provisioner.ts` | Legacy orchestration/provisioning package | В будущем Project Provisioning capability через Integration adapters, не Core |
| CONNECTOR runtime | Нет canonical Task/Plan/Step/Attempt/Approval/Artifact/Device/Workflow/Memory schema в миграциях 001–016 | Не реализован | Новые сущности после contract design |

## 3. API inventory и фактическое поведение

### Internal surface — 6 маршрутов

| Route | Методы | Контроль доступа | Назначение / замечание |
|---|---|---|---|
| `/api/admin/agents` | GET | `requireAdmin` | Читает последние 500 `agent_executions`; это история, не runtime registry |
| `/api/admin/analytics` | GET | `requireAdmin` | Административная аналитика |
| `/api/admin/audit-logs` | GET | `requireAdmin` | Читает последние 500 audit records |
| `/api/admin/config` | GET | `requireAdmin` | Возвращает boolean-признаки конфигурации; не доказывает доступность провайдеров |
| `/api/admin/tasks` | GET, POST | `requireAdmin` | CRUD-заготовка AdminTask; POST проверяет title, но assignee/project/date требуют более строгой валидации |
| `/api/admin/users` | GET | `requireAdmin` | Агрегирует profiles, wallets, projects; выборки ограничены 500/10000, поэтому totals могут быть неполными |

### Portal surface — 18 маршрутов

| Route | Методы | Контроль / ограничения | Назначение / замечание |
|---|---|---|---|
| `/api/analytics/[id]` | GET | Auth + ownership project | Проектная аналитика |
| `/api/investor/stats` | GET | Auth + investor_id; feature disabled response | Инвесторская статистика |
| `/api/live-editor/versions` | GET | Auth + ownership project | История версий |
| `/api/notifications/welcome` | POST | Auth + delivery row/idempotency | Welcome notification delivery |
| `/api/orchestrator/provision` | POST | Auth + ownership + production fail-closed | Provisioning закрыт в production |
| `/api/partner/claim` | POST | Auth + active referral code + uniqueness | Реферальная привязка |
| `/api/partner/stats` | GET | Auth + feature flag | Партнёрская статистика |
| `/api/projects/[id]` | GET | Auth + ownership | Чтение проекта |
| `/api/projects/create` | POST | Auth + production fail-closed | Создание проекта и вызов mock/legacy provisioner только в разрешённом dev-режиме |
| `/api/projects/list` | GET | Auth + user_id filter | Список проектов пользователя |
| `/api/support` | GET, POST | Auth + user_id filter/insert | Тикеты поддержки |
| `/api/wallet/balance` | GET | Auth + user_id filter | Чтение кошелька; service client используется только после проверки user |
| `/api/wallet/topup` | POST | Feature flag + Auth + amount bounds + idempotency + provider verification | Self-service billing закрыт feature flag по умолчанию |
| `/api/wallet/transactions` | GET | Auth + user_id filter + pagination/type validation | История транзакций |
| `/api/white-label/stats` | GET | Auth + licensee_id; feature disabled response | White-label статистика |
| `/api/yookassa/create-payment` | POST | Feature flag + Auth + plan allowlist + idempotency + HTTPS return URL | Создание подписочного payment intent; billing disabled by default |
| `/api/yookassa/refund` | POST | Auth + confirmed email + ADMIN_EMAILS + Origin check + idempotency + provider reconciliation | Административный возврат |
| `/api/yookassa/webhook` | POST | Публичный вход; событие проверяется повторным authenticated GET к YooKassa API | Canonical provider verification + atomic settlement |

## 4. RLS и полномочия — подтверждённые выводы

### 4.1 Финансовые записи

Миграция 008:
- удаляет пользовательскую UPDATE policy на `user_wallets`;
- отзывает прямые INSERT/UPDATE права authenticated на `projects`, оставляя только ограниченный набор колонок для INSERT;
- отзывает прямые INSERT/UPDATE права authenticated на `payments`;
- отзывает прямые INSERT/UPDATE права authenticated на `support_tickets`, разрешая ограниченный INSERT;
- закрывает критические payment/wallet RPC от PUBLIC/anon/authenticated и выдаёт EXECUTE только `service_role`.

Это обязательные invariants для CONNECTOR: ни AI agent, ни Local Agent, ни workflow не должны получать прямой доступ к финансовым таблицам или обходить Billing application service.

### 4.2 Административные таблицы

Миграция 006 включает RLS на `tasks`, `agent_executions`, `audit_logs`, создаёт service-role policies. Admin API проверяет allowlist email через `requireAdmin` и только затем использует service-role client. В CONNECTOR эту схему нельзя расширять простым добавлением UI: требуются action-level permissions и audit actor context.

### 4.3 Legacy user ownership

Большинство пользовательских объектов связаны с `auth.users(id)` и `user_id`. Это не эквивалент Account/Tenant/Membership. Нельзя автоматически переименовать `user_id` в `account_id` или считать одного пользователя единственным владельцем будущего workspace.

Перед tenant/account migration нужен mapping:
- legacy user → principal;
- principal → account membership;
- resource owner → account/project/workspace ACL;
- financial owner → неизменяемая legacy user identity до отдельного финансового migration plan.

### 4.4 Audit function — security hardening candidate

В `006_admin_tables.sql` функция `log_audit_event(...)` объявлена `SECURITY DEFINER`, при этом в миграции не обнаружены явные `REVOKE EXECUTE FROM PUBLIC, anon, authenticated` и закрепление `search_path`. В PostgreSQL новые функции по умолчанию получают EXECUTE для PUBLIC, если это не изменено default privileges.

**Оценка:** потенциальная возможность подделки audit records через RPC и небезопасная зависимость от search_path. Фактическая эксплуатируемость зависит от PostgREST exposed schema, grants и runtime DB configuration — её нельзя подтвердить без проверки внешней БД.

**Решение:** до повторного использования audit function в CONNECTOR подготовить отдельную миграцию hardening: revoke PUBLIC/anon/authenticated; grant только доверенной роли при необходимости; установить безопасный search_path; валидировать actor identity внутри функции или передавать actor из доверенного backend; добавить тесты на отказ прямого вызова от anon/authenticated. Не менять эту миграцию в текущем аудите.

### 4.5 Wallet direct writes

Миграция 001 исторически создаёт UPDATE policy на кошелёк; миграция 008 её удаляет. Для целевой безопасности важен итоговый migration state, а не ранняя миграция. Проверить фактические table grants и RLS в staging до любого перехода инфраструктуры.

## 5. API и runtime риски, которые необходимо закрыть до production CONNECTOR

| ID | Наблюдение | Приоритет | Что требуется |
|---|---|---|---|
| API-01 | AdminTask POST использует ручную частичную валидацию; `assigneeId`, `projectId`, `dueDate` передаются без строгой schema validation | P2 | Ввести schema validation, UUID/date validation, ownership/existence checks |
| API-02 | Admin users API загружает до 10 000 wallets/projects, без полной pagination; агрегаты могут быть усечены | P2 | Server-side aggregate/count queries + cursor pagination |
| API-03 | Admin allowlist основан на email, а не устойчивых role/permission records | P1 для CONNECTOR permissions | Сохранить текущий guard как legacy; ввести RBAC/ABAC policy service и migration mapping |
| API-04 | Webhook не использует подпись уведомления как единственную гарантию, а запрашивает canonical object у YooKassa по TLS и проверяет ID/amount/currency/metadata | Design positive | Сохранить canonical fetch; добавить ingress rate limiting, payload size/timeouts, replay/observability tests |
| API-05 | Payment intent и refund RPC используют idempotency и row locks; settlement централизован в SQL | Design positive | Сохранить единый Billing boundary; не дублировать settlement в CONNECTOR |
| API-06 | Self-service billing и provisioning закрыты feature gates/fail-closed в просмотренных production paths | Design positive | Не снимать gates в рамках CONNECTOR integration |
| API-07 | Provisioning допускает повторный запуск состояний draft/failed/provisioning, но durable job lock, per-step idempotency и compensation не подтверждены | P1 до реального provisioning | Не запускать из автономного Orchestrator; добавить job aggregate, leases, idempotency и compensations |
| API-08 | Несколько API используют service-role client; безопасность зависит от явной auth + ownership проверки до каждого доступа | P1 | Ввести application services с scoped actor context; не передавать service client в agent/tools |
| API-09 | CONNECTOR не имеет общего API envelope, correlation ID, typed errors, request budget или versioned task contract | P1 | Утвердить API conventions и versioned internal contracts до runtime |
| API-10 | Нет единого доказуемого lifecycle для Task/Plan/Step/Attempt/Approval/Artifact | P0 для CONNECTOR Core | Спроектировать canonical task aggregate/state machine, не переиспользуя AdminTask |

## 6. Canonical CONNECTOR domain boundaries — предлагаемое целевое разделение

1. **Identity & Access** — Principal, Account, Membership, Session, Role, Permission, PolicyDecision. Legacy Auth adapter остаётся текущим.
2. **Projects & Workspace** — Project, Workspace, Artifact, ArtifactVersion, ResourceLink. Существующие `projects` и `project_versions` сохраняются и отображаются через mapping.
3. **Task Runtime** — Task, TaskRequest, ExecutionPlan, Step, Attempt, Checkpoint, TaskEvent, Result. Отдельно от AdminTask.
4. **Agent Catalog** — AgentDefinition, AgentVersion, Capability, ToolBinding, ModelPolicy, BudgetPolicy.
5. **Model Routing** — Provider, Model, CapabilityProfile, RoutingPolicy, ProviderCredentialRef, UsageRecord.
6. **Policy & Approvals** — ActionRequest, PermissionGrant, Approval, PolicyDecision, Revocation.
7. **Integrations** — IntegrationDefinition, Connection, ScopeGrant, CredentialRef, HealthState, Invocation.
8. **Device & Local Runtime** — Device, DeviceIdentity, AgentInstallation, DeviceCapability, Command, CommandReceipt, DeviceSession.
9. **Automation** — WorkflowDefinition, WorkflowVersion, Trigger, WorkflowRun, Schedule, RunEvent.
10. **Memory** — MemoryItem, MemoryScope, Provenance, RetentionPolicy, ConsentRecord.
11. **Audit & Observability** — AuditEvent, Trace, Metric, Evidence, Incident.
12. **Billing** — остаётся самостоятельным существующим bounded context; AI/agents получают только application-level budget reservation/usage reporting ports, не SQL/DB credentials.

## 7. Требования к API contracts

Все новые CONNECTOR APIs должны иметь:
- versioned namespace (например, `/api/v1/connector`);
- authenticated Principal и явно вычисленный Account/Workspace scope;
- correlation/request ID и task/run IDs;
- Zod/JSON Schema validation на границе;
- typed error envelope с stable code, retryability и safe user message;
- idempotency key для mutating commands;
- explicit action permission + approval reference для consequential operations;
- audit event с actor, target, decision, tool, result, timestamp и trace;
- bounded request size, execution timeout, retry budget и pagination;
- запрет прямой выдачи service-role credentials/clients агентам, моделям и Local Agent;
- API-level contract tests и RLS/ownership tests.

### Предлагаемый Task API shape (концепт, не утверждённая реализация)

- `POST /api/v1/connector/tasks` — создать TaskRequest; не запускать необратимое действие до policy evaluation.
- `GET /api/v1/connector/tasks/{taskId}` — состояние, прогресс, approvals и summary.
- `GET /api/v1/connector/tasks/{taskId}/events` — event timeline/cursor.
- `POST /api/v1/connector/tasks/{taskId}/cancel` — cancellation request.
- `POST /api/v1/connector/tasks/{taskId}/approvals/{approvalId}` — explicit approve/deny с actor revalidation.
- `GET /api/v1/connector/artifacts/{artifactId}` — authorized artifact metadata/content handle.

Все пути — proposal для contract review, не действующие endpoints.

## 8. Последовательность безопасного проектирования

### C1 — Domain ownership & contracts
- Зафиксировать агрегаты и source-of-truth для каждой сущности.
- Составить mapping legacy → canonical без destructive migration.
- Определить account/tenant strategy и ownership rules.
- Согласовать API envelope, event envelope, IDs, errors, versioning.

**Gate:** нет двух владельцев одного финансового/проектного lifecycle; нет неоднозначного resource ownership.

### C2 — Security / policy / audit
- Threat model для prompt injection, tool misuse, confused deputy, cross-account access.
- Role/permission/action model и L1–L4.
- Approval lifecycle, expiry, one-time binding к exact action parameters.
- Hardening `log_audit_event` с проверками на прямой вызов.
- Audit append-only semantics и correlation.

**Gate:** отрицательные security tests проходят; агент не может расширить свои полномочия.

### C3 — Durable Task Runtime contract
- Task/Plan/Step/Attempt/Checkpoint/TaskEvent/Result state machine.
- Atomic transition rules, worker lease, cancellation, retry budget, deduplication.
- Outbox/inbox decisions только после выбора persistence/queue boundary.

**Gate:** state machine проверена на duplicate, concurrent transition, crash/restart, timeout и cancellation.

### C4 — Legacy adapter design
- Auth adapter поверх текущей Supabase Auth.
- Project adapter поверх текущих `projects`/versions.
- Billing port поверх существующих server RPC/application functions.
- AdminTask/AgentExecution read adapters без переопределения семантики.

**Gate:** regression tests подтверждают неизменность текущих сценариев.

### C5 — First integrated hybrid vertical slice
Первый рабочий сценарий StartTechPro должен пройти через общую экосистему: принять запрос в существующей поверхности → создать durable task → построить plan → выполнить разрешённое чтение → передать ограниченную typed command на paired Local Agent → выполнить безопасное Computer Use действие в одной выбранной desktop OS → создать/сохранить artifact → независимо проверить фактическое состояние, путь, содержимое и hash → показать общий timeline/evidence. Computer Use включён в первый рабочий срез, а не отложен за его пределы.

Ограничения: без финансовых операций, новых внешних сервисов, произвольного shell, destructive actions и критических внешних эффектов.

**Gate:** полный hybrid E2E, restart recovery, device revoke, local+central policy enforcement, audit trace, artifact verification и ownership tests.

## 9. Вопросы, которые нельзя решать предположениями

- D-01 согласовано: Personal Account каждому существующему пользователю; модель сразу поддерживает Organization Accounts, multi-membership и shared Workspaces. Детали физической реализации остаются предметом schema/RLS review.
- Где хранить artifacts: сначала существующее object storage окружение, локальный disk только в dev, либо позже выбранный Yandex storage adapter? Внешние сервисы сейчас не подключать.
- Какой desktop OS target выбрать для первого Local Agent — только после сравнительного spike.

Эти решения влияют на ключи, FK, RLS, API scope и миграции. Их нельзя скрыто зашить в первую схему.

## 10. Итог

- Найдены 24 API route handlers и классифицированы их основные trust boundaries.
- Зафиксирована существующая доменная карта.
- Подтверждены ключевые финансовые ограничения и feature gates.
- Выявлен audit function hardening candidate.
- Подтверждено отсутствие canonical CONNECTOR Task Runtime и account/device/workflow/approval model в миграциях 001–016.
- Production-код и миграции не изменялись.
- Внешняя инфраструктура и staging DB не подключались.

Canonical Domain Model и ADR-002 зафиксировали согласованную модель Personal Account, shared Workspace и первого hybrid vertical slice с Computer Use. Следующий инженерный артефакт: **CONNECTOR_HYBRID_VERTICAL_SLICE_IMPLEMENTATION_BLUEPRINT.md** — точные контракты, sequence, trust boundaries, candidate code touchpoints, CI gates, тестовая матрица и безопасный порядок реализации. Production-код и SQL migrations остаются неизменными до завершения этого плана и его технической приёмки.
