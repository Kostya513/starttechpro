# StartTechPro — текущая и целевая доменная архитектура

**Дата анализа:** 18 декабря 2026 г.  
**Repository:** `Kostya513/starttechpro`  
**Branch:** `connector/architecture-foundation`  
**Baseline commit:** `f4ea10ea7ea60730338004c010a40718843f883d`  
**Related inventory:** `docs/STARTTECHPRO_CURRENT_STATE_SYSTEM_INVENTORY.md`  
**Status:** domain reconstruction and target boundary proposal; not an approved physical schema or implementation plan.

---

## 1. Назначение документа

Документ реконструирует домены StartTechPro по существующим migrations, API routes, application code и архитектурным решениям. Он отвечает на четыре вопроса:

1. Какие реальные доменные области уже существуют?
2. Какие сущности и данные находятся под контролем каждой области?
3. Каковы фактические жизненные циклы и зависимости?
4. Как эти домены должны взаимодействовать в единой целевой экосистеме?

Важно различать:
- **Current** — подтверждается исходным кодом или SQL migrations;
- **Partial / gated** — часть логики существует, но путь ограничен, имитируется или выключен;
- **Designed** — описано в архитектурных документах, но не реализовано;
- **Unknown** — нельзя установить без внешнего окружения, runtime evidence или дополнительного решения.

Документ не объявляет концептуальные сущности существующими таблицами и не разрешает менять схему.

## 2. Общая доменная модель StartTechPro

StartTechPro следует рассматривать как одну экосистему с несколькими специализированными бизнес- и платформенными доменами.

**Доменное разделение описывает внутреннее распределение ответственности одной IT-компании-экосистемы, а не набор самостоятельных продуктов или технических скелетов.** Целевая бизнес-способность StartTechPro — принять потребность и обеспечить полный цикл: анализ → проектирование → создание с нуля → интеграция → подготовка и запуск инфраструктуры → эксплуатация → управление → поддержка и развитие. Каждый домен вносит свою часть в общий результат; клиентский путь и операционная модель должны оставаться сквозными.

Предлагаемое разделение верхнего уровня:

1. Identity & Access — кто действует и в каком контексте.
2. Customer & Engagement — входящие обращения и клиентские отношения.
3. Product & Service Catalog — какие услуги и продуктовые предложения существуют.
4. Project & Delivery — обязательства, проекты, выполнение работ и результаты.
5. Workspace & Information — совместная рабочая среда и артефакты.
6. Billing & Finance — платежи, баланс, подписки, возвраты и финансовый ledger.
7. Partner & Growth — реферальная атрибуция и партнёрские отношения.
8. Investment & Licensing — инвестиционные и white-label записи.
9. Support & Customer Care — поддержка после обращения/покупки.
10. Operations & Administration — внутреннее управление работой и контроль.
11. Intelligence & Execution (CONNECTOR capabilities) — понимание задач, планирование, маршрутизация, агенты и исполнение.
12. Integration & Device Management — подключённые сервисы и доверенные устройства.
13. Analytics & Observability — продуктовые, операционные и технические сигналы.
14. Governance, Security & Compliance — политики, согласия, аудит, риски и соответствие.

Это доменная карта, не утверждение о 14 отдельных микросервисах. Реализация может оставаться модульным монолитом/monorepo, если границы данных, ответственности и контрактов соблюдаются.

Домены должны быть связаны сквозными lifecycle-контрактами и единым контекстом клиента/аккаунта/проекта. Разные интерфейсы, пакеты, интеграции и execution-механизмы — это способы реализации единой способности StartTechPro, а не самостоятельные бизнес-системы. Ни один домен не должен вынуждать пользователя вручную собирать целое из несогласованных модулей.

## 3. Current domain map

### 3.1 Identity & Access

**Current records**
- Supabase Auth `auth.users`;
- `profiles`, где `profiles.id` связан с `auth.users.id`;
- user session, получаемая server-side через Supabase Auth;
- внутренний admin allowlist через `ADMIN_EMAILS`.

