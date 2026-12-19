# WP-17.2 — Durable Task Runtime design and technical implementation plan

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-17.2  
**Status:** APPROVED DESIGN BASELINE — implementation separately gated  
**Branch:** `connector/architecture-foundation`  
**Architecture baseline:** accepted WP-16.2 and accepted WP-17.1  
**Depends on:** shared Identity / Account / Workspace physical ownership decision and verified database catalog  
**Scope:** durable Task/Plan/Step/Attempt/Event persistence, transactional state changes, idempotency, worker leases, recovery and outbox design  
**Explicitly not authorized:** SQL migration, application/API implementation, worker deployment, queue/provider selection, live database changes or production activation

## 1. Objective and accepted design baseline

Convert the pure domain contracts in `@starttechpro/ecosystem-runtime` into a durable, crash-safe execution runtime design without creating a second identity, account, workspace, task or financial system.

WP-17.1 defines deterministic domain invariants only. WP-17.2 must define how those invariants survive concurrent requests, process crashes, retries, worker restarts and duplicate delivery.

The intended result is a reviewed implementation blueprint for a later, separately authorized implementation package. This document does not itself authorize persistence code or migration files.

### Approval disposition

The user approved the WP-17.2 design and technical plan. The seven design areas below are accepted as the implementation-planning baseline, subject to the explicit prerequisites and exclusions in this document. This approval does **not** authorize SQL migrations, persistence implementation, API changes, workers, queue/provider selection, live database access or production activation.

### Accepted design areas

The accepted design baseline covers:
1. the transactional aggregate and event persistence model;
2. idempotency receipt semantics and uniqueness scope;
3. lease ownership and fencing protocol;
4. transactional outbox and at-least-once dispatch model;
5. recovery, retry and cancellation semantics;
6. security, tenancy and migration gates;
7. the implementation sequence and acceptance matrix.

## 2. Canonical ownership and non-duplication

The runtime remains an internal StartTechPro capability.

Canonical aggregate names proposed by WP-16.2 remain:
- `execution_tasks`
- `execution_plans`
- `execution_steps`
- `execution_attempts`
- `execution_task_events`

The existing Internal Admin `tasks` table is not reused. Historical `agent_executions` remains historical evidence and is not converted into the new runtime aggregate.

The runtime consumes shared:
- authenticated Principal identity;
- Account and AccountMembership;
- Workspace and WorkspaceMembership;
- Project services;
- Permission Grants, Action Approvals and Policy Decisions;
- Workspace Artifacts and managed-device services when those capabilities are separately implemented.

No `connector_accounts`, `connector_workspaces`, `connector_memberships`, parallel identity table, duplicate task aggregate, or new financial ledger is introduced by this plan.

### 2.1 Blocking dependency: Account and Workspace physical ownership

The repository's relational ERD explicitly describes Account/Workspace records as proposed, not existing physical tables. Current migrations include Principal lifecycle records but do not establish the canonical ecosystem Account, AccountMembership, Workspace and WorkspaceMembership schema.

Therefore, runtime rows must not be implemented with fake, nullable, unverified or unconstrained Account/Workspace ownership merely to make a migration compile.

Before runtime persistence implementation:
1. perform a fresh full catalog inventory of tables, keys, foreign keys, grants, RLS, default privileges and auth identity mapping;
2. determine whether an equivalent shared Account/Workspace model already exists outside the current migration set;
3. if it does not exist, design and approve a separate shared Identity/Account/Workspace foundation and idempotent Personal Account backfill;
4. prove that Account and Workspace IDs and membership semantics are stable and suitable for composite ownership constraints;
5. only then finalize runtime foreign keys and tenant policies.

This is a hard gate, not permission to create those identity tables inside WP-17.2 without separate review.

## 3. Durable data model proposal

The following is a logical model, not final SQL. Exact columns, enum representation, indexes, constraints and FK names require a schema review against the current catalog.

### 3.1 `execution_tasks`

One row per requested execution Task.

Required logical fields:
- immutable Task ID;
- Principal ID of the requester;
- Account ID and optional Workspace ID;
- optional Project ID, subject to existing Project authorization and mapping;
- canonical Task status;
- aggregate revision;
- active Plan ID/version reference where applicable;
- last committed event sequence;
- correlation ID and request digest/reference;
- created, updated and terminal timestamps;
- bounded failure/result code and safe summary references.

