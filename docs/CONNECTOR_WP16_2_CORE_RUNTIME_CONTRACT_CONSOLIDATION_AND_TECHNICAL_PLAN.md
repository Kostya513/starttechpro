# WP-16.2 — CONNECTOR Core & Runtime contract consolidation and technical implementation plan

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-16.2  
**Status:** APPROVED — architecture and technical direction accepted; design baseline  
**Branch:** `connector/architecture-foundation`  
**Basis:** WP-16.1 audit at `c91fcf1dd35473213ed115343800e483087f7765`  
**Scope:** shared ecosystem runtime contracts and first hybrid vertical slice  
**Implementation status:** no code, SQL migration, route, provider or device runtime is authorized by this plan.

## 1. Objective

Resolve inconsistencies across the CONNECTOR Master Architecture, Canonical Domain Model, P0 ERD/RLS, API/Event/Device contracts and MTS-01…MTS-05. Produce one canonical set of domain ownership rules, physical-name proposals, state machines, application ports, security boundaries, migration gates and implementation sequence.

CONNECTOR remains an internal capability of StartTechPro. This plan does not create a separate application, backend, identity provider, database or Workspace product.

## 2. Conflicts found and proposed resolutions

### 2.1 Identity, Account and Workspace naming

**Conflict:** `CONNECTOR_CANONICAL_DOMAIN_MODEL.md` lists `connector_accounts`, `connector_memberships` and `connector_workspaces`; the P0 ERD/RLS instead defines shared `accounts`, `account_memberships`, `workspaces` and `workspace_memberships`. The former naming can be read as a second CONNECTOR-owned identity/workspace system and conflicts with the non-duplication invariant.

**Proposal:**
- Canonical domain concepts: Principal, Account, AccountMembership, Workspace, WorkspaceMembership.
- Candidate physical names: `accounts`, `account_memberships`, `workspaces`, `workspace_memberships`.
- No `connector_accounts`, `connector_memberships` or `connector_workspaces`.
- `auth.users.id` remains the legacy Principal ID; do not add a parallel Principal identity table unless a separate audit proves it necessary.
- Account/Workspace remain shared StartTechPro domains. CONNECTOR resolves and consumes their scope; it does not own their lifecycle.
- `BillingAccount`/wallet/subscription is not the same aggregate as ecosystem Account.

### 2.2 Runtime aggregate and physical naming

**Conflict:** the canonical model lists `connector_tasks`, `connector_execution_plans`, `connector_task_steps`, `connector_step_attempts`, `connector_task_events`; the P0 ERD proposes `execution_tasks`, `execution_plans`, `execution_steps`, `execution_attempts`, `execution_task_events`.

**Proposal:** use the ERD's ecosystem-level names for the runtime aggregate:
- `execution_tasks`
- `execution_plans`
- `execution_steps`
- `execution_attempts`
- `execution_task_events`

Domain language remains Task, ExecutionPlan, Step and Attempt. Existing Internal Admin `tasks` is a separate aggregate and is never reused. Existing `agent_executions` remains historical operational evidence, not a runtime aggregate.

### 2.3 Shared policy, approvals and grants

**Conflict:** canonical model uses `connector_permission_grants`, `connector_approvals`, `connector_policy_decisions`; ERD uses shared `permission_grants`, `action_approvals`, `policy_decisions`.

**Proposal:** use shared ecosystem records:
- `permission_grants`
- `action_approvals`
- `policy_decisions`

These records authorize cloud and local actions consistently. Agents and devices cannot issue or elevate their own grants.

### 2.4 Devices and artifacts

**Conflict:** canonical model uses `connector_devices`, `connector_device_commands`, `connector_artifacts`; ERD uses `managed_devices`, `device_commands`, `workspace_artifacts`.

**Proposal:**
- `managed_devices` and `device_commands` belong to shared Device Management / Execution.
- `workspace_artifacts` belongs to shared Workspace and stores provider-neutral metadata/reference, provenance, integrity and verification state.
- Local file references and cloud objects must remain distinguishable; a local reference is not represented as an uploaded cloud object.

