# StartTechPro — Architecture Traceability & Technical Decomposition

**Версия:** 1.0  
**Дата:** 18 декабря 2026 г.  
**Статус:** аудит репозитория и матрица трассировки; техническая декомпозиция v1  
**Ветка:** `connector/architecture-foundation`  
**Baseline:** `43b4707f2f243ff47ce8e4f0ffe89ec632261c47`  
**Изменения:** только документация; production code, SQL, внешние ресурсы и deployments не изменялись.

## 1. Назначение и метод

Документ связывает генеральную архитектуру StartTechPro с реальными частями репозитория и задаёт порядок последующей реализации.

Проверены:
- корневая структура монорепозитория и workspace manifests;
- приложения `apps/web`, `apps/portal`, `apps/internal`;
- пакеты `packages/orchestrator`, `packages/ui`, `packages/config`;
- API route tree и ключевые обработчики;
- SQL migrations 001–016 и SQL test assets;
- CI workflow;
- юридические документы;
- генеральная архитектура и предыдущие аудитные документы;
- состояние веток и открытых pull requests.

### 1.1. Как читать статусы

| Статус | Значение |
|---|---|
| Implemented | Код, маршрут или схема присутствуют |
| Partial | Реализована часть lifecycle или ограничения |
| Gated | Реализация/маршрут намеренно отключены или закрыты feature gate |
| Designed | Спецификация существует, runtime отсутствует |
| Concept/presentation | UI или описание не доказывают рабочую бизнес-функцию |
| Verified (CI) | Автоматизированный тест прошёл на указанном commit и тестовой среде |
| External verification pending | Нужны реальные внешние provider/staging/production evidence |
| Unknown | Недостаточно репозиторных доказательств |

Наличие файла, страницы, интерфейса, mock, migration или unit test не повышает автоматически статус до integrated/verified/production-ready.

## 2. Repository baseline and integration state

### 2.1. Top-level repository map

| Path | Current role | Target architectural responsibility |
|---|---|---|
| `apps/web` | Public Next.js experience and contact intake | Public Experience + customer acquisition |
| `apps/portal` | Authenticated customer area, projects, billing, support and partner-facing pages | Customer Experience over shared domain services |
| `apps/internal` | Admin/internal dashboards and API routes | Operations, Governance and internal control plane |
| `packages/orchestrator` | Legacy agent orchestration, provisioning, billing helpers and provider interfaces | Gradual separation into domain application services and CONNECTOR execution capabilities |
| `packages/ui` | Shared React UI primitives | Shared presentation/design system |
| `packages/config` | Shared TypeScript configuration | Build/tooling foundation |
| `supabase/migrations` | Current relational schema and database functions | Legacy persistence baseline; additive migration path |
| `supabase/tests` | SQL bootstrap, financial lifecycle and concurrency tests | Database regression/security test suite |
| `legal` | Draft consent, privacy, offer and newsletter texts | Governance/legal source material subject to legal approval |
| `docs` | Product strategy, audits, ADRs and architecture | Architecture decision and traceability record |
| `.github/workflows` | CI workflow | Continuous validation and release evidence |
| root manifests/lockfile | npm workspaces, Turbo, Node/npm versions | Reproducible monorepo build |

The repository is a three-application monorepo with shared packages, not a set of independently deployed domain microservices.

### 2.2. Branch and pull-request facts

At the baseline comparison:
- default branch: `ecosystem-v1`;
- architecture work branch: `connector/architecture-foundation`;
- comparison: ahead 343, behind 0; merge base `d7bca75a154b37de539e799d5b9df7c3b164d2f4`;
- open PR #1 targets the market-readiness branch `market-readiness/strategy-and-remediation`, not `connector/architecture-foundation`;
- PR #1 is Draft and its description explicitly says not to merge/launch until external release gates are completed;
- therefore PR #1 is not the integration PR for the architecture work and must not be treated as such.

No merge to `ecosystem-v1` was performed. A dedicated architecture integration/review PR should be created only after the architecture branch's scope, test evidence and merge strategy are reviewed.

### 2.3. CI evidence

CI workflow `.github/workflows/ci.yml` runs for pushes and PRs targeting both `ecosystem-v1` and `connector/architecture-foundation`.

The workflow includes:
- Node 22 and npm 10.0.0;
- `npm ci`;
- monorepo typecheck, unit tests, lint and production builds;
- PostgreSQL 16 bootstrap;
- sequential application of SQL migrations;
- payment/refund/RLS smoke tests;
- concurrent wallet/refund tests.

Run #395 for baseline commit `43b4707...` completed successfully:
https://github.com/Kostya513/starttechpro/actions/runs/50358714471

This proves only the CI jobs and disposable PostgreSQL tests for that commit. CI placeholders are used for external service environment variables. It does not prove real Supabase staging, YooKassa merchant sandbox, DNS/hosting, model provider, legal compliance, production deployment, backup/restore or Local Agent operation.

## 3. Application-to-domain traceability

### 3.1. Public Web

| Repository area | Current behavior/evidence | Target domain | Status / gap |
|---|---|---|---|
| `apps/web/src/app/page.tsx` | Public landing page; project showcase explicitly labels multiple initiatives as concepts | Public Experience, Product/Capability Catalog | Concept/presentation; project cards are not proof of live products |
| `/products` | Describes competencies such as portals, integrations, AI functions and MVPs; explicitly disclaims ready-made product guarantees | Capability Catalog | Presentation; no canonical offer/catalog lifecycle proven |
| `/pricing` | Project-based pricing; discovery, scope, estimate, development/QA, handover | Commercial Engagement | Presentation aligned with managed project delivery; no quote/contract transaction proven |
| `/contacts` | Client form calls `/api/contacts`; consent checkbox and privacy version are sent | Customer Engagement, Governance | UI + API intake exists; lead qualification/CRM conversion not proven |
| `/ecosystem` | Ecosystem explanation | Product/Capability Catalog | Presentation |
| `/partners` | Partner information/CTA | Partner & Growth | Presentation; does not prove partner onboarding/payout |
| `/projects/*` | Eight project/concept pages: BUILDVERSE, ConnectSphere, Геопульс, GreenPulse, GrowEasy, LearnSphere, Prompt Studio, SynergyMind | Public Portfolio / Product Catalog | Concept/presentation; do not represent all as launched services |
| `/about`, `/blog`, `/terms`, `/privacy`, `/consent`, `/tariffs-and-conditions` | Public informational/legal surfaces | Governance, Public Experience | Content presence; legal validity requires separate approval |

