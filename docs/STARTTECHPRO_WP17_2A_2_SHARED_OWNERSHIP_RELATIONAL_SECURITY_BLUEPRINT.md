# WP-17.2A.2 — Shared Ownership Relational Model & Security Blueprint

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-17.2A.2  
**Status:** ACCEPTED LOGICAL OWNERSHIP/SECURITY DESIGN BASELINE — physical schema and implementation separately gated  
**Branch:** `connector/architecture-foundation`  
**Baseline:** WP-17.2A.1 at `79e225f65a9d71fd546ad6164415be1b38900122`  
**Scope:** logical records, relationships, security invariants, authorization predicates, migration preconditions and test contracts; physical mappings remain catalog-dependent  
**Excluded:** DDL, migrations, application routes, live database access/mutation, backfill execution, Finance changes, deployment and changes to `ecosystem-v1`

## 1. Purpose and evidence boundary

WP-17.2A.1 defines the domain rules. This document translates those rules into a reviewable logical relational model without pretending that the target database catalog is known.

Repository evidence confirms that the current human Principal is `auth.users.id`, that `principal_lifecycle.principal_id` references it, and that legacy business records such as Projects remain Principal-owned. The checked-in migration set does not currently define the canonical Account, AccountMembership, Workspace, WorkspaceMembership or ProjectScopeBinding records.

The source audit is not a live database catalog. Therefore all table names, column names, key types, FK actions, indexes and RLS policies below are proposals. They must be reconciled with an authorized, read-only catalog snapshot before physical SQL is authored.

## 2. Proposed logical relation map

```text
auth.users
    │ 1
    │
    ├── 0..1 Personal Account (unique primary Principal)
    │          │ 1
    │          ├── N AccountMembership ─── Principal
    │          │
    │          └── N Workspace
    │                    │ 1
    │                    └── N WorkspaceMembership ─── Principal
    │
    └── legacy ownership remains in existing user_id columns

projects ── 0..1 ProjectScopeBinding ── Account + Workspace
                    (additive; never grants access by itself)
```

CONNECTOR runtime records will later reference the same Account and Workspace IDs. They must not create a second ownership namespace.

## 3. Proposed logical records

### 3.1 accounts

| Attribute | Proposed meaning | Rule |
|---|---|---|
| id | Stable Account identifier | Immutable PK |
| account_type | `personal` or `organization` | Immutable after creation |
| lifecycle_state | `provisioning`, `active`, `suspended`, `closing`, `closed` | Exact vocabulary requires lifecycle review |
| primary_principal_id | Designated primary Principal for Personal Account | Required for Personal; null for Organization |
| created_by_principal_id | Authenticated creator | Server-derived |
| display_name | Presentation label | Never authorization evidence |
| revision | Optimistic concurrency version | Monotonically increasing |
| created_at / updated_at | Audit timestamps | UTC timestamptz after catalog validation |

Required uniqueness: at most one Personal Account per `primary_principal_id`. A partial unique index is a candidate physical mechanism; final expression depends on the chosen state/type model.

The Account row must not store a client-selected owner or trust a profile/email value as identity proof.

### 3.2 account_memberships

| Attribute | Proposed meaning | Rule |
|---|---|---|
| id | Stable membership record ID | PK |
| account_id | Parent Account | Required FK |
| principal_id | Member Principal | Required FK to canonical Principal |
| role | `owner`, `admin`, `billing_manager`, `member` | Policy-mapped enum/check |
| state | `invited`, `active`, `suspended`, `revoked` | State machine |
| invited_by_principal_id | Inviter | Server-derived, nullable for initial owner |
| accepted_at / revoked_at | Lifecycle timestamps | Consistent with state |
| revision | Optimistic concurrency version | Monotonic |

Required uniqueness: one durable membership identity per `(account_id, principal_id)`. Re-invitation reactivates or creates a new event/history entry; it must not create a second active membership row.

An append-only membership event record is recommended for security-sensitive history, but its exact event schema and retention policy remain a separate physical design decision.

