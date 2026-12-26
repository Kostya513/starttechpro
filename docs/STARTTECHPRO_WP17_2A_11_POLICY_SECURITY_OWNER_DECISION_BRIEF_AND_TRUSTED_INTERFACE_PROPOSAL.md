# WP-17.2A.11 — Policy & Security Owner Decision Brief and Trusted Interface Proposal

Status: **non-binding architecture proposal; owner decision and implementation authorization remain open**
Branch: `connector/architecture-foundation`
Baseline HEAD verified before creation: `b82dd0bfef1c158749bee724d36a312536d1a6c8`
Inputs:
- `docs/STARTTECHPRO_WP17_2A_9_POLICY_SECURITY_CROSS_DOMAIN_OWNER_DECISION_REGISTER.md`
- `docs/STARTTECHPRO_WP17_2A_10_POLICY_SECURITY_IMPLEMENTATION_BOUNDARY_FEASIBILITY_AUDIT.md`
- `docs/STARTTECHPRO_WP17_2A_7_NORMATIVE_CAPABILITY_RESOURCE_AUTHORIZATION_MODEL.md`

## 1. Purpose

Turn D-09.1 through D-09.4 into a reviewable decision brief and a technology-neutral trusted-interface proposal. This document does not select the physical implementation owner on behalf of the architecture owner and does not authorize code, package, service, schema or runtime work.

## 2. Decision requested: one logical owner, explicit physical boundary

The accepted architecture already requires one logical Policy & Security authority for Permission Grants, Policy Decisions, Action Approvals, revocation and execution-authorization evidence. The source audit did not identify an existing checked-in application or package that currently provides that authority to all consumers.

Three choices are kept distinct:

| Option | Description | Assessment |
|---|---|---|
| A — existing owner | Designate an existing app/package only if its authority, dependency direction, trusted server composition and cross-app availability can be demonstrated without circular dependencies or duplicated policy. | Not supported by the inspected current source as-is. A future refactor could change this assessment, but requires evidence and a separate decision. |
| B — separately governed shared boundary | Establish one shared Policy & Security bounded context with a narrow server-side interface. It may initially be a logical module/package boundary; deployment topology is a later independent decision. | Recommended for owner review because it preserves one authority and supports multiple consumers. It does **not** imply immediate package creation or a microservice. |
| C — another governed owner | Identify an existing platform/service outside the inspected source tree that is already authorized and capable of serving all consumers. | Viable only with concrete evidence of ownership, security controls, lifecycle, availability and integration contract. |

### Recommendation

Prefer Option B **as the target logical ownership boundary**, subject to explicit owner acceptance. Do not decide package name, database location, deployment model or provider at this stage. If the owner selects A or C, require evidence that it can satisfy the same contract and invariants.

## 3. Proposed responsibility contract

Policy & Security is the authority for:
- evaluating capability grants and policy constraints for a specific actor, action and resource;
- creating and maintaining Action Approval records and their lifecycle;
- enforcing separation of duties and approver eligibility;
- validating exact-action binding and policy freshness;
- managing revocation, expiry, one-time execution claims and replay resistance;
- issuing minimal, short-lived execution authorization evidence;
- recording security decisions and immutable audit evidence.

It is not the owner of:
- Principal authentication or Principal lifecycle (Identity);
- Account or Workspace membership and ownership (shared Identity/Account/Workspace foundation);
- Project lifecycle or Project data (Project domain);
- Task, Plan, Step, Attempt, lease, retry or TaskEvent sequence (Task Runtime);
- money movement, Ledger, payment settlement or refund execution (Finance);
- browser, OS, device or external service side effects (trusted executor/domain adapter).

## 4. Proposed trusted server-side interface

The following is a conceptual contract, not a selected language/API schema.

### 4.1 Evaluate an action

Input must be assembled from trusted server context and authoritative domain resolution, not accepted as caller assertions:

- authenticated actor and authenticated calling-service identity;
- Task and optional Step identity, when the action is Task-bound;
- authoritative resource reference, owning domain and resolved scope;
- canonical action identifier and version;
- canonical, bounded parameter digest (never raw secrets);
- target tool/adapter/executor/device identity where applicable;
- correlation and causation identifiers;
- requested execution mode and risk context.

The authority resolves current grants, lifecycle, policy, approval requirements and relevant resource ownership itself. It must not trust a caller-provided role, scope, `approvalVerified` boolean, policy result or service-role credential as proof of authorization.

### 4.2 Decision result

Return a typed result with:
- allow/deny outcome and stable reason category;
- policy decision identity and revision;
- approval requirement and authoritative approval reference, if applicable;
- exact action-intent digest and binding version;
- bounded validity/expiry;
- evidence provenance and correlation identifiers;
- explicit indication whether a one-time execution claim is still required.

A positive evaluation is not itself permission to execute indefinitely. Missing, stale, mismatched, expired, revoked, contradictory or unverifiable evidence must fail closed.

### 4.3 Claim and revalidate execution

