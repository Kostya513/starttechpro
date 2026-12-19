# StartTechPro — Master Ecosystem Architecture

**Версия:** 1.0-draft  
**Дата:** 18 декабря 2026 г.  
**Статус:** генеральная целевая архитектура, основанная на repository audits и согласованных ADR; требует поэтапной технической декомпозиции и архитектурной приёмки до production implementation.  
**Репозиторий:** `Kostya513/starttechpro`  
**Рабочая ветка:** `connector/architecture-foundation`  
**Предшествующий baseline:** `f3046557033bd7b651f976c14620620ca27b7b5c`  
**Тип изменений:** только документация. Production code, SQL migrations, external resources, credentials and deployments are unchanged.

---

## 0. Executive architecture statement

**StartTechPro is one integrated IT company-ecosystem: a unified, intelligent system for creating digital products, services, platforms and business infrastructure from zero, delivering them turnkey, launching them, operating them, managing them and continuously evolving them.**

StartTechPro is not a collection of independent applications, service shells, technical skeletons or disconnected providers. It is one coherent operating environment that combines customer engagement, discovery, product and solution design, engineering, integrations, infrastructure, deployment, operations, governance, finance and intelligent execution into a full-lifecycle delivery capability. People and organizations express an outcome they need; the ecosystem organizes the required capabilities and human/automated work, produces the solution, verifies the result and supports its ongoing operation and development.

The phrase **“turnkey, full lifecycle”** describes the target business and product capability, not a claim that every capability is already implemented or production-ready. Current maturity must continue to be reported using the evidence states in this document.

**CONNECTOR is a foundational internal capability of StartTechPro.** It provides intent understanding, planning, model and agent routing, orchestration, permissions, cloud and local execution, Computer Use, verification, and task-level observability. It is not a separate product, application, identity system, backend, database, workspace or parallel platform.

The ecosystem retains explicit domain ownership. CONNECTOR coordinates domain capabilities; it does not become the source of truth for customer relationships, project delivery, payments, support, partner settlements or other business records.

The target is a modular ecosystem architecture with clear domain boundaries and shared contracts. It is not a mandate to split the system into microservices.

## 1. Purpose, scope and evidence rules

This document consolidates:
- current repository and product-surface inventory;
- current domain architecture;
- ecosystem gap and compatibility matrix;
- SQL/RLS/financial lifecycle audit;
- end-to-end user journey audit;
- CONNECTOR master architecture and canonical domain model;
- ADR-001, ADR-002;
- P0 relational ownership/ERD/RLS specification;
- P0 API/event/device contracts;
- hybrid vertical-slice implementation blueprint.

### 1.1 Evidence labels

Every capability must use one of the following maturity states:

| State | Meaning |
|---|---|
| Concept | Product or technical intention only |
| Designed | Architecture/contracts documented, not implemented |
| Implemented | Code/schema exists |
| Integrated | Connected to its required dependencies in a controlled environment |
| Verified | Acceptance tests prove expected behavior, including failure and security cases |
| Production-ready | Operational, security, reliability, legal and deployment criteria are accepted |

These states are sequential evidence, not marketing labels. A UI page, type, mock, interface, configuration key, unit test or design document alone cannot establish integration, verification or production readiness.

For current findings use more specific qualifiers where needed: partial, gated, presentation-only, simulated, unknown, not externally verified.

### 1.2 Scope and limitations

The baseline is a static repository/document audit. It does not certify deployed production configuration, live database grants, external provider accounts, real payment settlement, email deliverability, legal adequacy, backup/restore, or a running Local Agent. Those require separate controlled tests and authorized environment evidence.

## 2. Ecosystem identity and architectural principles

### 2.1 Product identity

StartTechPro unifies the following capabilities:
1. Discover and understand customer needs.
2. Present digital services, products and ecosystem capabilities.
3. Convert agreed needs into commercial engagements and delivery projects.
4. Design, build, integrate, operate and evolve digital solutions.
5. Manage customer, team, partner and operational relationships.
6. Maintain financial, contractual and audit integrity.
7. Provide a shared workspace for work, information and artifacts.
8. Use AI, models, agents, APIs and devices to accelerate and execute work.
9. Verify outcomes and expose the real state of the system to users and operators.

The current repository most strongly supports a project-based digital studio and customer/operations platform. The broader intelligent ecosystem is the target evolution, not a claim about current completeness.

The target operating model is one end-to-end IT company-ecosystem, not a federation of loosely connected products. Its unified lifecycle is: understand the need → define the solution and scope → design architecture and experience → build and integrate → prepare infrastructure → deploy and launch → operate and manage → support, optimize and evolve. These are coordinated capabilities and domain responsibilities inside one system; they are not separate product shells or a requirement for separate microservices.

### 2.2 Non-negotiable principles

1. **One ecosystem, one operating system:** all capabilities belong to StartTechPro and jointly serve the full lifecycle from discovery and creation to launch, operation, management and evolution; no capability is designed as an unrelated product shell.
2. **One identity foundation:** no duplicate CONNECTOR identity or auth system.
3. **One Account/Workspace model:** shared ecosystem primitives, not separate workspaces per module.
4. **Domain ownership:** every business fact has one authoritative owner.
5. **CONNECTOR coordinates, domains decide:** orchestration cannot bypass domain policies or mutate their data arbitrarily.
6. **Human authority:** the user defines goals, grants permissions and approves critical actions.
7. **Least privilege:** scoped, temporary and revocable permissions.
8. **Verifiable execution:** a success state requires evidence, not merely an agent assertion.
9. **Additive evolution:** preserve legacy IDs, data, financial history and working flows until a migration is tested and accepted.
10. **Provider neutrality:** isolate infrastructure and model providers behind ports/adapters.
11. **Honest capability disclosure:** UI must reflect actual capability and current feature availability.
12. **Modular first:** clear bounded contexts before considering independent deployables.
13. **Security and privacy by design:** data minimization, retention, auditability and tenant isolation are core architecture concerns.
14. **Failure is a first-class state:** retries, cancellation, compensation, reconciliation and partial completion are explicitly modelled.