Invariants:
- ownership scope is immutable after creation;
- every state mutation checks expected aggregate revision;
- terminal states are immutable;
- task row and corresponding event are committed atomically;
- no raw credentials, service tokens, unrestricted prompt dumps or arbitrary provider traces are stored in event or task metadata.

### 3.2 `execution_plans`

One immutable versioned Plan per Task version.

Logical fields:
- Plan ID, Task ID and Account scope;
- monotonically increasing version;
- schema version and planning provenance digest/reference;
- lifecycle state (draft/active/superseded or the final approved vocabulary);
- created and activated timestamps.

Constraints:
- unique (Task ID, version);
- active Plan snapshot cannot be edited;
- replan creates a new version;
- activation and the corresponding TaskEvent are one transaction.

### 3.3 `execution_steps` and dependency edges

One row per Step within a Plan.

Logical fields:
- Step ID, Plan ID, Task ID and Account scope;
- stable Step key and order/rank;
- required/optional marker;
- canonical Step state;
- bounded action descriptor/reference and postcondition descriptors;
- created/updated timestamps.

Use a normalized dependency relation such as `execution_step_dependencies` rather than relying on unvalidated JSON for graph integrity. Each edge must be constrained to Steps within the same Plan. The final representation must prevent self-edges, duplicate edges and cross-Plan dependencies; cycle detection remains a domain validation responsibility.

Activated Plan Steps and dependency edges are immutable. Step state changes are transactional and evented.

### 3.4 `execution_attempts`

One append-preserving record per actual Step execution attempt.

Logical fields:
- Attempt ID, Task ID, Plan ID, Step ID and Account scope;
- monotonically increasing attempt ordinal per Step;
- canonical Attempt state;
- worker identity/reference;
- lease expiry, heartbeat and fencing token;
- started/finished timestamps;
- bounded failure classification and diagnostic reference;
- dispatch/idempotency correlation.

Constraints:
- unique (Step ID, attempt ordinal);
- prior attempts are never overwritten by a retry;
- only the current lease holder with the current fencing token may commit an execution result;
- a lease expiry alone does not prove that an external action stopped.

### 3.5 `execution_task_events`

Append-only history of every committed Task/Plan/Step/Attempt lifecycle transition.

Logical fields:
- globally unique Event ID;
- Task ID, Account scope and strictly increasing Task sequence;
- event type and schema version;
- actor classification and trusted actor reference;
- occurred-at and recorded-at timestamps;
- correlation and causation IDs;
- aggregate revision after the transition;
- bounded, typed, data-classified payload.

Constraints:
- unique (Task ID, sequence);
- append sequence is assigned under the Task aggregate serialization lock, never by an unlocked MAX(sequence)+1 query;
- event append and aggregate mutation share one database transaction;
- application roles cannot update or delete historical events;
- corrections are new events, never edits to old events.

### 3.6 `execution_idempotency_receipts`

Persist the durable result of a create/command request so retries return the original outcome.

Proposed uniqueness scope:
- Account ID;
- authenticated requester Principal ID;
- idempotency key.

Persist:
- canonical request digest;
- created Task ID or operation result reference;
- response schema/version reference sufficient for stable replay;
- created/expiry timestamps according to an approved retention policy.

Semantics:
- same scope + same key + same digest returns the original Task/result;
- same scope + same key + different digest returns a deterministic idempotency conflict;
- concurrent identical requests create at most one Task;
- the receipt and Task creation and initial TaskEvent commit atomically;
- the key is never treated as authorization and cannot grant access to a Task;
- key retention must exceed the maximum supported client retry window; exact retention is a product/security decision.

Do not place raw request text or secrets in the receipt when a canonical digest and safe response reference suffice.

### 3.7 `execution_outbox`

Persist dispatch intent in the same transaction as the Task/Attempt/Command state that requires downstream work.

Logical fields:
- Outbox ID and stable message key;
- Task/Attempt/Step scope;
- message type/schema version and bounded payload/reference;
- created/available timestamps;
- delivery state, attempt count and next retry time;
- claim owner/claim expiry or equivalent dispatch lease;
- delivered timestamp and bounded error classification.

The outbox is an internal delivery mechanism, not a second event source of truth. TaskEvents remain the authoritative lifecycle history.

Outbox delivery is at-least-once. Consumers must deduplicate by stable message/command identity. Never claim exactly-once external side effects.

## 4. Atomic transaction model

The database transaction is the consistency boundary for internal state, not for external work.

### 4.1 Task creation