#### Public intake configuration consistency

The contact page UI gate uses `NEXT_PUBLIC_ENABLE_CONTACT_FORM`, while the API production gate uses `ENABLE_CONTACT_INTAKE`. This creates two independently configured switches for one user journey. They can drift, producing a visible form that returns 503 or a hidden form while the API is enabled.

**Required correction:** one server-owned capability/feature decision must control both presentation and API acceptance. A public environment variable may inform presentation but cannot authorize the operation. Add tests for all gate combinations and fail closed.

### 3.2. Customer Portal

| Repository area | Current behavior/evidence | Target domain | Status / gap |
|---|---|---|---|
| `/login`, `/register`, `/auth` | Supabase Auth-based registration and login | Identity & Access | Implemented baseline; Account mapping absent |
| `/dashboard` | Loads authenticated user, wallet balance and project list | Customer Experience, Project Delivery, Billing | Partial; combines multiple domain read models |
| `/dashboard/new-project` | Explains manual discovery/scope first; automatic creation and publication disabled | Customer Engagement, Commercial, Project Delivery | Intentionally gated; no self-service project creation |
| `/dashboard/billing` | Shows wallet, subscription and transaction information | Billing & Finance | Read surface; self-service payment disabled by API feature gates |
| `/dashboard/support` | Customer ticket interaction | Support | Intake/read implemented; full SLA/resolution lifecycle not proven |
| `/dashboard/live-editor` | Project version/live-editor surface | Project Delivery / Workspace | Partial; version records do not imply complete collaborative editing runtime |
| `/dashboard/partner` | Partner-facing surface | Partner & Growth | Partial/gated; not proof of full partner settlement |
| `/dashboard/investor` | Investor statistics surface | Investment & Governance | Feature-disabled/partial; business/legal model unconfirmed |
| `/dashboard/white-label` | White-label statistics surface | Licensing & Governance | Feature-disabled/partial; commercial/legal model unconfirmed |
| `/dashboard/profile`, `settings`, `notifications` | Profile/settings/notification surfaces | Identity, Account, Preferences, Notifications | Partial; no canonical Account/Workspace context |

Portal is an experience surface, not the owner of these domains. Domain logic should move behind shared application services without replacing the existing surface wholesale.

### 3.3. Internal Console

| Repository area | Current behavior/evidence | Target domain | Status / gap |
|---|---|---|---|
| `/users` | Admin user aggregation | Operations, Identity, Billing read models | Partial; known pagination/truncation risk |
| `/kanban` | Internal task board | Operations & Administration | AdminTask; not CONNECTOR Task |
| `/orchestrator` | Agent execution/history view | CONNECTOR Operations | Historical executions do not equal agent registry/runtime |
| `/analytics` | Analytics dashboard | Analytics & Observability | Partial; not authoritative financial data |
| `/audit-log` | Audit history view | Governance & Security | Partial; integrity depends on database RPC hardening |
| `/settings` | Internal configuration surface | Operations/Governance | Boolean configuration flags do not prove provider health |
| `/api/admin/*` | Agents, analytics, audit logs, config, tasks and users | Internal application services | Admin-only route protection exists; individual validation/read-model gaps remain |

Internal task management, CONNECTOR execution and Project Delivery work must remain separate concepts even if they appear in a common operations UI.

## 4. API route-to-domain matrix

The following inventory reflects the route tree and earlier route/security audits. Route existence does not imply the full domain lifecycle is complete.

