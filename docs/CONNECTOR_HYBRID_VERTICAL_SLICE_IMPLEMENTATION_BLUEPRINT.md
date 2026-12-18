# StartTechPro — implementation blueprint первого гибридного вертикального среза

Версия: 0.1  
Дата: 18.12.2026  
Статус: технический план для review; production runtime и SQL migrations не изменялись.  
Основание: ADR-002, CONNECTOR Master Architecture, Canonical Domain Model, API/Security Audit.  
Рабочая ветка: `connector/architecture-foundation`.

## 1. Цель и архитектурная рамка

Реализовать первый проверяемый сценарий StartTechPro как единой экосистемы: пользователь ставит задачу в существующей поверхности StartTechPro; общая система понимает намерение, сохраняет задачу и план, проверяет полномочия, выполняет разрешённое чтение, передаёт ограниченное действие на локальный компьютер через Local Agent + Computer Use, создаёт артефакт, независимо проверяет фактический результат и возвращает его в общий Workspace/task timeline.

CONNECTOR не создаётся как отдельное приложение, отдельный backend, отдельная identity, отдельная база данных или второй Workspace. Реализация представляет набор внутренних capability-модулей и контрактов StartTechPro. Local Agent — устанавливаемый исполнительный компонент устройства, зарегистрированный в общей экосистеме, а не самостоятельный продукт.

## 2. Зафиксированные решения

- Каждый существующий пользователь получает один Personal Account.
- Модель с первого дня допускает Organization Accounts, несколько Memberships и совместные Workspaces.
- Существующий `auth.users.id` сохраняется как legacy Principal ID на переходном этапе; `user_id` и финансовое владение не переименовываются автоматически.
- Первая рабочая вертикаль гибридная: cloud Core + paired Local Agent + Computer Use на одной desktop OS.
- Computer Use входит в первый проверяемый сценарий, а не переносится в отдельный будущий релиз.
- Первые действия ограничены разрешённым чтением, подготовкой и безопасными локальными UI/file operations.
- Платежи, wallet, subscription, refunds, произвольный shell, destructive actions и критические внешние эффекты исключены.
- Не подключать новые внешние сервисы/ресурсы и не создавать credentials; Яндекс — будущее направление после отдельного исследования.
- Существующие Supabase/Auth/DB механизмы остаются legacy adapters до отдельного migration plan; не удалять и не переписывать их в этой работе.

## 3. Фактические точки интеграции, подтверждённые в репозитории

| Текущий путь | Подтверждённая роль | Решение для первого среза |
|---|---|---|
| `apps/portal` | Существующая клиентская поверхность и Next.js API routes | Первичная точка пользовательского task composer и API; не создавать отдельный CONNECTOR frontend |
| `apps/portal/src/app/api/projects/list/route.ts` | Пример существующего auth + ownership + pagination паттерна | Использовать как ориентир для server-side Principal resolution; не копировать без общей application service boundary |
| `apps/portal/src/lib/supabase-server.ts` | Текущие user-scoped и service-role clients | Временный legacy adapter; service-role client не передавать в agents, tools или Local Agent |
| `apps/internal/src/app/api/admin/tasks/route.ts` | AdminTask API | Сохранить его отдельную семантику; не переиспользовать AdminTask как runtime Task |
| `packages/orchestrator/src/orchestrator.ts` | Текущий in-memory demo production-chain orchestrator | Не расширять его до durable Task Runtime; сохранить legacy production-chain use case до отдельного refactor |
| `packages/orchestrator/src/billing.ts` | Существующий финансовый код | Не менять; Billing остаётся отдельным bounded context |
| `packages/orchestrator/src/provisioner.ts` | Legacy provisioning и внешние provider paths | Не подключать к автономному task runtime; не снимать fail-closed gates |
| `packages/orchestrator/src/interfaces.ts` | Существующие API interfaces для domain/hosting/AI/Git/notifications | Не считать их готовыми CONNECTOR contracts; новые ports должны иметь отдельную строгую семантику и versioning |
| `supabase/migrations` | Текущая schema/RLS история | Любые новые runtime tables — только additive migration после ERD/RLS review; ничего не применять к внешней БД в рамках blueprint |
| `.github/workflows/ci.yml` | CI ранее был ограничен `ecosystem-v1` | Добавлен push/PR trigger для `connector/architecture-foundation`; требуется дождаться успешного полного run |

