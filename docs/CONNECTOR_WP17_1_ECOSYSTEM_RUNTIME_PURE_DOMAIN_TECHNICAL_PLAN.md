# WP-17.1 — Ecosystem Runtime pure domain and state-machine foundation

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-17.1  
**Status:** PROPOSED FOR TECHNICAL APPROVAL — implementation plan only  
**Branch:** connector/architecture-foundation  
**Architecture baseline:** approved WP-16.2  
**Package:** packages/ecosystem-runtime (@starttechpro/ecosystem-runtime)  
**Scope:** pure domain contracts, aggregate invariants, deterministic state transitions and unit tests  
**Out of scope:** persistence, SQL, API routes, queues, workers, AI providers, tool execution, approvals implementation, Local Agent, Computer Use, billing and deployment.

## 1. Objective

Create the first real CONNECTOR Core capability as an internal StartTechPro monorepo package. It defines the domain language and deterministic rules for Task, ExecutionPlan, Step, Attempt and TaskEvent.

This is a pure domain foundation. It does not execute work, call models, access databases, authorize real actions or run as a separate application. It provides stable contracts for later application services and adapters.

## 2. Package boundary

Create packages/ecosystem-runtime as an npm workspace package:
- package name: @starttechpro/ecosystem-runtime;
- strict TypeScript, ES2022 target and NodeNext module resolution, consistent with packages/financial-engine;
- no runtime dependencies;
- Vitest only as a development/test dependency;
- compiled ESM declarations and JavaScript in dist;
- explicit .js source import suffixes under NodeNext;
- no imports from Next.js, React, Supabase, PostgreSQL, LLM/provider SDKs, OS/desktop APIs, packages/orchestrator, packages/financial-ledger or packages/financial-engine.

Do not add this package as a dependency of Portal or Internal in WP-17.1. Do not export it through the legacy orchestrator singleton.

## 3. Purity and security invariants

The package may use deterministic language primitives and pure functions. It must not:
- read environment variables or process state;
- access filesystem, network, timers, browser or storage;
- create random IDs or read current time internally;
- perform I/O, logging or external side effects;
- hold mutable process-global state;
- treat caller-supplied Principal, Account, Workspace, role, grant, approval or device claims as authorization.

IDs, timestamps, digests and authorization decisions are supplied by a future trusted application boundary. Domain validation does not replace server-side Identity, AccountMembership or WorkspaceMembership authorization.

## 4. Domain model

### 4.1 Identifiers and primitives

Define opaque string types and explicit validators for PrincipalId, AccountId, WorkspaceId, ProjectId, TaskId, PlanId, StepId, AttemptId, TaskEventId, CorrelationId, CausationId and IdempotencyKey.

Define validated canonical UTC timestamps, non-negative aggregate revisions, plan versions, event sequences and attempt ordinals.

Define a bounded JSON-safe value type for event/plan extension payloads. Reject undefined, functions, symbols, bigint, non-finite numbers, cycles and unsupported prototypes. Do not provide unbounded arbitrary metadata bags.

### 4.2 Task aggregate

Task is the top-level execution aggregate. Its immutable scope includes:
- Task ID;
- Principal ID and Account ID;
- optional Workspace ID and Project ID;
- creation timestamp;
- request digest/reference, not raw credentials, secrets or unbounded prompt text.

Lifecycle data includes canonical status, aggregate revision, active Plan ID/version, last event sequence, created/updated timestamps and terminal timestamp/reason where applicable.

The pure package does not determine whether a Principal belongs to an Account or may access a Workspace or Project. Those checks belong to Identity/Access and domain application ports.

### 4.3 Canonical Task states

Use exactly the states approved in WP-16.2.

Non-terminal: requested, planning, awaiting_approval, queued, running, waiting, verifying, retrying, cancelling.

Terminal: succeeded, partially_succeeded, failed, cancelled, expired.

Canonical success is succeeded; completed is not an alias. Terminal Task states are immutable. A terminal Task cannot be reopened.

Proposed explicit transition matrix:

| From | Allowed next states |
|---|---|
| requested | planning, cancelled, expired, failed |
| planning | awaiting_approval, queued, waiting, failed, cancelled, expired |
| awaiting_approval | planning, queued, cancelled, expired |
| queued | running, cancelled, expired |
| running | waiting, verifying, retrying, cancelling, failed |
| waiting | queued, running, cancelling, cancelled, expired, failed |
| verifying | succeeded, partially_succeeded, retrying, cancelling, failed |
| retrying | queued, running, cancelled, expired, failed |
| cancelling | cancelled, failed, partially_succeeded |