**Ownership / source of truth**
- Auth provider владеет credential/session identity.
- `profiles` содержит пользовательские профильные атрибуты.
- В существующих бизнес-таблицах `user_id` обычно ссылается на `auth.users(id)`.

**Observed limitations**
- Нет подтверждённой canonical Account/Membership/Workspace schema в migrations 001–016.
- Email allowlist — текущий внутренний admin gate, но не полноценная модель durable RBAC/ABAC.
- `user_id` не равен Account ID и не должен переименовываться механически.

**Target responsibility**
- Единая ecosystem Identity & Access capability.
- Principal, Personal Account, Organization Account, Membership, Workspace membership, role/policy binding.
- Сохранение legacy principal identity и additive mapping существующих ресурсов.
- Каждый домен принимает уже разрешённый Principal/Account context, но сам не доверяет клиентским account/role claims.

**Status:** current identity implemented; ecosystem account/membership model designed, not implemented.

### 3.2 Customer & Engagement

**Current records**
- `contact_requests` — публичные обращения;
- `contact_intake_limits` — ограничение частоты intake;
- публичный `/api/contacts` route;
- пользовательские профили и support tickets.

**Observed flow**
- Public visitor submits contact request;
- server validates name/email/message/consent;
- production intake controlled by `ENABLE_CONTACT_INTAKE`;
- rate-limit slot is consumed;
- contact request is stored with status `new`.

**Missing / unknown**
- Не обнаружена canonical CRM lead/opportunity pipeline.
- Не подтверждены lifecycle квалификации, назначения менеджера, предложения, договора, коммерческой сделки и customer account lifecycle.
- Не следует считать `contact_requests` полноценной CRM.

**Target responsibility**
- Customer/Engagement owns lead intake, qualification, contact history and conversion into customer relationship.
- Project domain owns project delivery after a qualified engagement/approved scope.
- Billing owns payment obligations and settlement, not CRM.

**Status:** contact intake implemented with production gate; CRM/customer lifecycle not established in inspected schema.

### 3.3 Product & Service Catalog

**Current evidence**
- Public pages describe service/product directions and pricing.
- Project types enum: `website`, `platform`, `ai-agent`, `telegram-bot`, `mobile`, `other`.
- Public product/concept pages exist, including eight explicitly research/concept directions.

**Unknown**
- No canonical normalized service catalog/pricing rules table was identified in migrations 001–016.
- Public presentation does not prove that each named concept is an available product or a provisionable service.
- Exact relation between public tariffs, custom project estimates, subscription plans and actual fulfillment requires reconciliation.

**Target responsibility**
- Product & Service Catalog owns offerings, service definitions, capability availability, commercial packaging and versioned catalog metadata.
- Billing owns actual charges/settlement; Project Delivery owns fulfillment.
- CONNECTOR may recommend catalog capabilities but cannot create commercial promises or charges without policy and authorization.

**Status:** public catalog/presentation exists; canonical catalog domain is not confirmed.

### 3.4 Project & Delivery

**Current records**
- `projects`: `user_id`, name, type, description, status, deployment/subdomain/domain-related fields;
- `project_versions`: version history, parent version, commit author/status;
- `tasks`: internal/admin task records optionally linked to project/user/assignee;
- `agent_executions`: execution history linked optionally to project/user;
- `/api/projects/list`, `/api/projects/[id]`, `/api/projects/create`;
- `/api/orchestrator/provision`.

**Observed lifecycle**
- Project creation persists a project record under authenticated `user_id`.
- Project create/provision routes fail closed in production while mock provisioning is not allowed.
- Provision route verifies project ownership and only permits selected statuses for retry.
- Project versions have per-project version number uniqueness and draft/preview/approved/merged/rolled_back/rejected statuses.
- Admin tasks use todo/in_progress/review/done/cancelled; agent execution history uses pending/running/completed/failed/cancelled.

