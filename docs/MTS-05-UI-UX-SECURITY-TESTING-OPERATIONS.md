# MTS-05 — UI/UX, Security, Testing, Operations и Acceptance

Версия: 1.0-draft | Дата: 18.12.2026

## 1. Цель

Установить требования к пользовательскому опыту, безопасности, качеству, эксплуатации и доказательствам готовности CONNECTOR.

## 2. Принципы UI/UX

- Premium означает ясность, скорость, предсказуемость, доступность и визуальную цельность, а не максимальное количество эффектов.
- Единая design system: tokens, typography, spacing, color, elevation, motion, responsive breakpoints.
- Общие компоненты для web/portal/internal; platform-specific patterns допускаются там, где различается роль.
- UI должен различать состояния CONNECTOR Task (`requested`, `planning`, `awaiting_approval`, `queued`, `running`, `waiting`, `verifying`, `retrying`, `cancelling`, `succeeded`, `partially_succeeded`, `failed`, `cancelled`, `expired`) и отдельные состояния Device Command (включая `completed`). Представления loading, empty, error, partial, offline и degraded являются UI-состояниями отображения, а не значениями Task lifecycle.
- Единый task composer доступен глобально, но контекст проекта/устройства/интеграции виден пользователю.
- Пользователь видит план до исполнения, текущий шаг, исполнителя, используемые данные/модель, требуемые разрешения и ожидаемый результат.
- Critical approval показывает точное действие, ресурс, последствия, объём и срок; никакого согласия «на всё».
- Доступность: keyboard navigation, focus management, screen reader semantics, contrast, reduced motion.
- Responsive layouts и touch targets проверяются на реальных разрешениях.

## 3. Основные поверхности

HOME: health, active tasks, devices, models, agents, integrations, approvals, recent artifacts, resource/cost summary. Не показывать фиктивные проценты и статусы.

AI CENTER: model/provider catalog, capabilities, policies, default/manual routing, connection health, cost/usage, test playground.

AGENTS: catalog, configuration/versioning, tools, grants, context, limits, runs, evaluation.

ORCHESTRATOR: task graph, dependencies, timeline, live events, checkpoints, retry/cancel, output.

COMPUTER USE: device/session, visible activity, screenshots only with consent, action history, stop.

DEVICES: pair, capabilities, health, grants, update, revoke.

INTEGRATIONS: browse, connect, scope review, status, reconnect, disconnect.

AUTOMATION: builder, triggers, conditions, approvals, run history, pause/disable.

WORKSPACE: projects, files, documents, artifact versions, local/cloud location.

MEMORY: source-aware records, correction, retention and deletion controls.

SECURITY: policies, grants, approvals, audit, sessions, emergency stop.

MONITORING: health, traces, latency, failures, model usage, cost, queues and device fleet.

## 4. Security baseline

- Authentication and authorization enforced server-side.
- Tenant isolation tested at repository and API boundaries.
- RBAC plus contextual ABAC for resource/device/action.
- Least privilege and short-lived scoped grants.
- CSRF, XSS, SSRF, injection, IDOR, replay and rate-limit defenses.
- Secrets redaction and dedicated secret storage.
- Encryption in transit and at rest, key rotation.
- Prompt injection isolation; external content is data, never policy.
- Signed/verified local commands, nonce/TTL/idempotency.
- Audit for login, permission changes, approvals, model/tool calls, device operations, exports and financial actions.
- Data minimization, retention, export, deletion and privacy transparency.
- Emergency stop and revocation are tested controls, not decorative buttons.

## 5. Observability

Use structured logs with correlation_id, task_id, step_id, actor, provider, model, device, integration, outcome and latency. Do not log raw secrets or unrestricted prompt content. Traces cover request → plan → model → tool → device → verifier → artifact. Metrics include success/failure, queue depth, latency, retries, token/compute usage, estimated/actual cost, active devices and integration health.

## 6. Test strategy

- Unit: domain logic, policies, routing, state transitions, parsers.
- Contract: provider, integration, device protocol and API schemas.
- Integration: database transaction, queue, object storage adapter, webhook and event handling.
- E2E: user journey from task creation through approval, execution, verification and artifact delivery.
- Security: tenant isolation, privilege escalation, replay, prompt injection, path traversal, SSRF, token leakage, unsafe tool calls.
- Reliability: worker restart, duplicate event, provider timeout, device offline, queue redelivery, cancellation and partial failure.
- Performance: concurrency, p95/p99 latency, resource and cost ceilings.
- Visual regression and accessibility for major UI states.

## 7. Сквозной acceptance scenario

Пользователь просит: найти разрешённые документы проекта, проанализировать их, подготовить отчёт, создать папку в выбранном каталоге компьютера, сохранить документ и подтвердить результат.

Приёмка проходит только если:
1. Система уточняет проект, источники и локальную папку, если они неоднозначны.
2. Отображает план, модель, инструменты, данные и нужные grants.
3. Проверяет доступ к документам и устройству.
4. Выполняет анализ с provenance источников.
5. Создаёт документ и проверяет его содержимое.
6. Перед созданием папки/записью получает необходимое разрешение.
7. Передаёт типизированную команду локальному агенту.
8. Агент проверяет локальную политику и безопасный путь.
9. Файл сохраняется, затем проверяются путь, размер, checksum и возможность чтения.
10. Workspace показывает корректный локальный путь и артефакт; пользователь получает отчёт и evidence.
11. При временной недоступности устройства/сети или ожидании разрешения задача переходит в `waiting` с обязательным `waiting_reason`. При окончательном отказе или невозможности продолжения она завершается как `failed`, `cancelled` или `expired` согласно фактической причине. `partially_succeeded` допустим только после reconciliation, подтверждающего уже выполненные side effects и безопасную остановку оставшейся работы.

## 8. Release gates

- No mock presented as production.
- No integration status without live health evidence.
- No autonomous execution before policy, audit and emergency stop tests.
- No payments/critical external actions without explicit approval and provider reconciliation.
- No production launch without backup/restore, incident response, rollback, monitoring, privacy and support readiness.
- No platform capability claim without OS-specific verification.

## 9. Приёмка MTS-05

- Главные сценарии проходят E2E.
- UI доступен с клавиатуры и адаптивен.
- Статусы соответствуют реальному backend state.
- Security suite закрывает критические abuse cases.
- Трассировка связывает все стадии задачи.
- Runbook, rollback, backup/restore и incident response проверены.