A transition carries a typed reason/command, actor classification and timestamp. The domain checks lifecycle legality and immutable scope; it does not decide actor authorization. Transition to partially_succeeded from cancelling is allowed only when an explicit reconciliation result proves some required side effects completed and remaining work was safely stopped.

### 4.4 ExecutionPlan and Step

An ExecutionPlan is immutable once activated. It contains Plan ID, Task ID, monotonically increasing version, schema version, creation timestamp, Steps, dependency edges, expected postconditions and planning provenance reference/digest.

A replan creates a new Plan version; it never mutates an activated version.

Plan validation ensures:
- at least one Step;
- unique Step IDs and stable Step keys;
- every dependency exists;
- no self-dependency or dependency cycle;
- deterministic topological ordering;
- no duplicate Step identity;
- bounded and validated postcondition descriptors.

Canonical Step states: pending, ready, awaiting_approval, queued, running, waiting, verifying, succeeded, failed, skipped, cancelled.

Terminal Step states are succeeded, failed, skipped and cancelled. A required Step cannot be treated as successful when skipped.

### 4.5 Attempt

Every actual execution attempt is a separate immutable record containing Attempt ID, Task ID, Plan ID/version, Step ID, attempt number, retry ordinal, lifecycle state, timestamps, lease/fencing reference placeholders and bounded failure code/diagnostic reference.

Canonical Attempt states: created, leased, running, succeeded, failed, timed_out, cancelled, abandoned.

Each retry creates a new Attempt; prior Attempts are never overwritten. WP-17.1 validates legal transitions and monotonic numbering but does not acquire or renew leases.

### 4.6 TaskEvent

Define a versioned append-only event contract with Event ID, Task ID, strictly increasing aggregate sequence, event type/schema version, actor type/reference, occurredAt/recordedAt, correlation/causation IDs, bounded typed payload, classification and aggregate revision.

WP-17.1 validates event envelopes and sequence contracts. Durable storage and atomic append with aggregate state belong to WP-17.2.

## 5. Pure domain operations

Implement deterministic, side-effect-free operations:
1. createTask — validate immutable scope, request reference/digest, timestamp and initial state; return aggregate and initial event intent.
2. transitionTask — validate allowed transition, expected aggregate revision, timestamp and typed reason; return updated immutable aggregate plus event.
3. createExecutionPlan — validate Task binding, version and dependency graph.
4. activateExecutionPlan — enforce monotonic Plan version and immutable activation snapshot.
5. transitionStep — validate Step transition and dependency prerequisites.
6. recordAttempt — enforce unique attempt number and Task/Plan/Step binding.
7. transitionAttempt — enforce legal state and timestamp ordering.
8. evaluateTaskOutcome — allow succeeded only when every required Step and postcondition is verified; allow partial success only under explicit reconciliation; otherwise reject premature terminal success.
9. validateTaskEvent — validate envelope, sequence, schema, correlation/causation and payload bounds.
10. validatePlanGraph — reject missing dependencies/cycles and produce deterministic topological order.

Operations return immutable values or typed domain errors. They do not mutate input objects or silently repair invalid state.

## 6. Idempotency and concurrency contract

WP-17.1 defines domain types and invariants only:
- same Account + requester Principal + idempotency key + same request digest is a replay of the same request;
- same key with a different digest is a conflict;
- expected aggregate revision is required for state transitions;
- event sequence, Plan version and Attempt number are strictly monotonic.

Actual idempotency storage, unique constraints, transactions, compare-and-swap, concurrent workers, leases, fencing tokens and crash recovery belong to WP-17.2 and require a separate persistence/security plan.

## 7. Error model

Define stable discriminated domain error codes for invalid identifier/timestamp/value, invalid state transition, terminal aggregate mutation, stale revision, duplicate/conflicting idempotency key, invalid Plan version/graph, missing dependency, invalid Step/Attempt binding, attempt number conflict, invalid event sequence/schema, premature Task success and incomplete/contradictory verification.

Errors must not expose secrets, raw prompt content, provider payloads or database internals.

