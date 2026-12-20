# CONNECTOR WP-17.2 — Pre-implementation Provider and Persistence Boundary Audit

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-17.2 supporting repository audit  
**Status:** TARGETED REPOSITORY AUDIT RECORDED — NO IMPLEMENTATION AUTHORIZED  
**Branch:** `connector/architecture-foundation`  
**Audit baseline HEAD:** `2b3709162a8124187e4fdfdac93470a0aa5f08ef`  
**Scope:** selected checked-in application, orchestrator, financial-ledger and runtime source files  
**Explicit exclusions:** no live database access, no credentials, no provider connection, no SQL/DDL, no migrations, no backfill, no runtime persistence code, no Finance rewrite, no deployment

## 1. Executive disposition

The CONNECTOR Pure Domain Runtime (`@starttechpro/ecosystem-runtime`) is provider-independent domain code. It has no persistence adapter or database client in its package entry point. This is the correct boundary for WP-17.1.

The wider StartTechPro repository, however, still contains existing Supabase-specific application and repository code. This audit did not create or activate a Supabase connection. It records legacy repository coupling that must be accounted for in any future infrastructure transition.

The existing source includes:
- Supabase browser/session client factories in Portal and Internal;
- server-side Supabase session and service-role client factories in Portal, Internal and Web;
- a Supabase-backed implementation of the existing Financial Ledger repository contract;
- direct Supabase table/RPC use in selected account-lifecycle, Project, Internal Admin, wallet, contact-intake and payment/refund routes;
- a Supabase service client in the legacy orchestrator package.

**Important distinction:** the presence of these source files and package dependencies is repository evidence. It does not prove that a particular deployed environment is connected, configured, or currently operating. No deployed environment was inspected.

## 2. Verified source inventory (targeted)

The following files were inspected on `connector/architecture-foundation` at the audit baseline HEAD:

| Area | Source evidence | Finding |
|---|---|---|
| Internal browser client | `apps/internal/src/lib/supabase.ts` | Browser client factory uses `@supabase/ssr` and public URL/anon key variables. |
| Internal server session | `apps/internal/src/lib/supabase-server.ts` | Server session client uses cookies and public URL/anon key variables. |
| Internal privileged client | `apps/internal/src/lib/supabase-admin.ts` | Server-only service-role client factory. |
| Portal browser client | `apps/portal/src/lib/supabase.ts` | Browser client factory uses `@supabase/ssr`. |
| Portal server clients | `apps/portal/src/lib/supabase-server.ts` | Session client plus server-only service-role client factory. |
| Web privileged client | `apps/web/src/lib/supabase.ts` | Server-only service-role client factory. |
| Orchestrator client | `packages/orchestrator/src/supabase.ts` | Legacy service-role client factory. |
| Principal lifecycle | `packages/orchestrator/src/principal-lifecycle.ts` | Reads Principal lifecycle and Project ownership through Supabase service client. |
| Portal Principal lifecycle | `apps/portal/src/lib/principal-lifecycle.ts` | Lifecycle repository logic is coupled to a Supabase client type. |
| Financial Ledger adapter | `apps/portal/src/lib/financial-ledger/supabase-repository.ts` | Implements the Financial Ledger repository contract using Supabase table reads and RPC calls. |
| Pure Financial Engine | `packages/financial-engine/src/engine.ts`, `contracts.ts` | Calculation/validation domain code; no database I/O in the inspected files. |
| Pure CONNECTOR Runtime | `packages/ecosystem-runtime/src/index.ts` and domain modules | Exports pure domain contracts; no persistence adapter in the package entry point. |

Selected API call sites inspected:
- `apps/internal/src/app/api/admin/tasks/route.ts` — Internal Admin `tasks` reads/inserts.
- `apps/internal/src/app/api/admin/users/route.ts` — profiles, wallets and Project reads.
- `apps/portal/src/app/api/account/closure/route.ts` — Principal lifecycle reads and closure RPCs.
- `apps/portal/src/app/api/projects/create/route.ts` and `projects/list/route.ts` — authenticated Principal and Project operations.
- `apps/portal/src/app/api/wallet/balance/route.ts` — authenticated session plus privileged wallet read.
- `apps/portal/src/app/api/yookassa/webhook/route.ts` — payment/refund records and transactional RPCs.
- `apps/web/src/app/api/contacts/route.ts` — contact-intake RPC and insert.

This is a targeted audit of representative integration boundaries, not an exhaustive inventory of every import/call site in all 171 application/package source files.

## 3. Financial-core boundary — preserve as-is