### 2.5 CONNECTOR Core versus Identity ownership

**Conflict:** MTS-02 describes Core responsibility as the lifecycle of users, accounts, sessions and workspaces; canonical ownership assigns Principal/Account/Membership to Identity & Access and Workspace to Workspace.

**Proposal:** CONNECTOR Core owns task coordination and execution context, not identity/account/workspace records. It:
- resolves the authenticated session through Identity;
- obtains Principal and authorized Account/Workspace scope;
- carries immutable scope references through Task/Plan/Step/Attempt;
- calls shared domain application services through ports.

Identity and Workspace retain their own source of truth and lifecycle.

### 2.6 Task state vocabulary — conflict resolved

**Historical conflict:** earlier versions of MTS-02, the Canonical Domain Model and API/Event contracts used different Task status sets and mixed `completed` with `succeeded`. This conflict is resolved. The canonical vocabulary below is normative and is aligned across:
- `docs/CONNECTOR_CANONICAL_DOMAIN_MODEL.md`;
- `docs/STARTTECHPRO_P0_API_EVENT_DEVICE_CONTRACTS.md`;
- `docs/MTS-02-CORE-AI-ORCHESTRATION.md`.

**Canonical Task states:**
- non-terminal: `requested`, `planning`, `awaiting_approval`, `queued`, `running`, `waiting`, `verifying`, `retrying`, `cancelling`;
- terminal: `succeeded`, `partially_succeeded`, `failed`, `cancelled`, `expired`.

The server-side state machine enforces the transition matrix in the Canonical Domain Model and API/Event contract. `waiting` requires a non-empty `waiting_reason`. Every retry creates a new Attempt; prior attempts are immutable historical records and are never reset or reused. Replanning creates a new immutable plan version, and any approval must be revalidated against the exact action digest and current policy version. `succeeded` is allowed only after independent verification of every mandatory postcondition. `partially_succeeded` is allowed only after reconciliation confirms completed side effects and safely stopped remaining work. Unknown external side-effect outcomes require reconciliation, not blind retry. Terminal Task states are immutable.

`draft`, `completed` and `partially_completed` are not CONNECTOR Task states. `completed` remains valid only in the separate Device Command lifecycle; Device Command completion alone does not establish Task success.

**Step states:** `pending`, `ready`, `awaiting_approval`, `queued`, `running`, `waiting`, `verifying`, `succeeded`, `failed`, `skipped`, `cancelled`.

**Attempt states:** `created`, `leased`, `running`, `succeeded`, `failed`, `timed_out`, `cancelled`, `abandoned`.

**Device command states:** `issued`, `delivered`, `accepted`, `running`, `completed`, `rejected`, `failed`, `cancelled`, `expired`. Command completion is not Task success until independent verification passes.

### 2.7 Membership and Project mapping

**Proposal:**
- `account_memberships` is the authoritative Principal-to-Account relationship.
- `workspace_memberships` is explicit and independently revocable so access can be narrower than Account membership. Account membership alone must not silently grant access to every Workspace.
- `project_scope_bindings` provides one authoritative Account/optional Workspace mapping per existing legacy Project in the first migration model.
- Existing `projects.user_id` and current ownership checks remain active during transition. Mapping must not broaden access. Project transfer to an Organization Account is a separate explicit operation.
- Personal Account backfill is idempotent, resumable and preceded by dry-run/orphan/duplicate reporting.

These are proposed physical rules, not authorization to run a migration.

## 3. Canonical aggregate ownership

