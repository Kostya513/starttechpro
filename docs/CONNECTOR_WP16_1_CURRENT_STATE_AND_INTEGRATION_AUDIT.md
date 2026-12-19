# WP-16.1 — CONNECTOR Core & Runtime: current-state and integration audit

**Project:** StartTechPro  
**Work package:** WP-16.1  
**Audit type:** read-only repository and architecture reconciliation  
**Audited branch:** `connector/architecture-foundation`  
**Audited HEAD:** `ad8b7acc5f350b0db4a404717cb305ed48ea38c1`  
**Protected branch:** `ecosystem-v1` — not modified  
**Date:** 19.12.2026  
**Status:** audit complete; no runtime implementation or SQL migration performed

## 1. Executive conclusion

**CONNECTOR is architecturally positioned inside StartTechPro, but it is not yet implemented or integrated as a complete working Core & Runtime.**

The repository contains:
- a conceptual and target architecture for CONNECTOR;
- an early in-memory demonstration orchestrator and static agent presets;
- existing StartTechPro domains that can be reused through explicit application ports;
- separate legacy Billing, Projects, Live Editor, Admin Tasks and Agent Execution history;
- a substantial set of security, ownership, event, device and hybrid-execution contracts in draft form.

The repository does **not** yet contain a durable CONNECTOR task runtime, a real model router, a governed agent registry, a typed tool execution gateway, a shared policy/approval engine for actions, a persistent task timeline, a device registry, a Local Agent, Computer Use runtime or a verified cloud-to-local execution path.

This is not a reason to replace the existing system. The correct direction is to build the missing internal capabilities inside the existing StartTechPro monorepo and integrate them with the existing domains, while preserving their current ownership and source-of-truth boundaries.

## 2. Audit scope and method

The audit reconciled the current repository tree and package manifests with:
- `CONNECTOR_MASTER_ARCHITECTURE.md`;
- `CONNECTOR_CANONICAL_DOMAIN_MODEL.md`;
- `CONNECTOR_CODEBASE_GAP_AUDIT.md`;
- `CONNECTOR_DOMAIN_API_SECURITY_AUDIT.md`;
- `CONNECTOR_HYBRID_VERTICAL_SLICE_IMPLEMENTATION_BLUEPRINT.md`;
- `STARTTECHPRO_P0_RELATIONAL_OWNERSHIP_ERD_RLS.md`;
- `STARTTECHPRO_P0_API_EVENT_DEVICE_CONTRACTS.md`;
- MTS-01 through MTS-05;
- current `packages/orchestrator` code;
- Portal project/provisioning routes and Supabase server boundary;
- Internal agent/task APIs and Orchestrator page;
- current financial integration foundation WP-15D.2.

The audit distinguishes actual code from static types, configuration presets, mocks, UI-only projections and design proposals. It does not treat a successful CI build as proof that a production capability exists. No external database, provider, desktop device, production user or live infrastructure was accessed.

## 3. Current implementation status

| Capability | Actual repository state | Status |
|---|---|---|
| CONNECTOR identity within StartTechPro | Consistently defined as an internal ecosystem capability, not a separate application | Designed |
| CONNECTOR Core | No implemented central application/core runtime coordinating tasks, policies, domain services and events | Absent |
| Task Runtime | No canonical durable Task/Plan/Step/Attempt/Checkpoint/Event/Result implementation | Absent |
| Existing AgentOrchestrator | Sequential in-memory demonstration chain; singleton state; mock LLM output in development; production call fails closed | Demo / partial legacy |
| Agent Registry | Seven static role/prompt presets in `agents.ts`; no governed versions, capability registry, tool bindings, grants or health lifecycle | Scaffold |
| Model Router | Provider enum and generic `IAIProvider` interface exist; no real provider registry, capability/privacy/budget routing or verified fallback | Absent |
| Tool Execution Gateway | No central typed action gateway with policy evaluation, approval binding and audit evidence | Absent |
| Policy / Approval Engine | `needsHumanReview` pauses hard-coded agent roles; no exact-action approval, grants, policy versioning or revocation runtime | Absent |
| Durable execution | No worker lease, durable queue, retry budget, crash recovery, cancellation reconciliation or dead-letter workflow | Absent |
| Memory | `Map` instances inside the in-memory orchestrator; long-term memory is only a placeholder over the same process state | Demo only |
| Workspace / Artifacts | Portal and Projects exist; no canonical shared Workspace/Artifact store with provenance, versions, scope and verification lifecycle | Partial legacy |
| Device Management | No managed device registry, pairing, identity, heartbeat, capabilities, revoke or command delivery | Absent |
| Local Agent | No desktop agent binary/runtime, update/signing lifecycle or secure outbound gateway | Absent |
| Computer Use | No OS/UI inspection, accessibility controller, typed UI/file operation or independent local verifier | Absent |
| Integrations | Legacy interfaces and mock domain/hosting/AI/Git/notification adapters exist; production adapters are not confirmed and several paths fail closed | Partial / legacy |
| Automation | No versioned workflow definition/run engine, trigger model, bounded graph or replay-safe execution | Absent |
| Operational visibility | Internal page reads historical `agent_executions`; it is not a live task/device/runtime console | Read-only history |
| Hybrid E2E | No end-to-end cloud task → paired device → Computer Use → verified artifact flow | Absent |

