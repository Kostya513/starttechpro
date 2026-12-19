# StartTechPro — ecosystem gap & compatibility matrix

**Дата:** 18 декабря 2026 г.  
**Репозиторий:** `Kostya513/starttechpro`  
**Ветка:** `connector/architecture-foundation`  
**Актуальный baseline для этой итерации:** доменная карта `7dbb4957fd60295c1a8d94dfdf66351fe229ffdc` и кодовые файлы CONNECTOR-ветки, сравниваемой с `ecosystem-v1`.  
**Сравнение веток:** CONNECTOR-ветка ahead на 339 commits, behind на 0 commits; merge base `d7bca75a154b37de539e799d5b9df7c3b164d2f4`.  
**Статус:** аналитический документ; предложения требуют архитектурной приёмки; production code и DB schema не менялись.

---

## 1. Назначение и правила чтения

Матрица связывает текущие подтверждённые capabilities с целевой архитектурой StartTechPro, определяет разрывы, совместимость, зависимости, риски и критерии приёмки.

Статусы:
- **CURRENT** — существует в коде/схеме; production runtime отдельно не подразумевается.
- **PARTIAL** — есть часть модели или flow, но lifecycle/инварианты неполны.
- **GATED** — код существует, но запуск намеренно закрыт или ограничен.
- **DESIGNED** — описано в документации, не реализовано как рабочая capability.
- **UNKNOWN** — требует внешнего evidence или продуктового решения.
- **TARGET** — рекомендуемое целевое состояние.

Приоритеты:
- **P0** — блокирует корректность генеральной архитектуры или безопасный запуск следующего слоя.
- **P1** — необходимо до production rollout соответствующего домена.
- **P2** — нужно для масштабирования/зрелости, но не блокирует проектирование ядра.

Матрица не означает согласие на реализацию. Любая schema/API/code change требует отдельного техплана и согласования.

## 2. Архитектурные инварианты совместимости

1. StartTechPro — единая экосистема; CONNECTOR — общая интеллектуальная и исполнительная capability внутри неё, не отдельное приложение или самостоятельный продукт.
2. Existing domain remains source of truth: Identity owns identity, Project owns project lifecycle, Billing owns money, Support owns tickets, Operations owns internal work.
3. Не переименовывать существующий `user_id` в `account_id` и не переносить ownership массово. Сначала additive Principal→Account mapping и проверка всех связей.
4. Existing `tasks` (admin/operations) и `agent_executions` (history) не переиспользовать как CONNECTOR Runtime.
5. Не считать mock/interface/config/UI/design документ реализованным provider, agent, device или production capability.
6. Не подключать Yandex services до исследования и согласования; Supabase migration должна быть обратимой/поэтапной и сохранять auth, finance и data invariants.
7. Первая CONNECTOR vertical slice должна быть гибридной cloud + Local Agent/Computer Use, но с узким allowlist действий, явным pairing, локальным consent, stop/revoke и проверкой результата.
8. Финансовые, юридически значимые, публичные и разрушительные действия требуют отдельного authorization/approval path; модель или агент не может выдать себе полномочие.
9. Каждый cross-domain side effect должен быть идемпотентным, наблюдаемым и иметь определённую семантику отказа/повтора/компенсации.
10. Нельзя сообщать пользователю об успешном действии, если оно не подтверждено authoritative result/verifier.

## 3. Gap & compatibility matrix