## 4. Предлагаемые внутренние модульные границы

Это внутренние пакеты/модули monorepo, а не отдельные приложения или независимые сервисы.

### 4.1 Ecosystem Runtime Core

Кандидат: `packages/ecosystem-runtime/`.

Ответственность:
- чистые domain types и state machines: Principal context, Account scope, Workspace scope, Task, Plan, Step, Attempt, TaskEvent, Artifact reference;
- application use cases: SubmitTask, PlanTask, AuthorizeAction, DispatchAction, RecordReceipt, VerifyResult, CompleteTask, CancelTask;
- ports: TaskRepository, EventStore, ExecutionLease, Policy, Approval, ArtifactStore, DeviceGateway, Audit, Clock, IdGenerator;
- typed errors, correlation context, idempotency contracts, event envelope and schema versioning.

Запрещено:
- импортировать Next.js, Supabase SDK, desktop APIs, provider SDK или secrets в domain core;
- давать агенту прямой доступ к БД, service-role client или общим credentials;
- объединять AdminTask и Task Runtime;
- помещать Billing/Provisioning business logic в runtime core.

### 4.2 Existing application surfaces

- Portal остаётся первичной пользовательской поверхностью для создания и наблюдения задач.
- Internal получает read-only operational visibility: task timeline, agent/device health, failed attempts, approvals и audit correlation в рамках существующих admin permissions.
- Общие UI-компоненты могут размещаться в `packages/ui`, но UI не владеет state machine и policy decisions.
- Все surfaces вызывают общие application services/contracts; нельзя реализовывать отдельную бизнес-логику в каждом route handler.

### 4.3 Local Execution Runtime

Кандидатная граница: `packages/local-agent-runtime/` с OS-specific adapter modules; packaging/installer определяется после OS spike. Название пакета не означает отдельный продукт.

Состав минимального агента:
- Device Identity и pairing lifecycle;
- Agent lifecycle, health/heartbeat, update version, revoke;
- outbound-first authenticated gateway client;
- command envelope validator: device audience, signature/authentication, expiry, nonce, sequence, idempotency;
- Local Permission Manager и Action Validator;
- OS Adapter с capability declaration;
- accessibility-first UI inspection;
- ограниченный Input/UI Controller и File Controller;
- Result Verifier и evidence collector;
- visible session indicator, user consent и emergency stop.

Не включать в первый срез unrestricted terminal, arbitrary shell, hidden screen capture, keylogging, credential store access, broad filesystem access или открытые входящие порты.

### 4.4 Computer Use

Computer Use — capability Local Execution, вызываемая общим Orchestrator через typed action contracts. Предпочтение реализации:

1. Official application API, если он покрывает задачу.
2. Native OS API.
3. Accessibility tree/API.
4. Browser automation в изолированном разрешённом контексте.
5. Computer vision для случаев, где семантическая структура недоступна.
6. Визуальная эмуляция ввода — последний резерв.

Каждое действие имеет precondition, target scope, parameters schema, required permission, expected postcondition, timeout, idempotency key и evidence policy. Если postcondition не подтверждён, задача не может перейти в succeeded.

## 5. Целевой sequence первого E2E

```mermaid
sequenceDiagram
  actor User
  participant Portal as StartTechPro Portal
  participant Core as Ecosystem Runtime
  participant Policy as Shared Policy/Audit
  participant Repo as Durable Repositories
  participant Agent as Paired Local Agent
  participant OS as OS Adapter / Computer Use
  participant Verify as Result Verifier
  User->>Portal: Natural-language task
  Portal->>Core: SubmitTask + authenticated session
  Core->>Policy: Resolve Principal/Account/Workspace + evaluate
  Policy-->>Core: Scoped decision / required approval
  Core->>Repo: Persist Task, Plan, events
  Core->>Agent: Dispatch typed, expiring command
  Agent->>Agent: Authenticate + local policy + validate
  Agent->>OS: Observe / bounded UI or file action
  OS-->>Agent: Actual OS result
  Agent->>Verify: Before/after evidence + postcondition
  Verify-->>Core: Verified receipt or explicit failure
  Core->>Repo: Persist artifact reference, evidence, terminal event
  Portal-->>User: Timeline, verified artifact, limitations
```