### 2.3 Explicit anti-goals

The architecture does not authorize:
- creating a standalone CONNECTOR application or parallel backend;
- introducing duplicate Principal, Account, Workspace, Project, Billing or Support models;
- rewriting all existing code or data before compatibility analysis;
- renaming legacy `user_id` references to `account_id`;
- treating mock provisioning or mock AI as real execution;
- enabling self-service billing or production provisioning without external acceptance;
- adding Yandex, Firebase, Supabase replacement services or other infrastructure resources without separate research and approval;
- unrestricted local shell, broad filesystem access, hidden screen capture or unattended critical actions;
- premature microservices, event-bus or Kubernetes adoption without demonstrated operational need.

## 3. Ecosystem context and logical architecture

The ecosystem has four interacting architectural planes.

### 3.1 Experience plane

Role-specific surfaces and interaction channels:
- Public Web — discovery, product/service presentation, inquiry and public information.
- Customer Portal — account context, customer projects, workspace, requests, artifacts, billing information and support.
- Internal Console — operational work, customer/project oversight, support, governance, audit and system health.
- CONNECTOR interaction capabilities — task composer, plan/timeline, approvals, agent/device controls and results, embedded into the shared surfaces.
- Future desktop/mobile clients — only where platform capabilities and security can be supported.

These are surfaces over shared application/domain services, not separate business systems.

### 3.2 Business domain plane

Authoritative domains for:
- Identity & Access;
- Account & Workspace;
- Customer Engagement;
- Product & Commercial Catalog;
- Project & Delivery;
- Billing & Finance;
- Partner & Growth;
- Support & Customer Care;
- Operations & Administration;
- Governance & Compliance;
- Analytics & Observability.

### 3.3 Intelligence and execution plane

CONNECTOR capabilities:
- Core and task lifecycle;
- AI Engine;
- Model Router;
- Orchestrator;
- Agent Management;
- Tool/Action Gateway;
- Computer Use;
- Local Agent and Device Gateway;
- Integrations and Automation;
- Memory and Context;
- Policy coordination, verification and monitoring.

These capabilities consume domain services through explicit contracts. They do not take ownership of domain records.

### 3.4 Platform and infrastructure plane

Shared technical capabilities:
- application runtime and API gateway/routing;
- relational persistence and repositories;
- object/artifact storage;
- event and job delivery;
- secret and key management;
- realtime transport;
- model/provider adapters;
- external integration adapters;
- device communication gateway;
- observability, backup, recovery and deployment automation.

The concrete future provider selection remains open. The architecture must not hard-code a new provider before a separate infrastructure study.

### 3.5 Logical overview

```text
                         PEOPLE / ORGANIZATIONS
                                   |
                    PUBLIC WEB / PORTAL / INTERNAL
                     FUTURE DESKTOP & MOBILE CLIENTS
                                   |
                     SHARED EXPERIENCE / API LAYER
                                   |
        +--------------------------+---------------------------+
        |                          |                           |
  BUSINESS DOMAINS           CONNECTOR CAPABILITIES       PLATFORM SERVICES
        |                          |                           |
  Identity & Access          Intent / AI Engine            Persistence
  Account & Workspace       Model Router                  Object Storage
  Customer Engagement       Orchestrator                  Queue / Events
  Catalog & Commercial      Agent Management              Secrets / Keys
  Project & Delivery         Tool / Action Gateway         Realtime
  Billing & Finance          Computer Use                  Observability
  Partner & Growth           Local Agent Gateway           Provider Adapters
  Support                    Integrations / Automation     Deployment / Backup
  Operations                 Memory / Context
  Governance                 Verification
        |                          |
        +------------ DOMAIN CONTRACTS / POLICY ------------+
                                   |
                    AUDIT / SECURITY / TELEMETRY
```

This is a logical architecture, not a deployment diagram. A module does not automatically become a separate process or service.

## 4. Domain architecture and source-of-truth ownership

### 4.1 Domain map

| Domain | Authoritative responsibility | Main entities / concepts | Current baseline |
|---|---|---|---|
| Identity & Access | Principal identity, authentication, sessions, authorization entry points | Principal, session, identity provider mapping | Supabase Auth + profiles; provider transition not selected |
| Account & Workspace | Personal/Organization Account, memberships, shared workspaces and access context | Account, Membership, Workspace, WorkspaceMembership | Target designed; no canonical physical schema in all 23 checked-in migrations (001–023); see the WP-17.2A repository-source audit |
| Customer Engagement | Inquiry, qualification, relationship, discovery and conversion | Inquiry, Lead/Customer relationship, activity, opportunity | Contact intake exists; complete CRM lifecycle not confirmed |
| Product & Commercial Catalog | Service/capability definitions, versions, offer and scope terms | Offering, Capability, Offer, ScopeVersion, CommercialTerms | Public descriptions exist; canonical catalog/quote lifecycle incomplete |
| Project & Delivery | Agreed work, project lifecycle, milestones, deliverables, acceptance | Project, ProjectVersion, Milestone, Deliverable, ChangeRequest, Acceptance | Projects and versions exist; full delivery lifecycle incomplete |
| Billing & Finance | Money, provider reconciliation, ledger, payments, refunds and subscriptions | Wallet, LedgerEntry, Payment, Refund, Subscription, Settlement | Substantial existing transactional foundation; self-service gated |
| Partner & Growth | Partner lifecycle, referral attribution and commission eligibility | Partner, Referral, Attribution, Commission | Schema and guarded code paths; full partner operations incomplete |
| Support & Customer Care | Customer cases, messages, SLA and resolution | Ticket, Message, Assignment, SLA, Resolution | Ticket intake exists; full internal support lifecycle not confirmed |
| Operations & Administration | Human operational queues, admin access, internal controls | AdminTask, Assignment, OperationalProcedure | Admin tasks, user/audit surfaces exist; role model limited |
| CONNECTOR Intelligence & Execution | Intent, planning, routing, orchestration, action execution and verification | Task, Plan, Step, Attempt, Approval, Agent, Command, ArtifactRef | Designed; durable runtime and local execution not implemented/verified |
| Integration & Device | External connection lifecycle and paired device execution | Integration, ConnectionRef, Device, DeviceAgent, CommandReceipt | Provider interfaces/mocks; Local Agent designed |
| Governance & Compliance | Consent, data classification, retention, legal hold, policy governance | ConsentEvidence, RetentionPolicy, PolicyVersion, AuditEvidence | Partial; important consent and deletion gaps |
| Analytics & Observability | Product analytics, traces, metrics and operational views | AnalyticsEvent, Trace, Metric, Snapshot | Analytics code/schema exists; attribution and coverage need hardening |