The Financial Ledger adapter is infrastructure-specific, while the Financial Engine is a separate deterministic calculation package. The inspected adapter calls established database RPCs such as:
- `record_financial_source_event`;
- `create_financial_obligation`.

The payment/refund webhook also calls existing payment/refund RPCs, including:
- `create_yookassa_refund_intent`;
- `process_yookassa_refund`;
- `process_yookassa_payment`.

These are existing repository contracts and protected financial workflows. This audit does not authorize replacing, bypassing, moving or rewriting them. The Financial Core remains the sole source of truth for money movement and financial history.

Any future provider transition must preserve the semantics, transactional guarantees, idempotency, audit evidence and regression tests of the existing financial core. It must be separately designed and approved; it must not be smuggled into WP-17.2 runtime persistence.

## 4. CONNECTOR persistence boundary

The accepted WP-17.2 design remains a design baseline only. It explicitly requires shared Account/Workspace ownership and verified deployed-catalog reconciliation before finalizing tenant foreign keys, RLS and runtime persistence.

The current repository audit confirms that checked-in migrations do not define the canonical ecosystem-wide:
- `accounts`;
- `account_memberships`;
- `workspaces`;
- `workspace_memberships`;
- `project_scope_bindings`.

The WP-17.2A.8 live-catalog gate remains open. A sanitized, read-only export must be collected by an authorized operator through an already approved administrative process and supplied as a file. ChatGPT must not connect to the database or receive credentials.

Consequently:
- do not create `execution_tasks`, `execution_plans`, `execution_steps`, `execution_attempts`, `execution_task_events`, idempotency, lease or outbox tables yet;
- do not introduce a second identity, Account, Workspace, task or Finance domain;
- do not use the Internal Admin `tasks` table or historical `agent_executions` as the CONNECTOR runtime aggregate;
- do not build a fake persistence implementation against unverified ownership fields;
- do not treat pure WP-17.1 validators as transaction/concurrency enforcement.

## 5. Provider constraint and interpretation

The user instruction is to avoid new Supabase connections and not connect Yandex or another infrastructure provider yet. Yandex remains a future strategic direction requiring a separate technology study and explicit approval.

This means:
1. No new Supabase connector, credential flow, live DB session or external resource is to be created.
2. Existing Supabase-specific source is recorded as legacy repository coupling; its presence is not permission to expand or newly configure it.
3. Do not delete or mechanically replace existing Supabase clients in this audit. Doing so without a complete dependency, auth, RLS, RPC and financial-compatibility plan could break the existing product and its financial invariants.
4. Do not select a replacement provider, queue, database driver, hosting service or cloud resource in this package.
5. A future provider-neutralization work package must begin with a complete call-site/dependency inventory, explicit adapter contracts, authentication/session migration design, RPC/transaction parity analysis, data-residency/security review and a separately approved staged migration plan.

## 6. Current gate matrix

| Work | Status | Reason |
|---|---|---|
| WP-17.1 pure domain runtime | COMPLETE | Acceptance and hardening verification recorded separately. |
| WP-17.2 design baseline | APPROVED DESIGN | No implementation authorization implied. |
| WP-17.2A architecture decisions | ACCEPTED | Logical Identity/Account/Workspace and authorization baselines accepted. |
| WP-17.2A deployed catalog reconciliation | BLOCKED | Authorized sanitized read-only export not supplied/verified. |
| Physical Account/Workspace schema and RLS | BLOCKED | Catalog-dependent and separately gated. |
| WP-17.2B durable runtime persistence | BLOCKED | Shared physical ownership prerequisite and separate implementation approval outstanding. |
| WP-17.2C leases/outbox/recovery | NOT STARTED | Depends on durable persistence implementation. |
| WP-17.2D trusted application adapters | NOT STARTED | Depends on approved ownership, persistence and authorization boundaries. |
| Supabase provider replacement | NOT IN SCOPE | Requires its own full transition plan and explicit approval. |
| Yandex provider integration | NOT AUTHORIZED | Future study only; no connection or resources. |
| Finance core replacement | PROHIBITED BY CURRENT SCOPE | Existing financial core remains authoritative. |

## 7. Next safe engineering sequence

1. Keep the WP-17.1 pure domain package closed except for a demonstrated defect.
2. Keep WP-17.2A physical design blocked until the authorized catalog artifact is supplied and reconciled.
3. Continue repository-only source inventory and architecture traceability where it does not create persistence, provider or authorization behavior.
4. Once the catalog gate is satisfied, prepare a separate Account/Workspace physical implementation plan and obtain explicit approval.
5. Only after the shared ownership foundation is implemented and verified, prepare the WP-17.2B persistence implementation plan for separate approval.
6. Preserve the Financial Ledger and payment/refund transaction semantics throughout every later infrastructure decision.

