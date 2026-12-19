# StartTechPro — P0 relational ownership, ERD and security contract

Version: 0.1  
Date: 18.12.2026  
Status: architecture proposal for review; NOT an approved physical schema  
Branch: `connector/architecture-foundation`  
Scope: shared StartTechPro identity/workspace ownership and first hybrid execution slice.

## 1. Non-negotiable architecture rules

1. StartTechPro is one ecosystem. CONNECTOR is a set of internal capabilities, not a second application, backend, identity provider, database or workspace product.
2. Identity, Account, Membership and Workspace are ecosystem-wide concepts. They must not be duplicated as `connector_accounts` or `connector_workspaces` if shared canonical tables are introduced.
3. Existing `auth.users.id` remains the legacy Principal identifier during transition. Existing `user_id` columns and Billing ownership are not mass-renamed.
4. Existing `projects`, Admin `tasks`, `agent_executions`, wallet, payment and subscription aggregates retain their current meaning and owner.
5. Runtime task records must not reuse the existing Admin `tasks` table. The proposal uses `execution_tasks` to avoid semantic collision.
6. Local Agent is a registered device execution capability. It has no independent user/account/workspace authority and no direct database or service-role access.
7. All new schema is additive. No historical migration is edited and no migration is applied to an external database in this design phase.

## 2. Ownership map and canonical records

| Concept | Canonical owner | Proposed physical record | Legacy relationship |
|---|---|---|---|
| Principal | Identity | Existing auth identity; optional ecosystem principal projection only if justified | `auth.users.id`, `profiles` |
| Account | Identity & Access | `accounts` | New shared ecosystem concept; not a BillingAccount replacement |
| Account membership | Identity & Access | `account_memberships` | Maps Principal to Account; does not replace legacy user ownership |
| Workspace | Workspace | `workspaces` | Shared ecosystem workspace, not CONNECTOR-specific |
| Workspace membership | Workspace / Access | `workspace_memberships` | Explicit workspace-level access where account membership alone is insufficient |
| Existing Project scope | Projects | `project_scope_bindings` (mapping only) | Links legacy `projects.id` to Account/Workspace without rewriting project ownership |
| Runtime Task | Ecosystem Execution Runtime | `execution_tasks` | New aggregate; distinct from Admin `tasks` |
| Plan / Step / Attempt | Execution Runtime | `execution_plans`, `execution_steps`, `execution_attempts` | New runtime history |
| Task history | Execution Runtime | `execution_task_events` | Append-only event stream |
| Approval / policy | Shared Policy & Security | `action_approvals`, `policy_decisions`, `permission_grants` | Common authority for cloud and local actions |
| Device / command | Device Management / Execution | `managed_devices`, `device_commands` | Device is bound to ecosystem Account and a verified Principal/agent identity |
| Artifact | Workspace | `workspace_artifacts` | Task produces an artifact in an authorized Workspace |
| Billing | Existing Billing domain | Existing tables and application boundary | Runtime may request usage checks through a port; no direct financial mutation |

The table names above are proposals, not claims that these tables already exist. Naming must be reconciled with the repository's full schema before any migration.

## 3. Logical ERD

```mermaid
erDiagram
  PRINCIPAL ||--o{ ACCOUNT_MEMBERSHIP : joins
  ACCOUNT ||--o{ ACCOUNT_MEMBERSHIP : has
  ACCOUNT ||--o{ WORKSPACE : owns
  WORKSPACE ||--o{ WORKSPACE_MEMBERSHIP : has
  PRINCIPAL ||--o{ WORKSPACE_MEMBERSHIP : joins
  ACCOUNT ||--o{ EXECUTION_TASK : scopes
  WORKSPACE o|--o{ EXECUTION_TASK : contains
  PRINCIPAL ||--o{ EXECUTION_TASK : requests
  EXECUTION_TASK ||--o{ EXECUTION_PLAN : versions
  EXECUTION_PLAN ||--o{ EXECUTION_STEP : contains
  EXECUTION_STEP ||--o{ EXECUTION_ATTEMPT : retries
  EXECUTION_TASK ||--o{ EXECUTION_TASK_EVENT : records
  EXECUTION_TASK ||--o{ ACTION_APPROVAL : requires
  ACCOUNT ||--o{ MANAGED_DEVICE : registers
  MANAGED_DEVICE ||--o{ DEVICE_COMMAND : receives
  EXECUTION_TASK ||--o{ DEVICE_COMMAND : dispatches
  WORKSPACE ||--o{ WORKSPACE_ARTIFACT : stores
  EXECUTION_TASK ||--o{ WORKSPACE_ARTIFACT : produces
  ACCOUNT ||--o{ PERMISSION_GRANT : scopes
  ACCOUNT ||--o{ POLICY_DECISION : evaluates
```

Principal in this ERD means the existing authenticated identity; it does not require creating a second principal table. A future Principal projection must have a single immutable mapping to the existing auth identity.

## 4. Key relational constraints