| Route family | Current operation | Domain owner | Current status | Required target contract |
|---|---|---|---|---|
| `web /api/contacts` | Public inquiry POST, rate limit, consent fields, insert contact request | Customer Engagement + Governance | Implemented with feature gate; no CRM lifecycle | Inquiry schema, deduplication, server consent evidence, assignment and conversion |
| `portal /api/projects/list` | Authenticated user's projects | Project Delivery | Implemented read path | Account-aware authorized project query/read model |
| `portal /api/projects/[id]` | Project read with ownership check | Project Delivery | Implemented read path | Domain policy and lifecycle projection |
| `portal /api/projects/create` | Production/mock gate; creates legacy project record in permitted dev | Project Delivery | Gated | Create only from approved scope/engagement; idempotency and audit |
| `portal /api/orchestrator/provision` | Authenticated ownership check; mock provisioning gate | Project Delivery / Infrastructure Integration | Gated | Durable provisioning workflow, provider adapters, compensation and reconciliation |
| `portal /api/analytics/[id]` | Project analytics read | Analytics | Partial | Scoped query and analytics attribution integrity |
| `portal /api/live-editor/versions` | Project version history | Project Delivery | Implemented partial | Immutable version/author/acceptance and artifact relation |
| `portal /api/notifications/welcome` | Idempotent welcome delivery request | Notifications / Customer Engagement | Implemented partial | Outbox, provider delivery status and retry lifecycle |
| `portal /api/support` | Authenticated ticket create/list | Support | Implemented intake/read | Assignment, messages, SLA, escalation, resolution and reopen |
| `portal /api/partner/claim` | Authenticated referral claim | Partner & Growth | Implemented guarded path | Partner approval/terms, attribution lifecycle and abuse controls |
| `portal /api/partner/stats` | Partner statistics | Partner & Growth | Partial | Attribution/commission ledger projections with Billing ownership of settlement |
| `portal /api/investor/stats` | Investor statistics | Investment & Governance | Feature-disabled/partial | Legal model, permissions, disclosure and financial source-of-truth |
| `portal /api/white-label/stats` | Licensee statistics | Licensing & Governance | Feature-disabled/partial | License lifecycle, billing/royalties and contractual terms |
| `portal /api/wallet/balance` | Authenticated wallet read | Billing & Finance | Implemented | Preserve Principal mapping and define future Account billing explicitly |
| `portal /api/wallet/transactions` | Authenticated paginated ledger read | Billing & Finance | Implemented | Stable cursor/pagination and financial audit |
| `portal /api/wallet/topup` | Payment intent and YooKassa integration behind feature gate | Billing & Finance | Gated; robust intent/idempotency code exists | Provider sandbox and release gate |
| `portal /api/yookassa/create-payment` | Subscription/payment intent behind feature gate | Billing & Finance | Gated; robust intent/idempotency code exists | Align commercial entitlement and verified merchant lifecycle |
| `portal /api/yookassa/refund` | Admin-only refund with provider reconciliation | Billing & Finance | Implemented code path; external sandbox pending | Preserve reservation, idempotency, reconciliation, receipts and approval policy |
| `portal /api/yookassa/webhook` | Public webhook entry; canonical provider object verification | Billing & Finance | Implemented code path; external sandbox pending | Provider signature/auth strategy, retries, idempotent settlement and monitoring |
| `internal /api/admin/tasks` | Admin internal task GET/POST | Operations | Implemented partial | Schema validation, assignee/project references, lifecycle and audit |
| `internal /api/admin/agents` | Recent agent execution history | CONNECTOR Operations | History only | Agent registry and durable runtime are separate additions |
| `internal /api/admin/users` | Admin user aggregation | Operations / Identity / Billing | Partial; bounded reads may truncate | Explicit pagination and total/truncation contract |
| `internal /api/admin/analytics` | Analytics aggregation | Analytics | Partial | Query bounds, data classification and attribution controls |
| `internal /api/admin/audit-logs` | Audit log read | Governance | Partial | Trusted audit writer, immutable record policy and integrity monitoring |
| `internal /api/admin/config` | Configuration flag read | Operations | Partial | Capability status distinguishes configured, reachable, authenticated and healthy |

### 4.1. API architectural corrections

1. Route handlers should remain thin: authenticate, resolve trusted context, validate, call application use case, map response.
2. Do not duplicate business rules across route handlers.
3. Use a shared server-owned feature/capability registry for UI and API consistency.
4. Account/Workspace IDs are context selectors; access is resolved and verified server-side.
5. Add idempotency to mutations with external or retryable side effects.
6. Domain services own transaction boundaries and invariants.
7. Do not let CONNECTOR agents call database service-role clients directly.
8. Distinguish user-facing Project, AdminTask, ConnectorTask and provider ProvisioningJob.

## 5. Package decomposition and responsibility boundaries

### 5.1. Current orchestrator package

The current `packages/orchestrator` contains multiple logical concerns:

| Current source | Current responsibility | Target owner | Required action |
|---|---|---|---|
| `agents.ts`, `types.ts` | Static agent definitions, roles and chain types | CONNECTOR Agent Management | Replace static config assumptions with versioned capability registry and runtime contracts |
| `orchestrator.ts` | In-memory chain execution and memory maps; simulated agent output outside production; production throws without provider | CONNECTOR Orchestrator/AI | Separate durable runtime from legacy in-memory orchestrator; add ModelProviderPort and persistent task state |
| `interfaces.ts` | Domain, hosting, AI, Git and notification interfaces | Integration/Provider Ports | Retain useful ports, split by bounded context and remove unused/generalized abstractions after usage audit |
| `domain.ts` | Domain provider facade with mock implementation | Infrastructure Integration | Provider adapter + durable provisioning job + reconciliation |
| `hosting.ts` | Hosting integration facade | Infrastructure Integration | Real adapter selection, contract tests and provider health |
| `provisioner.ts` | Provisioning sequence, Billing checks/debit, simulated provider steps and rollback logging | Project Delivery + Billing + Infrastructure Integration | Decompose use cases; no charge for mock; real compensation and saga state |
| `billing.ts` | Wallet access, atomic debit/credit RPC calls, subscription renewal and AI cost calculations | Billing & Finance | Move toward isolated Billing application service; preserve ledger/RPC invariants; prevent CONNECTOR coupling |
| `supabase.ts` | Service-role Supabase client factory | Legacy persistence adapter | Confine to server-side adapter; never expose to agent or Local Agent |
| `cache.ts`, `logger.ts` | Cache and logging utilities | Shared platform | Define correctness/TTL/observability contracts; cache never source of truth |
| `live-editor.ts` | Live editor/version helpers | Project Delivery / Workspace | Clarify lifecycle and ownership; preserve version history |
| `maintainer.ts`, `mock-apis.ts` | Maintenance/mock support | Operations / test adapters | Keep mocks test-only or explicit development adapters |

### 5.2. Critical coupling and safety observation

`provisioner.ts` imports Billing functions and contains a mock-provider path. The public API route currently blocks provisioning in production and requires explicit mock opt-in outside production. However, the package-level `provisionProject` function itself contains balance-check and wallet-debit logic in its execution sequence. Therefore, route-level gating alone is not a sufficient financial safety boundary for all callers/tests/future jobs.

**P0 requirement:** make mock execution structurally incapable of invoking real Billing. Use distinct interfaces/adapters or an explicit no-charge simulation path. Add a test that directly calls the package entry point with mock adapters and asserts zero Billing RPC/provider calls and zero ledger mutations. No mock path may debit, reserve, credit or otherwise mutate real money.