### 3.3 workspaces

| Attribute | Proposed meaning | Rule |
|---|---|---|
| id | Stable Workspace identifier | PK |
| account_id | Sole owning Account | Required and immutable |
| name / slug | Workspace display and routing | Uniqueness scoped to Account |
| lifecycle_state | `provisioning`, `active`, `suspended`, `archived` | State machine |
| is_default | Account's default Workspace marker | Exactly one active default per operational Account |
| created_by_principal_id | Creator | Server-derived |
| revision | Optimistic concurrency version | Monotonic |

Candidate unique key: `(id, account_id)`, enabling composite FKs that prove the Workspace belongs to the same Account as a membership or scope binding.

Candidate default uniqueness: one active `is_default = true` Workspace per Account. The “at least one default” condition is cross-row and must be enforced by the Account provisioning/repair transaction, not a simple CHECK constraint.

### 3.4 workspace_memberships

| Attribute | Proposed meaning | Rule |
|---|---|---|
| id | Stable membership record ID | PK |
| account_id | Denormalized owning Account for composite integrity | Must match Workspace.account_id |
| workspace_id | Workspace | Required FK |
| principal_id | Member Principal | Required FK |
| role | `owner`, `admin`, `editor`, `contributor`, `viewer` | Policy-mapped enum/check |
| state | `active`, `suspended`, `revoked` | State machine |
| granted_by_principal_id | Granting actor | Server-derived |
| revision | Optimistic concurrency version | Monotonic |

Required uniqueness: one durable membership identity per `(workspace_id, principal_id)`.

The final physical design should use composite FK constraints to prove both:
- `(workspace_id, account_id)` identifies the same Workspace/Account pair;
- `(account_id, principal_id)` identifies an AccountMembership for the same Principal.

This prevents a Workspace membership from being attached to a Workspace in one Account while relying on an AccountMembership in another Account.

### 3.5 project_scope_bindings

| Attribute | Proposed meaning | Rule |
|---|---|---|
| id | Stable binding ID | PK |
| project_id | Existing Project | Unique FK; one binding in initial transition |
| account_id | Target Account | Required FK |
| workspace_id | Target Workspace | Required composite FK with account_id |
| mapping_source | `legacy_personal_owner`, `verified_manual`, later approved sources | Provenance |
| mapping_state | `candidate`, `verified`, `disputed`, `revoked` | Explicit lifecycle |
| verified_by_principal_id | Verifying actor | Required for manual verification |
| verified_at | Verification timestamp | Required for verified state |
| created_at | Mapping creation | Audit |

Critical rule: this mapping is metadata for gradual adoption; it is not an authorization grant. Legacy Project authorization remains authoritative until a separately approved dual-authorization migration proves parity.

**Backfill refinement:** automatically map a legacy Project to a Personal Account only when its existing `projects.user_id` equals that Personal Account's designated primary Principal and all lifecycle checks pass. Do not automatically map a legacy Project into an Organization Account merely because its former owner is a member of that Organization. Organization Project transfer requires a separately authorized transfer decision and audit evidence.

## 4. Relationship and integrity constraints

The physical schema should enforce, where supported:

1. `accounts.primary_principal_id → auth.users.id` with restrictive deletion semantics.
2. `account_memberships.account_id → accounts.id`.
3. `account_memberships.principal_id → auth.users.id` (or the canonical Principal relation, if one is formally introduced later).
4. `workspaces.account_id → accounts.id`.
5. `workspace_memberships` composite references proving Workspace/Account consistency and active or durable AccountMembership identity.
6. `project_scope_bindings.project_id → projects.id`, unique for the first transition.
7. `project_scope_bindings(workspace_id, account_id)` references the matching Workspace/Account pair.
8. One Personal Account per primary Principal.
9. One active default Workspace per operational Account.
10. No Account or Workspace deletion that cascades into legacy Projects or financial records.