### 4.2 Domain ownership rules

- Identity authenticates a Principal; Account establishes the ecosystem ownership context.
- Account and Workspace define collaboration and access scope. They do not absorb all domain-specific ownership.
- Customer Engagement owns lead and relationship state; it does not own project delivery or payment truth.
- Catalog and Commercial own what is offered and what was agreed.
- Project Delivery owns execution of the agreed business engagement and acceptance.
- Billing owns all authoritative money state and provider reconciliation.
- Partner owns attribution and commission eligibility; Billing owns monetary settlement.
- Support owns customer cases and communications; it may link to Project, Account, Payment or Task through authorized references.
- Operations owns human work queues and procedures.
- CONNECTOR owns execution-task lifecycle and orchestration evidence, but calls domain use cases to perform business actions.
- Governance defines cross-cutting controls; domain services enforce the relevant controls at their boundaries.
- Analytics is not the authoritative source for financial, consent or audit facts.

### 4.3 Bounded contexts are not a microservice mandate

Initially, domains should be implemented as modular application services and packages within the existing monorepo/deployment model where practical. Extract a service only when independent scaling, security isolation, deployment cadence, reliability or ownership justifies the additional distributed-systems complexity.

## 5. Identity, Accounts, memberships and Workspace

### 5.1 Identity model

- Existing `auth.users.id` remains the legacy Principal identifier during transition.
- Current `profiles` remains a profile projection, not a replacement Account.
- A Principal may have one Personal Account as the initial rule.
- Organization Accounts are supported by the target model.
- A Principal may hold multiple memberships as the organization model matures.
- Authorization is evaluated server-side from authenticated Principal + resolved Account/Workspace context + role/policy + resource scope.

### 5.2 Compatibility and migration invariants

1. Never mechanically rename legacy `user_id` to `account_id`.
2. Introduce an additive Principal→Personal Account mapping.
3. Preserve all current FKs and historical financial/project ownership during the transition.
4. Resolve Account context server-side; do not trust client-provided account IDs or roles.
5. Introduce dual-read/consistency checks only where necessary and remove legacy reads only after verified migration and rollback readiness.
6. Define account closure, membership removal, transfer, anonymization and legal retention separately.
7. Financial ownership may remain Principal-scoped initially; Account-level Billing is an explicit unresolved business decision, not an automatic consequence of Personal Accounts.

### 5.3 Workspace

Workspace is an ecosystem-wide shared capability. It is not CONNECTOR's private storage area.

Workspace can contain or reference:
- project context and materials;
- user/team documents;
- artifacts produced by tasks;
- task timelines and approved plans;
- shared notes and structured knowledge;
- access-controlled references to integrations and resources.

Workspace must not duplicate Project, Billing or Support source-of-truth data. It stores collaboration context and authorized references.

Workspace membership inheritance (Account membership, explicit workspace membership or hybrid) remains an open design decision requiring access-pattern analysis.

## 6. Customer, commercial and delivery architecture

### 6.1 Customer engagement lifecycle

Recommended initial lifecycle:

`inquiry_new → triage → qualified | rejected | duplicate → discovery → offer_draft → offer_sent → accepted | declined | expired`

Required capabilities:
- inquiry intake and validation;
- ownership and assignment;
- deduplication and customer matching;
- discovery notes and history;
- offer/scope versioning;
- approval/acceptance evidence;
- explicit conversion into a Project and customer context;
- audit and correlation across the lifecycle.

A contact request is not automatically a Customer, Account, Offer or Project.

### 6.2 Commercial catalog and offer

The system must distinguish:
- public service descriptions;
- internal capability catalogue;
- priced products/packages, if any;
- custom offer and statement of work;
- contract/acceptance evidence;
- delivery commitments and exclusions.

No generated AI plan may become a commercial promise or charge without the appropriate human approval and domain transaction.

### 6.3 Project delivery lifecycle

Recommended lifecycle:

`requested → scoped → awaiting_customer_approval → approved → planned → in_progress → review → accepted → support | closed`

Exceptional states:
- `blocked`;
- `change_requested`;
- `cancelled`;
- `failed`;
- `archived`.

Every exceptional transition records reason, actor, time and correlation. A technical deployment failure does not automatically cancel a commercial engagement.

Project Delivery should represent:
- approved scope and version;
- owner/team;
- milestones and dependencies;
- deliverables and artifact references;
- quality checks;
- customer review and acceptance;
- change requests;
- release/operation handover;
- warranty/support relation;
- archival and retention.

Project versions already exist and must be preserved. The target lifecycle is additive.

## 7. Billing, finance and commercial entitlements

### 7.1 Financial invariants

Billing remains a distinct domain and the sole source of truth for money.

Preserve:
- atomic ledger operations;
- idempotency;
- durable payment intent before provider calls;
- provider reconciliation;
- refund reservation and settlement invariants;
- debt and repayment semantics;
- commission reversal on relevant refunds;
- restricted execution rights for financial RPCs.

Do not allow CONNECTOR, agents or Local Agent to mutate wallet/payment tables directly. They must invoke authorized Billing application services, with explicit approval for critical financial actions.

### 7.2 Commercial model decision

Current public pricing communicates project-based work. Existing schema/code also contains wallet and subscription mechanisms. The actual future coexistence model must be explicitly approved.

Possible commercial modes may include:
- project/statement-of-work;
- fixed-scope packages;
- recurring managed service;
- subscription entitlements;
- usage-based or wallet-backed capabilities.

