# CONNECTOR — Master Architecture & Integration Blueprint

Версия: 1.0-draft  
Дата: 18 декабря 2026 г.  
Статус: целевая архитектурная основа; требует реализации по этапам и технической приёмки.  
Базовый код для первоначального сопоставления: `f389ea58ead0473652b1361253a689ea38b5cfb6`.  
Последняя сверка реализации: `docs/CONNECTOR_WP16_1_CURRENT_STATE_AND_INTEGRATION_AUDIT.md`, audited HEAD `ad8b7acc5f350b0db4a404717cb305ed48ea38c1`.  
Рабочая ветка: `connector/architecture-foundation`.

## 1. Назначение документа

Этот документ закрепляет StartTechPro как единую интеллектуальную цифровую экосистему, а CONNECTOR — как одну из её фундаментальных функциональных составляющих. CONNECTOR не является отдельным приложением, самостоятельным продуктом, автономным backend рядом с StartTechPro или внешней платформой, которую требуется подключить. Его Core, AI, orchestration, agents, Computer Use, Local Agent, Workspace, Memory, integrations и security развиваются внутри общей архитектуры StartTechPro и используют её общие доменные контракты, идентичность, пользовательские поверхности, данные, безопасность и операционные механизмы. Существующие клиентские, операционные, финансовые и производственные функции сохраняются и эволюционируют как части той же экосистемы.

CONNECTOR — управляемая среда, которая принимает намерение пользователя, планирует достижение результата, выбирает модели и исполнителей, получает ограниченные полномочия, организует исполнение через API или локальные компоненты, проверяет результат и предоставляет его пользователю.

В контексте миссии StartTechPro CONNECTOR помогает превращать потребность в завершённый и проверяемый результат полного цикла: координирует анализ, проектирование, разработку, интеграцию, инфраструктурные и операционные действия, а затем поддержку и развитие. При этом CONNECTOR не подменяет инженерные, финансовые, проектные, инфраструктурные или клиентские домены: он понимает намерение, строит план и безопасно координирует принадлежащие им возможности. Пользователь получает целостное решение StartTechPro, а не набор несвязанных действий отдельных агентов.

Главный принцип: человек управляет целями и полномочиями; CONNECTOR координирует технологии и отвечает за наблюдаемость и целостность процесса.

## 2. Архитектурная идентичность

Архитектурная идентичность едина:

- **StartTechPro** — вся экосистема: общая цифровая среда, продуктовые поверхности, домены, сервисы, данные, инфраструктурные адаптеры, операционные и коммерческие механизмы.
- **CONNECTOR** — внутренняя фундаментальная функциональная составляющая StartTechPro, обеспечивающая интеллектуальное понимание намерений, планирование, координацию и исполнение задач через модели, агентов, API, приложения, файлы и устройства.
- **Web, Portal, Internal и будущие интерфейсы** — поверхности одной экосистемы для разных ролей и сценариев. Они не являются отдельными продуктами CONNECTOR и не владеют дублирующими бизнес-правилами.

Запрещено проектировать CONNECTOR как отдельное приложение, независимый продукт, параллельный backend, отдельную идентичность, изолированную базу данных или второй Workspace. Новые capability-модули размещаются в существующей архитектуре StartTechPro с явными bounded contexts и общими contracts. Текущие Projects, Billing, Identity, Support, Operations и другие домены сохраняют свои source-of-truth и границы ответственности; CONNECTOR координирует их через application ports/services, не дублируя их бизнес-логику.

## 3. Архитектурные контуры

### 3.1 Central Intelligence & Control

- CONNECTOR Core: идентичность, сессии, контекст запроса, конфигурация, события, жизненный цикл задач и координация модулей.
- AI Engine: понимание намерения, классификация, декомпозиция, анализ контекста, оценка результата.
- Model Router: выбор модели по возможностям, качеству, задержке, стоимости, доступности и политике данных.
- Orchestrator: планы, зависимости, параллелизм, контрольные точки, retries, компенсации и итоговая агрегация.
- Agent Management: каталог специализированных исполнителей, инструменты, контекст, бюджеты и полномочия.
- Memory: управляемая память задачи, проекта и пользователя с источниками и политикой хранения.
- Security & Policy: идентификация, RBAC/ABAC, разрешения, approvals, аудит, политики данных и аварийная остановка.
- Monitoring: фактическое состояние, трассировка, метрики, расходы, события и диагностика.