## 4. Confirmed code facts

### 4.1 Existing `packages/orchestrator` is not the target CONNECTOR runtime

`packages/orchestrator/src/orchestrator.ts` currently:
- holds project, chain, current step, agent state and memory in one process-local object;
- uses `Map` for short-term and long-term memory;
- creates a sequential production chain from static roles;
- pauses for human review using hard-coded role checks (Architect and Designer);
- simulates the agent call in development;
- throws in production when a real LLM provider is not configured;
- exports a process-level singleton.

It has no durable Task aggregate, versioned plan, attempt history, event store, worker lease, idempotency, recovery, cancellation protocol, tool gateway, policy engine or independent result verifier.

The file comment refers to LangGraph, but the inspected implementation is not a durable LangGraph workflow. Comments and intended future integrations are not runtime evidence.

### 4.2 Static agent presets are not an agent management system

`packages/orchestrator/src/agents.ts` defines seven static roles and hard-coded provider/model/prompt configuration. The inspected structures do not provide:
- versioned agent definitions and rollout;
- capability declarations and evaluation;
- per-task tool allowlists and schemas;
- permission ceilings and scoped grants;
- model routing policy and privacy constraints;
- budgets, timeout and health state;
- governed agent execution lifecycle.

The presets may be retained as initial catalog data, but must not be treated as proof that those agents are operational.

### 4.3 The current Orchestrator package mixes bounded contexts

`packages/orchestrator` contains agent-chain code alongside:
- Billing and wallet operations;
- Live Editor and project-version operations;
- provisioning;
- domain registration/DNS;
- hosting/deployment;
- maintainer/monitoring helpers;
- direct Supabase service-client creation;
- mock provider adapters, cache and logging.

This package is a legacy aggregation point, not a clean Core boundary. Moving or reusing it wholesale would import financial, infrastructure and storage responsibilities into the future runtime.

**Decision:** do not extend the existing singleton into the durable CONNECTOR Core. Preserve existing business capabilities in their domains and expose them through explicit application ports/adapters when needed.

### 4.4 Some existing capabilities must be preserved and adapted, not rewritten

- **Projects:** existing `projects` and `project_versions` remain the project domain. Portal project listing authenticates the user and scopes by legacy `user_id`. The project creation route currently returns `503 PROVISIONING_UNAVAILABLE`; self-service creation is deliberately disabled until a safe complete lifecycle exists.
- **Live Editor:** uses the existing project-version RPC and Principal lifecycle/Finance checks. It is a real existing project capability, not a CONNECTOR Task Runtime. Future integration should use a narrow project-editing application port.
- **Finance:** wallet, payment, subscription, refund and commission behavior remains owned by the existing Finance domain. WP-15D.2 adds a trusted FOL integration foundation; it does not authorize CONNECTOR to mutate money or create a parallel ledger.
- **Admin Tasks:** `apps/internal/src/app/api/admin/tasks/route.ts` reads/writes the existing administrative `tasks` table. These are operational/admin tasks, not user-facing CONNECTOR execution tasks. Do not repurpose the table.
- **Agent Executions:** `apps/internal/src/app/api/admin/agents/route.ts` reads up to 500 historical `agent_executions` rows. The Internal Orchestrator page aggregates that history. It is not an agent registry, runtime scheduler or canonical task timeline.
- **Provisioning:** WP-01 intentionally changed provisioning to safe simulation/fail-closed behavior. Portal's orchestrator provisioning endpoint returns `503 PROVISIONING_UNAVAILABLE`. Do not remove this gate to make a demo appear functional.
- **Domain and Hosting:** current interfaces and mocks are not proof of production provider integration; the inspected factories fail closed when real adapters are unavailable.
- **Maintainer/Monitoring:** inspected helper behavior is static/demo or degraded when production monitoring providers are not configured; it is not a verified operational monitoring system.