## 8. Proposed source layout

    packages/ecosystem-runtime/
      package.json
      tsconfig.json
      src/
        index.ts
        primitives.ts
        errors.ts
        task.ts
        task-state-machine.ts
        execution-plan.ts
        step-state-machine.ts
        attempt.ts
        attempt-state-machine.ts
        task-event.ts
        outcome.ts
        json-value.ts
        __tests__/
          primitives.test.ts
          task.test.ts
          task-state-machine.test.ts
          execution-plan.test.ts
          step-state-machine.test.ts
          attempt.test.ts
          task-event.test.ts
          outcome.test.ts

The exact file split may be simplified if these boundaries remain explicit. Do not add empty placeholder modules for future Policy, AI, Device or Computer Use capabilities.

## 9. Test and CI acceptance matrix

Dedicated Vitest tests cover:
- valid/invalid identifiers, timestamps, versions and sequences;
- every allowed and forbidden Task transition;
- terminal immutability and stale revision;
- immutable ownership scope;
- valid Plan creation and monotonic activation;
- missing, duplicate, self-referential and cyclic dependencies;
- deterministic topological ordering;
- Step prerequisite enforcement;
- required versus optional Step outcome;
- Attempt numbering, binding and legal transitions;
- TaskEvent sequence, schema, actor, correlation and causation validation;
- JSON-safe payload bounds and unsupported values;
- success denied until every required postcondition is verified;
- partial-success/cancellation reconciliation rules;
- input objects unchanged after each operation.

CI changes:
1. npm workspace install/lockfile recognizes the package;
2. dedicated package typecheck, tests and build;
3. existing repository-wide typecheck, unit tests, lint and production build;
4. existing SQL migration/security/concurrency suite remains unchanged and passes;
5. deterministic architecture-boundary check rejects imports/references to Supabase, Next.js, React, provider SDKs, database clients, filesystem/network APIs, packages/orchestrator, Finance and Local Agent.

No database migration is expected or permitted in WP-17.1.

## 10. Non-goals and safety boundaries

- No database tables, SQL migration, RLS, API route or direct browser exposure.
- No worker, queue, scheduler, lease, outbox, persistence or distributed lock.
- No AI provider, model routing, Agent Registry or prompt execution.
- No Policy Engine, Permission Grant or Approval service implementation; only compatible lifecycle contracts.
- No Tool Gateway or actual tool invocation.
- No Account/Workspace/Identity schema or ownership backfill.
- No Project, Finance, wallet, payment, refund, FOL settlement or billing integration.
- No use/modification of Internal Admin tasks or historical agent_executions.
- No change to legacy packages/orchestrator behavior.
- No Device Registry, Local Agent, desktop OS selection or Computer Use.
- No external infrastructure, credentials, provider activation or production deployment.
- No modification to ecosystem-v1.

## 11. Implementation sequence after approval

1. Recheck branch HEAD and ensure only the two agreed branches exist.
2. Create workspace package and strict TypeScript configuration.
3. Implement primitives, errors and immutable Task aggregate.
4. Implement Task state machine and event envelope.
5. Implement immutable Plan graph and deterministic dependency validation.
6. Implement Step and Attempt state machines.
7. Implement outcome evaluation and required-postcondition gate.
8. Add dedicated tests for every invariant and negative path.
9. Update package-lock and CI with explicit package checks and architecture-boundary test.
10. Run dedicated tests and full repository CI; inspect failed logs.
11. Fix regressions without widening scope and repeat full CI.
12. Add implementation/CI acceptance record and update master remediation plan.

## 12. Acceptance criteria

WP-17.1 is accepted only when:
- package builds with strict TypeScript and has no runtime dependencies;
- all domain operations are pure, immutable and deterministic;
- state machines match approved WP-16.2 vocabulary;
- Plan graph validation is cycle-safe and deterministic;
- Task success is impossible without all required verified postconditions;
- idempotency/revision/event-sequence contracts are explicit;
- package has no persistence, provider, UI, network, filesystem or legacy orchestrator dependency;
- dedicated tests, architecture-boundary check and full CI pass;
- existing application, finance, SQL and provisioning regression suites remain green.

**Next work package after acceptance:** WP-17.2 — durable Task Runtime design: additive persistence, transactional event append, idempotency constraints, authenticated application APIs, lease/recovery protocol, concurrency tests and rollback plan. WP-17.2 requires its own review before migrations or application routes are written.