## 8. Safety and branch disposition

- Audit baseline was read from `connector/architecture-foundation` at `2b3709162a8124187e4fdfdac93470a0aa5f08ef`.
- `ecosystem-v1` was not modified.
- No branch or pull request was created.
- No live database, Supabase service, Yandex service or other external provider was contacted.
- No credentials or secrets were requested or used.
- No SQL, DDL, migration, backfill, application code, Finance code or deployment was changed by this audit.

**Final disposition:** the provider/persistence boundary is now documented at repository level. WP-17.2 implementation remains correctly blocked by the accepted ownership/catalog gates. This audit does not bypass those gates or authorize a provider connection.


## 9. Follow-up repository verification at `c3d2252dbf38694325670d330854c5744cc8f0e8`

**Verification date:** 2026-12-21  
**Branch:** `connector/architecture-foundation`  
**Method:** GitHub repository tree and selected source-file reads only; no code execution against the application or external infrastructure.

### 9.1 Source-tree inventory boundary

The recursive Git tree at the verified HEAD contains 420 repository entries and 171 TypeScript/JavaScript source paths under `apps/` and `packages/`. The 171 paths are distributed as follows:

| Area | Source paths |
|---|---:|
| `apps/internal` | 25 |
| `apps/portal` | 59 |
| `apps/web` | 32 |
| `packages/ecosystem-runtime` | 13 |
| `packages/financial-engine` | 9 |
| `packages/financial-ledger` | 6 |
| `packages/orchestrator` | 21 |
| `packages/ui` | 6 |
| **Total** | **171** |

This is a verified path inventory, not a claim that every one of the 171 files has undergone full semantic review. The source findings below are limited to the named files inspected.

### 9.2 Legacy orchestrator coupling and runtime maturity

Additional selected-file inspection confirmed:

- `packages/orchestrator/package.json` declares `@supabase/supabase-js` as a runtime dependency.
- `packages/orchestrator/src/supabase.ts` constructs a service-role client from Supabase environment variables.
- `packages/orchestrator/src/principal-lifecycle.ts` uses that client to read Principal lifecycle and Project ownership.
- `packages/orchestrator/src/provisioner.ts` keeps live provisioning fail-closed, but its separate `checkProvisionStatus` path still reads Project status through the legacy service client.
- The same provisioner source emits `SUPABASE_TENANT_SCHEMA` from `generateEnvVars`, including when called through the descriptive simulation result. This is legacy simulation metadata, not evidence that a tenant schema was created or a service was contacted.
- `packages/orchestrator/src/orchestrator.ts` remains a process-local singleton with in-memory `Map` memory and a simulated agent call in non-production; the production agent call intentionally throws because no production LLM provider is configured.
- `packages/ecosystem-runtime/package.json` contains TypeScript/Vitest development dependencies but no database client dependency. Its package entry point exports domain primitives and state machines only.

These findings reinforce the existing boundary: the pure WP-17.1 runtime is not the legacy orchestrator, and the legacy orchestrator is not yet a production-grade CONNECTOR execution engine. The two must not be conflated or merged by convenience.

### 9.3 Finance adapter separation

The inspected `apps/portal/src/lib/financial-ledger/supabase-repository.ts` implements the Financial Ledger repository contract using existing database reads and RPCs. The separate `packages/financial-engine` inspected source remains calculation/validation logic.

This reinforces the requirement to preserve the Financial Ledger as the sole authority for money movement. No attempt was made to replace the adapter, alter its RPC contract, or move Finance persistence into CONNECTOR Task Runtime.

### 9.4 Required handling

1. Treat the orchestrator Supabase dependency, service-role factory, Principal lifecycle calls and provisioning status read as legacy integration points requiring a future complete call-site and consumer inventory.
2. Treat `SUPABASE_TENANT_SCHEMA` in simulation output as stale legacy metadata requiring an explicit compatibility decision before any removal or contract change.
3. Keep live provisioning fail-closed; do not connect a provider or enable external effects as part of this audit.
4. Do not migrate the legacy orchestrator wholesale into `packages/ecosystem-runtime`.
5. Keep the Financial Ledger and payment/refund semantics outside the CONNECTOR runtime persistence work package.
6. Do not implement physical Account/Workspace schema or WP-17.2 persistence while the accepted deployed-catalog gate remains open.