Rollback helpers currently log intended rollback actions. Logging a rollback intention is not compensation. Provisioning must track each external side effect and implement provider-specific compensating actions or a durable manual-reconciliation state. Never mark a resource deleted/rolled back unless the provider confirms it.

### 5.3. Shared packages

- `packages/ui`: presentation only; no domain state or authorization.
- `packages/config`: build config only; no product/domain behavior.
- Future shared packages should be introduced only for stable contracts or genuinely shared capabilities, not to create an abstract framework prematurely.

Recommended eventual modular boundaries:
- identity-access;
- account-workspace;
- customer-engagement;
- commercial-catalog;
- project-delivery;
- billing-finance;
- partner-growth;
- support-care;
- operations-governance;
- connector-runtime;
- integrations-devices;
- analytics-observability.

These are logical modules/application services, not a pre-approved microservice deployment plan.

## 6. SQL and data model traceability

### 6.1. Existing migrations

| Migration | Current subject | Target owner | Compatibility requirement |
|---|---|---|---|
| 001 | Financial architecture and wallet foundation | Billing & Finance | Preserve balances and ledger history |
| 002 | Legal/compliance and user consent-related structures | Governance & Identity | Rebuild trusted evidence; preserve historical context |
| 003 | Payments and subscriptions | Billing & Finance | Preserve provider/payment/subscription history |
| 004 | Project versions | Project Delivery | Preserve project and version IDs/history |
| 005 | Analytics | Analytics & Observability | Attribution integrity and privacy controls |
| 006 | Admin tasks, agent executions and audit structures | Operations / CONNECTOR telemetry / Governance | Keep AdminTask distinct from ConnectorTask; harden audit |
| 007 | Support tickets | Support & Customer Care | Preserve ticket history; add lifecycle incrementally |
| 008 | Payment/security hardening | Billing & Governance | Preserve restricted RPC and RLS invariants |
| 009 | Partner referral attribution | Partner & Growth | Preserve attribution and anti-abuse invariants |
| 010 | Welcome notification idempotency | Notifications / Engagement | Preserve delivery deduplication |
| 011 | Contact intake rate limiting | Customer Engagement / Security | Preserve abuse controls |
| 012 | Payment intent idempotency | Billing & Finance | Preserve stable idempotency |
| 013 | YooKassa refund lifecycle | Billing & Finance | Preserve reservation and settlement |
| 014 | Refund receipt registration status | Billing & Governance | Preserve fiscal receipt state |
| 015 | Refund debt ledger type | Billing & Finance | Preserve distinct debt repayment ledger semantics |
| 016 | Refund operation receipt semantics | Billing & Finance | Preserve partial vs cumulative full refund semantics |

The current schema baseline contains 16 migrations. It does not yet contain canonical physical tables for ecosystem Account/Membership/Workspace or durable CONNECTOR Task/Plan/Step/Attempt/Approval/Device/Command/Artifact.

### 6.2. Additive migration order

1. Inventory actual live schema, grants, RLS policies, constraints, triggers and data cardinality in an authorized staging environment.
2. Resolve SEC-01/02/03, consent, deletion/retention and mock provisioning safety.
3. Create Principal→Personal Account mapping additively; preserve existing `user_id` FKs.
4. Add Account/Membership/Workspace with explicit access policy and composite constraints.
5. Add Project-to-Account mapping/projection while preserving legacy project ownership.
6. Add durable ConnectorTask runtime in separate tables from AdminTask and `agent_executions`.
7. Add event, approval, lease, command, device and artifact metadata with strict RLS/service identities.
8. Introduce read projections and dual-read consistency checks where required.
9. Migrate writers only after old/new behavior comparison.
10. Remove legacy paths only after rollback window, reconciliation and data-retention approval.

No migration is authorized by this document. Physical table names, indexes, partitioning, queue semantics and retention must be reviewed against the live schema and query patterns first.

### 6.3. Security remediation traceability

| Finding | Domain | Priority | Required proof |
|---|---|---:|---|
| SECURITY DEFINER audit writer can accept caller-controlled audit fields / grants/search_path need hardening | Governance | P0 | anon/authenticated/service_role privilege matrix; anti-forgery tests |
| Analytics SECURITY DEFINER attribution can be caller-controlled | Analytics/Security | P1 | cross-user/project attribution tests and privilege matrix |
| Version number function search_path/grants/concurrency | Project Delivery | P1 | pinned search_path, explicit grants, concurrent version creation tests |
| Consent timestamps sourced from client metadata | Governance/Identity | P0 | server-side acceptance event with version/hash/actor/context |
| auth.users cascade can erase business/financial evidence | Identity/Billing/Governance | P0 | retention/anonymization tests, FK deletion scenarios and legal approval |
| Mock provisioning may reach real Billing from package execution | Billing/Infrastructure | P0 | direct package-level no-charge tests |
| Deprovisioning logs intent without confirmed provider deletion | Project/Infrastructure | P0 | provider sandbox compensation and reconciliation tests |
| Ledger invariants partly application-enforced | Billing | P1 | all-writer inventory, DB constraints and concurrency tests |
| Legacy user_id does not equal Account | Identity/Account | P1 | additive mapping, RLS and migration/rollback tests |
| Admin task weak field validation | Operations | P1 | invalid assignee/project/due-date tests |
| Admin user aggregation may truncate bounded reads | Operations | P1 | explicit pagination/total/truncated contract tests |

## 7. Legal and commercial architecture alignment

### 7.1. Observed mismatch

The current public pricing page describes a project-based process: discovery, scope, estimate, development/QA and handover. The public products page explicitly says its list is a description of competencies, not a promise of a ready-made product.

