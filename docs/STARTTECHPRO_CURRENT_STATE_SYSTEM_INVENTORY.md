# StartTechPro — инвентаризация фактического состояния системы

**Дата среза:** 18 декабря 2026 г.  
**Репозиторий:** `Kostya513/starttechpro`  
**Аудируемая ветка:** `connector/architecture-foundation`  
**Commit:** `f4ea10ea7ea60730338004c010a40718843f883d`  
**Базовая ветка:** `ecosystem-v1`  
**Статус документа:** фактическая инвентаризация по исходному коду и документации; не является подтверждением production deployment или внешней инфраструктуры.

---

## 1. Цель и границы аудита

Документ фиксирует наблюдаемое состояние StartTechPro на указанном commit. Он отделяет:
- то, что присутствует в исходном коде;
- то, что описано в проектной документации;
- то, что частично реализовано или отключено;
- то, что не подтверждено исходниками либо требует внешней проверки.

Аудит выполнен статическим анализом дерева репозитория, исходников, миграций, package manifests и GitHub Actions. Приложения в рамках этой инвентаризации не запускались; внешняя БД, production, YooKassa merchant account, хостинг, DNS и сторонние провайдеры не проверялись.

## 2. Состояние Git и базовая структура

На момент среза:
- `ecosystem-v1` — default branch репозитория.
- `connector/architecture-foundation` — отдельная рабочая ветка; не слита в default branch.
- Сравнение веток показывает: CONNECTOR-ветка **ahead by 337 commits**, **behind by 0 commits** относительно `ecosystem-v1`; merge base — исходный commit `d7bca75a154b37de539e799d5b9df7c3b164d2f4`.
- HEAD CONNECTOR-ветки: `f4ea10ea7ea60730338004c010a40718843f883d`.
- Дерево CONNECTOR-ветки содержит 306 записей; дерево `ecosystem-v1` — 254 записи.

Следовательно, эти ветки нельзя считать взаимозаменяемыми снимками. Все дальнейшие выводы в этом документе относятся к CONNECTOR-ветке и не должны автоматически приписываться default branch.

### 2.1 Корневые каталоги CONNECTOR-ветки

| Путь | Наблюдаемое назначение |
|---|---|
| `apps/` | пользовательские и операционные поверхности |
| `packages/` | общая UI-библиотека, orchestrator, конфигурации |
| `supabase/` | SQL migrations и DB tests |
| `docs/` | продуктовая стратегия, аудиты, архитектурные решения и контракты |
| `legal/` | проекты юридических документов |
| `.github/workflows/` | CI workflow |
| root manifests | npm workspaces, Turbo, TypeScript, lockfile |

В CONNECTOR-ветке корневые `.eslintrc.json`, `package-lock.json` и каталог `docs/` присутствуют дополнительно по сравнению с корневым деревом default branch.

## 3. Продуктовые поверхности и пользовательские сценарии

Репозиторий содержит три Next.js-приложения. Это три интерфейсные поверхности одной системы, а не доказательство наличия трёх независимых продуктов.

### 3.1 `apps/web` — публичная поверхность

Обнаружено 21 page route:
- главная, about, ecosystem, products;
- contacts, blog и blog slug;
- pricing, partners;
- consent, privacy, terms, tariffs-and-conditions;
- восемь исследовательских страниц проектов.

Есть публичный API route `/api/contacts`.

Публичная продуктовая стратегия описывает StartTechPro как управляемую AI-усиленную цифровую студию: диагностика → согласование решения → итерационная разработка → QA/приёмка → выпуск/передача → сопровождение.

Восемь публичных проектных страниц маркированы как «Концепция / исследование», а не как подтверждённые коммерческие релизы:
- BUILDVERSE — концепция Construction OS;
- ConnectSphere — исследовательская концепция;
- Геопульс — концепция образовательной экосистемы;
- GreenPulse — исследовательская концепция;
- GrowEasy — исследовательская концепция;
- LearnSphere — исследовательская концепция;
- Prompt Studio — концепция B2B-заказа AI-решений, прямо не заявленная как действующий marketplace или платёжный протокол;
- SynergyMind — исследовательская концепция.

Наличие этих страниц подтверждает публичное описание направлений, но не наличие соответствующих рабочих приложений, backend-сервисов или коммерческих запусков.

### 3.2 `apps/portal` — клиентская поверхность

Обнаружено 16 page routes:
- login, reset, register;
- dashboard;
- billing и billing breakdown;
- new-project;
- profile, settings, notifications, support;
- investor, partner, white-label, live-editor.