### 9.5 Verification disposition

- Working branch HEAD before this documentation update: `c3d2252dbf38694325670d330854c5744cc8f0e8`.
- The source-tree and selected-file inspection did not modify application code.
- No Supabase, Yandex or other infrastructure service was contacted.
- No credentials, secrets, live database, SQL, DDL, migrations, deployment or Finance changes were involved.
- CI #832 completed successfully on the pre-update HEAD; the documentation-only update must receive its own CI run before it is marked verified.


## 10. Legacy Orchestrator capability-boundary review

**Verification date:** 2026-12-21  
**Reviewed HEAD:** `b62dca4a82ef724648a3caacc511173ab798fc78`  
**Scope:** selected Orchestrator package files and application package manifests. This is a focused architecture review, not a full call-site/consumer inventory.

### 10.1 Package boundary is currently too broad

The `@starttechpro/orchestrator` package currently declares `@supabase/supabase-js`, `pgvector` and `zod` as dependencies. Its root export barrel re-exports agent definitions, the in-memory orchestrator, billing, provisioning, domain, hosting, maintenance and live-editor modules together.

This means the package boundary does not represent one cohesive CONNECTOR capability. It combines legacy production-chain orchestration with billing and external infrastructure operations. The package must not be treated as the future CONNECTOR Core or copied wholesale into `packages/ecosystem-runtime`.

### 10.2 Existing agent chain is demonstrative, not a durable runtime

Selected source inspection of `orchestrator.ts`, `agents.ts` and `types.ts` confirms:

- `AgentOrchestrator` is a process-local singleton; task chain, step position, agent state and short/long-term memory live in process memory.
- The production chain is sequential and supports only a fixed set of product types.
- Human review is selected by hard-coded agent roles (Architect/Designer), not by a persisted, exact-action Approval bound to action digest and policy version.
- `callAgent` returns simulated output outside production and deliberately throws in production because no production LLM provider is configured.
- The long-term memory methods currently operate on an in-memory `Map`; the comment about future pgvector persistence is not an implemented Memory service.
- Agent definitions hard-code provider/model identifiers and prompt presets. The Developer preset still contains a Supabase integration instruction, which is stale relative to the accepted provider strategy and must not be treated as an approved implementation directive.

Therefore these files are reusable only as historical product/role vocabulary or migration input after review. They do not supply durable task execution, a Model Router, production Agent Management, persistent Memory, policy enforcement, retry/recovery, cancellation or result verification.

### 10.3 Existing provider interfaces are not CONNECTOR ports

`interfaces.ts` defines broad interfaces for AI, Git, domain, hosting and notifications. Their configuration objects pass raw API keys/tokens as strings, and the AI interface has no explicit model capability profile, routing policy, privacy/data-processing constraints, budget reservation, provider health or normalized usage contract.

The presence of `IAIProvider` and provider enums is not evidence of a provider registry or real provider adapters. Reusing these interfaces unchanged would carry their legacy assumptions into CONNECTOR. New ports must use scoped credential references, typed capability contracts and server-side policy/routing decisions; secrets must never be passed to agents or local executors.

### 10.4 Mock adapter success semantics need isolation

The selected `mock-apis.ts` implementations return successful-looking domain registration, DNS, SSL, hosting deployment, Git and notification results without performing those external effects. The source labels them development/test mocks and states that production factories fail closed until real adapters exist.

Any future UI, task timeline or monitoring must identify simulation/mock results explicitly. A mock `success: true` must never be interpreted as a verified external side effect or as evidence that a domain, deployment, notification or Git change actually occurred.

### 10.5 Preserve bounded contexts during decomposition

The next architecture transition should be performed through explicit, separately reviewed seams:

1. Keep Financial Billing/Ledger ownership and all existing payment/refund/wallet semantics unchanged.
2. Keep Project provisioning, domains and hosting as separate legacy Project/Infrastructure capabilities; do not grant the general task runtime unrestricted provider credentials.
3. Introduce CONNECTOR Agent Catalog and Model Router contracts independently of static presets and legacy `IAIProvider`.
4. Keep the new durable Task Runtime as the owner of Task/Plan/Step/Attempt/Event lifecycle; do not extend the process-local singleton to imitate durability.
5. Introduce Policy/Approval, Device Gateway and Local Execution as independently scoped capabilities, with the approved hybrid vertical slice as the integration target.
6. Preserve mock adapters for tests only and require explicit simulated-vs-real execution provenance in any future result contract.

