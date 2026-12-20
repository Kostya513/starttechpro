# WP-17.1 — Implementation and CI Verification Record

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-17.1 — Ecosystem Runtime pure domain and state-machine foundation  
**Status:** IMPLEMENTED — CI VERIFIED  
**Working branch:** `connector/architecture-foundation`  
**Verified HEAD:** `f1694b4ab46e0d418cf4b0d9b24d165e9bfe977a`  
**Verification run:** GitHub Actions run `50535992182` (CI #786)  
**Verification date:** 2026-12-19

## 1. Disposition

WP-17.1 implementation is complete within its approved pure-domain scope. The package builds, its dedicated type validation and tests pass, repository-wide validation passes, the architecture-boundary check passes, and the isolated PostgreSQL migration/security/financial regression job passes.

This record verifies repository implementation and CI behavior. It does not claim production deployment, live database verification, or a running durable execution service.

## 2. Delivered package

Internal workspace package: `packages/ecosystem-runtime`  
Package name: `@starttechpro/ecosystem-runtime`

Delivered source modules:
- validated primitives and branded identifiers;
- typed domain errors;
- bounded strict JSON value validation and immutable cloning;
- Task aggregate validation and immutable scope;
- Task state machine, optimistic revision checks and active Plan binding;
- ExecutionPlan validation, immutable activation and dependency DAG ordering;
- Step lifecycle and dependency/approval transition gates;
- Attempt lifecycle, Task/Plan/Step binding and sequential ordinals;
- TaskEvent envelope, versioned payload validation and event-intent factories;
- idempotency classification contract;
- outcome evaluation and required-postcondition/reconciliation checks;
- explicit package exports and dedicated regression tests.

The package has no runtime dependencies. TypeScript is strict, targets ES2022 and uses NodeNext module resolution. Build output and declaration generation are verified by CI.

## 3. Verification evidence

CI #786, run ID `50535992182`, commit `f1694b4ab46e0d418cf4b0d9b24d165e9bfe977a`:

### Typecheck, lint and production build — SUCCESS
- Ecosystem Runtime architecture boundary;
- Financial Engine type validation, regression tests and build;
- Financial Ledger type validation and regression tests;
- Ecosystem Runtime type validation, unit tests and build;
- repository-wide TypeScript validation;
- repository-wide unit tests;
- lint;
- production build.

### PostgreSQL migrations and refund integrity — SUCCESS
- ephemeral PostgreSQL 16 CI service;
- checked-in migrations applied in order;
- repository SQL security, lifecycle, integrity and concurrency regression checks.

The PostgreSQL job is an isolated CI test harness. It is not a connection to a deployed Supabase project or a live production database. CI environment values named for Supabase are placeholders used by the existing repository build/test configuration; no Supabase credentials or live endpoint were used by this work.

## 4. Architecture and scope compliance

The implementation remains an internal StartTechPro package and does not create a separate CONNECTOR product or application.

No changes were made to:
- `ecosystem-v1`;
- Finance Engine or Financial Ledger domain behavior;
- existing production database state;
- live Supabase connections or credentials;
- Identity, Account, Workspace or Project physical schema;
- legacy Internal Admin `tasks` or historical `agent_executions`;
- provider integrations, model routing or Tool Gateway;
- Local Agent or Computer Use implementation;
- production deployment or feature activation.

The repository branch inventory at verification contained only:
- `connector/architecture-foundation`;
- `ecosystem-v1`.

## 5. Explicit limitations — not delivered by WP-17.1

The package is a pure in-memory domain layer. It does not yet provide:
- durable database persistence or physical Task/Plan/Step/Attempt/Event tables;
- transactional event append, outbox or idempotency storage/unique constraints;
- queues, schedulers, workers or distributed execution;
- leases, lease renewal, fencing tokens or crash recovery;
- authenticated application APIs or trusted server-side adapters;
- actual Policy Engine, Permission Grant or Action Approval verification;
- AI/provider/model integration or tool execution;
- Local Agent, Computer Use or managed-device execution;
- production observability, deployment or activation.

In particular, the current `approvalVerified` boolean is a domain transition input, not proof of an actual Action Approval or current Policy decision. A future trusted application boundary must verify those facts independently. No caller-supplied identity, membership, role or approval claim is authorization.

## 6. Next work package and blocking gate

WP-17.2 durable Task Runtime design has been documented separately. Its staged implementation gates remain independent and must not be treated as implicitly authorized by this WP-17.1 completion.

WP-17.2A shared Identity/Account/Workspace architecture decisions and authorization/lifecycle baselines have been accepted. The remaining WP-17.2A exit gate is reconciliation of the approved architecture against an authorized, sanitized, read-only export of the deployed database catalog.

That export must be collected by an authorized database operator through an already approved administrative process and supplied as a file. ChatGPT must not connect to Supabase, request credentials, or inspect/mutate a live database. Until the catalog evidence is supplied and reconciled:
- physical shared-ownership schema and migrations remain blocked;
- ownership backfill remains blocked;
- WP-17.2B persistence implementation remains blocked.

No Supabase, Firebase, Yandex Cloud or other new infrastructure connection is authorized by this record. Yandex remains subject to separate research and explicit approval.

## 7. Completion statement

**WP-17.1: complete and CI-verified within its approved pure-domain scope.**

The next safe engineering activity is to maintain the WP-17.2A catalog-evidence gate and, in parallel where useful, continue repository-only design/readiness work that does not require physical schema, live database access, external infrastructure, or feature activation.


## 8. Post-acceptance hardening verification — 2026-12-20

The original WP-17.1 acceptance above remains valid. Subsequent work on the same package was a bounded post-acceptance hardening pass, not an extension of the WP-17.1 implementation scope and not a reason to keep the work package indefinitely open.

The follow-up changes strengthened:
- strict validation of domain input records and collections;
- outcome dependency consistency and required postcondition checks;
- sequential Attempt ordinals and rejection of overlapping active retries;
- cross-aggregate consistency between the current Task, activated Plan, Steps and Attempt history.

Latest verified working-branch HEAD: `6a716a24fa877eababaade16a59bea557beb1a31`.

Latest verification: GitHub Actions CI #814, run `50678733373`, on the exact HEAD above — SUCCESS:
- Typecheck, lint and production build — SUCCESS;
- PostgreSQL migrations and refund integrity — SUCCESS.

The PostgreSQL job ran in the repository's isolated CI test environment; this is not evidence of access to or verification against a deployed database.

### Scope interpretation

WP-17.1 is **COMPLETE** within its approved pure-domain scope. The follow-up checks provide additional regression confidence. They do not deliver durable persistence, atomic cross-aggregate transactions, actual policy/approval enforcement, workers, leases, outbox, recovery, or production execution. Those remain WP-17.2 responsibilities and require their own gates.

The cross-aggregate Attempt validator is a pure consistency check over supplied snapshots. It is not a transactional coordinator and cannot prevent concurrent writers from committing inconsistent states; persistence adapters must enforce those invariants within the WP-17.2 transaction and concurrency model.

## 8. Post-completion canonical-contract conformance audit — 2026-12-21

A targeted read-only source audit compared the implemented `packages/ecosystem-runtime` contracts with the canonical Task lifecycle and event catalog in `docs/CONNECTOR_CANONICAL_DOMAIN_MODEL.md`. This addendum records follow-up gaps; it does not silently expand the original WP-17.1 implementation scope or authorize persistence work.

### 8.1 Confirmed gaps

1. **Missing `waiting_reason` enforcement.** The canonical Task contract requires a non-empty `waiting_reason` whenever a Task enters `waiting` (Canonical Domain Model §4.2). The current `Task` aggregate has no waiting-reason field, `TaskTransition` has no corresponding command field, and `transitionTask` permits transitions to `waiting` without one. The pure-domain contract therefore does not yet enforce this canonical invariant.
2. **Incomplete Task event vocabulary.** `task-event.ts` currently validates only `task.created`, `task.status_changed`, and `task.plan_activated`. The canonical event catalog (§6) also defines planning, approval, queue/start/wait/retry/cancel, Step, replan, verification and terminal lifecycle events. The current package does not provide typed validators/intent builders for that full catalog.
3. **No dedicated Step/Attempt event contract in the package.** The current public exports include Task event contracts, but no corresponding StepEvent or AttemptEvent schemas/builders. Canonical event records allow optional `step_id` and `attempt_id`, so those lifecycle events must be explicitly modeled rather than assumed to be covered by the three current Task event types.

### 8.2 Scope and safety interpretation

- These are verified source-level gaps in the current pure-domain package, not claims about deployed runtime behavior.
- WP-17.1's Task/Plan/Step/Attempt state primitives, validators and consistency checks remain implemented; the above gaps qualify full canonical-contract conformance.
- No persistence, SQL/DDL, database access, provider connection, worker, queue, API route or production activation is implied.
- The `approvalVerified` boolean remains an untrusted domain input, not proof of an Action Approval or current Policy decision, as already stated in §5.
- WP-17.2 persistence must not compensate for missing domain invariants by accepting weaker records or inventing event names.

### 8.3 Required follow-up before durable adapter implementation

1. Extend the pure Task transition contract so entering `waiting` requires a validated, bounded `waiting_reason`, and ensure the reason is represented consistently in the aggregate/event intent.
2. Define versioned typed event contracts for the canonical Task lifecycle, including explicit Step and Attempt lifecycle events; reject unsupported event names and invalid payload/state combinations.
3. Add regression tests for missing/blank/oversized waiting reasons, legal and illegal waiting transitions, event vocabulary coverage, event revision/sequence invariants and Step/Attempt event scope.
4. Re-run package tests, typecheck, lint, production build and the full repository CI.
5. Only after those domain-level gaps are closed, carry the verified contracts into the separately gated WP-17.2 persistence design. This does not waive the WP-17.2A.8 live catalog gate or authorize WP-17.2B.

**Disposition:** WP-17.1 remains complete for its originally implemented pure-domain feature set, but canonical lifecycle/event conformance has outstanding follow-up work. Do not describe the package as fully conformant to the complete canonical event catalog until this addendum's gaps are resolved.