This document does not select or assume a universal model. Each mode requires defined contract, invoicing, payment, entitlement, refund, tax and accounting semantics.

### 7.3 Entitlement separation

- Billing records money and financial settlement.
- Commercial/Contract context defines what the customer purchased.
- Entitlement policy derives access/limits from the approved commercial terms and valid financial state.
- Project Delivery tracks work and acceptance.
- CONNECTOR consumes a policy decision; it does not infer paid access from a wallet UI or subscription row alone.

### 7.4 Release blockers

Self-service payment/subscription activation remains gated until provider sandbox, merchant configuration, webhook reconciliation, tax/legal/accounting, refunds, operational support, monitoring and production recovery are independently accepted.

## 8. CONNECTOR — shared intelligence and execution architecture

### 8.1 Position in the ecosystem

CONNECTOR is an internal StartTechPro capability. Its modules share:
- ecosystem Principal/Account/Workspace context;
- domain authorization and policy;
- shared event/audit and observability conventions;
- shared artifacts and task references;
- shared user-facing surfaces.

There is no separate CONNECTOR account, billing ledger, customer database, project system or workspace.

### 8.2 Capability modules

1. **CONNECTOR Core** — request context, task lifecycle, configuration, event coordination and capability registry.
2. **AI Engine** — intent understanding, classification, decomposition, context selection and result assessment.
3. **Model Router** — selects approved providers/models using capability, quality, latency, cost, data policy and availability.
4. **Orchestrator** — plans, dependencies, scheduling, checkpoints, retries, cancellation, compensation and result aggregation.
5. **Agent Management** — agent catalog, versions, capabilities, tools, budgets and constrained runtime identity.
6. **Action/Tool Gateway** — typed action contracts, authorization, rate/resource limits, input validation and dispatch.
7. **Computer Use Engine** — structured observation and bounded UI interaction through OS/app adapters.
8. **Local Agent / Device Gateway** — paired device identity, secure command delivery, local policy, OS adapters, receipts and health.
9. **Integrations** — provider-neutral connections, scopes, credential references and revocation.
10. **Automation** — event-triggered workflows and scheduled actions under explicit policies.
11. **Workspace/Artifacts integration** — authorized context and verified output references.
12. **Memory** — provenance-aware, scoped and retention-governed memory; no unbounded implicit capture.
13. **Security & Policy** — policy evaluation, approvals, grants, emergency stop and audit.
14. **Monitoring & Evaluation** — traces, model/agent quality, cost, failures and verifier outcomes.

These are logical capabilities, not a required set of independent deployments.

### 8.3 Canonical task lifecycle

`requested → planning → awaiting_approval → queued → running → verifying → succeeded`

Alternative terminal states: `failed`, `cancelled`, `expired`.

Rules:
- Task has durable identity, owner/scope, correlation and idempotency.
- Plan versions are immutable. Replanning creates a new version.
- Steps have explicit dependencies and bounded inputs/outputs.
- Attempts capture retries and execution evidence separately from logical steps.
- Events are append-only.
- Terminal state is immutable; corrections are represented by later events/related tasks, not silent rewriting.
- A Task cannot succeed unless all required postconditions pass verification.
- Cancellation is a request followed by reconciliation; it does not erase external effects already completed.
- External actions use idempotency and state reconciliation; exactly-once external effects are not assumed.

### 8.4 Agent and model governance

- Model and agent capabilities are declared and versioned.
- Routing considers data classification, user policy, task budget, provider health and model capabilities.
- Agents do not receive unrestricted database credentials or generic service-role clients.
- Agent output is untrusted input until validated.
- Agent identity is not a substitute for the initiating Principal's authorization.
- The orchestrator retains responsibility for the complete outcome, not just aggregation of agent responses.
- Tool permissions are evaluated per action, target and scope.

### 8.5 Execution modes

- **Recommendation:** analyze and propose; no external side effects.
- **Assisted:** prepare and execute permitted actions with user confirmations at defined checkpoints.
- **Autonomous:** execute only within previously approved, scoped, revocable grants and bounded budgets.

Autonomous mode is not unrestricted authority.

## 9. Local Agent, Computer Use and device architecture

### 9.1 First vertical slice requirement

The first practical CONNECTOR vertical slice must be hybrid:
- cloud-side StartTechPro Core, AI, orchestration, persistence, authorization and audit;
- one paired desktop Local Agent;
- Computer Use in a bounded supported OS environment;
- verified result returned to the shared task/workspace timeline.

Computer Use is part of the first practical slice, not deferred to an unrelated future product. The exact desktop OS and installer approach require a feasibility/security spike.

### 9.2 Local Agent components

- Device Identity and pairing lifecycle;
- Local Agent Core and lifecycle manager;
- OS Adapter and declared capabilities;
- application discovery;
- screen/accessibility inspection with visible consent;
- constrained input/UI controller;
- browser controller;
- scoped file controller;
- terminal controller excluded from initial slice unless separately justified and sandboxed;
- Permission Manager and Action Validator;
- Result Verifier and evidence collector;
- Sync Engine;
- signed/authenticated gateway client;
- update, health, revocation and emergency stop.

### 9.3 Security model

- outbound-first authenticated connection by default;
- no public inbound ports required by default;
- device-bound command audience;
- short expiry, nonce, sequence and replay protection;
- command schema allowlist;
- idempotency key and durable receipt;
- cloud policy AND local policy must both allow the action;
- filesystem operations constrained to granted directories with canonicalization and symlink escape prevention;
- user-visible active session and stop control;
- revocable device credentials;
- no raw service-role DB access or provider secrets on the device;
- no hidden capture, keylogging, unrestricted shell or broad filesystem access in the first slice.

### 9.4 Computer Use action contract

Every action specifies:
- action type and schema-validated arguments;
- target application/resource scope;
- precondition;
- required grant and policy decision;
- approval binding when required;
- timeout and resource limits;
- idempotency key;
- expected postcondition;
- evidence policy;
- result/receipt.