No code extraction or package dependency change is authorized by this review. The full consumer/call-site inventory remains a separate prerequisite before changing exports, dependencies or module ownership.

### 10.6 CI and change verification

- Previous documentation-only commit `b62dca4a82ef724648a3caacc511173ab798fc78` passed CI run #833 (`50687562052`): PostgreSQL migrations/refund integrity SUCCESS; TypeScript validation, unit tests, lint and production build SUCCESS.
- This section is a documentation-only addition. Its commit requires a separate complete CI run.
- No application source, package manifest, dependency, migration, SQL, Finance flow, provider connection, secret, deployment or live database was changed or accessed.


## 11. Legacy Orchestrator consumer and API boundary — targeted verification

This follow-up inspects the current branch's app package manifests and the two directly relevant application surfaces. It is a targeted consumer check, not a claim that every import/call site across all 171 TypeScript/JavaScript files has been exhaustively reviewed.

### 11.1 Application dependency boundary

At commit `a389c9e27be6a934cb24b569d1f54685d8a8b0bd`, the manifests for `apps/internal`, `apps/portal` and `apps/web` do not declare `@starttechpro/orchestrator` as a direct dependency. The legacy package remains a private workspace package with its own Supabase client, pgvector and zod dependencies.

This reduces evidence of direct app-level package coupling, but it does not prove there are no path-alias, indirect, test-only or dynamically resolved references. A complete source import/call-site inventory remains mandatory before changing package exports, dependencies or ownership.

### 11.2 Internal Admin agent history is not the runtime

The inspected `apps/internal/src/app/api/admin/agents/route.ts` exposes a GET-only history endpoint. It requires the existing admin check, reads up to 500 rows from the legacy `agent_executions` table using the service client, and returns historical execution fields. The corresponding `apps/internal/src/app/orchestrator/page.tsx` fetches that endpoint and renders aggregate statistics and recent history.

These surfaces do not import or invoke `AgentOrchestrator`, create CONNECTOR Tasks, authorize actions, dispatch work to devices or verify external side effects. Their UI name (“AI-оркестратор”) must not be interpreted as evidence that the new CONNECTOR Orchestrator or Durable Task Runtime is implemented.

### 11.3 Portal provisioning API is explicitly fail-closed

The inspected `apps/portal/src/app/api/orchestrator/provision/route.ts` authenticates the caller and returns HTTP 503 with `PROVISIONING_UNAVAILABLE`. Its source comment explicitly states that it does not mutate project or financial data. This is a disabled legacy provisioning entry point, not an operational CONNECTOR execution endpoint.

At package level, `provisionProject` remains fail-closed and `deprovisionProject` returns false. `checkProvisionStatus` still performs a read against the legacy `projects` table through the service client. The descriptive `generateEnvVars`/simulation output still contains the legacy `SUPABASE_TENANT_SCHEMA` key; this is stale generated metadata, not evidence that a tenant schema was created or that a provider was connected.

### 11.4 Transition implications

- Do not wire the Admin history page to the new runtime by simply renaming endpoints or reusing the legacy `agent_executions` table. Define an explicit read model over durable Task/Plan/Step/Attempt/Event records when the runtime implementation gate is reached.
- Keep the Portal provisioning route unavailable until provider adapters, authenticated execution policy, approval, idempotency, durable receipts, and the financial contract are separately designed and approved.
- Treat legacy `agent_executions` as historical/admin data until its producer, retention, tenant scope and migration requirements are fully traced.
- Remove or replace stale Supabase-specific generated metadata only in a separately scoped migration after all consumers and compatibility requirements are known. Do not silently substitute Yandex or another provider.
- No application code, package manifest, dependency, migration, SQL, Finance flow, provider connection, secret, deployment or live database was changed or accessed by this follow-up.

### 11.5 Verification status

- Branch checked before edit: `connector/architecture-foundation` at `a389c9e27be6a934cb24b569d1f54685d8a8b0bd`.
- Target document blob checked before edit: `d77a83c2aa57e7c5c02d43808f9ed7ae41639d6f`.
- CI run #834 (`50687862812`) completed SUCCESS for PostgreSQL migrations/refund integrity and TypeScript validation/lint/production build.
- This addition is documentation-only and requires its own complete CI run.


## 12. Repository-wide source reference scan — 171 TypeScript/JavaScript files