Cross-row invariants requiring transactional enforcement:
- Personal Account has exactly one designated primary Principal and corresponding active owner membership.
- Organization Account always retains at least one active owner.
- Workspace creation establishes its initial owner membership atomically.
- Account provisioning establishes its default Workspace before the Account becomes operational.
- Account membership revocation invalidates effective Workspace access even if stale Workspace membership rows remain.
- Owner transfer and last-owner revocation serialize safely under concurrent requests.

Do not rely on a UI check, a non-locking count query or an application-only precondition for any of these invariants.

## 5. Authorization predicates

For a Workspace-scoped read or action, the trusted server boundary must establish all of the following at decision time:

```text
authenticated principal exists
AND principal lifecycle is active
AND account lifecycle is active
AND account_membership(principal, account) is active
AND workspace belongs to account
AND workspace lifecycle is active
AND workspace_membership(principal, workspace) is active
AND requested action is allowed by the policy decision
AND any required approval is valid for the exact action digest
```

Account-level administrative operations may use Account roles without Workspace content access. This is intentional separation: governance authority is not automatically content membership.

Client-supplied Account, Workspace, Principal and role values are selectors/claims only. The server resolves the actor from the authenticated context and validates every scope relation.

RLS must reinforce the same tenant boundaries. It must not make browser-supplied JWT metadata, arbitrary role strings or a caller-selected Principal ID authoritative.

## 6. Lifecycle compatibility

The existing `principal_lifecycle` remains the canonical Principal lifecycle. Account and Workspace lifecycle are separate axes.

Recommended effective-access rule:
- non-active Principal => no sensitive ecosystem access;
- non-active Account => no new Account/Workspace actions;
- non-active AccountMembership => no Account or Workspace access through that membership;
- non-active Workspace => no Workspace-scoped access;
- non-active WorkspaceMembership => no Workspace access.

A Principal closure request must not silently delete or transfer Account, Workspace, Project or Finance ownership. Closure handling must later decide whether ownership transfer, retention, legal hold or suspension is required. The existing closure records remain Principal lifecycle records, not Account records.

## 7. Physical design questions that remain catalog-dependent

Before DDL, verify against the deployed database:
- exact existing schemas, relation names and column types;
- whether any Account/Workspace equivalent exists outside checked-in migrations;
- existing enum/domain names and UUID generation conventions;
- FK actions, indexes, triggers and RLS policies;
- role grants, default privileges and SECURITY DEFINER ownership/search_path;
- existing Auth triggers and Principal lifecycle creation ordering;
- project constraints and all relevant legacy ownership references;
- migration history and drift.

If an approved read-only catalog export is unavailable, this gate remains blocked. CI's local PostgreSQL bootstrap is not evidence of the deployed catalog.

## 8. Required verification contracts

| Test family | Required assertion |
|---|---|
| Personal uniqueness | Concurrent creation cannot create two Personal Accounts for one Principal |
| Provisioning atomicity | No operational Account exists without owner membership and default Workspace |
| Default Workspace | Concurrent create/repair leaves exactly one active default |
| Organization ownership | Concurrent owner revoke/transfer cannot leave zero active owners |
| Membership consistency | Workspace membership cannot reference a different Account's membership |
| Workspace isolation | Account member without Workspace membership is denied content access |
| Revocation | Revoked AccountMembership immediately denies Workspace actions |
| Principal lifecycle | closure_requested/access_restricted/closed states deny protected operations per policy |
| Project compatibility | legacy owner access remains unchanged before adoption |
| Project mapping | mapping alone grants no new Principal access |
| Finance isolation | no wallet/payment/subscription/ledger ownership or balance mutation |
| RLS | anonymous and unauthorized authenticated roles cannot read or mutate another tenant |
| Idempotent backfill | interrupted rerun converges without overwriting conflicting mappings |

Concurrency cases must use independent database sessions and explicit race orchestration. Sequential unit tests are not sufficient.

## 9. Decision register and gates