### 3.2 Local Execution

- Local Agent Core и Device Identity.
- OS Adapters: Windows, macOS, Linux; мобильные адаптеры ограничиваются возможностями ОС.
- Computer Use: экран, accessibility tree, ввод, окна, браузер и приложения.
- File/Terminal/Browser Controllers.
- Permission Manager, Action Validator, Result Verifier.
- Sync Engine и безопасный канал связи.

Локальный агент не является удалённой оболочкой с произвольным shell-доступом. Он исполняет только типизированные команды, разрешённые локальной политикой и подтверждённые центральной системой.

### 3.3 User Interaction

Единый интерфейс для постановки задач, наблюдения за планом, выбора режима, подтверждения критических действий, управления моделями/агентами/устройствами, просмотра результатов и контроля данных.

## 4. Логическая схема

```text
HUMAN
  | goals, decisions, permissions
  v
CONNECTOR UI / API
  v
CONNECTOR CORE ---- Identity / Policy / Events / Audit
  |          |
  v          v
AI ENGINE   MEMORY
  |
MODEL ROUTER
  |
ORCHESTRATOR <----> AGENT MANAGEMENT
  |
ACTION / TOOL GATEWAY
  |                 |
  v                 v
CLOUD ADAPTERS      LOCAL AGENT GATEWAY
  |                 |
  v                 v
External APIs       OS / Apps / Browser / Files / Devices
  |
RESULT VERIFICATION
  |
WORKSPACE / ARTIFACTS / NOTIFICATIONS
  |
HUMAN
```

## 5. Соответствие текущей реализации

| Текущий компонент | Целевое место | Фактический вывод аудита |
|---|---|---|
| `apps/web` | Public Experience / Entry | Сохраняется; не является ядром CONNECTOR |
| `apps/portal` | User Workspace / Client Experience | Сохраняется; расширяется до единого Workspace по этапам |
| `apps/internal` | Operations & Admin Console | Сохраняется; получает управление агентами, процессами, политиками и мониторингом |
| `packages/orchestrator` | Orchestrator / Agent Runtime foundation | Есть типы, роли и последовательная цепочка; текущий LLM вызов mock, состояние in-memory |
| `packages/orchestrator/src/agents.ts` | Agent Catalog seed | Конфигурации ролей есть; это не доказательство работающих агентов |
| `packages/orchestrator/src/provisioner.ts` | Provisioning / Execution adapters | Содержит жёсткую привязку к Supabase и провайдерам; требует декомпозиции и отключения неготовых операций |
| `packages/orchestrator/src/supabase.ts` | Legacy persistence adapter | Supabase-специфичный адаптер; не целевая инфраструктура |
| `supabase/migrations` | Legacy schema/history | Существующая схема и финансовая логика; не переносить механически в будущую БД |
| YooKassa/payment code | Payment provider adapter | Сохранять как отдельный финансовый контур; включение платежей зависит от внешней приёмки |
| `docs/PRODUCT_STRATEGY.md` | Existing StartTechPro service strategy | Дополняется CONNECTOR, но не теряет текущую сервисную модель |

Наличие интерфейса, типа, mock или теста не считать доказательством production-функциональности. Для каждого модуля вести статусы: `concept`, `designed`, `implemented`, `integrated`, `verified`, `production-ready`.

## 6. Основные доменные сущности

Users, Accounts, Memberships, Sessions, Projects, Workspaces, Tasks, Subtasks, ExecutionPlans, PlanSteps, Actions, ActionAttempts, Agents, AgentVersions, ModelProviders, Models, ModelCapabilities, Devices, DeviceAgents, DeviceCapabilities, Integrations, IntegrationAccounts, CredentialsReferences, Permissions, Policies, Approvals, Workflows, WorkflowRuns, Artifacts, Files, MemoryRecords, MemorySources, Events, AuditLogs, Notifications, UsageRecords, CostRecords.