Before dispatch, a trusted executor-facing adapter must obtain a concurrency-safe, one-time claim bound to:
- actor and calling service;
- Task/Step and immutable Plan version;
- action intent digest and action version;
- resource, scope, tool, executor and device/session;
- policy and approval evidence;
- unique execution identity and bounded expiry.

The claim must prevent concurrent duplicate consumption. Immediately before a consequential side effect, the trusted boundary must revalidate conditions that can change (membership/lifecycle, policy revision, approval revocation/expiry, device/session grant and cancellation state). The exact storage/transaction mechanism is deliberately undecided.

### 4.4 Minimal evidence consumed by Task Runtime

Task Runtime should consume only the minimum immutable evidence needed to bind the dispatch and later verify it:
- authorization decision reference and revision;
- approval reference when required;
- action-intent digest/version;
- execution-claim identity;
- actor/service and resource/scope references;
- validity and provenance metadata.

Task Runtime must not become the source of truth for Approval or PolicyDecision records. It must not infer authorization from Task ownership, Workspace role, Agent assignment or a boolean supplied by a worker.

## 5. Trust and dependency direction

Proposed dependency direction:

`Portal / Internal / Orchestrator / Task Runtime / trusted adapters → Policy & Security interface`

Policy & Security may consume authoritative identity, membership, resource and domain facts through narrow trusted ports. It must not reach into application UI modules or become dependent on a particular executor implementation.

- Applications authenticate the human and call the trusted server-side interface.
- Orchestrator coordinates; it cannot mint grants, approvals or execution claims.
- Task Runtime validates evidence references and coordinates lifecycle; it does not own authorization policy.
- Local Agent and Computer Use accept only scoped, expiring, authenticated commands and cannot approve themselves.
- Finance independently authorizes and executes Finance-owned commands. Policy & Security evidence may be an input, never a substitute for Finance's own checks.

No direct client-to-policy privileged call and no agent-supplied authority assertion is permitted.

## 6. Required failure semantics

The interface must distinguish, at minimum:
- unauthenticated or invalid service identity;
- actor/resource/scope not found or not visible;
- missing capability or policy denial;
- approval required, absent, mismatched or invalid;
- approval expired, revoked or already consumed;
- policy or membership evidence stale;
- execution claim conflict/replay;
- device/session not authorized;
- action digest/version mismatch;
- cancellation or revocation observed before dispatch;
- authority unavailable or evidence unverifiable.

Security failures must not silently downgrade to legacy admin allowlists, Task creator status, broad service-role access or worker assertions. Availability failure for a protected action is deny/hold, not allow.

## 7. Required verification before any implementation approval

1. Cross-Principal and cross-Account/Workspace isolation.
2. Actor, resource, action, parameter digest, Task/Step, Plan, tool and device mismatch rejection.
3. Expiry/revocation/policy-revision races at evaluation, claim and pre-dispatch.
4. Concurrent one-time claim attempts produce at most one accepted execution identity.
5. Approval and execution authority are separate; self-approval and conflicts of interest follow explicit policy.
6. Worker, Agent, Local Agent and caller-supplied booleans cannot manufacture authority.
7. Cancellation and revocation before dispatch prevent the side effect; unknown outcomes after dispatch enter reconciliation, never blind retry.
8. Finance operations remain behind Finance-owned authorization, idempotency and reconciliation; generic CONNECTOR roles cannot mutate Ledger.
9. Audit evidence is append-only, attributable to trusted actors/services and contains no plaintext secrets.
10. Policy service unavailability, malformed evidence and unknown versions fail closed.

## 8. Decisions still required

| Decision | Proposed owner | Current state |
|---|---|---|
| D-09.1 — A, B or C; name logical and physical owner | Architecture owner | OPEN |
| D-09.2 — authoritative records, lifecycle, revision and revocation model | Policy & Security owner + Identity foundation owner | OPEN |
| D-09.3 — service identity, interface contract and failure semantics | Policy & Security owner + application owners | OPEN |
| D-09.4 — minimal Task Runtime evidence and revalidation points | Policy & Security + Task Runtime owners | OPEN |
| D-09.5 — Finance command allowlist and Finance authorization integration | Finance owner | OPEN |
| D-09.7 — canonical event vocabulary and transaction ordering | Task Runtime + relevant domain owners | OPEN |
| D-09.8 — deployed catalog evidence | Authorized operator + architecture owner | BLOCKED pending operator export |

No decision becomes accepted merely by appearing in this proposal. Owner decisions must be recorded explicitly with scope and rationale.

## 9. Explicit exclusions

This proposal authorizes no:
- new package, service, endpoint, API, database table, schema or physical owner designation;
- SQL/DDL, migration, RLS, persistence, queue, outbox, worker, lease or runtime changes;
- Approval or PolicyDecision implementation or TaskEvent vocabulary changes;
- Supabase/live database connection, credentials or queries by ChatGPT;
- Yandex or other provider/resource connection;
- Financial Core/Ledger changes;
- deployment, production activation or changes to `ecosystem-v1`.

WP-17.2B remains blocked until WP-17.2A.8 deployed-catalog reconciliation is complete and a separate implementation authorization is granted. This document is design-only and does not close WP-17.2A.