**Important distinction**
- Project is a customer delivery aggregate.
- `tasks` is internal task management, not user-intent execution runtime.
- `agent_executions` is historical execution record, not canonical Agent Catalog nor task orchestrator.
- `project_versions` is a project change/version concept, not a generic artifact repository.

**Target responsibility**
- Project domain owns project identity, ownership mapping, delivery state, project-specific configuration and versions.
- Delivery/Operations owns human work planning, assignment, review and acceptance.
- CONNECTOR Runtime owns user-requested execution tasks/plans/steps/attempts and links them to projects when relevant; it does not replace Project aggregate or Admin tasks.
- Workspace owns shared artifacts and contextual materials, with explicit references back to Project/Task.

**Status:** project records and versioning implemented; delivery lifecycle partially represented; automated production provisioning gated; universal execution runtime designed only.

### 3.5 Workspace & Information

**Current evidence**
- Project descriptions and project versions;
- support records and analytics;
- no universal workspace/artifact/memory schema identified in migrations 001–016;
- orchestrator memory is in-process Map, not durable shared memory.

**Target responsibility**
- Ecosystem-wide Workspace, not CONNECTOR-owned workspace.
- Documents, artifacts, shared context, collaboration and retention policies.
- Artifact metadata includes owner scope, content hash, provenance, verifier status and storage reference.
- Project files and CONNECTOR-generated artifacts should be linked, not duplicated into unrelated stores.

**Status:** concept/design; no canonical persistent Workspace or Artifact domain confirmed.

### 3.6 Billing & Finance

**Current records**
- `user_wallets`;
- `wallet_transactions`;
- `payments`;
- `subscriptions`;
- `subscription_history`;
- `payment_refunds`;
- refund debt and repayment ledger semantics in later migrations;
- financial RPCs and provider reconciliation logic.

**Observed invariants / controls**
- Wallet balance is constrained non-negative in schema; refund debt is constrained non-negative.
- Financial mutations use privileged server/database paths and atomic functions.
- Migration 008 revokes broad direct writes and grants critical RPC execution to service_role.
- Payment intent idempotency is scoped by user/key.
- Refund intent has payment reference, amount, currency, provider idempotency key, lifecycle state and receipt registration status.
- Subscription settlement, partner commission and ledger updates are coordinated transactionally in the payment processing path.
- Public self-service payment creation is explicitly disabled by a feature gate in the inspected route unless operational prerequisites are satisfied.

**Target responsibility**
- Billing/Finance remains a bounded context and financial source of truth.
- It owns pricing charge execution, payment intents, settlement, wallet ledger, subscription state, refund state, debt/repayment and financial reconciliation.
- CONNECTOR may request a quote or usage authorization through a Billing port, but cannot write balances, fabricate settlement, issue refunds, or treat a model response as payment proof.
- Account migration must distinguish ecosystem Account from financial Billing Account; existing user ownership cannot be rewritten without explicit mapping and reconciliation.

**Status:** substantial code/schema/CI coverage; external provider and production readiness remain unverified and gated.

### 3.7 Partner & Growth

**Current records**
- `partner_codes`;
- `partner_referrals`;
- commission rate and referral status;
- referral attribution trigger;
- partner claim and stats APIs;
- referral commission ledger entries during payment settlement.

**Observed invariants**
- partner code unique; partner has one code;
- partner cannot refer itself;
- one referral per partner/referred user;
- referral chain protection exists in migration trigger;
- commission is recorded through wallet ledger in the settlement path.

**Target responsibility**
- Partner domain owns partner identity/eligibility, referral attribution, commission terms and relationship lifecycle.
- Billing/Finance owns actual commission settlement and ledger entry.
- Growth analytics consumes attributed events but does not become the source of truth for money.

**Status:** schema and guarded code paths exist; complete partner self-service/commercial readiness not verified.