| ID | Домен / capability | Current evidence | Target state | Gap / compatibility concern | Priority |
|---|---|---|---|---|---|
| G-001 | Product identity | README и public strategy описывают managed digital studio; CONNECTOR docs — ecosystem intelligence layer | Единая продуктовая модель: StartTechPro ecosystem, внутри неё сервисные и интеллектуальные capabilities | Нужна связная продуктовая архитектура, которая сохраняет текущий delivery business и не превращает CONNECTOR в отдельный продукт | P0 |
| G-002 | Product/service catalog | Public pricing/pages, project type enum; canonical catalog schema не подтверждена | Versioned service/capability catalog + commercial offer/quote lifecycle | Нельзя считать public page источником коммерческой истины; тарифы, услуги, custom estimates и subscriptions нужно согласовать | P0 |
| G-003 | Customer/CRM lifecycle | contact_requests + intake limits; полноценная lead/opportunity CRM не подтверждена | Lead → qualification → customer relationship → engagement/offer | Contact request нельзя автоматически трактовать как Customer, Account или Project; нет подтверждённого lifecycle conversion | P1 |
| G-004 | Principal identity | Supabase Auth `auth.users`, `profiles` | Ecosystem Principal abstraction preserving existing auth IDs | Нужен provider-neutral identity port; нельзя ломать session, auth callback и user_id references | P0 |
| G-005 | Personal/Organization Account | Current data user-centric; Account/Membership absent in migrations 001–016 | Personal Account per existing Principal; Organization Accounts later | Additive mapping and ownership policy; org memberships/invitations/roles not defined physically | P0 |
| G-006 | Authorization | route auth/ownership checks, RLS, admin email allowlist | Central policy contracts + domain enforcement + RLS backstop | Email allowlist не является полноценным RBAC/ABAC; service-role routes требуют strict scoping; policy decision/audit consistency | P0 |
| G-007 | Workspace | No canonical persistent Workspace model found | Shared StartTechPro Workspace, linked to Account and Project | Workspace membership inheritance, artifact ownership, sharing, retention and collaboration model unresolved | P0 |
| G-008 | Project ownership | `projects.user_id` and ownership-filtered routes | Project remains domain aggregate with additive Account/Workspace scope mapping | Preserve user ownership; no bulk transfer or client-supplied account authority | P0 |
| G-009 | Project lifecycle | project status + project_versions; create/provision separated only partially | Intake/scope → approved delivery → execution → QA/review → acceptance → active/support/closed | Commercial agreement, milestones, deliverables, acceptance and human operations linkage incomplete | P0 |
| G-010 | Operations tasks | `tasks` with todo/in_progress/review/done/cancelled; admin API | Operations Task domain for human work | Admin task and AI execution task have different actor, lifecycle, permissions and evidence; keep separate | P0 |
| G-011 | CONNECTOR task runtime | No canonical durable task/plan/step/attempt/event schema in current migrations | Durable task aggregate, immutable plan versions, steps, attempts, events, leases, cancel/replan | Existing admin tasks and agent history cannot satisfy runtime semantics; new schema/contracts required | P0 |
| G-012 | Agent catalog/execution | Agent role/config + in-memory orchestrator; simulated callAgent, production blocks | Provider-neutral model/agent catalog and real execution adapters | Config enum is not provider integration; require provider health, timeouts, budgets, structured output and trace | P0 |
| G-013 | Project provisioning | Provisioning routes gated; domain/hosting adapters are mocks | Durable provisioning workflow with real adapters, idempotent steps and verified external state | Current mock path contains a financial side effect (see §4); rollback/deprovision actions are not real provider compensation | P0 |
| G-014 | Billing/Wallet | Wallet, ledger, payment/refund/subscription schema and transactional functions | Billing remains financial source of truth behind explicit ports | Account transition must preserve user-scoped ledger ownership, idempotency, refund/debt semantics and provider reconciliation | P0 |
| G-015 | Subscription | subscription tables/history and payment settlement paths | Explicit plan lifecycle, renewals, cancellation, grace/dunning and entitlements | Need reconcile subscription status, plan catalog, wallet tier and feature entitlement source of truth | P1 |
| G-016 | Payments/refunds | YooKassa code paths, idempotency, provider canonical fetch, refund lifecycle | Durable intent→provider→reconciliation→settlement/receipt flow | No merchant sandbox E2E evidence; external provider state must remain canonical for provider facts | P0 |
| G-017 | Partner/referrals | partner_codes/referrals, attribution and commission ledger path | Partner lifecycle/terms separate from financial settlement | Attribution and commission eligibility require lifecycle/dispute/reversal policy; Billing still owns money | P1 |
| G-018 | Investment/white-label | tables/pages/API, some features disabled | Separate domains only if strategic/legal model approved | Do not infer market-ready or regulated capability from records/UI; require product/legal decision | P1 |
| G-019 | Support | support_tickets GET/POST and basic statuses | Ticket lifecycle, assignment, SLA, escalation, communications and resolution | Support ticket != lead != operations task; relationships must be explicit | P1 |
| G-020 | Workspace artifacts | no canonical artifact store/metadata model confirmed | Common artifact/document service with provenance, hash, size, owner scope and verification | Need avoid duplicate stores and untrusted agent claims; retention and storage provider unresolved | P0 |
| G-021 | Memory | in-process Map in orchestrator; no durable memory schema | Account/workspace/project/task-scoped memory with retention and provenance | Process-local Map is ephemeral and unsafe as cross-session source of truth | P1 |
| G-022 | Integrations | Supabase, YooKassa, email/Telegram helpers, provider abstractions | Integration registry, capability scopes, health, secret references and revocation | Existing direct env/config code is not a unified integration control plane | P1 |
| G-023 | Device/Local Agent | design docs only; no device registry or executable agent confirmed | Paired device identity, signed command channel, local policy, action validation and receipts | Need OS feasibility spike and threat model; cloud cannot silently control local device | P0 |
| G-024 | Computer Use | not implemented as runnable product capability | Hybrid task execution with observe/act/verify, scoped permissions and emergency stop | User requires Computer Use in first practical vertical slice; must not be deferred out of first slice | P0 |
| G-025 | Automation | no durable workflow/schedule runtime confirmed | Workflow definitions, triggers, runs, retries, cancellation and audit | Task orchestration is not the same as recurring automation; avoid conflating them | P1 |
| G-026 | Analytics | analytics_events/snapshots and admin view | Product analytics with versioned events and reliable aggregation | Need event ownership, schema evolution, retention and aggregate completeness | P1 |
| G-027 | Audit/observability | audit_logs and app logs; full distributed tracing not confirmed | Separate immutable audit evidence from telemetry and analytics; correlation IDs/traces | A log line or analytics event is not proof of authorization or successful execution | P0 |
| G-028 | API contracts | existing app-specific routes; inconsistent envelopes/contracts | shared versioned contracts, typed errors, correlation/idempotency, domain ports | Need avoid second product namespace; route placement remains a design decision | P0 |
| G-029 | Data governance | RLS, some financial hardening, legal pages | data classification, consent, retention, deletion, residency, provider data governance | Need map actual data flows and external model/provider exposure | P0 |
| G-030 | Infrastructure | Supabase current; Yandex strategic direction only | Provider-neutral ports and phased migration plan to approved Yandex services | Do not start resource provisioning or credentials before architecture and cost/security evaluation | P0 |
| G-031 | Deployment/reliability | CI build/test/DB smoke; production runtime evidence incomplete | staging/prod parity, backup/restore, SLOs, alerting, incident response | CI success does not prove external service integration or production readiness | P1 |
| G-032 | UI/UX surfaces | Web, Portal, Internal Next.js apps | Coherent ecosystem interaction model with role-aware surfaces and shared design system | Separate app surfaces should not imply separate identities/products; navigation and task context should be unified | P1 |
| G-033 | Market/legal readiness | legal pages/docs and market-readiness audit | verifiable legal, tax, privacy, consumer, payment and service delivery readiness | Requires qualified external review; code cannot establish legal compliance | P0 |