Наблюдаемые клиентские функции и связанные API охватывают:
- авторизацию и клиентскую сессию;
- просмотр проектных записей;
- баланс и историю транзакций;
- обращения в поддержку;
- уведомления;
- проектные версии/live-editor;
- платежные, refund, subscription и partner flows.

Часть направлений присутствует как ограниченные/выключенные или неготовые сценарии. Само наличие страницы или API route не означает доступность функции в production. В частности, self-service billing, инвестиционные, white-label, partner и автоматическое provisioning направления имеют documented release gates и feature restrictions.

### 3.3 `apps/internal` — внутренняя операционная поверхность

Обнаружено 8 page routes:
- главная операционная панель;
- analytics;
- audit-log;
- kanban;
- login;
- orchestrator;
- settings;
- users.

Внутренние API:
- `/api/admin/agents`;
- `/api/admin/analytics`;
- `/api/admin/audit-logs`;
- `/api/admin/config`;
- `/api/admin/tasks`;
- `/api/admin/users`.

Внутренняя панель отображает операционные задачи, историю запусков агентов и audit records. `agent_executions` — журнал/история выполнений, а не доказательство наличия полноценного runtime registry или исполняющей агентной платформы. Таблица `tasks` используется как административные задачи и не является CONNECTOR Task Runtime.

## 4. Пакеты и backend/domain logic

### 4.1 `packages/orchestrator`

Пакет содержит:
- `orchestrator.ts` — цепочки производства и состояние orchestrator;
- `agents.ts` — конфигурации ролей и цепочек агентов;
- `types.ts` — роли, статусы, конфигурации, project context и chain steps;
- `billing.ts` — кошелёк, проверка/списание/пополнение и финансовые операции;
- `provisioner.ts` — последовательность подготовки проекта и инфраструктуры;
- `domain.ts` — доменные/DNS операции через provider interfaces;
- `hosting.ts` — hosting/deployment operations;
- `live-editor.ts`, `maintainer.ts`, `cache.ts`, `logger.ts`, `mock-apis.ts`, `supabase.ts`, `interfaces.ts`.

**Подтверждённое ограничение AI orchestration:** в `orchestrator.ts` метод `callAgent` является симуляцией в non-production и намеренно выбрасывает ошибку в production при отсутствии LLM provider. Конфигурации OpenAI/Anthropic/YandexGPT в enum/config не являются реальными подключёнными model adapters. Долгосрочная память сейчас представлена in-memory Map с комментарием о будущем pgvector, а не устойчивым пользовательским Memory service.

**Подтверждённое ограничение provisioning:** реальные production adapters доменов и hosting не настроены; mock domain/hosting допускаются только при явном локальном флаге и не используются как production success. В README прямо сказано, что production provisioning закрыт до реальных интеграций. Поэтому provisioning contracts/logic нельзя приравнивать к подтверждённому созданию доменов, DNS, SSL, hosting projects или deployment.

### 4.2 `packages/ui` и `packages/config`

- `packages/ui` содержит общие UI-компоненты: badge, button, card, glass-card, glass и barrel export.
- `packages/config` содержит package/TypeScript base configuration.
- Это shared packages, а не самостоятельные продуктовые сервисы.

### 4.3 Технологический baseline

Из package manifests и README:
- Node.js >=22;
- npm workspaces и npm lockfile;
- Turborepo 2;
- Next.js 15, React 19, TypeScript;
- Tailwind CSS 4;
- Zod;
- Supabase JS/SSR clients;
- Vitest в отдельных пакетах.

## 5. API inventory

На CONNECTOR-ветке обнаружено 25 route handlers: 6 Internal, 18 Portal, 1 Web.

### Internal — 6
| Route | Назначение по коду/пути |
|---|---|
| `/api/admin/agents` | история agent executions |
| `/api/admin/analytics` | административная аналитика |
| `/api/admin/audit-logs` | журнал аудита |
| `/api/admin/config` | административные config/feature flags |
| `/api/admin/tasks` | административные задачи |
| `/api/admin/users` | административный список/агрегация пользователей |