### 4.5 Application surfaces are not yet wired to a CONNECTOR runtime

- Portal remains the correct first user surface, but the inspected API tree contains no canonical Task create/read/cancel/approve API. The orchestrator provisioning endpoint is only an availability gate returning 503.
- Internal remains the correct operations surface, but its current Orchestrator page reads execution history rather than live task state.
- The Portal and Internal package manifests do not declare `@starttechpro/orchestrator` as an application dependency. The inspected routes/pages do not call the exported `AgentOrchestrator` singleton.
- No separate CONNECTOR application should be created to fill this gap.

## 5. Shared ecosystem domain ownership — implementation boundary

| Domain | Canonical owner | Reuse/integration rule |
|---|---|---|
| Principal / Identity | Existing Identity/Auth boundary | Resolve authenticated Principal server-side; do not create CONNECTOR identity |
| Account / Membership | Shared StartTechPro Identity & Access target | Logical target is agreed; physical Account/Membership schema and legacy mapping are not yet implemented |
| Workspace | Shared StartTechPro Workspace target | One ecosystem Workspace; do not create CONNECTOR Workspace |
| Projects | Existing Projects domain | Keep existing project IDs/ownership; add mapping/ports additively |
| Finance | Existing Finance domain | Preserve wallet/payment/refund source of truth; CONNECTOR requests authorized application operations only |
| Financial Obligations | Shared ecosystem FOL | WP-15B/C/D.2 foundation exists; no production source adapter, approved tariff or settlement is enabled |
| Admin Tasks | Internal Operations | Preserve current admin semantics; separate from runtime tasks |
| Agent Execution History | Existing operational history | Read-only legacy adapter; not a runtime aggregate |
| Support / Notifications | Existing StartTechPro domains | Use existing application services under their own authorization and consent rules |
| Devices / Local execution | New shared ecosystem capability | Bind device to authenticated Principal/Account; no device-owned identity or database authority |

The target Personal Account / Organization Account / shared Workspace model is architecturally agreed, but it is not a completed physical database implementation. Existing `auth.users.id`, `profiles`, `projects.user_id` and Finance ownership remain legacy constraints during transition.

## 6. Architecture-document status and open decisions

MTS-01 through MTS-05 are version 1.0 drafts. The Master Architecture and hybrid blueprint are target architecture documents, not evidence of implementation. The relational ERD/RLS and API/event/device contracts remain proposals for technical review; they do not authorize physical migrations or production routes.

The following decisions remain open and must not be silently assumed:
- first desktop OS and packaging/signing technology;
- local device transport and cryptographic pairing protocol;
- durable queue/worker and execution lease implementation;
- object storage provider and artifact retention implementation;
- physical Account/Workspace schema and migration/backfill strategy;
- model provider selection, secrets governance and privacy routing;
- exact source/provider adapters and approved model/tool capabilities.

No new Yandex, Firebase, Supabase or other external infrastructure is authorized by this audit. Supabase remains the current legacy persistence adapter. Provider selection and infrastructure migration require separate research and approval.

## 7. Critical gaps before runtime implementation

### P0 — must be resolved before durable runtime code

1. Canonical Principal/Account/Workspace ownership context and legacy mapping, including RLS and tenant-isolation rules.
2. Runtime Task/Plan/Step/Attempt/Checkpoint/Event/Result aggregate and exact state transitions.
3. Idempotency, concurrency, lease, retry, cancellation, timeout, restart recovery and terminal-state immutability.
4. Typed event envelope with correlation/causation, schema version, deduplication and append-only evidence.
5. Server-side Policy/Permission/Approval contracts, exact-action digest binding, expiry, nonce, revoke and emergency stop.
6. Tool execution boundary: agents/models cannot access service-role clients, database SDKs, secrets or unrestricted shell.
7. Additive schema, transaction boundary, RLS, migration rollback and disposable PostgreSQL test plan.

