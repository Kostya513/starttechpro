# CONNECTOR — canonical domain model и runtime contracts (проект)

Версия: 0.1  
Дата: 18.12.2026  
Статус: архитектурная модель; D-01 и D-02 согласованы, физическая схема БД требует отдельного технического review  
Ветка: `connector/architecture-foundation`

## 1. Цель модели

Определить единый доменный язык и contracts StartTechPro, внутри которых CONNECTOR реализуется как функциональная capability экосистемы, без дублирования текущих Project, Billing, Identity, Workspace и Admin domains.

Принципы:
1. Один source of truth на каждый aggregate.
2. CONNECTOR Core не владеет пользовательскими платежами, балансами и подписками.
3. Legacy сущности не переопределяются новой семантикой.
4. Любая операция агента выполняется от имени Principal, в Account/Workspace scope, с policy decision и audit trail.
5. UI и агенты работают через application contracts, а не напрямую с БД/SDK.
6. Persistence, queue, realtime и object storage — заменяемые ports; выбор Яндекс-сервисов не является частью этого документа.
7. Новые сущности вводятся additive migrations; старые таблицы не удаляются в первом цикле.

## 2. Предлагаемая модель владения

### 2.1 Identity

- **Principal** — аутентифицированная человеческая или системная идентичность.
- **Account** — граница владения данными и биллингового контекста.
- **Membership** — связь Principal с Account и набор ролей.
- **Workspace** — область совместной работы внутри Account.
- **Project** — существующий StartTechPro project, принадлежащий текущему legacy user; в целевой модели связан с Account/Workspace через mapping.

Текущая база использует `auth.users.id` и `user_id` на большинстве ресурсов. Предлагаемое безопасное развитие:
- `auth.users.id` остаётся legacy Principal ID;
- каждому существующему пользователю соответствует один Personal Account;
- модель с первого дня поддерживает Organization Accounts, несколько Memberships и совместные Workspaces; это не означает обязательного включения организационного UI в первый релиз;
- Workspace является общей capability StartTechPro и не создаётся как отдельная CONNECTOR сущность/продукт;
- новые ресурсы получают корректный Account/Workspace scope;
- существующие ресурсы связываются через explicit mapping/backfill, не через массовую замену `user_id`.

**Decision D-01 — СОГЛАСОВАНО:** каждому существующему пользователю соответствует Personal Account; архитектура сразу поддерживает Organization Accounts, multi-membership и совместные Workspaces. `auth.users.id` остаётся legacy Principal ID. Это логическая модель владения, а не разрешение на немедленную миграцию БД.

## 3. Aggregate ownership

| Aggregate | Владелец | Связи | Legacy mapping |
|---|---|---|---|
| Principal | Identity | Membership, Session | `auth.users`, `profiles` |
| Account | Identity & Access | Membership, Workspace, Billing account reference | Новая сущность; не подменяет `user_id` |
| Membership | Identity & Access | Principal, Account, Role | Новая сущность |
| Workspace | Workspace | Account, Members, Projects, Artifacts | Новая сущность; existing projects linked additively |
| Project | Projects | Principal owner, optional Account/Workspace | `projects`, `project_versions` |
| BillingAccount | Billing (existing) | User, payments, wallet, subscriptions | `user_wallets`, `payments`, `subscriptions`, ledger; CONNECTOR получает только port |
| Task | CONNECTOR Runtime | Account, Workspace, requester, plan, events, result | Новая сущность; Admin `tasks` не переиспользуется |
| ExecutionPlan | CONNECTOR Runtime | Task, steps, plan version | Новая сущность |
| Step | CONNECTOR Runtime | Plan, attempts, dependencies | Новая сущность |
| Attempt | CONNECTOR Runtime | Step, worker lease, execution evidence | Новая сущность |
| Approval | Policy & Security | Task, exact action digest, approver | Новая сущность |
| AgentDefinition | Agent Management | Versions, capabilities, tool bindings | Статические presets из `agents.ts` — только seed/migration source |
| ModelProvider/Model | Model Routing | Capabilities, policy, secret reference | Existing provider enum/interface — не registry |
| IntegrationConnection | Integrations | Account, scopes, credential reference, health | Existing mock/domain/hosting adapters — legacy adapters |
| Device | Device Management | Account, identity, agent installation, capabilities | Новая сущность |
| Artifact | Workspace | Task, Workspace, version, provenance | Не найден универсальный artifact store |
| MemoryItem | Memory | Account/Workspace/Task scope, provenance, retention | RAM Map в orchestrator — не persistent memory |
| WorkflowDefinition/Run | Automation | Account, triggers, task runs | Не найдено в migrations 001–016 |
| AuditEvent | Security & Monitoring | Actor, target, decision, trace | `audit_logs` — legacy audit source |