### 3.8 Investment & Licensing

**Current records**
- `platform_investors`;
- `project_investments`;
- `white_label_licenses`;
- portal pages and stats endpoints.

**Observed limitations**
- Some stats endpoints explicitly return feature-disabled behavior.
- Records and UI do not prove an operational investment marketplace, regulated investment process, contract lifecycle, license provisioning or investor reporting system.
- Legal/regulatory suitability cannot be concluded from source code.

**Target responsibility**
- Investment and Licensing remain separate bounded domains if product/legal decisions confirm they are active strategic capabilities.
- Separate legal entities, eligibility, disclosures, agreements, lifecycle, reporting and financial settlement.
- Do not fold them into generic Projects or CONNECTOR agent runtime.

**Status:** data/UI/API footprint partial; business and legal operating model requires decision and external review.

### 3.9 Support & Customer Care

**Current records**
- `support_tickets`;
- support GET/POST API;
- statuses open/in_progress/resolved/closed;
- priorities low/medium/high/urgent;
- customer-facing portal support page.

**Observed limitations**
- No complete SLA, assignment, escalation, knowledge base, messaging thread or resolution workflow confirmed by the inspected schema.
- Support is distinct from public contact lead intake.

**Target responsibility**
- Support owns customer incidents/requests, conversation history, SLA, assignment, resolution and satisfaction feedback.
- Support may create Project/Operations tasks by explicit workflow, but ticket and task are not the same aggregate.
- CONNECTOR may assist with classification/drafting under scoped permissions.

**Status:** ticket intake/listing implemented; complete support operations not confirmed.

### 3.10 Operations & Administration

**Current records**
- `tasks` for internal/admin work;
- `agent_executions` history;
- `audit_logs`;
- internal dashboard, kanban, analytics, settings, users, orchestrator pages;
- admin APIs guarded by requireAdmin/email allowlist.

**Target responsibility**
- Operations owns internal work queues, human assignment, service delivery operations, incident response and runbooks.
- Administration owns privileged management surfaces and access policy administration.
- Audit is a cross-cutting evidence service, not a free-form admin notes table.
- Internal task lifecycle and CONNECTOR execution lifecycle remain separate, linked by explicit references where necessary.

**Status:** operational UI/data structures exist; complete organization/team/role model and durable RBAC remain incomplete.

### 3.11 Intelligence & Execution — CONNECTOR capabilities

**Current evidence**
- orchestrator package with agent roles and chain definitions;
- provider/model configuration enums;
- project provisioning abstractions;
- agent execution history;
- architecture documents for AI Engine, Model Router, Orchestrator, agents, approvals, Local Agent and Computer Use.

**Observed limitations**
- `callAgent` path in current orchestrator is simulated in non-production and blocks in production without a real provider.
- model configuration does not prove provider adapters.
- durable Task/Plan/Step/Attempt/Event/Approval runtime not found in current migrations.
- in-memory context map is not persistent memory.
- Local Agent binary, device pairing, secure command gateway and OS control are not implemented.

**Target responsibility**
- CONNECTOR is the ecosystem-wide intelligence and execution capability, not separate application/backend/product.
- It consumes ecosystem identity, workspace, projects, catalog, billing authorization, integrations, policies and audit through contracts.
- It owns task interpretation, plan versions, step/attempt orchestration, execution leases, model/tool routing, approvals coordination, result verification and task timeline.
- It does not own user identity, project truth, billing ledger, canonical artifact storage or external credentials outside integration vault boundaries.

**Status:** architectural design and partial orchestration abstractions; universal runtime not implemented.

### 3.12 Integrations & Device Management

**Current evidence**
- Supabase Auth/DB integration;
- YooKassa payment/refund code paths;
- email and Telegram helper integrations;
- domain/hosting provider interfaces and mocks;
- Vercel/Cloudflare/provider abstractions in orchestrator;
- no device registry or Local Agent runtime tables.