### 4.1 Accounts and memberships

- `accounts.id` is the stable ecosystem Account ID; `account_type` is `personal` or `organization`.
- A Personal Account has exactly one designated primary Principal. Enforce one Personal Account per existing Principal with a unique constraint/index on the primary Principal for personal accounts.
- Organization Accounts may have multiple memberships and multiple workspaces.
- `account_memberships` has a unique key on (account_id, principal_id); membership state and role are explicit, not inferred from email.
- Do not infer organization membership from a shared email domain.
- The initial backfill maps every existing user to one Personal Account. It must be idempotent and resumable; no destructive update of existing `user_id` fields.

### 4.2 Workspaces and Projects

- `workspaces` belongs to exactly one Account.
- Workspace membership must not grant access outside the parent Account.
- `project_scope_bindings` has one authoritative binding per legacy Project unless an explicit product decision supports multi-workspace projects.
- Project access must continue to satisfy existing project ownership checks during transition. New Account/Workspace membership is additive and must not silently broaden access.
- Do not rename or repurpose existing Project columns until a separate compatibility and migration plan is approved.

### 4.3 Runtime aggregate

- `execution_tasks` has immutable `account_id`, optional `workspace_id`, `requested_by_principal_id`, `status`, `correlation_id`, `idempotency_key`, timestamps and request metadata.
- Unique task idempotency scope: (account_id, requested_by_principal_id, idempotency_key). Retain a request digest; same key with a different digest returns conflict, never a second task.
- Every child row carries `account_id` for defense-in-depth and uses composite foreign keys where supported to ensure parent/child scope equality.
- `execution_plans` has unique (task_id, version); activated plan versions are immutable.
- `execution_steps` has unique (plan_id, step_key); dependencies reference steps within the same plan.
- `execution_attempts` has unique (step_id, attempt_number); lease token/hash, lease expiry and heartbeat are persisted.
- State changes use compare-and-swap / version checks and a single transaction for aggregate state plus event append.
- Terminal task states are immutable. Replan creates a new plan version. Retry creates a new Attempt.

### 4.4 Events, approvals and policy

- `execution_task_events` is append-only. Unique `event_id`; ordered per task by monotonic task sequence (unique task_id + sequence).
- Event payloads are typed, size-bounded and versioned. No credentials, raw secrets, unrestricted screenshots or unredacted sensitive content.
- `action_approvals` binds one approval to task, step, action type, canonical parameter digest, target scope, approver Principal, policy version, expiry and one-time nonce.
- Any action/target/parameter change invalidates the approval.
- `policy_decisions` record evaluated subject, account/workspace, action, resource, result, policy version and correlation ID. They are evidence, not reusable bearer permissions.
- `permission_grants` are scoped by subject/device, account, optional workspace, resource, action, level, expiry, revocation and bounded usage. Agents cannot create or elevate grants.

### 4.5 Devices, commands and artifacts

- `managed_devices` belongs to one Account and records paired Principal, device key reference, agent version, declared capabilities, status, last_seen and revoked_at.
- Device public keys/secret references are not stored in plaintext application metadata. Private keys remain on device.
- `device_commands` binds command to task/step/attempt and one target device; stores schema version, audience, nonce, sequence, issued/expiry times, idempotency key, policy/approval references and state.
- Unique (device_id, sequence) and unique command idempotency scope prevent replay/re-execution.
- A receipt is accepted only from the authenticated paired device and is itself idempotent.
- `workspace_artifacts` stores metadata and opaque storage reference, never assumes a provider. Include account/workspace/task scope, media type, size, cryptographic hash, provenance, verifier status and retention classification.
- Artifact content access is separately authorized; possession of an artifact ID is not authority.

## 5. RLS and application authorization model

RLS is a second enforcement layer, not the only authorization layer.

### Browser / user session
- Resolve Principal from the authenticated server session; never accept Principal ID, role, Account ID or membership claims from request body as authority.
- Read policy: resource Account must have an active membership for the session Principal; Workspace-scoped resources additionally require active Workspace membership or an explicitly approved inherited role.
- Writes are restricted to narrow application service operations. Users must not directly mutate task state, events, policy decisions, grants, device commands, artifacts or execution leases.
- Cross-account and cross-workspace reads return non-disclosing not-found/denied behavior consistently.

### Server application services
- Resolve Principal → Account membership → Workspace membership → policy decision on every operation.
- Service-role / elevated DB credentials remain server-only and are never passed to models, agents, tools, browser automation or Local Agent.
- Prefer narrow database functions or repositories with explicit scope and actor arguments; validate actor against trusted server context.
- Any privileged function must pin a safe search_path, revoke default PUBLIC/anon/authenticated execute where appropriate, grant only the required role, and validate actor/context internally.
- The existing `log_audit_event(...)` SECURITY DEFINER candidate from the audit must receive a separate additive hardening migration and direct-call regression tests; do not edit its historical migration in place.