## 4. Task Runtime — canonical aggregate

### 4.1 Task identity and request

Task содержит:
- `id`, `account_id`, optional `workspace_id`;
- `requested_by_principal_id`;
- `source` (web/portal/internal/api/automation/device);
- `request_text`, `locale`, `requested_mode`;
- `status`, `priority`, `created_at`, `updated_at`;
- `correlation_id`, `idempotency_key`;
- `policy_context_ref`, `budget_reservation_ref`;
- `result_summary`, `failure_code`.

Task не хранит произвольные provider secrets. Sensitive values хранятся за CredentialRef/secret port, не в prompt, events или logs.

### 4.2 Lifecycle

Канонические Task states совпадают с контрактом packages/ecosystem-runtime и документом API/Event contracts.

Нетерминальные состояния:
requested | planning | awaiting_approval | queued | running | waiting | verifying | retrying | cancelling.

Терминальные состояния:
succeeded | partially_succeeded | failed | cancelled | expired.

completed не является Task state и не является alias для succeeded. Это значение допустимо только в отдельном lifecycle Device Command. Для состояния waiting обязателен waiting_reason, объясняющий ожидание (например, approval, offline device, external dependency, budget или manual wait).

Допустимые переходы:

| From | To |
|---|---|
| requested | planning, cancelled, expired, failed |
| planning | awaiting_approval, queued, waiting, failed, cancelled, expired |
| awaiting_approval | planning, queued, cancelled, expired |
| queued | running, cancelled, expired |
| running | waiting, verifying, retrying, cancelling, failed |
| waiting | queued, running, cancelling, cancelled, expired, failed |
| verifying | succeeded, partially_succeeded, retrying, cancelling, failed |
| retrying | queued, running, cancelled, expired, failed |
| cancelling | cancelled, failed, partially_succeeded |
| terminal | no further transitions |

Правила:
- переходы атомарны и проверяются доменным state machine; позднее событие не переписывает terminal state;
- вход в waiting требует непустого waiting_reason;
- retry создаёт новую Attempt, а не сбрасывает или переиспользует предыдущую;
- replan создаёт новую immutable версию ExecutionPlan; ранее одобренный action при изменении digest требует новой approval;
- cancel — команда и процесс reconciliation, а не мгновенный optimistic status flip;
- succeeded допустим только после независимой проверки всех обязательных postconditions;
- partially_succeeded фиксирует только доказанные завершённые side effects после reconciliation; это не эквивалент полного успеха;
- timeout и expired — разные причины завершения;
- повторная доставка command/event не повторяет внешний эффект.

### 4.3 Step and Attempt states

Step: `pending | ready | awaiting_approval | running | verifying | succeeded | failed | skipped | cancelled`.

Attempt: `created | leased | running | succeeded | failed | timed_out | cancelled | abandoned`.

Каждая Attempt хранит:
- номер и worker lease;
- started/heartbeat/finished timestamps;
- tool/provider/model refs (без секретов);
- input/output artifact refs;
- retry reason and error classification;
- evidence and verification result;
- usage/cost record reference.

### 4.4 Plan structure

ExecutionPlan immutable after activation:
- `plan_id`, `task_id`, `version`;
- ordered/parallel Steps;
- dependency edges;
- required capabilities;
- policy/permission requirements;
- model and tool constraints;
- budget ceilings;
- verification criteria;
- compensation strategy for reversible side effects.

Изменение плана = новая версия. Нельзя менять параметры уже одобренного критического действия, сохраняя старое approval.

## 5. Policy, permissions and approvals

### 5.1 PermissionGrant

Grant ограничивается:
- Principal / Agent / Device;
- Account + Workspace;
- конкретным app/integration/resource;
- action class и operation;
- L1–L4 level;
- временным интервалом;
- max calls / max spend / data scope;
- revocation state.

### 5.2 Approval binding

Approval обязан быть привязан к:
- точному Task и Step;
- конкретному action/tool;
- target resource;
- canonicalized action parameters digest;
- actor, who approves;
- expiry;
- one-time nonce;
- decision (approved/denied/revoked/expired);
- policy version.