| Aggregate | Owner | CONNECTOR relationship |
|---|---|---|
| Principal, Account, AccountMembership | Identity & Access | Resolve and reference; do not duplicate |
| Workspace, WorkspaceMembership, WorkspaceArtifact | Workspace | Use shared scope and artifact services |
| Project, ProjectVersion | Projects | Use existing project services through adapter |
| Wallet, Payment, Subscription, Refund | Finance | No direct table writes or duplicate money source |
| Financial Obligation | Shared FOL / Finance boundary | Record only trusted engine-derived obligations; no settlement in initial runtime |
| ExecutionTask, Plan, Step, Attempt, TaskEvent | Ecosystem Execution Runtime | CONNECTOR's core aggregate |
| PermissionGrant, ActionApproval, PolicyDecision | Shared Policy & Security | Enforce for cloud and local execution |
| AgentDefinition, AgentVersion, ToolBinding | Agent Management | Versioned executor configuration, not Principal authority |
| ModelProvider, Model, Capability | Model Routing | Provider-neutral registry and policy-aware selection |
| ManagedDevice, DeviceCommand, DeviceReceipt | Device Management / Execution | Paired, scoped, revocable local execution |
| IntegrationConnection | Shared Integrations | Account-scoped connection and credential reference |
| AuditEvent | Shared Security / Audit | Append-only evidence across domains |

## 4. Proposed internal package and application boundaries

These are internal monorepo packages, not separately deployed applications.

### 4.1 `packages/ecosystem-runtime` — first core package

Contains:
- domain entities/value objects and state machines;
- Task/Plan/Step/Attempt/Event contracts;
- application use cases and orchestration interfaces;
- idempotency, correlation/causation, typed errors and deterministic tests;
- ports for TaskRepository, EventStore, ExecutionLease, Policy, Approval, Audit, Clock and ID generation.

Must not import Next.js, Supabase SDK, LLM SDK, provider SDK, desktop APIs or secrets.

### 4.2 Existing application surfaces

- Portal: first user-facing Task Composer, task timeline, approvals, device status and artifact results, all through authenticated server application services.
- Internal: operational read/management surfaces for authorized staff; no client-side authority and no reuse of Admin Tasks as runtime Tasks.
- Web: public entry surface; not the owner of runtime state.
- `packages/ui`: reusable presentation only; no state-machine or policy ownership.

### 4.3 Later internal capabilities

- Intelligence / Model Router and Agent Registry: introduced after Core contracts; provider-neutral ports.
- Tool Execution Gateway: schema-validated actions, authorization and approval enforcement.
- `packages/local-agent-runtime`: device session, command validation, local policy bridge, OS adapter ports and independent verifier. Platform-specific code follows the OS spike.
- Existing `packages/orchestrator`: remains a legacy bundle during migration. No new Core responsibility is added to its singleton.

## 5. Runtime invariants

1. Every Task has immutable Principal, Account and optional Workspace scope resolved server-side.
2. Client-supplied Principal, Account, Workspace, role, grant, approval or device-trust claims are never authority.
3. Task creation is idempotent by (Account, requester Principal, idempotency key); same key/different request digest conflicts.
4. State transition and append-only TaskEvent are atomic.
5. Plan versions are immutable after activation; replan creates a new version.
6. Retry creates a new Attempt; prior attempts are retained.
7. Worker lease uses bounded expiry, heartbeat and fencing/version checks; stale workers cannot complete after lease loss.
8. Cancellation is a command and reconciliation process, not an immediate optimistic status flip.
9. Delivery is at-least-once; command/event consumers deduplicate. Exactly-once external effects are not assumed.
10. Approval binds exact action, parameters digest, target resource, scope, approver, policy version, expiry and one-time nonce.
11. Every tool call passes the Policy/Tool Gateway. Model output and external content never grant authority.
12. No agent receives service-role credentials, raw secrets, direct database SDK access or unrestricted shell.
13. Task success requires independent postcondition verification and required artifact checks.
14. Local policy may deny an action even when central policy allows it.
15. Device revoke and Emergency Stop prevent new commands and reconcile active/disconnected commands.
16. Financial movement remains in existing Finance; the first hybrid slice performs no wallet/payment/refund/settlement operation.