The repository's `legal/offer.md` is explicitly marked DRAFT and contains placeholders for operator identity and terms. It describes a legacy subscription/wallet, automated provisioning and service-level model that does not match the current project-based public pricing page. `legal/consent.md` is also explicitly marked DRAFT and contains unfilled operator details; its content includes third-party processing and retention statements requiring legal verification.

The market-readiness PR description states an intended initial commercial position as a managed AI-assisted digital studio, with autonomous factory/self-service provisioning/marketplace/investment/escrow/white-label/partner payout concepts not represented as production-ready. This is valuable product direction, but PR text is not a signed customer contract or legal approval.

### 7.2. Required decision and action

Before enabling registration acceptance, online payments or public self-service:
- approve the actual legal entity/operator and jurisdictions;
- define the initial offer and exact deliverables;
- define acceptance, change request, warranty/support and liability boundaries;
- define payment schedule, refunds, taxes, fiscalization and invoices;
- define data processing roles, subprocessors, residency and retention;
- version and hash each published legal document;
- capture acceptance server-side with immutable evidence;
- align UI copy, API gates, billing behavior and legal documents.

**Until then, treat legal offer and consent drafts as non-operative. Do not expose a payment/acceptance flow that implies a valid offer exists.**

### 7.3. Commercial model recommendation (not a final business approval)

For the first market-facing release, preserve the currently described project-based managed delivery model:
`inquiry → discovery → scoped offer → customer acceptance → project delivery → QA → acceptance → handover/support`.

Do not combine this with automatic subscription renewals, usage charging, wallet top-ups or self-service provisioning until a separate commercial decision defines how these products coexist. Existing financial records and code remain preserved, but UI/feature gates should not imply those modes are currently on sale.

## 8. Cross-domain lifecycle decomposition

| Journey | Current evidence | Missing domain lifecycle | First acceptance target |
|---|---|---|---|
| Inquiry → qualified customer | Contact form, rate-limited contact request insert | Triage, deduplication, assignment, qualification, follow-up and conversion | Inquiry is stored once, assigned, audited and converted to customer context only by authorized action |
| Customer → offer → project | Public project model and project records | Offer/scope version, approval, acceptance, project milestone and change request | Approved scope produces one project with traceable acceptance |
| Principal → Account → Workspace | Supabase Auth and profiles | Personal Account mapping, membership and workspace policy | Existing users retain access; cross-account access is denied |
| Payment → ledger → entitlement | Wallet/payment/refund/subscription implementation with gates | Approved commercial entitlement model and reconciliation operations | Sandbox payment/refund lifecycle is idempotent and cannot grant unearned entitlement |
| Partner → referral → commission | Referral claim/stats and financial reversal logic | Partner approval/terms, qualification, commission accrual/hold/settlement/dispute | Referral attribution is unique; Billing alone settles money |
| Support → resolution | Ticket create/list | Assignment, messages, SLA, escalation, resolution, reopen | Customer and operator can follow a ticket through verified resolution |
| AdminTask → operations | Internal kanban/task endpoints | Role model, assignment, due-date validation, operational audit | Only authorized operator transitions valid task states |
| ConnectorTask → verified local outcome | Architecture contracts only; current orchestrator in-memory/mock | Durable runtime, policies, approval, device pairing, Computer Use, verifier and artifacts | Real paired-device E2E creates an approved local artifact and verifies content/path/hash |

## 9. Target modular application-service boundaries

The following sequence minimizes risk and cross-domain coupling.

### 9.1. Foundation modules

- **IdentityAccessService:** auth adapter, Principal resolution, sessions and authorization context.
- **AccountWorkspaceService:** Account mapping, memberships, workspace membership and scoped access.
- **CapabilityPolicyService:** server-owned feature/capability decisions, action policy and approval requirements.
- **AuditEventService:** trusted actor context, append-only event contracts and correlation.

These are internal application modules initially, not external services.

### 9.2. Business modules

- **CustomerEngagementService:** contact intake, inquiry pipeline, qualification and conversion.
- **CommercialService:** capability catalogue, offer/scope versioning, customer acceptance and entitlements.
- **ProjectDeliveryService:** project lifecycle, milestones, deliverables, acceptance and change requests.
- **BillingService:** wallet, ledger, payment intent, provider reconciliation, refund and subscription state.
- **PartnerService:** partner status, attribution and commission eligibility.
- **SupportService:** ticket, message, assignment, SLA and resolution.
- **OperationsService:** AdminTask, internal queues and controlled operator actions.

### 9.3. CONNECTOR modules

- **ConnectorTaskService:** durable task lifecycle and immutable plan versions.
- **PlanningService:** intent, decomposition and dependencies.
- **ModelRoutingService:** approved provider/model selection.
- **AgentRegistryService:** versioned agents and capabilities.
- **ActionGateway:** typed actions and domain policy enforcement.
- **ExecutionCoordinator:** leases, retries, cancellation, compensation and event sequencing.
- **DeviceGateway:** paired devices, authenticated command delivery and receipts.
- **ComputerUseAdapter:** OS/app-specific bounded interaction.
- **VerificationService:** postconditions, artifact integrity and result classification.
- **MemoryContextService:** scoped provenance-aware retrieval.
- **ConnectorOperationsReadModel:** task/device/provider health and operator controls.

### 9.4. Shared technical ports

Use narrow ports for relational repositories, artifact storage, queue/dispatcher, secret store, model providers, integration providers, device gateway, notifications, clock/IDs and observability. Avoid generic plugin frameworks until a concrete provider/use case needs them.

## 10. Technical implementation roadmap and dependency graph

### Phase 0 — stop unsafe ambiguity

**Priority:** P0; no feature expansion.