A bounded source-reference scan was completed against the recursive Git tree at `d293be83a94983ee23713e43b73fc2ca29a52763`. The tree contained 171 TypeScript/JavaScript source files under `apps/` and `packages/`: 116 application files and 55 package files. All 171 blobs were fetched and checked for direct legacy Orchestrator package imports, `AgentOrchestrator` references, known orchestrator singleton methods, provisioning function references and `agent_executions` usage.

### 12.1 Findings

- No direct import of `@starttechpro/orchestrator` or direct reference to `AgentOrchestrator` was found in the 116 application source files.
- No direct import/call of the legacy Orchestrator package was found from the other workspace packages in this scan. The legacy package contains its own implementation and exports; this scan does not establish that it has no external consumers through non-source mechanisms.
- The only application-source match for `agent_executions` is the Internal Admin GET endpoint `apps/internal/src/app/api/admin/agents/route.ts`, which reads up to 500 historical rows. Its page consumer is `apps/internal/src/app/orchestrator/page.tsx`, which fetches `/api/admin/agents` and renders the history.
- The only Portal provisioning API match is `apps/portal/src/app/api/orchestrator/provision/route.ts`; it authenticates and returns 503, without invoking the package-level provisioner.
- Package-local matches are confined to `packages/orchestrator` implementation, exports and tests: the in-memory `AgentOrchestrator`, the fail-closed provisioning functions and their tests.

### 12.2 Confidence and limitations

This is a repository-wide lexical/reference scan of all 171 checked-in TS/JS blobs at the stated commit, not a full TypeScript AST or runtime dependency-graph proof. It can miss dynamically constructed imports, reflection, generated code, external consumers, scripts outside `apps/` and `packages/`, build-time aliases, deployed code drift or database-side references. Package manifests were separately checked: none of the three app manifests declares `@starttechpro/orchestrator` as a direct dependency.

The defensible conclusion is therefore: **the checked-in application source currently exposes a legacy Admin history view and a disabled Portal provisioning route, but the scan found no direct application invocation of the legacy Orchestrator runtime.** This is stronger than the earlier targeted inspection, but it is not evidence about deployed runtime traffic or production data.

### 12.3 Transition decision

Do not perform a package extraction or deletion based solely on this scan. Before any such change, separately review workspace scripts/configuration, build aliases, deployment manifests, external integrations, database objects and the intended fate of historical `agent_executions`. Preserve the Admin history as a legacy read surface until a new, explicitly scoped read model over durable Task/Plan/Step/Attempt/Event records is implemented and validated.

No application code, package manifest, dependency, migration, SQL, Finance flow, provider connection, secret, deployment or live database was changed or accessed by this scan.


## 13. Legacy-to-CONNECTOR transition map — bounded-context disposition

This section translates the verified repository findings into a migration/disposition map. It is an architecture and sequencing artifact only. It does not authorize code extraction, dependency changes, schema work, provider activation or production rollout.

### 13.1 Component disposition