One transaction:
1. resolve and validate authenticated Principal, Account membership and optional Workspace membership in trusted application context;
2. claim the idempotency key under its unique scope;
3. if an existing receipt has the same digest, return its original Task; if digest differs, return conflict;
4. insert Task with initial status and revision;
5. append initial TaskEvent with sequence 1;
6. persist the idempotency receipt;
7. commit.

No model call, tool call, device action, payment, email or other network side effect occurs inside this transaction.

### 4.2 State transition

One transaction:
1. lock the Task aggregate row (or use an equivalent serializable compare-and-swap);
2. verify immutable scope and expected revision;
3. validate the transition against the pure WP-17.1 state machine;
4. verify actor/lease/policy conditions in the trusted application boundary;
5. update Task/Step/Attempt state and increment aggregate revision;
6. assign the next Task event sequence while holding the same serialization lock;
7. append the typed TaskEvent;
8. insert any required outbox record;
9. commit.

If any operation fails, the entire transaction rolls back. A state change without its event, or an event without its state change, is forbidden.

### 4.3 Plan activation

One transaction:
- verify Plan version is the next permitted version;
- validate Plan and dependency graph;
- persist Plan, Steps and dependency edges;
- activate the immutable snapshot;
- update Task active Plan reference/revision;
- append Plan activation event;
- insert any required dispatch outbox records;
- commit.

A later replan creates a new version; it never mutates the activated snapshot.

### 4.4 Attempt result

One transaction:
- lock and validate the Attempt/Task;
- verify lease owner, lease expiry and fencing token;
- reject stale worker/device receipts;
- persist the Attempt result and Step state;
- append corresponding TaskEvent;
- update Task aggregate revision/status only when the outcome evaluator and required postcondition evidence permit it;
- enqueue follow-up work through the outbox if needed;
- commit.

A Task cannot become `succeeded` merely because a worker says it finished. WP-17.1 outcome rules and independent postcondition verification remain mandatory.

## 5. Worker lease and fencing protocol

A lease is a temporary claim to coordinate execution, not an authorization grant.

### 5.1 Claim

A trusted worker claims eligible work atomically:
- select only eligible queued work;
- use row-level locking with skip-locked semantics or an equivalent safe claim primitive;
- set owner identity, lease expiry and heartbeat;
- increment a monotonically increasing fencing token for the execution scope;
- transition Attempt/Task as required and append event(s) in the same transaction.

The precise lock order must be fixed and documented (Task → Step → Attempt or another proven global order) to reduce deadlocks.

### 5.2 Heartbeat and renewal

- Worker may renew only while it still owns the current fencing token.
- Renewal is bounded by maximum lease duration and policy limits.
- A worker cannot extend a lease after it has expired or been superseded.
- Heartbeat loss is treated as uncertainty, not proof that external work stopped.

### 5.3 Fencing

Every worker-originated write carries the persisted fencing token and owner identity. The database/application transaction checks both against the current Attempt lease.

When a lease is reclaimed, the fencing token increases. Any delayed result from the previous worker is rejected even if that worker resumes and reports success.

A random lease secret may be used as an additional bearer-proof, stored only as a hash where applicable; it does not replace the monotonic fencing token.

### 5.4 Expiry and reclaim

An expired lease makes an Attempt eligible for recovery only after:
- the current lease is rechecked under lock;
- cancellation and terminal Task state are rechecked;
- policy and device revocation are rechecked before any new external dispatch;
- the prior attempt is marked abandoned/timed_out according to observed evidence;
- a new Attempt is created for a retry rather than overwriting history.

Do not assume a timed-out worker or Local Agent stopped an irreversible side effect. Unknown external outcomes require idempotent receipt lookup or reconciliation before retry.

## 6. Outbox delivery and consumer semantics

- Dispatch intent is committed with internal state.
- A dispatcher claims due outbox rows using a bounded claim lease.
- Delivery happens outside the database transaction.
- Success acknowledgement is persisted after the destination accepts the message.
- A crash after delivery but before acknowledgement causes a duplicate delivery; the consumer must deduplicate.
- Retry uses bounded exponential backoff with jitter supplied by the dispatcher, maximum attempts and a poison-message/manual-reconciliation state.
- Outbox payloads carry opaque references and bounded typed data, not credentials or broad authority.
- External delivery is never considered proof of action completion; a trusted receipt and postcondition verification are required.

No queue vendor, transport provider or cloud service is selected in WP-17.2.

## 7. Crash recovery, retry and cancellation

### 7.1 Recovery sweep