**Target responsibility**
- Integration domain owns connection lifecycle, provider capabilities, scopes, secret references, health and revocation.
- Device domain owns paired device identity, public key reference, capabilities, agent version, last-seen, revocation and device command receipts.
- Local Agent acts only as scoped execution endpoint and never receives database service-role authority.
- Integration credentials and device private keys must not be copied into prompts, task artifacts or ordinary application logs.

**Status:** several server/provider code paths and abstractions exist; full integration registry and device execution platform are not confirmed.

### 3.13 Analytics & Observability

**Current records**
- `analytics_events`;
- `analytics_snapshots`;
- project/user attribution;
- internal analytics page;
- application logs and CI output.

**Target responsibility**
- Analytics owns product/business event definitions and reporting aggregates.
- Observability owns traces, metrics, logs, alerts, SLOs and runtime health.
- Audit events are immutable security/business evidence and should not be conflated with product analytics.
- CONNECTOR task events should be correlated to distributed traces but should not replace audit records.

**Status:** basic event/snapshot data and UI exist; end-to-end observability/SLO/alerting not verified.

### 3.14 Governance, Security & Compliance

**Current evidence**
- RLS policies in migrations;
- auth/ownership checks in API routes;
- financial RPC privilege hardening;
- contact consent validation;
- audit logs;
- privacy/terms/consent public pages;
- security and release-readiness docs.

**Target responsibility**
- cross-cutting policies for identity, data classification, consent, retention, audit, secrets, provider data governance, approvals, incident response and compliance evidence.
- Domain services enforce their own invariants; shared policy services evaluate cross-domain authorization.
- RLS remains a database backstop, not a replacement for application policy.
- Critical actions require explicit action-bound approval and verifiable evidence.

**Open audit items**
- SECURITY DEFINER grant/search_path review for all functions, including audit functions;
- full RLS/grants/default privileges review against actual database;
- secret scanning and runtime secret exposure review;
- consent and retention mapping to actual data processing;
- real operational incident and backup/restore exercises.

**Status:** partial controls and policy design exist; full governance and production compliance are not proven.

## 4. Relationship model: current vs target

### 4.1 Current core relationships

```text
auth.users
  ├── profiles
  ├── user_wallets
  │     └── wallet_transactions
  ├── payments
  │     ├── payment_refunds
  │     └── subscriptions / subscription_history
  ├── projects
  │     ├── project_versions
  │     ├── analytics_events / analytics_snapshots
  │     ├── tasks (internal/admin)
  │     └── agent_executions (history)
  ├── partner_referrals / partner_codes
  ├── platform_investors / project_investments
  ├── white_label_licenses
  └── support_tickets

contact_requests — public intake, not necessarily linked to an authenticated user
audit_logs — privileged audit record
welcome_notification_deliveries — user notification idempotency
```

This is a user-centric relational model. It is not yet an Account/Workspace multi-tenant model.

### 4.2 Target relationship principles

```text
Principal (existing auth identity)
  └── Membership ── Account (Personal / Organization)
                       ├── Workspace ── Workspace Membership
                       │     ├── Project (existing aggregate via additive binding)
                       │     ├── Artifacts / Documents
                       │     └── CONNECTOR Task context
                       ├── Billing reference (existing Billing domain; separate ownership rules)
                       ├── Integration Connections (secret references)
                       └── Managed Devices

CONNECTOR Task
  ├── immutable Plan versions
  │     └── Steps ── Attempts
  ├── Events / Audit references
  ├── Approval references
  ├── Integration / Device commands
  └── verified Artifact references

Project Delivery ── Operations Tasks
Support Ticket ── optional Project / Operations references
Partner Attribution ── Billing commission settlement
Analytics / Observability consume correlated events
Governance / Policy applies across all domains
```

The target diagram describes ownership and relationships, not mandatory one-table-per-concept design.

## 5. Lifecycle inventory and missing transitions