### P1 — required to make the runtime useful

8. ModelProvider registry and policy-aware Model Router.
9. Versioned Agent Registry with capability manifests, tool bindings, budgets and evaluation.
10. Artifact storage metadata, provenance, integrity verification and Workspace integration.
11. Memory scopes, provenance, consent, retention and user controls.
12. Operational event timeline, trace correlation and honest status reporting.

### P2 — mandatory hybrid execution capability

13. Device identity, pairing, heartbeat, capabilities, revocation and secure outbound gateway.
14. Typed device command/receipt protocol with expiry, nonce, sequence and idempotency.
15. Local policy enforcement, OS adapter and independent result verifier.
16. Computer Use based on bounded accessibility/UI/file operations.
17. First real hybrid end-to-end scenario on one selected desktop OS.

Computer Use and Local Agent remain part of the first required hybrid vertical slice; they are not removed from the target or treated as an unrelated later product. The first slice must remain bounded: no arbitrary shell, financial operations, destructive actions or critical external side effects.

## 8. Recommended implementation sequence

### WP-16.2 — contract consolidation and implementation-ready technical plan

Design/review only; no production code or migration:
- reconcile the canonical domain model, ERD/RLS, API/event/device contracts and MTS documents;
- finalize aggregate ownership and Account/Workspace legacy mapping;
- finalize Task/Plan/Step/Attempt/Event/Approval/Artifact and Device/Command/Receipt schemas;
- define state machines, idempotency, concurrency, lease/recovery, cancellation and event semantics;
- define Policy/Approval/Tool Gateway threat model and authorization matrix;
- map exact existing application services to ports and legacy adapters;
- specify additive migration/rollback sequence and disposable PostgreSQL tests;
- specify the first hybrid vertical slice, OS spike criteria and acceptance gates;
- produce a file-level implementation plan with dependencies, risks and explicit non-goals.

### After WP-16.2 approval

1. **P0 — Pure ecosystem runtime contracts:** implement provider-neutral domain types, state machines and deterministic tests in an internal workspace package (candidate: `packages/ecosystem-runtime`), not a new application.
2. **P1 — Durable Task Runtime:** implement repository/event/lease ports, additive persistence, server-side APIs and restart/concurrency recovery.
3. **P2 — Shared Policy and Tool Gateway:** grants, exact-action approvals, policy decisions, audit and safe tool invocation.
4. **P3 — AI Engine, Model Router and Agent Registry:** provider-neutral capabilities, routing, agent versions and evaluation; real providers only after separate provider/security approval.
5. **P4 — Device trust and Local Agent:** choose one OS after a measured spike; implement pairing, revoke, outbound transport and typed commands.
6. **P5 — First hybrid Computer Use slice:** bounded local action, independently verified artifact, shared task timeline and evidence.
7. **P6 — Broader domain integrations and production readiness:** only after the vertical slice and security/reliability gates pass.

## 9. Explicit non-goals for WP-16.1

- No production code changes.
- No SQL migrations or external database deployment.
- No new application, backend, identity system, Account/Workspace duplicate or task table reuse.
- No change to Finance, wallet, payment, refund, FOL settlement or legacy Billing.
- No activation of mock provisioning, domain, hosting or AI providers.
- No production model/provider selection or credentials.
- No Local Agent binary, device pairing or unrestricted Computer Use.
- No modification to `ecosystem-v1`.

## 10. Final audit decision

The architecture-level integration of CONNECTOR into StartTechPro is sufficiently defined to proceed to contract consolidation, but **the actual functional integration remains at the pre-runtime stage**.

The existing `packages/orchestrator` is a legacy/demo capability bundle and must not be promoted wholesale into CONNECTOR Core. The new runtime should be an internal, provider-neutral capability of StartTechPro, reusing existing Identity, Projects, Finance, Workspace and Operations through explicit ports and adapters.

**WP-16.1 is complete. The next required step is WP-16.2: consolidate and technically approve the runtime contracts and implementation plan before writing CONNECTOR Core code.**