Preferred interaction order:
1. official application API;
2. native OS API;
3. accessibility API/tree;
4. browser automation in an approved context;
5. computer vision when semantic structure is unavailable;
6. visual input simulation as a last resort.

### 9.5 First-slice boundaries

Allowed candidate operations: bounded observation, reading explicitly granted locations, preparation, and safe local file/UI operations with clear verification.

Excluded: payments/refunds, account/security changes, destructive operations, broad filesystem traversal, arbitrary shell/script execution, hidden capture and critical external communications.

## 10. Shared API, events and contracts

### 10.1 API architecture

- Existing application routes remain the integration surface during transition.
- Shared application services contain business use cases; route handlers perform authentication/context resolution, validation, invocation and response mapping.
- Domain APIs enforce domain-specific invariants.
- API contracts are versioned, typed, documented and tested.
- All mutations have authorization, idempotency where appropriate, audit and explicit failure semantics.
- Cross-domain operations use explicit application orchestration and compensation, not distributed SQL transactions across unrelated domains.

The previously documented `/api/v1/connector/*` route family is a proposal only. Exact placement and naming require API inventory and route review before implementation.

### 10.2 Common request context

Recommended context:
- request/correlation ID;
- authenticated Principal ID;
- resolved Account and Workspace IDs, where applicable;
- actor type and identity;
- authorization/policy decision reference;
- idempotency key for mutation;
- API/schema version;
- trace context.

Client-provided Account/Workspace IDs are selectors, never proof of access.

### 10.3 Event envelope

Events should include:
- event ID and schema version;
- event type;
- occurred/recorded timestamps;
- actor and actor type;
- Account/Workspace/Project/Task references as applicable;
- correlation and causation IDs;
- payload classification and versioned payload.

Append-only semantics apply to execution and audit evidence. Event payloads must be bounded, typed and free of raw secrets or unnecessary sensitive data.

### 10.4 Device command and receipt

Commands are typed, device-bound, expiring authorization-bearing instructions, not free-form prompts or shell strings. Receipts bind command, device, sequence, attempt and postcondition evidence. A device self-report is evidence input, not sufficient proof of task success; independent verification remains required.

### 10.5 Contract compatibility

- additive schema evolution;
- explicit versioning;
- backward compatibility window;
- unknown enum handling;
- consumer contract tests;
- deprecation policy;
- no silent reinterpretation of persisted historical events.

## 11. Data and information architecture

### 11.1 Data classes

Establish a common classification model:
- public;
- internal;
- confidential/customer;
- sensitive personal;
- financial;
- authentication/secret material;
- execution evidence/device data.

Classification determines access, model routing, retention, logging, storage and export behavior.

### 11.2 Persistence responsibilities

- Relational store: transactional domain state and ownership relationships.
- Object/artifact storage: large content and immutable verified outputs with opaque references.
- Event store or append-only event tables: lifecycle and execution history.
- Queue/job delivery: asynchronous work dispatch and retry.
- Cache: ephemeral derived data only; never the sole source of truth for critical lifecycle state.
- Memory index/vector search, if selected: retrieval projection with provenance, access filtering and deletion propagation, not a replacement for canonical source records.

Provider choices remain behind ports.

### 11.3 Artifact integrity

Every artifact includes:
- artifact ID and Account/Workspace scope;
- producing Task/Step/Attempt or domain operation;
- media type, size and cryptographic hash;
- opaque storage reference;
- provenance and creation time;
- classification and retention policy;
- verification state, verifier version and evidence reference.

Content is accessed through an authorized application service, not predictable public URLs.

### 11.4 Memory

Memory is explicit and governed:
- source/provenance;
- owner/scope;
- purpose;
- classification;
- retention and deletion behavior;
- correction/forgetting process;
- access authorization.

No assumption of unlimited automatic retention. Task context, project knowledge and user preferences have distinct scopes.

## 12. Security, authorization and governance

### 12.1 Authorization model

Use a unified authorization architecture combining:
- authenticated Principal;
- Account and Workspace membership;
- resource ownership/relationship;
- role and capability;
- contextual attributes;
- action risk;
- device/integration scope;
- time and budget constraints.

A practical RBAC + ABAC policy model is recommended. Roles alone are insufficient for local execution and sensitive domain actions.

### 12.2 Permission levels

- L1 Observe — read authorized information.
- L2 Prepare — create drafts/prepared changes without external effect.
- L3 Execute — perform specifically permitted actions.
- L4 Critical — critical actions require explicit confirmation of the exact action and target.

Grants must be scoped by subject, action, resource, device/integration, time, limits and task context. They are revocable and cannot be broadened by model output.

### 12.3 Critical actions

Examples:
- payments, refunds and financial commitments;
- sending important messages or public publishing;
- deletion or overwrite of data;
- security and identity changes;
- granting/revoking permissions;
- connecting new devices or integrations;
- arbitrary code execution.

Exact approval policy is domain-specific. Approval binds to the action digest, target, parameters, expiry, nonce and policy version; material action changes invalidate approval.

### 12.4 Audit and trust boundaries

- Audit events are generated server-side from authenticated actor context.
- Callers cannot choose arbitrary audit actor/action/resource fields.
- SECURITY DEFINER functions require pinned search_path, explicit grants and privilege tests.
- Analytics ingestion cannot impersonate other users or projects.
- Consent evidence must be captured through a trusted server-controlled flow with document version/hash and acceptance context.
- External web content, files, model outputs and tool results are untrusted data, not instructions.
- Defend against prompt injection, confused deputy, replay, cross-account access, device spoofing, local privilege escalation and unsafe UI actions.

### 12.5 Retention and account closure

Account closure is not equivalent to deleting `auth.users`. Define:
- access revocation;
- session/device/integration credential revocation;
- workspace/project transfer or closure;
- personal-data deletion/anonymization;
- financial/audit record retention;
- legal holds;
- deletion propagation to artifacts, search indexes, caches and memory;
- domain-specific exceptions.

Existing cascading FKs are a P0 design risk requiring a controlled retention policy before account migration.