| Aggregate | Current lifecycle evidence | Target lifecycle / gap |
|---|---|---|
| Contact request | new status; intake validation and storage | triage → qualified/disqualified → assigned → converted/closed; CRM workflow not confirmed |
| Project | provisioning/active/suspended/archived enum; route guards and create flow | request → scope/estimate → approved → delivery → review/acceptance → active/support/closed; full lifecycle needs reconstruction |
| Project version | draft/preview/approved/merged/rolled_back/rejected | version provenance, approval authority and rollback semantics require code-level verification |
| Admin task | todo/in_progress/review/done/cancelled | assignment, due date, dependencies, SLA, audit and project linkage |
| Agent execution | pending/running/completed/failed/cancelled | history only; replace neither with task runtime nor assume plan/attempt lifecycle |
| Payment | pending/completed/failed/refunded plus provider status | intent → provider pending → canonical provider reconciliation → settled/failed/cancelled |
| Refund | pending/succeeded/canceled plus receipt status | requested → authorized → provider submitted → reconciled → receipt/fiscal status → completed/failed |
| Subscription | active/cancelled/expired/past_due plus history | activation/renewal/grace/dunning/cancellation/expiry and provider reconciliation require complete lifecycle review |
| Support ticket | open/in_progress/resolved/closed | assignment → response → escalation → resolution → feedback/reopen |
| Referral | active/paused/banned, claim and commission logic | attribution → eligibility → earning → settlement → dispute/reversal |
| CONNECTOR task | not present as canonical persistent aggregate | requested → planning → approval → queued → running → verifying → succeeded/failed/cancelled/expired |

## 6. Cross-domain transaction boundaries

The following boundaries should be preserved:

1. Project creation does not equal infrastructure provisioning.
2. Project delivery state does not equal CONNECTOR task state.
3. Admin task does not equal user-intent execution task.
4. Agent execution history does not equal agent catalog or live execution runtime.
5. Payment provider status does not equal local settlement until canonical reconciliation.
6. Refund request does not equal completed refund; receipt registration may be a separate lifecycle.
7. Partner attribution does not itself settle money; Billing ledger owns settlement.
8. Contact request does not equal customer account or project.
9. Support ticket does not equal Operations task, although one may create/link the other.
10. Workspace artifact does not become trusted/verified solely because an agent reports success.
11. Device command acceptance does not prove OS action completed.
12. Analytics events do not replace audit evidence.

Cross-domain operations should use explicit application services, durable events/outbox or idempotent commands where justified. Do not create distributed transactions across providers or let CONNECTOR write directly into foreign domain tables.

## 7. CONNECTOR integration contract with the ecosystem

CONNECTOR consumes capabilities through bounded interfaces:

| Ecosystem domain | CONNECTOR may request | CONNECTOR must not own |
|---|---|---|
| Identity & Access | resolved Principal/Account/Workspace context, authorization decision | passwords, auth session authority, membership source of truth |
| Project | authorized project metadata, project actions | project ownership or canonical project lifecycle |
| Workspace | authorized document/artifact read/write request | independent duplicate workspace or ungoverned artifact store |
| Catalog | capability/service metadata and quote request | commercial catalog truth or unapproved offer |
| Billing | usage/quote/charge authorization and status inquiry | wallet balance, payment settlement, refund ledger |
| Operations | create/link human task with policy | internal task authority and HR roles |
| Support | create/link support context when authorized | customer ticket lifecycle |
| Integrations | invoke scoped provider capability | plaintext credentials or unrestricted provider access |
| Devices | request command through authenticated gateway | device identity, private keys, local trust decisions |
| Governance | policy decision, approval workflow, audit recording | self-granted permissions or bypass of approval |
| Analytics | emit correlated events | mutate analytics as proof of execution |
| Observability | trace/correlation context | claim service health without telemetry |

## 8. Major architecture risks and decisions required