| Legacy component / evidence | Target responsibility | Transition disposition | Required guard |
|---|---|---|---|
| `packages/orchestrator/src/orchestrator.ts`: process-local singleton, in-memory task chain/state and Map memory | CONNECTOR Core + Durable Task Runtime + Orchestrator | Keep isolated as legacy behavior; do not extend it into the durable runtime. Introduce new application contracts and move a use case only after its owning target is implemented and verified. | No in-memory state may be represented as durable; no production task dispatch through this singleton. |
| `packages/orchestrator/src/agents.ts`: static role/prompt presets | Agent Management / versioned Agent Catalog | Treat existing definitions only as candidate seed material. Re-author as versioned definitions with typed capabilities, tool allowlists, budgets, data classifications and policy ceilings. | A prompt or agent role is never an authorization grant; model output cannot elevate permissions. |
| `packages/orchestrator/src/interfaces.ts` and provider enums / `IAIProvider` | Model Router + provider adapter ports | Do not treat legacy interfaces as a provider registry or production adapter set. Define provider-neutral capabilities, routing constraints, health/usage contracts and scoped credential references in a separate reviewed contract. | No raw API keys/tokens in agent context, Task/Event payloads or local-agent commands; no provider is activated by this audit. |
| `packages/orchestrator/src/mock-apis.ts` and simulated agent calls | Test fixtures / contract fakes | Retain only as explicitly identified test/simulation material; separate mock provenance from real adapter receipts. | A mock “success” is never a real external side effect, device receipt or verified Task outcome. |
| `packages/orchestrator/src/billing.ts` and existing Financial Ledger adapters | Existing Billing / Financial Core | Preserve the current financial bounded context and its source-of-truth. CONNECTOR may later call narrowly scoped Billing application ports; no transfer of ledger ownership. | No generic agent/device access to balances, ledger writes, refunds, payouts or money movement. |
| `packages/orchestrator/src/provisioner.ts`, hosting/domain interfaces and Portal provisioning route | Project Infrastructure / Hosting / Integrations | Keep provisioning separate from task orchestration. Preserve current fail-closed behavior. The Portal endpoint remains unavailable until a separately approved adapter and authorization design exists. | No autonomous provisioning, no provider credentials in agents, no change to the 503 route in this transition stage. |
| `agent_executions` and Internal Admin agent history API/page | Legacy operational history; future Monitoring read model | Preserve as historical/admin read surface while producer, retention, tenant scope and deployed dependencies remain unverified. Future task monitoring must read canonical Task/Plan/Step/Attempt/Event records through an explicit read model. | Do not reinterpret historical rows as durable runtime Tasks or silently rewrite/delete history. |
| Process-local Map memory | Memory subsystem | Do not migrate Map contents as if they were persistent user memory. Define scoped Memory contracts only after Identity, Account, Workspace, provenance, consent and retention policies are approved. | No cross-user or cross-Workspace memory; no secret storage; no implied persistence. |
| Legacy Supabase clients, service-role access and stale `SUPABASE_TENANT_SCHEMA` metadata | Replaceable persistence/auth/infrastructure adapters | Keep legacy source intact during this audit. Inventory each consumer and compatibility dependency before any replacement. Yandex remains a future candidate only, not an active integration. | No Supabase connection or credentials; no Yandex connection/resources; no blind provider substitution or historical migration rewrite. |
| Existing `apps/portal`, `apps/internal`, `apps/web` surfaces | Shared StartTechPro user, operations and public surfaces | Evolve existing surfaces through shared application services. Portal is the candidate task-entry surface; Internal is an operations/read surface; Web remains public experience. | No separate CONNECTOR app/backend/identity/database/Workspace and no duplicated business rules in route handlers. |
| `packages/ecosystem-runtime` WP-17.1 pure-domain primitives | Durable Task Runtime domain foundation | Reuse validated domain primitives as the pure-domain layer; add persistence, leases, outbox, recovery and authorization only behind separately approved ports/use cases. | Pure-domain tests do not prove transactionality, durable delivery, trusted approval or real-world execution. |

### 13.2 Target ownership and contract boundaries

The following ownership is the required direction for future design and implementation reviews:

1. **Identity & Access** resolves the authenticated Principal and authoritative Account/Workspace memberships. CONNECTOR consumes immutable scope references; it does not own or duplicate these aggregates.
2. **CONNECTOR Core** accepts intent, binds request context and coordinates application use cases. It does not own Projects, Billing, Workspace or provider credentials.
3. **AI Engine** interprets and decomposes intent. Its output is untrusted proposal data until validated by domain schemas and policy.
4. **Model Router** selects an eligible model/provider under capability, privacy, availability, latency, cost and budget constraints. It receives scoped credential references through trusted server-side adapters, never raw secrets from agents.
5. **Agent Management** resolves a versioned agent definition and its bounded tool/capability set. An agent is not a principal and cannot grant itself authority.
6. **Policy & Approval** evaluates actor, resource, action, scope, risk and current policy version. High-impact actions require an approval bound to the exact action digest; approval is revalidated at execution time.
7. **Durable Task Runtime / Orchestrator** owns Task, Plan, Step, Attempt, Event, idempotency, lease/fencing, cancellation, recovery and transactional outbox semantics. A worker or agent cannot directly declare the aggregate successful.
8. **Device Gateway / Local Agent** accepts only authenticated, audience-bound, expiring, replay-resistant typed commands. Central authorization and local device policy must both permit execution.
9. **Computer Use / OS adapters** perform only declared capabilities and scoped operations. Prefer application/native/accessibility APIs before visual input; unrestricted shell and broad filesystem access remain excluded from the first vertical slice.
10. **Result Verifier** independently checks expected postconditions and evidence. Command completion or agent self-report alone is insufficient.
11. **Workspace / Artifacts** owns authorized artifact metadata, provenance and scope. Local references remain distinct from uploaded cloud objects.
12. **Monitoring / Audit** projects canonical runtime events, policy decisions and device health; historical `agent_executions` remains a separate legacy source until disposition is approved.
13. **Financial Core** remains the only authority for money movement. Any future Billing capability must be a narrow, separately authorized application port.

### 13.3 Required execution path for the first hybrid vertical slice