## 4. Newly confirmed high-impact compatibility issue: mock provisioning can debit wallet

Static inspection of `packages/orchestrator/src/provisioner.ts` revealed an important mismatch between the safety comment and the actual non-production path:

- The function returns early in production or unless `ALLOW_MOCK_PROVISIONING === "true"`.
- When the mock path is explicitly enabled in non-production, execution proceeds to `checkBeforePublish` and then calls `deductFromWallet(...)` before simulated infrastructure steps.
- The source comment says mocks must never charge a customer, but the control flow does not enforce that invariant.
- This means the local/mock provisioning path is not financially side-effect-free by construction. If configured against a database containing real wallet data/credentials, it can attempt a real ledger debit even though external infrastructure work is mocked.

**Assessment:** P0 safety/compatibility defect in an existing code path. This document does not change code and does not execute this flow.

**Required remediation before any mock provisioning test against non-disposable data:**
1. Mock mode must use a non-financial fake Billing port or explicit no-charge mode.
2. Production Billing port must be unavailable to mock provisioning by dependency construction, not merely guarded by environment condition.
3. Test must assert zero wallet/ledger mutations in mock mode.
4. Idempotency and compensation tests must cover crash after every provisioning step.
5. Deprovisioning must not report successful provider deletion when it only logs intended operations.