### Portal — 18
| Route | Назначение по коду/пути |
|---|---|
| `/api/analytics/[id]` | аналитика проекта |
| `/api/investor/stats` | investor stats |
| `/api/live-editor/versions` | версии проекта |
| `/api/notifications/welcome` | welcome notification delivery |
| `/api/orchestrator/provision` | project provisioning entry |
| `/api/partner/claim` | referral claim |
| `/api/partner/stats` | partner stats |
| `/api/projects/[id]` | project detail |
| `/api/projects/create` | project record creation |
| `/api/projects/list` | project list |
| `/api/support` | support tickets |
| `/api/wallet/balance` | wallet balance |
| `/api/wallet/topup` | wallet top-up |
| `/api/wallet/transactions` | transaction history |
| `/api/white-label/stats` | white-label stats |
| `/api/yookassa/create-payment` | payment intent creation |
| `/api/yookassa/refund` | administrative refund |
| `/api/yookassa/webhook` | provider webhook |

### Web — 1
| Route | Назначение по коду/пути |
|---|---|
| `/api/contacts` | public contact intake |

Этот inventory фиксирует наличие routes. Их фактические права, input validation, feature flags, ownership checks, idempotency и side effects должны оцениваться по отдельным route-level security tests и runtime evidence. Предыдущий документ `CONNECTOR_DOMAIN_API_SECURITY_AUDIT.md` содержит более детальный аудит API/RLS.

## 6. Данные и база данных

### 6.1 Текущие миграции

В CONNECTOR-ветке обнаружено 16 последовательных SQL migrations.

| Migration | Основные сущности/изменения |
|---|---|
| 001 | user_wallets, wallet_transactions, projects, partner_referrals, project_investments, platform_investors, white_label_licenses, subscription_history |
| 002 | profiles, signup profile trigger |
| 003 | payments, subscriptions |
| 004 | project_versions |
| 005 | analytics_events, analytics_snapshots, track_event |
| 006 | tasks, agent_executions, audit_logs |
| 007 | support_tickets, contact_requests |
| 008 | security/payment hardening; atomic wallet/payment RPC |
| 009 | partner_codes, referral attribution/guards |
| 010 | welcome_notification_deliveries |
| 011 | contact_intake_limits |
| 012 | payment intent idempotency additions |
| 013 | payment_refunds, refund lifecycle, wallet debt and repayment functions/triggers |
| 014 | refund receipt status |
| 015 | refund debt ledger type/repayment adjustment |
| 016 | refund operation receipt semantics |

### 6.2 Фактические домены данных

Из схемы и migrations подтверждаются:
- Identity profile mapping через Supabase Auth users и profiles;
- user-scoped Projects;
- Wallet, ledger/transactions, Payments, Refunds, Subscriptions;
- Partner/referral attribution;
- Investor, project investments и White-label license records;
- Analytics;
- Internal admin tasks;
- Agent execution history;
- Audit logs;
- Support tickets и contact requests;
- Notification delivery idempotency;
- Contact intake rate limiting.

Legacy ownership в существующих таблицах основан на `user_id` и ссылках на `auth.users(id)`. Это не эквивалент Account/Membership/Tenant model. Переименование `user_id` в `account_id` не подтверждено и не должно выполняться без additive migration и mapping plan.

### 6.3 Отсутствующие в migrations сущности CONNECTOR Runtime

В миграциях 001–016 не обнаружена полноценная схема:
- canonical execution task lifecycle;
- immutable plan versions;
- task steps and attempts;
- approvals bound to exact action digest;
- policy/permission grants for execution;
- registered devices and device agents;
- durable device command delivery/receipts;
- artifacts and verified artifact provenance;
- workflows/automation schedules;
- durable user/project memory.

Существующие `tasks` и `agent_executions` не следует переиспользовать как CONNECTOR Runtime без отдельного domain/ownership/state migration design.

Документы `STARTTECHPRO_P0_RELATIONAL_OWNERSHIP_ERD_RLS.md` и `STARTTECHPRO_P0_API_EVENT_DEVICE_CONTRACTS.md` описывают проектные контракты будущего состояния. Они не являются применённой физической схемой или работающими API.

## 7. Identity, access и security — наблюдаемое состояние

- Текущая аутентификация реализована через Supabase Auth clients и middleware.
- Internal API используют server-side admin guard с email allowlist `ADMIN_EMAILS`; конфигурация без allowlist должна fail closed.
- Service-role Supabase clients используются в server-side коде для привилегированных операций. Их безопасность зависит от корректных server-side authentication, ownership checks, policy checks и недопущения попадания ключа в browser bundle.
- RLS включён в существующих migrations для пользовательских и административных таблиц; migration 008 ужесточает права на критические wallet/project/payment операции и ограничивает исполнение финансовых RPC.
- Для платежей и возвратов добавлены idempotency, transactional RPC/row locking и provider reconciliation paths.
- `log_audit_event` и связанные SECURITY DEFINER функции требуют отдельной проверки grants, safe search_path и actor attribution на реальной БД; статический аудит не доказывает фактическую эксплуатируемость.
- Device identity, local permission enforcement, approval service, emergency stop и device command authentication пока представлены только архитектурными требованиями, не реализованными runtime capabilities.