## 13. Integration, automation and external providers

### 13.1 Integration model

Each integration has:
- provider identity and version;
- connection owner/scope;
- granted scopes;
- credential reference stored in a secret system;
- health and revocation state;
- rate/resource limits;
- audit history;
- error and reconciliation semantics.

Never store raw provider secrets in general domain tables or expose them to agents/clients.

### 13.2 Provider adapters

Use narrow ports for:
- IdentityProvider;
- RelationalRepository;
- ObjectStorage;
- Queue/JobDispatcher;
- RealtimeTransport;
- SecretStore;
- ModelProvider;
- IntegrationProvider;
- DeviceGateway;
- Observability;
- Email/Notification delivery;
- payment provider and domain/hosting providers.

Ports are not an excuse to build a generic framework for every conceivable provider. Add adapters only for real selected use cases.

### 13.3 Infrastructure strategy

- Supabase is a current code dependency, not the selected long-term infrastructure target.
- Yandex services are the strategic direction, but exact products, regions, costs, capabilities and migration order have not been approved.
- Do not connect Yandex services or create resources in this phase.
- Firebase is not selected.
- Do not delete legacy Supabase code/schema before migration design, data reconciliation, dual-run/rollback strategy and acceptance.
- Avoid provider-specific types leaking into domain core.

The infrastructure study must compare identity, relational database, object storage, queues, secrets, realtime, observability, model connectivity, deployment, backup and disaster recovery. It must include portability, data residency, security, SLA, cost and operational burden.

## 14. UX and interaction architecture

### 14.1 Shared experience

Surfaces share:
- consistent identity and Account/Workspace context;
- navigation and design system;
- API/domain contracts;
- authorization and feature availability;
- error and status semantics;
- accessibility and responsive behavior.

They may differ by role, not by conflicting business logic.

### 14.2 Public Web

Owns discovery, service/capability explanation, public product information, inquiry and public trust. It must not advertise a self-service flow that is disabled at the API layer.

### 14.3 Customer Portal

Target capabilities:
- Account and Workspace context;
- projects, scopes, milestones and acceptance;
- documents/artifacts and verified task results;
- support cases;
- financial records and commercial entitlements;
- CONNECTOR task creation, progress, approvals and results;
- devices/integrations and permission controls where enabled.

### 14.4 Internal Console

Target capabilities:
- customer engagement pipeline;
- project delivery and milestones;
- operational queues and support;
- billing/refund visibility with restricted permissions;
- CONNECTOR task/agent/device monitoring;
- approval queues and policy administration;
- audit, observability and incidents.

AdminTask, SupportTicket and ConnectorTask remain different domain concepts.

### 14.5 Truthful capability presentation

Every UI capability must be linked to a server-side capability/feature decision. UI visibility is not authorization. Disabled, unavailable, partially operational and fully verified states must be distinguishable.

## 15. Reliability, execution and operations

### 15.1 Reliability requirements

- durable state for critical tasks and business transactions;
- idempotent mutation and delivery;
- bounded retries and deadlines;
- execution leases and stale-worker recovery;
- cancellation and partial completion semantics;
- compensation where a real compensating action exists;
- reconciliation for uncertain provider/device outcomes;
- rate and cost budgets;
- backpressure and concurrency limits;
- explicit degraded mode and operator visibility.

### 15.2 Observability

Use correlation across inquiry, customer, offer, project, billing operation, support case and CONNECTOR task where relations exist.

Capture:
- structured logs;
- traces;
- domain events;
- metrics and SLOs;
- provider/device health;
- model/agent cost and quality;
- permission and approval decisions;
- verifier results;
- security and administrative audit.

Never rely on logs alone as the source of financial truth or immutable audit evidence.

### 15.3 Backup and recovery

Define and test:
- database backups and restore;
- object/artifact backup and retention;
- key/secret recovery and rotation;
- event replay/reconciliation;
- deployment rollback;
- Local Agent revocation/update recovery;
- RPO/RTO by domain criticality.

No production readiness claim is permitted until restore and recovery tests are demonstrated.

## 16. Current-state mapping and compatibility

### 16.1 Existing applications

| Existing component | Target responsibility | Transition |
|---|---|---|
| `apps/web` | Public Experience | Preserve; align CTA and real feature availability |
| `apps/portal` | Customer Experience and primary first CONNECTOR surface | Extend through shared services/contracts |
| `apps/internal` | Internal Operations & Governance | Evolve from existing admin/task/audit tooling |
| `packages/orchestrator` | Legacy orchestration/provisioning foundation | Decompose carefully; do not treat mock chain as CONNECTOR runtime |
| `packages/ui` | Shared presentation components | Reuse where useful; UI never owns domain state machines |
| `supabase/migrations` | Current legacy persistence and transaction history | Preserve; additive migrations only after ERD/RLS review |
| YooKassa/payment code | Billing provider integration | Preserve financial invariants; keep gates until acceptance |
| Existing `tasks` | Internal AdminTask | Do not reuse as ConnectorTask |
| Existing `agent_executions` | Historical agent execution telemetry | Do not treat as agent registry/runtime |
| Existing `projects` | Project Delivery legacy aggregate | Add lifecycle and mappings without destructive ownership rewrite |

### 16.2 Known current gaps

1. No canonical Account/Membership/Workspace physical schema in migrations 001–023.
2. No canonical durable CONNECTOR Task/Plan/Step/Attempt/Approval/Artifact/Device runtime schema in migrations 001–023.
3. Current orchestrator has simulated AI behavior and in-memory state; real provider adapters are not confirmed.
4. Local Agent/Computer Use are designed, not implemented and verified.
5. Customer engagement and offer/contract lifecycle is incomplete.
6. Project delivery, milestone, acceptance and change-request lifecycle is incomplete.
7. Support intake exists; complete SLA/assignment/resolution lifecycle is not confirmed.
8. Partner referral paths exist; complete partner/payout lifecycle is not confirmed.
9. Self-service billing and project provisioning are gated.
10. Existing Supabase-specific code remains a legacy repository dependency; no new Supabase connection or integration is authorized. Any future provider transition requires separate research and approval.
11. Security findings include SECURITY DEFINER privilege hardening, caller-controlled audit/analytics data, consent evidence, auth deletion cascades and mock provisioning financial isolation.
12. Production infrastructure, external providers and operational recovery are not verified.