### Local Agent
- Local Agent never connects to the application database and never receives a service-role credential.
- It authenticates to the Device Gateway using a device-bound identity and short-lived session/token; command audience, expiry, nonce, sequence and signature/authenticity are verified.
- Central policy AND local device policy must authorize each action. Local policy may deny a central grant; it cannot be overridden by model output or command payload.
- Device revocation blocks future command delivery and local execution. Offline behavior fails closed for new cloud-originated commands.

### Service / worker identity
- Worker identity is not a human Principal and must not masquerade as one. It claims a lease for an already authorized task/attempt and can act only within that task's persisted policy envelope.
- Background processing rechecks cancellation, lease ownership, policy expiry and device revocation before dispatch and before committing completion.

## 6. Transaction, concurrency and delivery rules

- Task creation: idempotency claim + task row + initial event committed atomically.
- Plan activation: plan version + step rows + plan-created event committed atomically.
- State transition: optimistic version/state predicate + event append in one transaction.
- Command dispatch: task/attempt transition and durable outbox/command record must share a transaction boundary. The transport may be at-least-once; receiver deduplicates by command ID/idempotency key.
- Agent receipt: authenticate device, validate command state and sequence, persist receipt/event atomically.
- Lease: bounded TTL, heartbeat, explicit owner token, expiry recovery; stale workers cannot complete after lease loss.
- Cancellation: record request first; active agent receives stop request, but the system reports cancellation only after execution state is reconciled. Never claim an already completed irreversible OS action was undone.
- Do not claim exactly-once execution. Guarantee durable intent, deduplication, idempotent handling and reconciliation.

## 7. Migration and rollout sequence

1. Inventory existing schema, PK/FK, grants, RLS policies, default privileges and auth claims against the current branch. Reconfirm exact names before writing SQL.
2. Add shared Account/Membership/Workspace schema only after confirming no equivalent canonical tables exist elsewhere in the repository or deployment.
3. Create idempotent Personal Account mapping for existing Principals; dry-run counts and orphan detection first.
4. Add explicit Project scope mapping; do not change existing project ownership checks until dual-read tests prove parity.
5. Add runtime tables and constraints as additive migrations only after ERD and RLS review.
6. Add policy functions/repositories and negative cross-account tests before enabling any runtime write path.
7. Add device pairing and command records only after device threat model, key lifecycle and revoke behavior are tested.
8. Backfill/enable features behind disabled flags; verify rollback strategy and data retention.
9. Never run migration against external/staging/production database in this phase. No Yandex services, external infrastructure or credentials are created.

## 8. Required test matrix before implementation acceptance

| Area | Positive test | Required negative / concurrency test |
|---|---|---|
| Personal Account | one account created per existing Principal | duplicate/backfill retry cannot create second personal account |
| Organization membership | two Principals share authorized Workspace | removed member immediately loses access |
| Project mapping | legacy owner retains same access | unrelated Account cannot gain access through mapping |
| Task | owner reads task and timeline | cross-account ID guessing denied |
| Idempotency | same key + same digest returns same Task | same key + different digest returns conflict |
| State machine | legal transitions persist with events | illegal/terminal transition rejected under race |
| Plan | activated version remains immutable | mutation after activation rejected |
| Approval | exact digest can be approved once | changed args, expired nonce, wrong approver rejected |
| Device | paired device receives scoped command | spoofed/revoked device and replayed sequence rejected |
| Local policy | permitted allowlisted action succeeds | local deny overrides central allow |
| Artifact | authorized member retrieves verified artifact | guessed ID/cross-workspace read denied; hash mismatch fails verification |
| Worker lease | current lease holder records receipt | stale lease holder cannot complete task |
| Cancellation | stop request reconciles active attempt | late receipt cannot overwrite terminal task |
| Audit | actor/decision/correlation recorded | untrusted client cannot forge actor or call privileged audit function |

## 9. Explicit open decisions (must remain open)

- Physical Account/Workspace table names and whether any existing ecosystem-level abstraction already exists.
- Database adapter and storage provider; no Yandex selection or resource creation now.
- Outbox/worker/transport implementation; no production queue choice in this document.
- Desktop OS target; choose only after a comparative security/accessibility/packaging spike.
- Artifact content storage; retain a provider-neutral port until infrastructure review.
- Whether workspace membership is independent or derived from Account membership plus role bindings.

## 10. Definition of ready for SQL design

This proposal is ready for a schema review, not direct migration authoring. SQL may begin only when:
- repository-wide schema and grants inventory confirms no conflicting canonical entities;
- aggregate ownership and composite FK strategy are approved;
- RLS policies are expressed and tested against authenticated, anonymous, service and device actors;
- migration/backfill is idempotent, resumable and has a verified rollback/disable plan;
- current Projects, Billing, Admin Tasks and Auth regression suites are identified;
- worker, command and artifact transaction boundaries are chosen;
- security review covers SECURITY DEFINER functions and default privileges.

No production runtime, application code or SQL migration is introduced by this document.