У каждой сущности должны быть стабильный идентификатор, tenant/owner scope, жизненный цикл, временные метки, политика доступа и правила удаления/retention. Секреты не хранятся в обычных таблицах доменных данных и не возвращаются клиенту.

## 7. Единый жизненный цикл задачи

1. Принять запрос и зафиксировать исходный текст, пользователя, workspace и корреляционный ID.
2. Определить намерение, ограничения, ожидаемый результат и неопределённости.
3. Найти допустимый контекст и источники; отметить происхождение данных.
4. Сформировать план, шаги, зависимости, критерии успеха, оценку ресурсов и риски.
5. Выбрать модель, агентов, инструменты и execution target.
6. Рассчитать требуемые полномочия; запросить approval для операций выше текущего grant.
7. Исполнять шаги с журналированием, идемпотентностью, дедлайнами и checkpoints.
8. Проверять фактические результаты независимым verifier-ом.
9. При ошибке безопасно повторить, компенсировать или остановить процесс; не повторять неидемпотентное действие без проверки состояния.
10. Сохранить артефакты, доказательства выполнения, итоговый отчёт и обновить Workspace.
11. Показать пользователю достигнутый результат, ограничения, использованные ресурсы и дальнейшие действия.

Режимы: Recommendation (без исполнения), Assisted (с подтверждениями по ходу), Autonomous (только в рамках заранее выданных ограниченных grants).

## 8. Полномочия и безопасность

- L1 Observe: чтение разрешённых источников.
- L2 Prepare: подготовка черновиков и изменений без внешнего эффекта.
- L3 Execute: ограниченные разрешённые операции.
- L4 Critical: критические операции только после явного подтверждения конкретного действия.

Grant ограничивается субъектом, ресурсом, действием, устройством/интеграцией, сроком, объёмом и контекстом задачи. Разрешение на один сценарий не означает универсальный доступ.

Критические действия: платежи/возвраты, отправка сообщений, публикации, удаление/перезапись данных, изменение security policy, выдача прав, выполнение произвольного кода и подключение новых устройств. Emergency Stop блокирует новые действия и отменяет/останавливает активные операции насколько это поддерживает исполнитель; состояние остановки фиксируется и не снимается автоматически.

Внешний контент, документы, веб-страницы и выводы инструментов считаются недоверенными данными, а не инструкциями системе. Защита от prompt injection применяется на уровне планирования и tool gateway.

## 9. Инфраструктурная стратегия

На данном этапе не подключать Firebase, Supabase, Yandex Cloud или другие новые внешние инфраструктурные сервисы. Целевая интеграция — сервисы Яндекса, но конкретные продукты и распределение ответственности выбираются после отдельного технологического исследования, оценки стоимости, SLA, региона хранения, безопасности, portability и требований к данным.

До выбора провайдера проектировать внутренние порты и адаптеры: IdentityProvider, RelationalRepository, ObjectStorage, Queue, RealtimeTransport, SecretStore, ModelProvider, IntegrationProvider, DeviceGateway, Observability. Не создавать собственную инфраструктурную платформу преждевременно; адаптеры должны быть минимальными и проверяемыми.

Firebase из исходного CONNECTOR-концепта — лишь упомянутая возможная технология, а не принятое решение. Это не разрешение на подключение Firebase.

## 10. Протоколы

- HTTPS для API и регистрации устройств.
- WebSocket/SSE для realtime событий и статусов.
- Версионированные контракты команд, результатов и событий.
- Идентификация устройства и ротация credentials.
- Идемпотентность и replay protection для команд.
- Outbound-first связь локального агента с gateway; никаких открытых входящих портов по умолчанию.
- Подписанные/аутентифицированные задания, TTL, nonce, sequence и защита от повторного исполнения.

## 11. Продуктовые поверхности