This blueprint carries forward the eight open decisions in WP-17.2A.1 as **proposals**, not approved decisions:
1. independent explicit Workspace membership;
2. Account role set and capability mapping;
3. Workspace role set and capability mapping;
4. one default Workspace per Account;
5. one Account + one Workspace Project binding in the initial transition;
6. one designated Personal Account primary Principal;
7. at least one active Organization owner;
8. no Account-based billing migration in this package.

Further decisions required before implementation:
- final lifecycle vocabularies and whether membership history is event-sourced or row-state plus append-only audit;
- whether Organization owners automatically receive Workspace owner memberships (recommended: no implicit content access; explicit membership rows);
- whether account administrators may administer Workspace membership without joining its content scope;
- retention/transfer policy for Account/Workspace when a Principal enters closure;
- exact RLS strategy (direct policies vs narrowly scoped helper functions) after catalog inspection.

### Exit criteria

WP-17.2A.2 is complete as a logical design draft. It does not authorize SQL, schema mutation, data backfill or application adoption.

Next gated activity:
1. review/approve the domain decisions;
2. obtain authorized read-only deployed catalog evidence;
3. reconcile physical names, types, constraints and RLS;
4. produce the final migration and security implementation plan;
5. request separate implementation approval.

No live database, application, Finance record, external provider or production environment is modified by this work package.


## 10. Supersession and current acceptance status — 2026-12-19

This document remains the logical relational/security blueprint. Its Sections 9 and the earlier open-decision wording are historical snapshots and must be read together with the later accepted decision records:

- Foundational Identity / Account / Workspace decisions in WP-17.2A.1 are accepted.
- D-01—D-08 in WP-17.2A.5 are accepted and binding.
- WP-17.2A.6 lifecycle model is accepted as the architecture baseline.
- WP-17.2A.7 capability and resource authorization model is accepted as the normative design baseline.
- WP-17.2A.8 records architecture readiness and the remaining deployed-catalog gate.

The accepted lifecycle and authorization models supersede any earlier wording in this blueprint that describes those matters as undecided. This document does not establish physical deployed schema and does not authorize SQL/DDL, migrations, backfill, application enforcement, Finance changes or deployment. Physical design remains blocked until the authorized read-only live catalog is reconciled with checked-in migrations.

## 11. Final acceptance and supersession reconciliation — 2026-12-19

This addendum supersedes the earlier Section 9 wording that described the eight WP-17.2A.1 decisions and the related logical ownership/security choices as proposals or decisions still required before implementation. Those statements were accurate during the original drafting stage but are historical and no longer represent the accepted architecture status.

The following decisions are **ACCEPTED AND BINDING** as the shared ownership architecture baseline:
1. Workspace membership is explicit and independent; Account membership does not automatically grant Workspace content access.
2. Account roles are owner, admin, billing_manager and member.
3. Workspace roles are owner, admin, editor, contributor and viewer.
4. Each Account has exactly one default Workspace.
5. Initial Project transition uses at most one Account and one Workspace binding per legacy Project.
6. Each Personal Account has exactly one designated primary Principal, who is its owner and default Workspace owner.
7. Each Organization Account must retain at least one active owner.
8. Finance ownership and ledger authority remain in the existing financial domain; Account billing is a separate future decision.

The accepted D-01—D-08 decision register, WP-17.2A.6 lifecycle baseline and WP-17.2A.7 normative capability/resource authorization baseline govern the corresponding security, lifecycle and authorization details. WP-17.2A.4 remains historical input, not a competing baseline.

The accepted logical model does **not** settle physical table names, column types, constraints, indexes, RLS policy expressions, grants, trigger/function implementation or backfill mechanics. Those remain subject to deployed-catalog reconciliation. No SQL/DDL, migration, backfill, live database access or mutation, application enforcement, Finance change, provider activation, Local Agent/Computer Use activation, deployment or change to `ecosystem-v1` is authorized by this addendum. WP-17.2B persistence remains blocked until authorized read-only catalog evidence is reconciled and implementation is separately approved.