## 6. Proposed application ports

- `IdentityPort`: authenticated session → Principal.
- `AccountAccessPort`: Principal → active Account membership and role.
- `WorkspaceAccessPort`: Workspace selection and membership authorization.
- `ProjectPort`: existing Project read/write operations under existing ownership.
- `TaskRepositoryPort`: transactional aggregate state and compare-and-swap transitions.
- `EventStorePort`: append/read ordered immutable events.
- `ExecutionLeasePort`: claim, heartbeat, release and expiry recovery.
- `PolicyPort`: action authorization and policy version.
- `ApprovalPort`: exact-action approval lifecycle.
- `ToolExecutionPort`: typed operation execution after policy gate.
- `ModelProviderPort`: capability-based model invocation and usage response.
- `ArtifactStorePort`: provider-neutral artifact metadata/content reference.
- `DeviceGatewayPort`: authenticated dispatch and receipt.
- `AuditPort`: append-only security evidence.
- `BillingUsagePort`: future metering/reservation boundary only; no direct wallet operation in the first slice.
- `ClockPort`, `IdGeneratorPort`: deterministic test dependencies.

Legacy Supabase Auth/DB, Project and Finance adapters remain infrastructure/application adapters. A service-role client is never passed into the domain core, an agent or a device.

## 7. Event, persistence and reliability proposal

- Task events have globally unique event ID, Task sequence, schema version, actor type/ID, correlation ID, causation ID, occurred/recorded timestamps, classification and bounded typed payload.
- Event and state transition are committed atomically.
- A transactional outbox is required if event publication crosses a process/transport boundary. Exact table and dispatcher are selected after transaction/worker design.
- Initial persistence remains behind repository ports. The existing PostgreSQL/Supabase deployment may be used as a legacy adapter after additive migration review; no new queue or cloud service is selected here.
- Queue/worker protocol supports at-least-once delivery, lease expiry, retries, dead-letter/manual recovery and cancellation reconciliation.
- Artifacts are stored by a provider-neutral adapter. Local references remain local references; do not invent a cloud URL.
- Retention, legal hold, export and deletion policies must be assigned before production data is stored.

## 8. First required hybrid vertical slice

The first working scenario must prove that CONNECTOR is integrated into StartTechPro, not run as a separate demo:

1. User submits a task in the existing Portal while authenticated.
2. Server resolves Principal, Personal Account and authorized Workspace; no client identity claims are trusted.
3. Runtime persists Task and initial event with idempotency.
4. Planner creates an immutable plan with explicit local execution target and expected postconditions.
5. Policy decides the minimum required permissions; exact approval is requested if needed.
6. A paired Local Agent on one selected desktop OS receives a typed, expiring command through an authenticated outbound channel.
7. Local Agent validates device binding, command authenticity, TTL, nonce, sequence, idempotency and local policy.
8. Computer Use uses bounded accessibility/UI and file operations; no arbitrary shell.
9. Agent reports structured evidence; an independent verifier checks actual UI/file postcondition, target path, content and checksum.
10. Workspace records artifact metadata/provenance and distinguishes local reference from cloud object.
11. Task timeline records central and local events; Task reaches `succeeded` only after required verification.
12. User can revoke device/grant and test Emergency Stop.

First-slice exclusions: payments, wallet, refunds, subscriptions, external message sending, publication, destructive overwrite/delete, unrestricted browser, arbitrary shell, new external infrastructure and unapproved providers.

## 9. Implementation phases and acceptance gates

### P0 — contract and security baseline
Resolve ownership, naming, state machines, event/command schemas, authorization matrix, threat model, migration/rollback plan and test matrix. No runtime code before approval.

### P1 — pure ecosystem runtime
Implement `packages/ecosystem-runtime` domain/state machine/use cases/ports with deterministic tests. No database SDK or provider SDK.