### 16.3 Critical remediation findings carried forward

The SQL/RLS audit identified:
- SEC-01: audit SECURITY DEFINER function privilege/search_path hardening;
- SEC-02: analytics SECURITY DEFINER caller attribution/privilege hardening;
- SEC-03: version-number SECURITY DEFINER search_path/grants and concurrency review;
- CONSENT-01: trusted server-side consent evidence;
- DATA-01: auth deletion cascade and retention design;
- PROV-01: mock provisioning must never access real Billing;
- PROV-02: deprovisioning must not claim provider deletion when it only logs intent;
- DATA-02: financial ledger constraints and all writers inventory;
- DATA-03: additive Account ownership migration;
- API-01: admin task field validation;
- API-02: admin user aggregation truncation semantics.

These are not declared fixed by this architecture document. They require separate implementation, tests and acceptance.

## 17. Target end-to-end ecosystem journeys

### 17.1 New customer project

`Public Web → Inquiry → Triage → Discovery → Customer/Account relation → Offer/Scope version → Customer acceptance → Project → Milestones/Tasks → Deliverables → QA → Customer acceptance → Billing reconciliation → Support/Closure`

Each transition is explicit, authorized, auditable and recoverable.

### 17.2 Returning customer

`Authentication → Principal resolution → Account/Workspace context → Authorized Projects/Artifacts/Billing/Support → Request/Change/Task → Verified outcome`

No cross-account access is possible by guessing IDs or changing client parameters.

### 17.3 Partner

`Application → Terms → Approval → Active Partner → Referral Attribution → Qualified Conversion → Commission Accrual → Hold/Review → Billing Settlement → Reversal/Dispute`

Partner owns attribution; Billing owns settlement.

### 17.4 CONNECTOR hybrid Computer Use

`User Intent → Durable Task → Plan Version → Policy → Approval → Cloud Preparation → Paired Local Agent Command → Local Validation → Computer Use Action → Receipt → Independent Verification → Artifact → Shared Timeline → User Result`

The first accepted workflow must be narrow, reversible, useful and testable. A suitable candidate is: research/prepare a report in the cloud, create it in a user-approved local directory using Computer Use/file capability, verify actual path/content/hash, and return the artifact. The exact workflow and OS target are selected during the feasibility spike.

### 17.5 Account closure

`Closure Request → Identity/Session Revocation → Device/Integration Revocation → Ownership/Workspace Resolution → Domain Data Retention or Anonymization → Artifact/Memory/Search Cleanup → Audit and Financial Retention → Closure Verification`

No accidental cascading deletion.

## 18. Architecture roadmap and release gates

This roadmap orders dependencies. It is not a commitment to implement all modules in one release.

### Phase 0 — architecture and safety baseline

Deliver:
- approved master architecture and decision register;
- current-to-target traceability matrix;
- complete physical schema/RLS and API inventory;
- trust-boundary threat model;
- P0 security and data-loss remediation plan;
- feature gate inventory and truthful UX map;
- business decisions on commercial model, customer lifecycle and project acceptance;
- test strategy and disposable local test environment.

Exit gate: ownership, trust boundaries, compatibility and unresolved decisions are explicit; no production code rollout yet.

### Phase 1 — ecosystem foundations

Deliver:
- additive Principal→Personal Account mapping design and migration tests;
- Account/Membership/Workspace contracts and access policy;
- shared application/domain service conventions;
- correlation/event/audit contracts;
- data classification and retention policy;
- infrastructure provider comparison and migration plan (without connecting new resources);
- security regression tests for RLS, SECURITY DEFINER, consent and provisioning isolation.

Exit gate: legacy user/project/financial behavior preserved; cross-account denial proven; rollback strategy tested.

### Phase 2 — complete core business lifecycle

Deliver:
- Customer Engagement and internal pipeline;
- commercial offering/offer/scope versioning;
- Project delivery lifecycle, milestones, deliverables and acceptance;
- support assignment/SLA/resolution;
- partner lifecycle and commission policy;
- entitlement mapping to approved commercial terms;
- shared capability/feature availability policy.

Exit gate: new customer project journey and returning customer journey pass end-to-end in a controlled environment.

### Phase 3 — CONNECTOR cloud runtime foundation

Deliver:
- durable Task/Plan/Step/Attempt/Event;
- immutable plan versions and terminal state rules;
- policy/approval/lease/idempotency;
- provider-neutral Model Router adapters after provider selection;
- agent/tool registry and typed action gateway;
- artifacts, verifier and task timeline;
- Internal operational visibility and Portal task interaction.

Exit gate: task survives restart, retry, duplicate delivery, cancellation and worker failure; only verified outputs succeed; cross-account and permission tests pass.

### Phase 4 — hybrid Local Agent and Computer Use

Deliver:
- one desktop OS spike and support decision;
- device pairing, identity, revocation and secure outbound channel;
- local policy/action validator;
- typed allowlisted Computer Use/file operations;
- receipt/evidence and independent verification;
- user-visible consent/session/stop;
- signed update and recovery strategy.

Exit gate: real device E2E completes the approved scenario; replay, device spoofing, path escape, privilege escalation, offline/reconnect and cancellation tests pass.

### Phase 5 — ecosystem expansion

Deliver by demonstrated demand:
- organization memberships and shared workspaces;
- more OS adapters and device types;
- additional model/provider integrations;
- workflow automation and scheduled execution;
- expanded memory and knowledge retrieval;
- broader service/catalog and partner capabilities;
- infrastructure migration and scale-out.

Exit gate: each expansion has owner, use case, threat model, cost model, operations and acceptance evidence.

## 19. Architecture decisions register

