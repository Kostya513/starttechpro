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