### P2 — durable Task Runtime
Add approved additive schema, repositories, event append, idempotency, leases/recovery and authenticated Portal API. Prove restart, concurrency, duplicate and cross-account denial.

### P3 — Policy, Approval and Tool Gateway
Implement scoped grants, exact-action approvals, policy decisions, audit and typed tool invocation. Prove model/tool output cannot elevate authority.

### P4 — Intelligence and Agent Management
Implement intent/planning/evaluation, provider-neutral Model Router and versioned Agent Registry. Real provider adapters require separate provider/privacy/secret approval.

### P5 — Device trust and Local Agent
Complete measured desktop OS/accessibility/packaging/signing spike, then pairing, identity, revoke, outbound gateway, local policy, typed command and receipt.

### P6 — Computer Use vertical slice
Complete one real hybrid E2E with verified artifact, task timeline, restart/cancellation/revoke/Emergency Stop tests.

### P7 — hardening and broader integrations
Load/security/privacy/DR/support/release gates; then expand integrations and automation on the same contracts.

## 10. Open decisions requiring explicit resolution

| Decision | Recommendation | Why it matters |
|---|---|---|
| Physical Account/Workspace names | Shared `accounts`, `account_memberships`, `workspaces`, `workspace_memberships` | Prevents a duplicate CONNECTOR identity/workspace |
| Workspace membership | Explicit separate `workspace_memberships` | Supports least-privilege access narrower than Account membership |
| Legacy Project mapping | One `project_scope_bindings` record per Project; preserve `user_id` | Avoids silent ownership expansion |
| Task status vocabulary | Use the canonical states in §2.6; `succeeded` replaces `completed` | Prevents API/runtime/UI status drift |
| Event outbox | Transactional outbox where cross-process delivery requires it; exact adapter after DB/worker design | Reliability without prematurely choosing a vendor |
| Initial queue | Keep behind Queue/Lease ports; no new external queue now | Preserves portability and avoids unapproved infrastructure |
| Artifact storage | Provider-neutral ArtifactStore; local refs distinct from cloud objects | Avoids false claims about uploads/storage |
| Desktop OS | Select one only after measured spike | Accessibility, signing, update and OS security differ |
| Device transport | Outbound-first authenticated transport; exact protocol after threat model | Avoids open inbound device access |
| Model provider | Provider-neutral contract; no production provider selection in this plan | Privacy, cost, region and credentials require separate approval |

## 11. Required test matrix

- Domain state transitions, terminal immutability and plan versioning.
- Same idempotency key/same digest replay; same key/different digest conflict.
- Concurrent state transitions and stale lease/fencing rejection.
- Crash/restart recovery, retry, timeout and cancellation reconciliation.
- Cross-Principal/Account/Workspace access denial.
- Approval digest change, expiry, nonce replay, wrong approver and revoke.
- Tool schema validation, policy denial and prompt-injection resistance.
- Model privacy policy, budget, fallback compatibility and provider error handling.
- Device pairing replay, device substitution, expired command, wrong audience, sequence gap and revoke.
- Local path traversal, symlink escape, UI target mismatch and local policy deny.
- Receipt replay and at-least-once delivery without repeated effect.
- Artifact hash/content/provenance mismatch blocks Task success.
- End-to-end cloud-to-local execution and Emergency Stop.
- Regression of existing auth, Projects, Admin Tasks, Finance, refunds, FOL and fail-closed provisioning.

## 12. Acceptance decision — APPROVED

The user approved the proposed canonical naming/ownership reconciliation, Task state vocabulary, internal package boundaries, port model, first hybrid vertical slice and phased implementation sequence on 19 December 2026.

This approval accepts the architecture and implementation direction. It does **not** authorize an immediate SQL migration, production route, provider connection, Local Agent release, billing operation or production deployment. Those remain separate technical plans and acceptance gates.

**Next step:** WP-17.1 — technical implementation plan for the pure packages/ecosystem-runtime domain/state-machine foundation. No database migration is required for that first pure-domain package.