| ID | Decision | Status |
|---|---|---|
| A-01 | StartTechPro is one ecosystem; CONNECTOR is an internal capability | Accepted |
| A-02 | No duplicate CONNECTOR app/backend/identity/database/workspace | Accepted |
| A-03 | Every existing user maps to one Personal Account initially | Accepted conceptually; physical mapping not implemented |
| A-04 | Organization Accounts and shared Workspaces are supported by target model | Accepted target; membership inheritance remains open |
| A-05 | Existing Principal/user_id and financial ownership are preserved during transition | Accepted |
| A-06 | First practical CONNECTOR slice is hybrid cloud + paired Local Agent + Computer Use | Accepted |
| A-07 | First slice excludes payments, destructive actions and unrestricted shell | Accepted |
| A-08 | Billing remains a separate domain and money source of truth | Accepted |
| A-09 | Current Supabase code is legacy dependency; Yandex is strategic direction | Accepted constraint; provider selection open |
| A-10 | No Yandex/Firebase/new external resources are connected without separate approval | Accepted constraint |
| A-11 | Modular monolith/domain modules before microservices | Recommended target; validate with implementation needs |
| A-12 | Queue/worker technology | Open; choose after runtime/deployment study |
| A-13 | Artifact/object storage provider | Open; use provider-neutral port |
| A-14 | Desktop OS and Local Agent packaging | Open; requires feasibility/security spike |
| A-15 | Workspace membership and sharing inheritance | Open |
| A-16 | Billing ownership: Principal vs Account vs hybrid | Open; preserve current ownership until decided |
| A-17 | Current commercial model and coexistence of project/subscription/usage modes | Open; business approval required |
| A-18 | Investment/white-label future business and legal model | Open; do not expand based on UI/schema alone |
| A-19 | Exact API namespace/route placement for CONNECTOR | Open; route review required |
| A-20 | Production deployment topology, SLO, RPO/RTO | Open; environment and operations evidence required |

## 20. Mandatory architecture acceptance criteria

The master architecture is ready for technical decomposition only when:
1. Every domain has a single source of truth and explicit owner.
2. All current schema tables and API routes map to current/target domains.
3. All high-risk findings have remediation owners, tests and release gates.
4. Principal→Account and Workspace ownership preserve legacy data and RLS behavior.
5. Project, Billing, Partner, Support and Operations lifecycles are independently defined.
6. CONNECTOR runtime has separate durable entities and state machines from AdminTask/agent history.
7. Cloud and Local Agent actions share task, policy, approval, audit and verification contracts.
8. Critical actions require exact scoped approval and revalidation.
9. Artifacts and memory have provenance, access, retention and deletion semantics.
10. Feature availability is enforced server-side and accurately represented in UI.
11. Infrastructure migration has data reconciliation, rollback and provider-neutral boundaries.
12. Failure, retry, cancellation, compensation and uncertain outcomes are testable.
13. A complete new-customer journey and a hybrid Computer Use E2E pass in a controlled environment.
14. CI and release evidence identify the exact commit and tested environment.
15. No production-ready claim is made without external integration and operational acceptance.

## 21. Required supporting architecture artifacts

This master document is the top-level architecture. It does not replace detailed specifications. The following supporting documents remain authoritative for their scope:

- `docs/STARTTECHPRO_CURRENT_STATE_SYSTEM_INVENTORY.md`
- `docs/STARTTECHPRO_CURRENT_DOMAIN_ARCHITECTURE.md`
- `docs/STARTTECHPRO_ECOSYSTEM_GAP_AND_COMPATIBILITY_MATRIX.md`
- `docs/STARTTECHPRO_SQL_RLS_FINANCIAL_LIFECYCLE_AUDIT.md`
- `docs/STARTTECHPRO_END_TO_END_USER_JOURNEYS_AUDIT.md`
- `docs/STARTTECHPRO_ARCHITECTURE_TRACEABILITY_AND_TECHNICAL_DECOMPOSITION.md`
- `docs/STARTTECHPRO_P0_REMEDIATION_ENGINEERING_PLAN.md`
- `docs/CONNECTOR_MASTER_ARCHITECTURE.md`
- `docs/CONNECTOR_CANONICAL_DOMAIN_MODEL.md`
- `docs/CONNECTOR_DOMAIN_API_SECURITY_AUDIT.md`
- `docs/STARTTECHPRO_P0_RELATIONAL_OWNERSHIP_ERD_RLS.md`
- `docs/STARTTECHPRO_P0_API_EVENT_DEVICE_CONTRACTS.md`
- `docs/CONNECTOR_HYBRID_VERTICAL_SLICE_IMPLEMENTATION_BLUEPRINT.md`
- `docs/ADR-001-CONNECTOR-ARCHITECTURE-DECISIONS.md`
- `docs/ADR-002-UNIFIED-ECOSYSTEM-INTEGRATED-COMPUTER-USE.md`

When a detailed document conflicts with this master architecture, record an ADR/update and reconcile the documents. Do not silently implement contradictory interpretations.

## 22. Final architectural conclusion

StartTechPro should evolve as a unified, domain-oriented, intelligent digital ecosystem.

The current product and data foundations are valuable and must be preserved: public experience, customer Portal, Internal operations, project data, financial ledger/payment/refund logic, partner/support records and existing authentication are not disposable prototypes. They are unevenly implemented foundations with explicit gaps and release constraints.

The target is to connect these foundations through a coherent Account/Workspace ownership model, complete business lifecycles, shared contracts, governance and provider-neutral infrastructure. CONNECTOR becomes the ecosystem's intelligence and execution capability: it understands goals, plans work, coordinates domain capabilities, uses cloud and local execution, obtains the required permissions, verifies actual outcomes and reports honestly.

The first meaningful proof is not a decorative AI dashboard or a simulated agent chain. It is a real end-to-end ecosystem workflow that begins in a StartTechPro surface, uses shared identity and policy, performs bounded cloud and local Computer Use actions, creates a real artifact, independently verifies the result, and leaves a durable, auditable record.

**The architecture is therefore an evolution of StartTechPro as a whole — not a replacement of StartTechPro by CONNECTOR, and not the creation of a second system alongside it.**