Примечание: схема описывает контрактный sequence. Конкретный transport (HTTPS polling, SSE/WebSocket или иной outbound channel) выбирается после проверки hosting/runtime constraints и не считается уже реализованным.

## 6. Контракты и state machines

### 6.1 Task lifecycle

Использовать согласованную модель Task: `requested → planning → awaiting_approval → queued → running → verifying → succeeded`; terminal alternatives: `failed`, `cancelled`, `expired`. Terminal states immutable. Replan создаёт новую версию ExecutionPlan, не переписывая историю.

### 6.2 Device command lifecycle

Предлагаемый lifecycle: `issued → delivered → accepted → running → completed`; terminal alternatives: `rejected`, `failed`, `cancelled`, `expired`. Команда должна быть безопасной при повторной доставке: transport может дать at-least-once delivery, а exactly-once external effects не предполагаются. Уникальный command ID + idempotency key + durable receipt + state reconciliation предотвращают повторный эффект.

### 6.3 Command envelope — обязательные поля

- `command_id`, `schema_version`, `task_id`, `step_id`, `attempt_id`, `device_id`;
- `issued_at`, `expires_at`, `nonce`, `sequence`, `idempotency_key`, device audience;
- `action_type`, schema-validated arguments, target application/path scope;
- `policy_decision_id`, grant reference, approval reference where required;
- expected precondition/postcondition, timeout and resource budget;
- correlation/causation IDs and evidence requirements.

Ни command arguments, ни user prompt не могут переопределять локальную политику или повышать grant.

### 6.4 Evidence contract

Для каждого действия хранить минимально необходимые доказательства: action type, target scope, timestamps, before/after state summary, verifier result, artifact hash/size/type, device/agent version, policy decision and correlation IDs. Raw screenshots сохранять только при явном consent и обоснованной необходимости; по умолчанию предпочитать структурированное accessibility/state evidence и редактированные метаданные.

## 7. API surface — proposal, не действующие endpoints

Первоначальный namespace в существующем Portal API: `/api/v1/connector/*` либо эквивалентный общий server route boundary после route review.

- `POST /api/v1/connector/tasks` — создать задачу с idempotency key.
- `GET /api/v1/connector/tasks/{taskId}` — состояние, план summary, approvals и результат.
- `GET /api/v1/connector/tasks/{taskId}/events` — cursor-based timeline.
- `POST /api/v1/connector/tasks/{taskId}/cancel` — запрос отмены.
- `POST /api/v1/connector/tasks/{taskId}/approvals/{approvalId}` — approve/deny с revalidation exact action digest.
- `POST /api/v1/connector/devices/pairing` — начать pairing challenge.
- `POST /api/v1/connector/devices/{deviceId}/heartbeat` — ограниченный heartbeat/health update.
- `POST /api/v1/connector/devices/{deviceId}/commands/poll` — outbound agent command polling, если этот transport будет выбран.
- `POST /api/v1/connector/devices/{deviceId}/commands/{commandId}/receipt` — signed/authenticated receipt.
- `GET /api/v1/connector/artifacts/{artifactId}` — authorized artifact metadata/content handle.

Все маршруты обязаны получать Principal из server session; `account_id`, `workspace_id`, role, approval status и permissions из клиента не считаются доверенными. В каждом route handler — только parsing/auth boundary и вызов application service; никакой прямой SQL/SDK orchestration.

## 8. Persistence and infrastructure strategy

- Core зависит от Repository/EventStore/ArtifactStore ports.
- Для текущего deployment может быть рассмотрен additive adapter поверх уже существующего persistence layer, но schema, RLS, ownership, retention, migration and rollback design должны пройти отдельный review.
- Не создавать внешние сервисы, не подключать Яндекс, не добавлять новые provider credentials.
- Не хранить secrets в Task, Plan, Event, Artifact metadata или Device records.
- Durable command delivery требует transactional consistency между command state и task state; outbox/inbox/lease pattern выбрать после проверки выбранного transaction boundary.
- Для локальных unit tests допускаются in-memory fakes; они никогда не должны считаться production persistence.