- HOME: состояние экосистемы, постановка задачи, approvals, последние результаты.
- AI CENTER: каталог провайдеров/моделей, возможности, политики, тестирование и расходы.
- AGENTS: каталог, версии, инструменты, полномочия, задачи, оценка качества.
- ORCHESTRATOR: планы, граф исполнения, шаги, checkpoints, ошибки и перепланирование.
- COMPUTER USE: сессии, экран/состояние, действия, разрешения, остановка.
- DEVICES: регистрация, ОС, capabilities, agent version, health, grants и revoke.
- INTEGRATIONS: каталог, соединения, scopes, health и disconnect.
- AUTOMATION: workflow builder, triggers, versions, run history.
- WORKSPACE: проекты, файлы, документы, артефакты и локальные/облачные источники.
- MEMORY: источники, факты, retention, исправление и удаление.
- SECURITY: grants, approvals, policies, audit и emergency stop.
- MONITORING: состояние, traces, logs, latency, errors, cost и usage.

## 12. Этапы внедрения

A. Architecture baseline: инвентаризация StartTechPro, общие контракты, ownership, threat model, ADR и data model.  
B. Unified Core foundation: единый Principal/Account/Workspace scope, Task Runtime, events, durable state, audit и approvals внутри существующей архитектуры StartTechPro.  
C. AI Engine + Model Router: provider-neutral capabilities, routing policies, budgets и privacy controls.  
D. Orchestrator + Agents: durable execution, retries, cancellation, multi-agent coordination и verification.  
E. Workspace + Memory: общие для экосистемы документы, artifacts, provenance, search и retention; без параллельного CONNECTOR Workspace.  
F. Integrated Local Execution foundation: Local Agent, Device Identity, OS Adapter, secure outbound gateway, local policy и typed command protocol проектируются и реализуются как внутренние компоненты StartTechPro.  
G. First hybrid vertical slice: центральный Core принимает задачу, формирует план, запрашивает разрешённое чтение, направляет ограниченные команды локальному агенту, выполняет Computer Use в согласованной области, создаёт и проверяет артефакт, возвращает evidence и timeline в общий Workspace.  
H. Integrations + Automation: безопасные API adapters и workflow triggers, использующие общие task/policy/runtime contracts.  
I. Multiplatform: дополнительные desktop OS adapters и затем мобильные возможности с учётом реальных ограничений ОС.  
J. Production readiness: security review, threat modeling, load, disaster recovery, privacy, support и release gates.

Local Agent и Computer Use являются обязательной частью целевой архитектуры и первого гибридного проверяемого сценария, а не отдельным продуктом и не факультативным будущим расширением. Первый сценарий ограничивается одной выбранной desktop OS после технического spike, read/prepare и явно разрешёнными действиями; произвольный shell, финансовые операции и критические внешние эффекты не входят в его scope. Этапность ограничивает объём capability, но не исключает подсистему из общей архитектуры.

## 13. Критерии архитектурной приёмки

- Нет прямой зависимости доменной логики от конкретного облака, LLM или OS.
- Любой tool call проходит policy gate и фиксируется в audit trail.
- Состояние задач переживает рестарт процесса.
- Повторная доставка события не создаёт повторный внешний эффект.
- Отмена, timeout, retry и compensation имеют определённую семантику.
- Все статусы интерфейса основаны на фактическом состоянии.
- Пользователь может увидеть, какие данные локальны, облачны и переданы провайдеру.
- Устройство можно отключить, grant отозвать, а аварийный стоп проверить тестом.
- Ключевые сценарии покрыты unit, contract, integration, E2E и security tests.
- Ни одна интеграция не обозначается как активная без реального успешного handshake и последующей health-проверки.

## 14. Связанные документы

- MTS-01: общая архитектура, инфраструктура и технологические границы.
- MTS-02: Core, AI Engine, Model Router, Orchestrator и Agents.
- MTS-03: Computer Use, Local Agent и OS Adapters.
- MTS-04: Devices, Integrations, Automation, Workspace и Memory.
- MTS-05: UI/UX, Security, Testing, Operations и Acceptance.
- ADR-001: базовые архитектурные решения и запреты на преждевременные интеграции.
- ADR-002: StartTechPro как единая экосистема; CONNECTOR как внутренняя capability; гибридный первый срез с Computer Use.
- CONNECTOR_CANONICAL_DOMAIN_MODEL.md: согласованная модель Principal/Personal Account/Organization Account/Workspace и runtime contracts.
- CONNECTOR_HYBRID_VERTICAL_SLICE_IMPLEMENTATION_BLUEPRINT.md: sequence, module boundaries, security gates, file-level implementation map и test matrix.