Подробные findings и рекомендации по API/RLS содержатся в `CONNECTOR_DOMAIN_API_SECURITY_AUDIT.md`, `CONNECTOR_CODEBASE_GAP_AUDIT.md` и `MARKET_READINESS_AUDIT.md`.

## 8. Внешние интеграции и инфраструктура

| Область | Наблюдаемое состояние | Что не подтверждено |
|---|---|---|
| Supabase | текущая интеграция Auth/Postgres и migrations | фактическая production конфигурация, регион, grants и backup/restore |
| YooKassa | payment/refund/webhook code paths | merchant sandbox E2E и production merchant readiness |
| Email | email helper/dependency присутствует | подтверждённая доставка, SPF/DKIM/DMARC, operational monitoring |
| Telegram | helper присутствует в portal | production bot configuration и end-to-end delivery |
| LLM providers | роли и provider/model configuration | реальные LLM calls/adapters в orchestrator |
| Vercel / Cloudflare | интерфейсы и provisioning abstractions | реальные credentials/adapters и успешный deployment |
| Domain registrar / DNS | provider interfaces и mock implementations | реальные registrar/DNS/SSL операции |
| Local Agent / Computer Use | архитектурные спецификации и blueprint | исполняемый agent binary, pairing, secure command channel, OS adapter, UI control |
| Yandex infrastructure | целевое направление в стратегии | конкретный выбор сервисов и подключение; пока не выполнять |
| Monitoring / backups | требования и release gates в документации | production telemetry, alerting, backup/restore drill |

Supabase остаётся текущей технической зависимостью кода, но не целевой инфраструктурой стратегии. Конкретные сервисы Яндекса не выбраны и не должны подключаться до отдельного исследования и согласования. Firebase не выбран.

## 9. CI, tests и evidence

Ветка содержит GitHub Actions workflow `.github/workflows/ci.yml`:
- npm ci;
- TypeScript validation;
- unit tests;
- lint;
- production build;
- PostgreSQL 16 migration smoke;
- payment/refund lifecycle and RLS invariant tests;
- concurrent wallet/refund idempotency tests.

Для HEAD `f4ea10ea7ea60730338004c010a40718843f883d` найден завершённый успешный CI run:
https://github.com/Kostya513/starttechpro/actions/runs/50352553941

Это подтверждает прохождение именно перечисленных автоматических проверок в CI. Это **не** подтверждает:
- deployment в production;
- подключение к staging/production Supabase;
- применение миграций к внешней БД;
- YooKassa merchant sandbox или реальные платежи;
- реальную доставку email/Telegram;
- LLM execution;
- domain/hosting/deployment;
- Local Agent / Computer Use E2E;
- legal, tax, privacy или operational readiness.

## 10. Текущая классификация ключевых возможностей

| Capability | Фактический статус по репозиторию |
|---|---|
| Public web surface | implemented in code; runtime/production status not independently verified |
| Client portal | implemented in code; some features restricted/gated |
| Internal operations surface | implemented in code; depends on current data and access configuration |
| User authentication | Supabase Auth integration implemented; production config not verified |
| Projects | project records and APIs implemented; full project delivery lifecycle not proven |
| Wallet/ledger | code + migrations + CI tests; external staging/production not verified |
| Payments/refunds | guarded code paths + migrations + CI tests; merchant sandbox not verified |
| Subscriptions | data model and code exist; commercial/self-service activation gated |
| Partner/investor/white-label | partial data/UI/API footprint; explicitly not market-ready |
| AI agent catalog/configuration | designed/configured in code |
| Real LLM execution | not implemented in current orchestrator path |
| Durable orchestration runtime | not implemented as canonical task/plan/step/attempt runtime |
| Domain/hosting provisioning | abstractions and mocks exist; real production adapters unavailable |
| Workspace/Memory | concepts/design exist; unified durable runtime implementation not present |
| Device management | designed, not implemented |
| Local Agent / Computer Use | designed/blueprinted, not implemented |
| Automation runtime | design direction exists; durable workflow engine not confirmed |
| Unified account/org membership | target model designed; current schema remains user-centric |
| Yandex infrastructure migration | strategic direction only; not selected or started |