## 9. Безопасность и trust boundaries

1. User session → server-resolved Principal; никаких client-supplied actor claims.
2. Principal → Account/Workspace Membership; cross-account denial на API и repository layer.
3. Orchestrator → Policy service; model output никогда не является разрешением.
4. Cloud gateway → paired device; authenticated outbound channel, audience binding, expiry, nonce, sequence, replay protection.
5. Local Agent → OS; central grant AND local policy required.
6. External page/document/UI text → untrusted input; prompt injection не может изменить action policy.
7. Local artifacts/evidence → verifier; self-reported completion не принимается.
8. Billing/Finance remains inaccessible to tools and local agent except future narrowly defined Billing application port; first slice has no financial actions.

Обязательные negative tests: spoofed device, expired/replayed command, cross-account task/artifact, forged approval, modified command arguments, local policy denial, path traversal/symlink escape, prompt injection in page content, agent revoke while command queued/running, emergency stop and verifier mismatch.

## 10. Предварительный file-level implementation map

| Файл/каталог | Планируемое действие | Ограничение |
|---|---|---|
| `packages/ecosystem-runtime/` | Новый внутренний пакет для pure domain, contracts, use cases и tests | Не приложение и не backend; без SDK/Next/Supabase dependencies |
| `packages/local-agent-runtime/` | Новый внутренний runtime для device identity, command validation, policy bridge, OS adapter ports и verifier | Platform implementation only after OS spike; no unrestricted shell |
| `apps/portal/src/app/api/v1/connector/` | Новые versioned route handlers для task/artifact/device operations | Existing Portal surface; routes delegate to application services |
| `apps/portal/src/app/dashboard/` | Task composer, timeline, approvals, device connection status and verified artifacts | Reuse existing auth/layout; no duplicate identity or workspace |
| `apps/internal/src/app/api/` and monitoring pages | Operational read views, task/device health and audit correlation | Existing admin authorization; no client-side authority |
| `packages/orchestrator/src/orchestrator.ts` | Keep legacy production-chain orchestrator isolated; later integration through explicit port if needed | Do not turn current in-memory singleton into new runtime |
| `packages/orchestrator/src/billing.ts` | No change in this slice | Financial integrity boundary preserved |
| `packages/orchestrator/src/provisioner.ts` | No change; retain fail-closed behavior | No autonomous provisioning |
| `supabase/migrations/` | Additive schema only after approved ERD/RLS/migration review | No direct edits to historical migrations; no external DB apply in this phase |
| `.github/workflows/ci.yml` | CI now includes push/PR for `connector/architecture-foundation` | Full run must pass before runtime implementation |

## 11. Implementation phases and gates

### P0 — Contract and security baseline
- Finalize ERD/aggregate ownership, Account/Workspace membership semantics and legacy mapping.
- Define JSON schemas for Task, Plan, Step, Attempt, Event, Command, Receipt, Approval and Artifact.
- Define exact Task/Command transitions, idempotency, leases, retry/cancel/recovery and event immutability.
- Complete threat model and central/local permission matrix.
- Review storage/transaction boundary and additive migration/RLS strategy.
- Confirm CI workflow run passes.

Gate P0: reviewed contracts, no ambiguous ownership, no policy bypass, CI green. No runtime code before this gate.

### P1 — Durable ecosystem task runtime
- Implement pure domain/use cases and repository ports.
- Implement server-side Principal/Account/Workspace resolution through existing auth adapter.
- Implement durable Task/Plan/Step/Attempt/Event persistence and state transitions.
- Implement task API, idempotency and task timeline.
- Add restart/concurrency/cross-account/terminal-state tests.

Gate P1: persisted task survives restart; duplicate submission is idempotent; unauthorized access is denied; event timeline reconstructs state.