Deliverables:
1. Fix mock provisioning/Billing isolation at package boundary.
2. Confirm provisioning route gates and feature flag matrix.
3. Harden SECURITY DEFINER audit and analytics functions.
4. Resolve version-number function search_path/grants/concurrency.
5. Design trusted server-side consent evidence.
6. Define account closure and financial retention.
7. Align contact form UI/API gate.
8. Confirm legal drafts are not used for acceptance/payment.
9. Add explicit tests and document release blocks.

Exit criteria:
- mock provider cannot reach any real Billing mutation;
- audit and analytics cannot forge actor attribution;
- no cascade deletes financial evidence;
- contact form UI/API availability is consistent;
- legal/payment flows remain fail-closed;
- SQL security matrix passes.

### Phase 1 — shared ecosystem foundations

**Priority:** P0/P1.

Deliverables:
1. Identity/Authorization abstraction over current Supabase auth.
2. Principal→Personal Account mapping.
3. Account/Membership/Workspace model and RLS.
4. shared request context and domain service conventions.
5. shared feature/capability registry.
6. event/correlation/audit envelope.
7. provider-neutral ports where immediately required.

Exit criteria:
- existing users and projects behave unchanged;
- Account/Workspace authorization passes cross-tenant tests;
- no direct client-supplied role or owner trust;
- migration/rollback rehearsal passes.

### Phase 2 — customer and delivery lifecycle

**Priority:** P1.

Deliverables:
1. Customer Engagement pipeline.
2. Commercial capability/offer/scope versioning.
3. Project lifecycle, milestones, deliverables and acceptance.
4. Support assignment/SLA/resolution.
5. partner lifecycle and commission eligibility.
6. entitlements from approved commercial terms.
7. internal operational read models.

Exit criteria:
- new customer project journey completes in controlled environment;
- acceptance and change request are auditable;
- support case resolves with history;
- partner attribution and financial settlement remain separate.

### Phase 3 — CONNECTOR durable cloud runtime

**Priority:** P1, dependent on Phase 0 and shared foundations.

Deliverables:
1. ConnectorTask/Plan/Step/Attempt/Event/Approval persistence.
2. idempotency, execution lease, cancellation and retry semantics.
3. provider-neutral ModelProvider and model routing.
4. versioned agent registry and typed ActionGateway.
5. Artifact metadata/storage and VerificationService.
6. Portal task UX and Internal operations read model.

Exit criteria:
- task survives restart/crash/retry/duplicate delivery;
- terminal states immutable;
- only verified result succeeds;
- approval bound to exact action;
- cross-account, budget and policy tests pass.

### Phase 4 — Local Agent and Computer Use vertical slice

**Priority:** P1, first practical CONNECTOR value proof.

Deliverables:
1. Desktop OS feasibility/security spike.
2. device pairing, revocation and outbound authenticated transport.
3. local policy and action validator.
4. limited Computer Use and file operation allowlist.
5. command receipt, evidence and verifier.
6. visible consent, active session and emergency stop.
7. user-approved directory workflow.

Exit criteria:
- one real paired device completes the approved task;
- actual artifact path/content/hash verified;
- command replay/device spoof/path escape/unauthorized action blocked;
- offline/reconnect/cancel/recovery behavior tested.

### Phase 5 — provider and ecosystem expansion

Only after use cases and operations justify:
- Organization Account and richer workspace collaboration;
- additional OS adapters;
- more model/integration providers;
- automation and scheduled execution;
- scoped memory/knowledge retrieval;
- infrastructure migration;
- independent service extraction where operationally justified.

## 11. Dependency graph

```text
P0 SAFETY / LEGAL / DATA INTEGRITY
        |
        v
IDENTITY + AUTHORIZATION + ACCOUNT/WORKSPACE
        |
        +--------------------------+
        |                          |
        v                          v
CUSTOMER / COMMERCIAL         EVENT / AUDIT / POLICY
        |                          |
        v                          v
PROJECT DELIVERY             CONNECTOR DURABLE RUNTIME
        |                          |
        +------------+-------------+
                     |
                     v
           HYBRID DEVICE GATEWAY
                     |
                     v
        COMPUTER USE + VERIFICATION
                     |
                     v
       END-TO-END ECOSYSTEM ACCEPTANCE
                     |
                     v
       PROVIDER MIGRATION / EXPANSION
```

Billing remediation and financial invariants remain a parallel protected workstream throughout all phases; CONNECTOR must not block or bypass it.

## 12. Required test architecture

### 12.1. Domain and API tests
- authentication missing/expired;
- cross-user and cross-account access;
- invalid state transitions;
- unauthorized role/action;
- duplicate requests and idempotency conflicts;
- pagination/truncation and large datasets;
- feature gate UI/API parity;
- audit actor spoofing;
- consent version/hash evidence.

### 12.2. SQL/RLS tests
- anon/authenticated/service_role privilege matrix;
- RLS read/write isolation;
- SECURITY DEFINER search_path/grants;
- ledger constraints and concurrency;
- auth deletion/anonymization/retention;
- project ownership mapping;
- append-only event and immutable plan behavior.

### 12.3. Saga and external integration tests
- provider timeout before/after side effect;
- uncertain provider response;
- duplicate webhook;
- retry with same and different idempotency key;
- partial provisioning failure;
- actual compensation and failed compensation;
- reconciliation after worker crash;
- provider sandbox contract tests.

### 12.4. CONNECTOR/Computer Use tests
- malicious task content/prompt injection;
- action schema validation;
- policy denial and expired approval;
- approval invalidation after target/parameter change;
- device pairing/revocation/spoofing;
- command replay/expiry;
- path traversal/symlink escape;
- screenshot/accessibility consent and redaction;
- cancellation during action;
- verifier mismatch and false success prevention;
- Local Agent offline/reconnect and emergency stop.