A later worker/recovery process must find:
- queued Tasks with no active dispatch;
- expired worker leases;
- Attempts left in leased/running after process loss;
- due but unclaimed outbox rows;
- claimed outbox rows whose claim expired;
- Tasks in cancelling/waiting states requiring reconciliation.

Recovery is idempotent and must not duplicate attempts or external actions.

### 7.2 Retry policy

Retry eligibility is based on:
- typed failure classification;
- retryable/non-retryable distinction;
- per-Step and per-Task maximum attempts;
- bounded backoff and execution deadline;
- current policy/approval/device state;
- whether the previous external outcome is known, safely deduplicated or requires reconciliation.

Every retry creates a new Attempt and event. Never reset an existing Attempt to created/running.

### 7.3 Cancellation

Cancellation is a durable request:
1. persist cancellation intent and event;
2. stop scheduling new Steps/Attempts;
3. signal active workers/devices through outbox;
4. collect and authenticate receipts;
5. reconcile whether external effects completed, failed or remain unknown;
6. only then choose cancelled, failed or partially_succeeded according to WP-17.1 rules and evidence.

A late receipt cannot overwrite a terminal Task or bypass fencing. The system must not claim that a completed irreversible action was undone.

## 8. Security, tenancy and privacy

### 8.1 Trusted identity and ownership

- Principal comes from the authenticated server session or a verified service/device identity, never from caller-supplied body fields.
- Account/Workspace membership is resolved by shared Identity/Access services.
- Every Task and child record carries the same Account scope; composite foreign keys should enforce parent/child scope equality where supported.
- Workspace access is independently checked; Account membership alone does not silently grant every Workspace.
- Project access remains behind existing Project ownership checks until a separately approved scope-binding migration proves parity.

### 8.2 Database access

Proposed default:
- no direct browser-role reads or writes to runtime tables;
- RLS enabled on all tenant-bearing tables;
- direct table privileges revoked from PUBLIC, anon and authenticated;
- trusted server application uses narrow, audited repository/RPC operations;
- no service-role credential is passed to model, tool, worker payload or Local Agent;
- any SECURITY DEFINER function pins a safe search_path, has explicit ownership and minimal grants, and receives direct privilege and negative-call tests.

Whether runtime persistence should use SECURITY INVOKER functions under a trusted server role or narrowly scoped SECURITY DEFINER functions is an implementation-time decision after catalog and privilege analysis. Do not blanket-create broad definer RPCs.

### 8.3 Append-only and mutable records

- Task/Plan/Step/Attempt current-state rows are mutable only through approved transition operations.
- Activated Plan snapshots and TaskEvents are immutable.
- Idempotency receipts are immutable after claim/result finalization, except narrowly defined expiry/retention handling.
- Outbox delivery metadata is mutable by the dispatcher only; message identity and original payload are immutable.
- No untrusted client may directly update status, revision, event sequence, lease, fencing token, outbox state or verification evidence.

### 8.4 Privacy

- Store minimum data needed to execute and prove the Task.
- Event payloads are bounded, typed, schema-versioned and classified.
- Keep raw prompts, screenshots, file contents and provider traces in separately authorized artifact/evidence storage only when necessary and with retention policy.
- Logs contain opaque IDs, event types and safe error codes; never tokens, keys, secrets, full prompts or unredacted sensitive payloads.
- Data retention, deletion, legal hold and Account closure interactions must be reconciled before production persistence is enabled.

## 9. Migration and rollout strategy

All migrations are additive. Historical migrations are never edited.

Proposed gated implementation sequence:
1. Re-run complete schema/catalog and security inventory; confirm current branch head and migration baseline.
2. Resolve the shared Account/Workspace prerequisite as a separate reviewed package if absent.
3. Finalize runtime ERD, constraints, indexes, composite FKs, grants and RLS.
4. Define one additive migration set for runtime tables, idempotency receipts, outbox and required functions/triggers.
5. Add SQL tests for tenant isolation, immutable event history, idempotency, concurrent sequence allocation, lease fencing, outbox claims and rollback.
6. Add repository/application adapters only after SQL security and concurrency tests pass.
7. Add worker/recovery process only after queue/transport and operational ownership are separately selected.
8. Keep all runtime writes disabled behind a server-side feature gate until end-to-end acceptance.
9. No live database, staging environment, provider, Yandex service or external infrastructure is changed by this plan.

Rollback must not destroy accepted Task history. Disable new writes/dispatch first; preserve append-only evidence; use additive corrective migrations rather than destructive rollback once data exists.

## 10. Required verification and concurrency test matrix