This finding must be reviewed against existing provisioner tests before a code change is planned.

## 5. Additional code-level findings to include in the remediation plan

### F-01 — Admin task API validation is incomplete
The admin task POST route validates title and truncates description, but passes `assigneeId`, `projectId` and `dueDate` through with weak/no format and existence validation. Target: shared Zod schema, UUID/date validation, project/assignee existence and authorization checks, strict unknown-field policy, and DB constraints where appropriate.

### F-02 — Admin users aggregation can be silently incomplete
The admin users route loads profiles with limit 500 and wallets/projects with limit 10,000, then aggregates in memory. Only the profile count contributes to `truncated`; wallet/project truncation is not independently represented. Target: database-side aggregate/pagination and explicit completeness metadata.

### F-03 — Provisioning rollback/deprovisioning semantics are not real provider compensation
The inspected provisioner contains comments describing production API calls where no provider action occurs; deprovisioning logs intended deletions and then marks project archived. Target: adapter result must be authoritative; a step is completed only after provider confirmation; compensation must be idempotent and independently verified.

### F-04 — Current admin and user routes use different authority patterns
Admin endpoints use email allowlist and service-role access. User portal endpoints combine session authentication, ownership filters and sometimes service client. Target: shared server-side policy boundary, with per-domain authorization and no service client exposure to agent/tool code.

### F-05 — Existing task/status vocabularies are domain-specific
Project, admin task, agent history, payment, refund and subscription states have distinct meanings. Target: retain bounded state machines; do not create one global generic status enum.

## 6. Recommended migration sequence (logical, not yet implementation-approved)

### Phase A — Protect and clarify existing truth
1. Freeze current domain ownership and invariants in architecture records.
2. Resolve mock provisioning financial side-effect defect before enabling mock path against any shared/non-disposable DB.
3. Complete API validation and aggregation remediation designs.
4. Audit SQL function privileges, SECURITY DEFINER/search_path, RLS, grants and service-role boundaries.
5. Define customer/project/service catalog lifecycles and the financial entitlement source of truth.

### Phase B — Ecosystem identity and workspace foundations
1. Define Principal→Personal Account mapping without changing `auth.users.id`.
2. Define future Organization Account/Membership and workspace sharing model.
3. Additive project-to-account/workspace binding with backfill, dual-read validation and rollback.
4. Define canonical Workspace and Artifact ownership/retention.
5. Keep Billing ownership unchanged until separate account billing decision and reconciliation design.

### Phase C — Shared ecosystem contracts
1. Canonical request/response/error envelope, correlation and idempotency.
2. Domain ports for Identity, Project, Workspace, Billing, Operations, Support, Integration, Device, Audit.
3. Authorization policy contract and action-bound approval semantics.
4. Event vocabulary, versioning, outbox/delivery and replay behavior.
5. Compatibility tests across Web, Portal and Internal surfaces.