### 12.5. End-to-end release scenarios
1. New customer inquiry to accepted project scope.
2. Existing customer reads only their Account/Workspace/Project data.
3. Billing provider sandbox payment and full/partial refund reconciliation.
4. Support case through assignment and resolution.
5. CONNECTOR cloud plan + paired Computer Use + verified local artifact.
6. Account closure with financial/audit retention.

## 13. Decisions still required

| ID | Decision | Recommendation / constraint | Status |
|---|---|---|---|
| D-01 | Initial commercial contract | Managed project delivery; do not activate old subscription offer without rewrite/legal review | Product direction documented; legal approval pending |
| D-02 | Personal Account mapping | One per existing Principal initially | Accepted target; schema not implemented |
| D-03 | Organization membership inheritance | Account membership vs explicit Workspace membership vs hybrid | Open; decide before RLS implementation |
| D-04 | Billing ownership | Preserve Principal-scoped legacy records; decide whether new Organization billing needs Account ledger owner | Open |
| D-05 | First Local Agent OS | Run feasibility/security spike on supported user desktop; do not assume cross-platform parity | Open |
| D-06 | Local Agent packaging/update | Signed installer, update and rollback strategy | Open |
| D-07 | Durable queue/worker | Select after runtime and hosting constraints study | Open |
| D-08 | Artifact storage provider | Port abstraction now; provider selection after infrastructure comparison | Open |
| D-09 | Legal operator/jurisdictions | Confirm entity, applicable law, data residency and processors | External legal decision required |
| D-10 | Account closure/retention | Define legal/financial retention and anonymization rules before Account migration | Open, P0 |
| D-11 | Investment/white-label model | Keep gated until business/legal model is approved | Open |
| D-12 | CI and release environments | Add staging/provider sandbox after authorized setup | Open; no external resources created |
| D-13 | Architecture PR strategy | Create dedicated review PR from architecture branch after traceability review; do not reuse PR #1 | Open |

## 14. P0 remediation execution

The detailed, file-level P0/P1 remediation work packages, test matrix, dependencies and release gates are maintained in `docs/STARTTECHPRO_P0_REMEDIATION_ENGINEERING_PLAN.md`. This plan is the execution companion to this repository traceability baseline; it does not authorize production or external infrastructure changes.

## 14. Completion criteria for this traceability iteration

This iteration is considered documented when:
- top-level repository paths map to target responsibilities;
- all three apps map to domains and status;
- current API route families map to domain owners;
- orchestrator package coupling and decomposition is explicit;
- all 16 migrations map to domain ownership and compatibility requirements;
- CI evidence and its limitations are recorded;
- legal/commercial mismatch is explicit;
- critical P0/P1 findings map to tests and release gates;
- implementation order and dependencies are documented;
- unresolved decisions are not silently assumed.

This is a repository-grounded traceability baseline, not proof that every line of code has been audited. A future implementation-ready plan must add file-level owners, migration sequence, contracts, test cases and acceptance evidence for each selected work package.

## 15. Conclusion

The repository contains three experience applications, shared UI/config packages, a legacy orchestrator package with significant domain coupling, a 16-migration relational foundation, financial concurrency tests, legal drafts and a CI pipeline. This is a meaningful base, but not yet a unified, fully lifecycle-complete ecosystem.

The architecture is directionally consistent when the existing customer/project delivery model and financial core remain protected, Account/Workspace is introduced additively, domain ownership is explicit, and CONNECTOR is built as the shared intelligence/execution capability over those domains.

The most important immediate engineering action is not to build more AI UI. It is to remove unsafe cross-domain coupling and close P0 safety/consent/retention gaps, then establish shared identity/authorization and customer/project lifecycles. In parallel, preserve the billing/refund invariants. Only then should the durable CONNECTOR cloud runtime and paired Local Agent/Computer Use vertical slice become the next implementation workstream.

**StartTechPro remains one ecosystem. CONNECTOR remains one of its foundational internal capabilities.**


## 16. Current architecture and implementation reconciliation — 2026-12-19

**Authority:** this section is the current status addendum. Where the original 18 December repository snapshot or its open-decision table conflicts with this section or with the accepted WP-17.2A decision records, the later accepted records and this addendum govern. Historical observations remain useful as dated evidence and are not silently rewritten as if they had been made later.

### 16.1. Repository and branch state

The current GitHub repository state was rechecked on 2026-12-19:

- `ecosystem-v1` remains the default/source branch and has not been modified by this work stream. A GitHub API check on 2026-12-19 reported `protected: false`; therefore, formal GitHub branch-protection rules are not confirmed and must not be described as enabled. The working procedure still prohibits changes, merges or repurposing of this branch.
- `connector/architecture-foundation` is the only working branch for this implementation stream.
- Exactly two branches are present: `ecosystem-v1` and `connector/architecture-foundation`.
- Draft PR #1 and Draft PR #2 are both closed; both targeted `ecosystem-v1`. There is no open PR for this work.
- No merge to `ecosystem-v1` is authorized or implied by the work recorded here. Do not create another branch or PR unless a separately justified and explicitly approved integration step requires it.

### 16.2. Authoritative migration inventory

The subsequent WP-17.2A repository-source audit enumerated and reviewed **all 23 checked-in migrations, 001–023**, rather than the 16-migration snapshot available when the original sections were written. The additional migrations are:

| Migration | Subject |
|---|---|
| 017 | Audit-log RPC hardening |
| 018 | Identity, trust and consent foundation |
| 019 | RPC trust-boundary hardening |
| 020 | Atomic Project-version creation |
| 021 | Principal account-closure foundation |
| 022 | Principal-lifecycle privileged guards |
| 023 | Financial-obligation ledger foundation |

The earlier 16-migration table is a historical snapshot, not the current complete inventory. The complete 23-file inventory and its source findings are recorded in `docs/CONNECTOR_WP17_2A_IDENTITY_ACCOUNT_WORKSPACE_SCHEMA_AUDIT.md`.