| Area | Positive case | Negative / race / crash case |
|---|---|---|
| Task creation | first request creates Task + event + receipt | concurrent same key creates one Task |
| Idempotency | same key/digest replays same Task | same key/different digest conflicts |
| Tenant scope | authorized Account/Workspace operation succeeds | cross-Account/Workspace read/write denied |
| Revision CAS | current revision transition succeeds | two concurrent transitions: one wins, stale one conflicts |
| Event sequence | sequential events are contiguous | concurrent appends never duplicate or reorder committed sequence |
| Atomicity | Task update and event commit together | injected failure rolls both back |
| Plan | next immutable version activates | duplicate version or mutation after activation rejected |
| Step graph | valid same-Plan dependency persists | cross-Plan edge, self-edge, cycle and duplicate edge rejected |
| Attempts | retry creates new ordinal | duplicate ordinal or attempt overwrite rejected |
| Lease | current owner renews and completes | expired/reclaimed lease rejects stale worker result |
| Fencing | new lease receives larger token | delayed prior-token write is rejected |
| Outbox | committed intent is eventually delivered | crash before/after delivery yields safe retry and consumer deduplication |
| Recovery | abandoned work is classified and resumed safely | unknown external outcome is not blindly re-executed |
| Cancellation | stop request is reconciled | late receipt cannot reopen or overwrite terminal Task |
| Policy/approval | current exact action is permitted | expired/revoked/changed approval blocks dispatch |
| Event security | append through trusted operation succeeds | browser role cannot mutate/delete event history |
| Privacy | bounded safe payload persists | secret/oversized/unclassified payload is rejected or redacted |
| Regression | existing Finance/Project/Admin/Auth tests remain green | no change to wallet/payment/refund/FOL semantics |

Concurrency tests must use independent database sessions/transactions; sequential unit tests alone are insufficient.

## 11. Gated implementation work breakdown

The implementation should be split into separately reviewable gates:

### WP-17.2A — prerequisite and schema/security finalization
- verified Account/Workspace ownership dependency;
- final runtime ERD and data classification;
- migration and privilege/RLS design;
- threat model and rollback/disable plan.

### WP-17.2B — durable persistence foundation
- additive runtime tables and constraints;
- atomic Task creation/transition/Plan activation/Attempt result operations;
- immutable TaskEvent append;
- idempotency receipt storage;
- PostgreSQL integration and concurrency tests.

### WP-17.2C — lease, outbox and recovery
- fenced lease claim/heartbeat/reclaim;
- transactional outbox and deduplicating dispatcher contract;
- recovery and retry state machine;
- crash/race tests and operational runbook.

### WP-17.2D — authenticated application adapters
- trusted Identity/Account/Workspace resolution;
- repository/application services;
- read access and safe Task timeline;
- API routes only after separate route-level security review.

No subpackage is automatically approved by approving this design. Each implementation gate must be explicitly authorized after its own plan and prerequisite checks.

## 12. Explicit non-goals

- No AI/model provider, agent registry or prompt execution.
- No Tool Gateway or real external side effect.
- No Local Agent binary, Computer Use, device pairing or device command implementation.
- No new Identity, Principal, Account, Membership or Workspace duplicate.
- No broad Account/Workspace schema/backfill without its own approval.
- No changes to Internal Admin `tasks`, legacy `agent_executions` or `packages/orchestrator`.
- No Finance, wallet, payment, refund, settlement, billing or FOL mutation.
- No queue, cloud vendor, Yandex resource, credentials or external infrastructure selection.
- No production deployment, live database migration or feature activation.
- No change to `ecosystem-v1`.

## 13. Acceptance criteria for the design package

WP-17.2 design acceptance criteria — recorded as satisfied at the design level, with implementation prerequisites still outstanding:
- logical entities and canonical ownership are unambiguous;
- Account/Workspace physical dependency is explicit and not bypassed;
- aggregate/event atomicity is implementable and testable;
- idempotency scope and replay/conflict semantics are precise;
- lease expiry and fencing prevent stale worker writes;
- outbox semantics acknowledge at-least-once delivery;
- unknown external outcomes and cancellation are reconciled safely;
- tenant security, RLS, grants, privacy and retention gates are explicit;
- migration, disable and rollback strategy preserves evidence;
- concurrency/crash tests are specified;
- implementation is divided into separately accepted gates.

**Disposition:** WP-17.2 design and technical direction are approved. This does not authorize implementation. Each implementation gate remains separately blocked until its own prerequisites, plan and explicit authorization are satisfied.
