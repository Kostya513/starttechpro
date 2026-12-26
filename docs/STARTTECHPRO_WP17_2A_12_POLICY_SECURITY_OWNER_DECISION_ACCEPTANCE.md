# WP-17.2A.12 — Policy & Security Logical Ownership Decision Record

Status: **owner decision accepted; logical boundary only**
Branch: `connector/architecture-foundation`
Decision basis: explicit user approval of Option B in the StartTechPro / CONNECTOR conversation.
Pre-commit HEAD verified: `f6a7f1ec8f3ba9bb624ab8e3ef0f145115f6f38f`
Prior proposal: `docs/STARTTECHPRO_WP17_2A_11_POLICY_SECURITY_OWNER_DECISION_BRIEF_AND_TRUSTED_INTERFACE_PROPOSAL.md`

## 1. Accepted decision

Option B is accepted as the target architecture:

**Policy & Security is one shared logical bounded context and the single authority for common CONNECTOR authorization policy and evidence.**

Its logical responsibilities are:
- Permission Grants and capability evaluation;
- Policy Decisions;
- Action Approval records and lifecycle;
- approver eligibility and separation of duties;
- exact-action binding and policy freshness;
- expiry, revocation and one-time execution-claim semantics;
- scoped, short-lived execution authorization evidence;
- attributable security decisions and audit evidence.

This is one logical owner. Consumers must not create competing approval, permission or policy authorities.

## 2. Explicitly not decided

Acceptance of Option B does **not** select or authorize:
- a new package, package name or repository location;
- a standalone microservice or deployment topology;
- a database, schema, table layout, persistence technology or provider;
- API routes, endpoints, transport protocol or public client interface;
- SQL, DDL, migrations, RLS, queues, outbox, workers, leases or runtime implementation;
- a particular physical team/service owner beyond the logical bounded context.

A modular in-process implementation may be evaluated later, but is not approved by this decision. Physical realization is a separate decision after the logical contract and dependency boundaries are accepted.

## 3. Authority boundaries

The accepted logical boundary owns common action authorization evidence, but does not absorb neighboring domains:

- **Identity** owns Principal authentication and Principal lifecycle.
- **Account / Workspace foundation** owns Account and Workspace membership, roles and ownership facts.
- **Project domain** owns Project lifecycle and Project data.
- **Policy & Security** evaluates trusted identity, membership, resource and domain facts and owns common grants, policy decisions, approvals, revocation and execution authorization.
- **Task Runtime** owns Task, Plan, Step, Attempt, leases, retries, cancellation, TaskEvent sequencing and execution lifecycle. It consumes trusted authorization evidence; it does not own Approval or PolicyDecision records.
- **Finance** retains exclusive ownership of money movement, Ledger, payment settlement, refund execution, financial authorization, idempotency and reconciliation. Common Policy & Security evidence cannot replace Finance's own checks.
- **Orchestrator** coordinates work but cannot mint authority or use privileged service credentials as a substitute for authorization.
- **Trusted executors and adapters** perform only scoped, authenticated, expiring and revalidated commands. Agents, workers, devices and Local Agents cannot approve themselves or manufacture authorization evidence.

## 4. Required trust invariants

1. No caller-supplied role, scope, `approvalVerified` boolean, worker assertion or Task ownership claim is authoritative proof of permission.
2. Evaluation uses authenticated actor and calling-service identity plus authoritative resource ownership and scope resolution.
3. Approval is bound to the exact action intent, resource, scope, parameters digest, tool/executor and relevant Task/Step/Plan context.
4. Decision validity and one-time execution claim are separate concerns.
5. Revocation, expiry, policy revision, membership/lifecycle changes and cancellation are revalidated at defined pre-dispatch boundaries.
6. Missing, stale, mismatched, contradictory or unverifiable evidence fails closed.
7. Task Runtime consumes minimal immutable evidence references; it does not become the source of truth for grants or approvals.
8. Finance independently authorizes Finance-owned commands and remains the only authority for financial state transitions.
9. Audit evidence is attributable and append-only, and contains no plaintext secrets.
10. Policy/security unavailability cannot silently downgrade to legacy allowlists, broad service-role access or agent assertions.

## 5. Remaining owner decisions and gates

The Option B logical-owner choice closes only the owner-selection portion of D-09.1.

The following remain open and must be decided before implementation:
- authoritative Policy, Grant, Approval and execution-claim records and lifecycle;
- revision, expiry, revocation, one-time consumption and race semantics;
- trusted service identity and server-side interface contract;
- exact Task Runtime evidence contract and revalidation points;
- canonical event vocabulary and transactional ordering;
- Finance command allowlist and Finance-side authorization integration;
- legacy application transition and compatibility strategy;
- verification and security acceptance criteria.

WP-17.2A.8 remains blocked pending the sanitized read-only deployed-catalog export from an authorized operator. The checked-in migration audit is not a substitute for deployed-catalog reconciliation.

WP-17.2B remains blocked until the WP-17.2A prerequisite gate is satisfied and a separate implementation authorization is granted.

## 6. Scope and repository constraints

This decision record is documentation-only. It authorizes no runtime or schema changes.

The following constraints remain in force:
- work only on `connector/architecture-foundation`;
- never modify or merge `ecosystem-v1`;
- do not connect Supabase, request credentials or query a live database;
- do not connect Yandex or provision external infrastructure;
- do not modify or duplicate Financial Core / Ledger;
- do not create parallel Identity, Account, Workspace, Project, Finance or Task domains;
- do not begin WP-17.2B persistence or production activation.

## 7. Acceptance statement

Option B is accepted as the single logical Policy & Security ownership boundary for CONNECTOR, with physical implementation deliberately deferred.

This record does not close WP-17.2A, does not satisfy the deployed-catalog prerequisite, and does not authorize implementation. Subsequent work must turn the remaining owner decisions into a coherent, testable contract before any separately authorized implementation step.