The repository-source finding remains precise: no canonical physical `accounts`, `account_memberships`, `workspaces`, `workspace_memberships` or `project_scope_bindings` definitions were found in the checked-in migration set. This does **not** establish the state of any deployed database.

### 16.3. Accepted shared ownership and authorization decisions

The following later work packages have been accepted as the binding architecture baseline:

- WP-17.2A.1 — shared Identity / Account / Workspace foundation decisions.
- WP-17.2A.2 — logical relational model and security blueprint.
- WP-17.2A.3 — architecture decision acceptance record.
- WP-17.2A.5 — D-01 through D-08 shared-ownership decision register.
- WP-17.2A.6 — Account, Workspace and membership lifecycle model.
- WP-17.2A.7 — normative capability and resource authorization model.
- WP-17.2A.8 — architecture readiness and live-catalog gate.

The accepted model requires explicit Workspace membership; Account membership or Account administration does not automatically grant Workspace content access. Account roles are owner, admin, billing_manager and member. Workspace roles are owner, admin, editor, contributor and viewer. Each Account has exactly one default Workspace. A Personal Account has exactly one designated primary Principal; an Organization Account must retain at least one active owner. Account provisioning atomically establishes its owner membership and default Workspace ownership. Initial legacy Project scope mapping is one Account plus one Workspace, and a mapping does not itself grant access.

The accepted security decisions also preserve Principal identity as the current authenticated actor, prohibit implicit role-to-content access, keep Finance ledger/wallet/refund/payout/transfer/investment authority outside generic Account or Workspace roles, and require explicit resource authority and current lifecycle checks. The original open statuses for D-02 through D-04 and related shared-ownership questions are superseded by the accepted WP-17.2A records; they must not be treated as unresolved design choices.

See the accepted records for their full normative rules:
- `docs/STARTTECHPRO_WP17_2A_1_SHARED_IDENTITY_ACCOUNT_WORKSPACE_FOUNDATION_DESIGN.md`
- `docs/STARTTECHPRO_WP17_2A_2_SHARED_OWNERSHIP_RELATIONAL_SECURITY_BLUEPRINT.md`
- `docs/STARTTECHPRO_WP17_2A_3_ARCHITECTURE_DECISION_ACCEPTANCE_AND_SECURITY_DECISIONS.md`
- `docs/STARTTECHPRO_WP17_2A_5_SHARED_OWNERSHIP_DECISION_REGISTER.md`
- `docs/STARTTECHPRO_WP17_2A_6_ACCOUNT_WORKSPACE_MEMBERSHIP_LIFECYCLE_MODEL.md`
- `docs/STARTTECHPRO_WP17_2A_7_NORMATIVE_CAPABILITY_RESOURCE_AUTHORIZATION_MODEL.md`
- `docs/STARTTECHPRO_WP17_2A_8_ARCHITECTURE_READINESS_AND_LIVE_CATALOG_GATE.md`

### 16.4. CONNECTOR runtime implementation status

- WP-16.2 shared domain/runtime architecture: accepted design baseline.
- WP-17.1 pure domain runtime in `packages/ecosystem-runtime`: implemented and CI-verified. Its implementation/acceptance record is `docs/CONNECTOR_WP17_1_IMPLEMENTATION_AND_CI_VERIFICATION_RECORD.md`.
- WP-17.2 durable runtime design: accepted as a design baseline, with implementation split into separately gated stages.
- WP-17.2A architecture: accepted. Its only remaining exit prerequisite is reconciliation of an authorized, sanitized, read-only catalog export from the actual target database against the checked-in migration history.
- WP-17.2B persistence foundation: blocked until the catalog reconciliation and physical ownership/security prerequisites are satisfied and the implementation gate is separately approved.
- WP-17.2C lease, outbox and recovery; WP-17.2D authenticated application adapters: not yet implemented.

The latest CI verification for the WP-17.1 acceptance record completed successfully on commit `eec037d6f5fc8737a5c4e326a7acb0df6aa58da6` (run `50536278941`). The master-architecture evidence correction completed CI successfully on commit `6aebec5a3804f8e44d268a0bb0ebd31476ed3e0c` (run `50536576707`). CI validates the repository and its isolated test harness; it is not evidence of live database or production state.

### 16.5. Non-negotiable execution constraints

1. Do not modify, merge into or repurpose `ecosystem-v1`.
2. Do not create a new Supabase connection, integration, credential flow or live database session. Existing Supabase-specific code is a legacy repository dependency to be assessed in a separately approved transition; it is not authorization to add a provider integration.
3. Do not introduce Firebase, Yandex Cloud or another external infrastructure resource without separate research and explicit approval. Yandex remains a strategic direction, not an approved provider deployment.
4. Do not rewrite the existing financial core. It remains the sole source of truth for money movement and financial history.
5. Do not create Account/Workspace DDL, migrations, backfill or CONNECTOR persistence tables before the catalog gate and separate implementation approval.
6. The only acceptable deployed-catalog evidence for the current gate is an authorized, sanitized, read-only export collected by the database operator through an already approved administrative process and supplied as a file. Do not paste credentials or secrets into chat.

### 16.6. Current next action and exit criteria

The immediate next action is to obtain and reconcile the sanitized read-only deployed catalog export using the operator query pack in WP-17.2A.8. The reconciliation must cover schemas/relations, columns/types, constraints/FKs, indexes, RLS policies, triggers, function security metadata, grants/default privileges, extensions and migration history. Record every difference from the 23 checked-in migrations and resolve ownership/security drift before finalizing physical schema.

If this evidence is unavailable or cannot be collected through an authorized process, WP-17.2A remains **architecture accepted / live-catalog gate blocked**, and WP-17.2B remains blocked. Repository-only analysis may continue, but it cannot be represented as deployed-catalog verification or used to bypass the gate.