### R-01 — Product/service commercial model
The public site, current project type enum, tariff pages and subscription model do not yet demonstrate one canonical offering/catalog/quote model. Decide which offers are services, subscriptions, products, concepts or internal capabilities.

### R-02 — Customer lifecycle and CRM
Public contact intake exists, but no complete lead-to-customer lifecycle is confirmed. Decide whether StartTechPro requires a dedicated CRM domain or a minimal customer engagement capability in the first architecture.

### R-03 — Project lifecycle
The schema captures project records and versions, but not the entire commercial-to-delivery-to-acceptance journey. Define Project lifecycle, scope/estimate/contract/acceptance ownership and relations to operations.

### R-04 — Account and Billing ownership
Personal Account per existing Principal and future Organization Accounts are agreed at conceptual level. However, existing Billing is user-scoped. Decide whether billing remains Principal-owned initially, gains Account mapping additively, or supports both account and personal billing contexts. Do not assume this from CONNECTOR Account design.

### R-05 — Workspace as ecosystem capability
Workspace should be common StartTechPro infrastructure. Decide whether workspace membership is independent, inherited from Account membership, or role-based hybrid; establish project/artifact binding and retention.

### R-06 — Investment and white-label business validity
Determine whether these are active strategic business lines, dormant experiments or legacy concepts. Legal and regulatory operating model must be reviewed before implementation.

### R-07 — Operations and organization model
Current admin email allowlist and task assignee fields are not a complete organization/employee/role model. Define operator identities, team structure, responsibility, escalation and separation of duties.

### R-08 — CONNECTOR first vertical slice
Preserve the agreed hybrid cloud + Local Agent/Computer Use requirement. Select one narrow, valuable, reversible and verifiable scenario; define device OS and supported operations only after a feasibility/security spike.

### R-09 — Infrastructure transition
Supabase remains current code dependency; Yandex is strategic direction but provider selection and migration plan remain open. Preserve auth/data/billing invariants during transition.

### R-10 — Production evidence
CI success is not equivalent to production readiness. Establish staging integration tests, external provider sandbox, backups/restore, monitoring, incident drills and user-journey acceptance.

## 9. Target architecture proposal — bounded domains, not microservice mandate

The recommended target is a **modular ecosystem architecture** with:
- one canonical Identity & Access capability;
- explicit domain ownership and stable contracts;
- shared Workspace and artifact capabilities;
- Project Delivery and Operations as distinct domains;
- Billing/Finance isolated as a high-integrity domain;
- CONNECTOR as the shared intelligence and execution capability;
- Integration/Device gateways with scoped credentials and commands;
- centralized policy, audit, observability and event correlation.

Do not translate this domain map directly into microservices. First establish logical boundaries, ownership, data contracts, failure semantics and deployment requirements. Physical service decomposition is a later architecture decision based on scale, security isolation, team ownership and operational capacity.

## 10. Next audit work

1. Complete lifecycle reconstruction for Project, Billing, Subscription, Refund, Support, Partner and Contact intake.
2. Trace UI-to-API-to-domain-to-database dependencies for all core customer journeys.
3. Produce current-state ERD with all columns, FKs, indexes, triggers, functions, policies, grants and ownership.
4. Reconcile public product claims, pricing, service catalog and actual fulfillment capabilities.
5. Define Customer/Account/Project/Workspace/Billing ownership and migration compatibility.
6. Perform security and governance review of cross-domain operations.
7. Produce domain decision log and target ecosystem context map.
8. Only then author the master conceptual architecture and implementation roadmap.

---

**Conclusion:** StartTechPro already has identifiable product, project delivery, financial, partner, support, analytics and internal operations domains. These domains are unevenly implemented and not yet unified by an ecosystem-level ownership and workspace model. CONNECTOR should become the shared intelligence/execution capability across these domains, while each domain retains its own source of truth and business invariants. The immediate architectural priority is not to create more modules, but to complete the lifecycle, ownership and cross-domain contract model.