### Phase D — CONNECTOR runtime and hybrid vertical slice
1. Durable Task/Plan/Step/Attempt/Event/Approval model separate from admin tasks.
2. Worker/lease/retry/cancellation and immutable plan version semantics.
3. Model provider adapters with explicit data governance and budgets.
4. Local Agent pairing, device identity and signed command protocol.
5. First OS-specific Computer Use scenario, narrowly scoped and reversible.
6. Verification of actual local result, artifact provenance, emergency stop and revoke.
7. End-to-end user acceptance before expansion.

### Phase E — Infrastructure and production evolution
1. Select Yandex services only after comparative architecture/cost/security evaluation.
2. Design data/auth/billing migration and rollback before provider resources are created.
3. Run staging integration, backup/restore, security, provider sandbox and operational drills.
4. Enable production capabilities individually behind explicit release gates.

## 7. Decision register — unresolved before master architecture approval

| Decision | Current recommendation | Needs user/product approval? |
|---|---|---|
| D-01 CONNECTOR position | Internal shared capability of StartTechPro | No; already established |
| D-02 Personal Account | One Personal Account per existing Principal; org support later | Concept accepted; physical model still needs review |
| D-03 Billing owner during Account rollout | Preserve current user-scoped Billing ownership until explicit decision | Yes, before billing schema change |
| D-04 Workspace membership | Account-level default with explicit project/workspace grants; avoid implicit broad sharing | Yes |
| D-05 CRM scope | Define minimum customer lifecycle before choosing full CRM or lightweight domain | Yes |
| D-06 Service catalog | Canonical offerings/quotes with clear distinction from subscriptions and concepts | Yes |
| D-07 Investment/white-label | Confirm active strategic business lines or dormant/legacy | Yes |
| D-08 First Local Agent OS | Choose after feasibility/security spike; no OS assumed | Yes |
| D-09 Worker/queue | Select only after durable task and operational requirements comparison | Yes |
| D-10 Artifact storage | Define provider-neutral port; select provider after infrastructure decision | Yes |
| D-11 Yandex target services | Research options; do not connect yet | Yes |
| D-12 Microservices vs modular monolith | Start with logical modular boundaries; defer physical decomposition | Revisit with scale evidence |

## 8. Acceptance criteria for the gap analysis

This phase is complete only when:
- every current public/user/internal journey maps to an owning domain;
- every persisted entity has an owner, principal key, lifecycle and retention classification;
- each cross-domain command has auth, idempotency, audit, retry and failure semantics;
- existing Billing/Project/Support/Operations behavior remains compatible through migration;
- no legacy table is silently repurposed for a different aggregate;
- each target capability is labeled CURRENT/PARTIAL/GATED/DESIGNED/UNKNOWN;
- each P0/P1 gap has an owner, dependency, test strategy and acceptance evidence;
- all unresolved product decisions are visible and not hidden as assumptions;
- architecture diagrams and roadmap are traceable to source files and migrations;
- no production code or schema is changed merely to make the documents appear complete.

## 9. Scope limitation and next work

This matrix is based on repository evidence and selected representative route/source inspection. It is not yet a complete line-by-line audit of every UI journey, every SQL policy/function, or external runtime. The following must still be inspected before master architecture sign-off:
1. all migration definitions, FK/index/check constraints, triggers, functions, grants and RLS policies;
2. all UI-to-API flows and user-facing feature flags;
3. full Project/Subscription/Payment/Refund state transition code and tests;
4. all environment variable reads and secret boundaries;
5. all integration helpers and their actual production configuration assumptions;
6. test coverage mapped to domain invariants;
7. actual staging/production evidence supplied by authorized environment checks.

**Conclusion:** StartTechPro can evolve without discarding its current business foundation, provided the transition is additive and domain-owned. The main architecture risk is not merely missing CONNECTOR code; it is introducing ecosystem abstractions that accidentally override existing sources of truth, or enabling partially mocked workflows with real side effects. The next stage must close the P0 ownership, security and lifecycle questions before a master target architecture and implementation roadmap are approved.