The first end-to-end scenario must follow this trust sequence; no direct agent-to-database or UI-to-provider shortcut is permitted:

`User intent → authenticated Portal boundary → Principal + Account/Workspace resolution → Task creation → AI planning proposal → schema validation → Model Router / Agent Catalog selection → Policy decision → exact-action approval if required → durable Plan/Step/Attempt dispatch → authenticated Device Gateway → Local Agent validation + local policy → bounded OS/Computer Use action → independent postcondition verification → artifact/evidence persistence → canonical Task event/timeline → user-visible verified result`.

Mandatory invariants:

- Every command is bound to a Task, Step, Attempt, device audience, policy decision, expiry, nonce/sequence and idempotency key.
- At-least-once transport is expected; exactly-once external effects are not assumed. Durable receipts and reconciliation prevent unsafe blind retries.
- A retry creates a new Attempt. Unknown external-effect outcomes require reconciliation, not automatic repetition.
- Cancellation stops new dispatch, signals in-flight execution and reconciles uncertain side effects before terminal completion.
- No Task reaches `succeeded` until all required postconditions pass independently.
- A device/agent may report observations and receipts but cannot self-issue grants, approvals or policy decisions.
- Secrets, broad service credentials and unrestricted shell access are excluded from prompts, events, artifacts and local command payloads.
- The first scenario excludes payments, wallet, subscriptions, refunds, payouts, autonomous provisioning and destructive local actions.

### 13.4 Ordered implementation gates

| Gate | Required evidence before advancing | Explicitly out of scope until separately approved |
|---|---|---|
| A — architecture closure | This transition map reconciled with the Master Architecture, canonical domain model, WP-16.2 plan, WP-17.2 design and hybrid vertical-slice blueprint; contradictions recorded and resolved. | Runtime code, SQL, provider/device connections. |
| B — shared ownership readiness | WP-17.2A live catalog gate closed using the sanitized, read-only export collected by an authorized operator; Account/Workspace ownership and RLS review accepted. | ChatGPT database access; schema implementation before separate authorization. |
| C — durable runtime implementation | Separate approval for additive persistence design, transaction boundary, repositories, outbox, leases/fencing, recovery, concurrency and security tests. | Production queue/vendor selection or deployment without separate approval. |
| D — desktop platform spike | Measured comparison of supported desktop OS options, OS APIs, accessibility, packaging, signing, update/revoke, security and test-device feasibility; selected target recorded. | Assuming Windows from browser metadata or claiming cross-platform support from one adapter. |
| E — Local Agent trust foundation | Approved pairing, device identity, authenticated outbound transport, typed command protocol, local policy, revoke, replay defense and emergency stop. | Arbitrary shell, broad filesystem access, hidden capture or unrestricted remote control. |
| F — Computer Use + verification | Real-device bounded workflow, explicit session/consent, preconditions, independent postconditions, artifact provenance and negative security tests. | Treating simulated UI or mock receipts as production evidence. |
| G — first hybrid E2E acceptance | Full Portal-to-real-device-to-verified-Workspace-artifact test, durable timeline, crash/network/revoke/cancel recovery, and regression of existing auth/projects/finance/admin behavior. | Declaring the whole CONNECTOR or all-device ecosystem complete from one vertical slice. |

WP-17.2B remains blocked until Gate B is satisfied and a separate implementation authorization is given. The missing sanitized deployed-catalog export is not replaced by checked-in migration inspection or CI success.

### 13.5 Current readiness assessment

- **Design direction:** substantially consolidated across the reviewed architecture documents; the hybrid vertical-slice blueprint already specifies a candidate flow, command/evidence contracts and phased gates.
- **Repository implementation:** WP-17.1 pure-domain runtime exists; the durable persistence/runtime, Model Router, versioned Agent Catalog, Device Gateway, Local Agent and Computer Use are not evidenced as implemented by the audits above.
- **Legacy transition:** the consumer scan supports keeping the old Orchestrator isolated rather than extracting or deleting it immediately. Historical Admin execution data and legacy provisioning remain separate disposition items.
- **Operational evidence:** CI validates repository checks only. No deployed database catalog, live provider connection, paired device, real Computer Use execution or production end-to-end verification was inspected or established.
- **Next safe work:** review this map against the controlling architecture/contract documents, resolve any vocabulary or ownership conflicts, then define the first implementation package boundaries. Do not start schema or runtime mutation while the live catalog gate and separate approvals remain open.

No application code, package manifest, dependency, migration, SQL, financial flow, provider connection, secret, deployment or live database was changed or accessed for this section.