## 11. Ключевые архитектурные разрывы, выявленные на уровне инвентаризации

1. **Product identity gap.** README/Product Strategy описывают текущий коммерческий StartTechPro как управляемую цифровую студию. Более поздний CONNECTOR strategy задаёт единую интеллектуальную экосистему. Необходимо связать эти уровни одной product architecture, не теряя реальный delivery business flow.
2. **Surface/domain gap.** Web, Portal и Internal существуют как отдельные Next.js приложения; общая модель identity, account, workspace, navigation, API contracts и policy enforcement должна быть определена системно.
3. **Identity/ownership gap.** Текущие данные user-scoped; целевая модель Personal/Organization Accounts и shared Workspaces пока только специфицирована.
4. **Runtime gap.** Существующие admin tasks и agent execution history не дают durable CONNECTOR task runtime.
5. **Execution gap.** Нет подтверждённого реального LLM routing, Local Agent, Computer Use, device registry, secure command delivery и verification runtime.
6. **Integration gap.** Некоторые provider interfaces и mock implementations существуют, но production adapters не подтверждены.
7. **Data architecture gap.** Текущие SQL migrations сформированы вокруг клиентских, проектных, финансовых и операционных доменов; общая информационная архитектура экосистемы не завершена.
8. **Infrastructure transition gap.** Supabase — текущая зависимость; целевая инфраструктура Яндекса не исследована/не выбрана. Нужна миграционная стратегия без преждевременного подключения.
9. **Operational evidence gap.** CI успешно проверяет репозиторий и локальную PostgreSQL migration path, но production/staging, external integrations, recovery и real-user journeys требуют отдельной приёмки.
10. **Market/legal readiness gap.** В репозитории присутствуют юридические документы и release gates; реальная юридическая, налоговая и privacy готовность требует внешней проверки.

## 12. Следующие обязательные этапы аудита

Инвентаризация фиксирует baseline, но не завершает Comprehensive Ecosystem Architecture Audit. Следующие работы:

1. **Domain reconstruction:** восстановить все текущие бизнес-домены, их владельцев данных, жизненные циклы, события и связи.
2. **Product capability map:** связать клиентские пути, операционные процессы, публичные обещания и фактические backend capabilities.
3. **Data & ownership map:** составить ERD текущего состояния и traceability до целевой Account/Workspace/Project/Task модели.
4. **Application & API map:** описать зависимости трёх приложений, shared packages, API, auth, service-role boundaries и integration contracts.
5. **Security & governance review:** проверить RLS, grants, SECURITY DEFINER, secrets, audit, privacy data flows, permissions и approval requirements.
6. **Infrastructure & deployment review:** реконструировать реальные environment/deployment assumptions без создания ресурсов и credentials.
7. **Target ecosystem architecture:** только после перечисленных этапов определить целевые слои и границы StartTechPro.
8. **Gap/compatibility/roadmap:** связать каждый target capability с current implementation, migration impact, dependencies, risk, tests и acceptance criteria.

## 13. Архитектурные принципы, которые должны соблюдаться при дальнейшей работе

- StartTechPro — единая экосистема; CONNECTOR — её внутренняя функциональная составляющая, не отдельный продукт/приложение/backend.
- Существующие Projects, Billing, Identity, Support, Operations и другие source-of-truth domains не дублировать.
- Не подменять legacy `user_id` новым `account_id` без additive mapping/migration.
- Не переиспользовать admin `tasks` или `agent_executions` как полноценный CONNECTOR Runtime без отдельного domain contract.
- Не объявлять mock, interface, UI, configuration или design документ реализованной возможностью.
- Не менять production code или DB schema до завершения domain/security/compatibility audit и утверждения техплана.
- Не подключать Яндекс-сервисы или новые внешние инфраструктурные ресурсы до отдельного исследования и согласования.
- Сохранять гибридный cloud + Local Agent/Computer Use подход как целевое требование первой рабочей вертикали, с ограниченными полномочиями и проверкой результата.

---

**Итог:** репозиторий содержит работающую по автоматическим CI-проверкам основу клиентской цифровой студии с публичной, клиентской и внутренней поверхностями, проектными и финансовыми доменами, а также начальные orchestration/provisioning abstractions. Он ещё не содержит реализованную универсальную интеллектуальную экосистему и CONNECTOR Runtime. Архитектурные документы уже описывают значительную часть целевого направления, но полная генеральная архитектура StartTechPro должна быть сформирована на основе завершённой карты текущих доменов, бизнес-процессов, данных, API, ownership и эксплуатационных зависимостей.