Изменение параметров после approval инвалидирует approval и требует новой проверки.

### 5.3 L1–L4

- L1 Observe/read — чтение в разрешённом scope.
- L2 Prepare/draft — подготовка артефактов без внешнего side effect.
- L3 Execute — заранее делегированные обратимые/ограниченные действия.
- L4 Critical — явное подтверждение перед финансовыми действиями, отправкой важных сообщений, публикацией, удалением и изменением security/permissions.

Agent никогда не может выдать себе grant или повысить собственный уровень.

## 6. Event contract

Каждое событие содержит:
- `event_id` (globally unique);
- `event_type`;
- `schema_version`;
- `occurred_at`;
- `account_id`, optional `workspace_id`;
- `task_id`, optional `step_id`, `attempt_id`;
- `actor_type`, `actor_id`;
- `correlation_id`, `causation_id`;
- `payload` (typed, validated, bounded);
- `data_classification`.

Event examples (Task lifecycle names follow the canonical API/Event contract):
- task.requested
- task.planning.started
- task.plan.created
- task.approval.required
- task.approval.decided
- task.queued
- task.started
- task.waiting
- task.retrying
- task.cancelling
- task.step.started
- task.step.completed
- task.step.failed
- task.replanned
- task.verification.started
- task.verification.passed
- task.verification.failed
- task.cancel.requested
- task.succeeded
- task.partially_succeeded
- task.cancelled
- task.failed
- task.expired
- artifact.created
- device.command.acknowledged

Device Command events and states remain a separate lifecycle; a completed Device Command does not imply Task success.

Events are append-only. Corrected facts are new events, not mutation of old history. Event consumers must be idempotent.

## 7. API contract conventions

### 7.1 Request context

Every authenticated command resolves server-side:
- Principal;
- Account membership;
- Workspace access;
- action permission;
- feature availability;
- request/correlation ID.

Never trust client-supplied `account_id`, `user_id`, role, approval state or tool permission without resolving membership and policy server-side.

### 7.2 Error envelope

```json
{
  "error": {
    "code": "CONNECTOR_POLICY_DENIED",
    "message": "This action is not permitted.",
    "retryable": false,
    "correlationId": "uuid",
    "details": {}
  }
}
```

No stack traces, credentials, raw provider responses or sensitive prompt context in client errors.

### 7.3 Commands and idempotency

- Create task: client idempotency key scoped by Account + Principal.
- Approve action: one-time approval ID + action digest.
- Cancel: command idempotency and state transition check.
- Device command: unique command ID, expiry, sequence, device audience and signed payload.
- External integration call: adapter idempotency where supported; otherwise reconciliation before retry.

## 8. Data model — logical tables (proposal only; физические миграции не утверждены)

### Identity and scope
- `connector_accounts`
- `connector_memberships`
- `connector_workspaces`
- `connector_workspace_memberships` (optional if account membership is sufficient)

### Runtime
- `connector_tasks`
- `connector_execution_plans`
- `connector_task_steps`
- `connector_step_attempts`
- `connector_task_events`
- `connector_task_results`

### Security and agents
- `connector_permission_grants`
- `connector_approvals`
- `connector_policy_decisions`
- `connector_agents`
- `connector_agent_versions`
- `connector_agent_tool_bindings`

### Providers and integrations
- `connector_model_providers`
- `connector_models`
- `connector_integrations`
- `connector_integration_connections` (secret references only)

### Workspace and devices
- `connector_artifacts`
- `connector_artifact_versions`
- `connector_devices`
- `connector_device_sessions`
- `connector_device_commands`

### Automation and memory
- `connector_workflows`
- `connector_workflow_versions`
- `connector_workflow_runs`
- `connector_memory_items`
- `connector_memory_provenance`

### Audit and observability
- `connector_audit_events`
- `connector_usage_records`
- `connector_outbox_events` (only if chosen transaction boundary requires outbox)

No SQL migration should be written until ownership, indexes, RLS policies, retention, partitioning and transaction boundaries have been reviewed.

## 9. Application ports

Core must depend on interfaces, not vendor SDKs:

- `IdentityPort` — resolve Principal and session.
- `AccessPolicyPort` — authorize action and evaluate approval.
- `TaskRepositoryPort` — aggregate persistence and atomic transitions.
- `EventStorePort` — append/read task events.
- `ExecutionLeasePort` — claim/heartbeat/release work.
- `ModelProviderPort` — invoke model with typed capabilities and budget.
- `ToolExecutionPort` — execute typed tool invocation under policy.
- `ArtifactStorePort` — persist and retrieve artifacts.
- `BillingUsagePort` — reserve/check/record usage through Billing application boundary.
- `DeviceGatewayPort` — send authorized device command and receive signed receipt.
- `AuditPort` — append security/audit evidence.
- `ClockPort` and `IdGeneratorPort` — deterministic tests.

Legacy adapters:
- Supabase Auth/DB adapter for current deployment only.
- Existing Project repository adapter.
- Existing Billing RPC adapter.
- Existing AdminTask/AgentExecution read adapter.

## 10. Vertical slice 1 — integrated hybrid execution + Computer Use

### User journey
1. User submits a natural-language request through an existing StartTechPro surface (initially Portal); this is not a separate CONNECTOR application.
2. Existing authenticated identity resolves to Principal + Personal Account + authorized Workspace membership.
3. Shared StartTechPro application contracts create a durable Task and initial event.
4. AI/Planner produces a versioned plan with explicit execution targets and permission requirements.
5. Central Policy confirms read-only L1 and any narrowly scoped L2/L3 grants; local execution additionally requires local policy approval.
6. Cloud-side authorized read tools retrieve only permitted data.
7. Orchestrator routes a typed command through the Device Gateway to a paired Local Agent on the selected desktop OS.
8. Local Agent performs a bounded Computer Use operation using accessibility-first inspection and allowlisted UI/file actions; user-visible consent and session indicator apply.
9. Local Result Verifier checks the actual postcondition (target application/UI state or file path/content/hash); it does not trust the model's claim of success.
10. Shared Workspace receives the artifact and provenance/evidence; Task timeline and audit trail record cloud and local events.
11. Task reaches `succeeded` only after all required verifications pass; existing StartTechPro surface presents result and limitations.

### Explicit non-goals for the first slice
- No payment, wallet, subscription or refund mutation.
- No new external infrastructure or Yandex resource creation.
- No arbitrary shell, unrestricted terminal or unrestricted browser control.
- No autonomous publish/send/delete, destructive overwrite or critical external side effect.
- No cross-device remote access beyond the explicitly paired and authorized device.
- No claim of universal OS/app control; first desktop OS is selected after a security/accessibility/packaging spike.
- No production provider credentials or secrets in task/event/artifact payloads; provider enablement follows separate approval.

### Acceptance criteria
- A task persists across server restart.
- Same idempotency key returns the same Task.
- Cross-account access is denied at repository and API layers.
- Every state transition produces an immutable event.
- Failed verifier cannot yield `succeeded`.
- A Task in the `succeeded` state points to a stored artifact with hash, size, type, provenance and scope.
- Task timeline reconstructs state from persisted events.
- Tests cover duplicate requests, concurrent transitions, retry, crash recovery, cancellation and permission denial.

## 11. Decisions still open

| Decision | Recommendation | Why | Required approval |
|---|---|---|---|
| D-01 Account model | Personal Account per existing user; Organization Accounts, multiple memberships and shared Workspaces supported by the model | Backward-compatible without blocking collaboration | No — agreed |
| D-02 First vertical slice | Integrated hybrid Core + minimal Local Agent/Computer Use on one desktop OS, bounded read/prepare actions and verified artifact | Proves the defining cloud-to-local execution path without opening critical side effects | No — agreed |
| D-03 Queue/worker | Start with in-process worker only for local tests; production adapter selected after operational review | Avoid premature infrastructure lock-in | Yes |
| D-04 Artifact persistence | Port abstraction first; choose provider only after storage/infrastructure review | No Yandex resources now | Yes |
| D-05 Desktop OS | Defer until platform spike | Need capability/security evidence | Yes |

## 12. Definition of ready for implementation

Before first runtime code:
- D-01 and D-02 are agreed; their detailed schemas/contracts still pass technical review;
- aggregate ownership and legacy mappings signed off;
- API/event schemas reviewed;
- threat model and permissions matrix reviewed;
- migration plan includes RLS, rollback and backfill;
- CI runs on CONNECTOR PR/push;
- no direct provider SDK in Core;
- no secrets in task/event/artifact payloads;
- regression suite for current portal, billing, projects and admin routes defined.