### P2 — Device trust and minimal Local Agent
- Select one desktop OS and implementation technology through a recorded spike.
- Implement local pairing, device identity, revoke, outbound gateway, heartbeat and health.
- Implement typed command envelope, expiry, nonce, sequence, receipt and local policy enforcement.
- Implement safe file read/write only within explicit test workspace and visible user consent.
- Keep terminal, destructive file operations and arbitrary UI control disabled.

Gate P2: pairing/revoke, replay rejection, local permission denial, path containment and emergency stop tests pass on a real test device.

### P3 — First Computer Use workflow
- Implement accessibility-first observation and bounded UI action set on selected OS.
- Add explicit active-session indicator and screen capture consent.
- Execute a narrow user-approved workflow through actual UI and/or file controller.
- Verify postcondition independently and store artifact/evidence in shared Workspace.
- Render the unified task timeline in Portal and operational status in Internal.

Gate P3: hybrid E2E on real device from user request to verified local artifact; no success without verifier; audit trail reconstructs every cloud/local transition.

### P4 — Hardening and expansion
- Load/retry/fault injection, worker crash recovery, network disconnect, device revoke during execution.
- Security review for prompt injection, confused deputy, replay, device identity, local privilege escalation and privacy.
- OS/app capability matrix; no universal claims beyond tested adapters.
- Only after acceptance, plan next desktop OS, integrations and automation.

## 12. Test matrix

| Layer | Required tests |
|---|---|
| Domain | State transition validity, immutable terminal states, plan versioning, invalid transitions |
| API | Authentication, schema validation, idempotency, rate/size/time budgets, typed errors |
| Authorization | Cross-account denial, workspace membership, exact-action approval digest, expiry/revoke |
| Persistence | Restart recovery, concurrent writes, outbox atomicity, duplicate event/command handling |
| Device | Pairing challenge replay, device spoofing, expired command, wrong audience, sequence gap, revoke |
| Local OS | Path traversal, symlink escape, allowlist enforcement, UI target mismatch, consent denial |
| Computer Use | Accessibility inspection, expected precondition, postcondition mismatch, safe stop/replan |
| Artifact | Hash, size, MIME/type, provenance, scope, content integrity and independent verification |
| E2E | Full cloud-to-local workflow on real device, network interruption, cancellation and recovery |
| Regression | Existing auth, projects, support, billing, refunds, admin and provisioning fail-closed behavior unchanged |

## 13. Open technical decisions — not silently assumed

- First desktop OS and packaging technology: decide after measured spike; Windows/macOS/Linux are separate targets.
- Device transport: decide after hosting/runtime and network assessment; outbound-first is mandatory, exact protocol remains open.
- Durable queue/worker: no production vendor or external service selected.
- Artifact persistence: use port abstraction; provider choice remains open.
- Account/Workspace physical schema, RLS and legacy mapping: require ERD and security review.
- Model provider and secrets governance: separate provider selection; no real production provider is assumed.

## 14. Definition of implementation-ready

- ADR-002 and D-01/D-02 are reflected consistently in all controlling docs.
- This blueprint has completed technical review.
- CI for `connector/architecture-foundation` is green.
- ERD, API/event/command schemas, state machines and security matrix are approved.
- Exact OS spike is complete and a target is selected.
- Additive migration and rollback plan are reviewed; no legacy financial/auth semantics are silently changed.
- P0 acceptance gate is satisfied before P1 runtime implementation.

Until these conditions are met, all runtime paths, APIs and schema names in this document remain design proposals, not implemented capabilities.

## 15. P0 contract artifacts

The following companion specifications refine this blueprint and remain design proposals until separately reviewed:

- `docs/STARTTECHPRO_P0_RELATIONAL_OWNERSHIP_ERD_RLS.md` — shared StartTechPro Account/Workspace ownership, relational model, RLS, transaction boundaries, migration gates and security tests.
- `docs/STARTTECHPRO_P0_API_EVENT_DEVICE_CONTRACTS.md` — task API, event envelope, task lifecycle, device command/receipt, pairing and artifact contracts.

These documents intentionally do not introduce SQL migrations, production routes, external infrastructure, device credentials or runtime code. The physical schema, cryptographic protocol, worker/transport and desktop OS remain open until their respective review gates are satisfied.
