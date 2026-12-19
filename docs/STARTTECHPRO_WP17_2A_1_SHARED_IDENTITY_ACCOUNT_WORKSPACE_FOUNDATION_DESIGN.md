# WP-17.2A.1 — Shared Ecosystem Identity, Account & Workspace Foundation Design

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-17.2A.1  
**Status:** ACCEPTED AND BINDING ARCHITECTURE BASELINE — physical schema and implementation remain separately gated  
**Branch:** `connector/architecture-foundation`  
**Baseline:** WP-17.2A repository-source audit at `25d597254b66a6924d84ce3bdc7657c2fe85fab6`  
**Depends on:** accepted WP-16.2; WP-17.2 design; verified target-database catalog before physical schema work  
**Scope:** canonical Principal-to-Account-to-Workspace ownership, membership semantics, lifecycle, Project compatibility, backfill, authorization, RLS, migration and rollback design  
**Explicitly excluded:** SQL migrations, application changes, live database access or mutation, data backfill, billing changes, provider selection, deployment and changes to `ecosystem-v1`

## 1. Decision summary

StartTechPro requires one ecosystem-wide ownership model. CONNECTOR consumes it; it does not own a parallel identity, Account or Workspace system.

Recommended canonical model:

- **Principal** — authenticated human/service actor identity. During the current transition, the canonical human Principal identifier remains `auth.users.id`. Do not create a second Principal table unless a later cross-provider identity design proves it necessary.
- **Account** — ownership, commercial and administrative boundary. Types: `personal` and `organization`.
- **AccountMembership** — explicit relationship between a Principal and an Account, including role and lifecycle state.
- **Workspace** — collaboration and operational scope owned by exactly one Account.
- **WorkspaceMembership** — explicit relationship between a Principal and a Workspace, with a workspace-specific role and lifecycle state.
- **ProjectScopeBinding** — additive mapping from an existing legacy Project to one Account and, initially, one Workspace. It does not replace legacy Project ownership or authorize access by itself.

The proposed physical names remain provisional until the live catalog and full repository search establish that no equivalent canonical records exist.

## 2. Domain invariants

### 2.1 Principal

1. A Principal is an actor, not an Account.
2. Human identity is resolved from the authenticated server session; caller-supplied Principal IDs are never authority.
3. Existing references to `auth.users.id`, `projects.user_id`, wallets, payments and other legacy ownership columns are preserved.
4. Principal lifecycle (active, suspended, closure pending/closed as defined by the existing lifecycle domain) remains separate from Account and Workspace lifecycle.
5. A Principal may belong to multiple Accounts in the future, but the initial backfill creates exactly one Personal Account for every eligible existing Principal.

### 2.2 Account

Proposed fields at the logical level:

- immutable stable ID;
- type: Personal or Organization;
- lifecycle state;
- display/legal identity references as appropriate (not an authorization source);
- creator Principal reference;
- designated primary/owner Principal reference where applicable;
- created/updated timestamps and version.

Invariants:

- Account type is immutable after creation; conversion between Personal and Organization is a separately designed operation, not a type update.
- A Personal Account has exactly one designated primary Principal and exactly one active membership for that Principal with the owner role.
- A Principal has at most one Personal Account. The database design must enforce this under concurrency, not only in application code.
- An Organization Account has one or more active owner Principals; ownership transfer must be transactional and cannot leave the organization without an owner.
- Account suspension/closure blocks new access and execution. Historical records remain governed by retention and legal-hold policy.
- Account membership is never inferred from email domain, invitation delivery, project attribution or possession of an identifier.

### 2.3 AccountMembership

Logical attributes:

- Account ID + Principal ID;
- role;
- membership state (invited, active, suspended, revoked; final vocabulary to be normalized);
- invitation/acceptance provenance where applicable;
- granted-by/revoked-by actor references;
- timestamps and optimistic revision.

Recommended uniqueness: one membership record per `(account_id, principal_id)`, with lifecycle changes applied to that record or through an immutable membership-event history. Re-invitation must not create parallel active memberships.

Proposed Account roles:

| Role | Authority |
|---|---|
| owner | Account governance, owner transfer, membership and Account lifecycle administration |
| admin | Manage ordinary Account settings and memberships within policy; cannot transfer ownership or bypass owner-only controls |
| billing_manager | Request/view permitted billing operations through the existing Finance boundary; does not gain financial mutation authority |
| member | Baseline Account participation and ability to request Workspace membership |

Roles are not interchangeable with Workspace roles. A role grants only the explicitly defined capabilities in the policy layer. No role grants access to every Workspace's content merely by being an Account member.

### 2.4 Workspace

Logical attributes:

- immutable ID;
- owning Account ID (mandatory);
- name/slug;
- lifecycle state;
- default marker;
- creator Principal;
- timestamps and revision.

Invariants:

- Every Workspace belongs to exactly one Account for its entire lifetime.
- A Workspace cannot be moved between Accounts by changing its owner FK. A cross-Account move, if ever supported, is a controlled resource-transfer workflow.
- Every Account has exactly one active default Workspace after its creation transaction completes.
- Default Workspace uniqueness is enforced per Account. Creation of Account + default Workspace is atomic, or the Account remains in a non-operational provisioning state until the default Workspace is established.
- The default Workspace is not a global/public workspace and does not imply access for every Account member.

### 2.5 WorkspaceMembership — recommended independent membership

**Recommendation: explicit, independent Workspace membership; do not silently inherit content access from Account membership.**

- Account membership is a prerequisite for Workspace membership.
- A Principal may be an Account member without being a member of every Workspace.
- Workspace membership must always reference a Principal who has an active membership in the Workspace's owning Account.
- Revoking or suspending Account membership invalidates all Workspace access immediately, even if stale Workspace membership rows remain for audit/reconciliation.
- Workspace membership revocation immediately blocks Workspace-scoped reads and actions.
- Account owner/admin may administer Workspace membership as an administrative capability, but does not automatically receive Workspace content access unless separately enrolled in that Workspace.
- The Personal Account primary Principal is automatically an owner member of its default Workspace. Additional Personal Account Workspaces require explicit membership rows, even if the primary Principal is granted owner membership during Workspace creation.

Proposed Workspace roles:

| Role | Authority |
|---|---|
| owner | Workspace lifecycle and membership administration; content access |
| admin | Workspace settings and membership administration within policy; content access |
| editor | Create and modify authorized Workspace resources |
| contributor | Create assigned/permitted resources; restricted modification |
| viewer | Read authorized Workspace resources |

Actual resource permissions remain policy-controlled. These role labels are not a substitute for action-level authorization, approvals or audit.

## 3. Lifecycle and transaction boundaries

### 3.1 Account creation

One trusted server-side transaction or durable provisioning workflow:

1. authenticate and resolve the Principal;
2. validate Principal lifecycle and eligibility;
3. create Account;
4. create the initial owner AccountMembership;
5. create the default Workspace;
6. create the primary WorkspaceMembership with owner role;
7. append auditable lifecycle evidence;
8. commit the complete ownership foundation.

No partially initialized Account may be treated as operational. If the database cannot create the complete set atomically, use an explicit `provisioning` state and an idempotent reconciler; never expose a half-created Account as active.

### 3.2 Organization creation and invitations

- Organization Account creation requires a verified actor and explicit creation authorization.
- Inviting a Principal does not create membership authority.
- Membership becomes active only after a verified acceptance/administrative action according to the invitation policy.
- No email-domain auto-join.
- Initial Organization Account must have at least one active owner.
- Owner transfer, last-owner protection, invitation expiry, revocation and concurrent acceptance must be transactional and race-tested.

### 3.3 Workspace lifecycle

- Workspace creation creates its initial owner membership atomically.
- Suspension blocks new access and execution; it does not delete content.
- Archive is a lifecycle state, not deletion.
- Deletion/purge is a separate retention-governed workflow and must reconcile Projects, artifacts, Tasks, legal holds and account closure.

## 4. Legacy Project compatibility

Existing `projects.user_id → auth.users.id` remains intact and authoritative during transition.

Recommended additive mapping: one binding per Project initially:

- `project_id` unique;
- `account_id`;
- `workspace_id`;
- provenance/status (for example, legacy-derived, verified, disputed);
- created/updated timestamps and migration version.

Required invariants:

1. Workspace's Account must equal the binding's Account.
2. A Project cannot receive multiple active Account/Workspace bindings in the first migration.
3. Binding creation does not rewrite `projects.user_id`.
4. Binding creation does not grant access to new Account members.
5. Existing Project authorization continues to require the legacy owner check until a separately accepted dual-authorization phase proves parity.
6. A Principal-to-Personal-Account backfill must not automatically imply that every legacy Project is fully migrated; each binding must be reconciled against its existing owner and lifecycle.
7. Project transfer, shared Projects and multi-Workspace Projects remain unsupported until separately designed and approved.

For the initial backfill, the safest deterministic mapping is the legacy Project owner's Personal Account and that Account's default Workspace. This is a migration candidate, not permission to bulk-bind rows without dry-run reports and conflict checks.

## 5. Principal-to-Personal-Account backfill

The backfill is a resumable data migration, not an account-creation side effect hidden in a login route.

### 5.1 Eligibility and mapping

- Enumerate Auth Principals from the verified target catalog.
- Preserve the exact existing Principal ID.
- Define explicit treatment for active, suspended, closure-pending, closed, deleted/anonymized and otherwise inconsistent Principals.
- Eligible Principals receive exactly one Personal Account, one owner AccountMembership, one default Workspace and one owner WorkspaceMembership.
- Non-eligible or ambiguous records are reported and quarantined for reconciliation; never silently skipped or granted active access.

### 5.2 Determinism and idempotency

- Use stable deterministic mapping or a durable mapping receipt keyed by Principal ID.
- Unique constraints prevent duplicate Personal Accounts and memberships under concurrent runs.
- Each phase is safe to rerun after interruption.
- Existing rows are verified before insert; conflicting ownership is an error requiring reconciliation, not an upsert that overwrites data.
- The backfill emits counts and opaque identifiers only; no secrets or unnecessary personal data in logs.

### 5.3 Required dry-run report

Before writes, produce:
- total Principal count by lifecycle state;
- eligible/ineligible counts and reasons;
- existing equivalent Account/Workspace matches, if any;
- duplicate and orphan detection;
- predicted Account, membership and Workspace counts;
- Project mapping counts and conflicts;
- constraint violations and unresolved rows;
- expected runtime and lock/transaction impact.

No live counts can be stated until an authorized catalog/data snapshot is available.

## 6. Authorization and RLS model

Authorization is evaluated in the trusted application boundary and reinforced by database constraints/RLS.

For each operation:

1. resolve Principal from authenticated server context;
2. verify Principal lifecycle;
3. resolve active AccountMembership for the requested Account;
4. if Workspace-scoped, resolve active WorkspaceMembership and verify the Workspace's Account matches;
5. evaluate action/resource policy, approval and relevant domain constraints;
6. execute a narrow operation with server-derived actor and scope.

Security rules:

- Account/Workspace IDs supplied by a client are resource selectors only, never proof of membership.
- No client-supplied Principal ID, role, owner flag or membership state is trusted.
- No implicit Workspace access from Account membership.
- Revocation/suspension is checked on every sensitive operation; long-lived tokens must not preserve stale membership authority.
- RLS is defense in depth, not the only authorization boundary.
- New tenant-bearing tables require RLS and negative cross-tenant tests before any route can use them.
- Browser/anon roles receive no direct mutation rights over memberships, ownership, lifecycle or privileged audit evidence.
- SECURITY DEFINER functions, if unavoidable, require pinned search_path, explicit owner/grants, minimal inputs and direct negative-call tests.
- Local Agent/device identity is not a human Principal and receives only device-scoped, short-lived, task-bound capabilities. It never receives service-role database access.

### 6.1 Membership consistency constraints

The eventual physical design should enforce, where supported:

- unique AccountMembership per Account + Principal;
- unique WorkspaceMembership per Workspace + Principal;
- composite FK proving Workspace belongs to the same Account as the membership context;
- composite FK proving Workspace member has an AccountMembership in that same Account;
- unique Personal Account per primary Principal;
- exactly one default Workspace per Account;
- owner-presence invariants for Personal and Organization Accounts;
- no cross-Account Project/Workspace binding.

Some cross-row invariants (especially “at least one active owner”) may require a narrow transactional function/trigger or deferred constraint strategy. They must be tested under concurrent revoke/transfer, not approximated by a UI rule.

## 7. Billing and financial boundary

Account is an ecosystem ownership concept, not a replacement for existing Finance or Billing aggregates.

- Existing wallets, wallet transactions, payments, subscriptions, refunds and Financial Obligation Ledger retain their current source-of-truth semantics.
- Do not infer Account billing ownership from the new AccountMembership model.
- Do not move balances, payment history, subscriptions, partner commissions or obligations during this backfill.
- No new wallet, ledger, settlement path or direct financial write is introduced.
- Billing's future relationship to Personal/Organization Accounts requires a separate domain decision and migration package.
- A billing_manager role can request permitted Finance operations but cannot mutate financial records directly.

## 8. Migration sequence and rollback

Physical implementation is gated on an authorized live read-only catalog snapshot and explicit approval of this design.

Proposed stages:

1. **Catalog reconciliation:** compare live schemas, constraints, indexes, policies, grants, triggers, functions, migration history and Auth mapping with repository migrations; document drift.
2. **Schema finalization:** resolve names, key types, role/state vocabularies, FK strategy, owner invariants and indexes against actual schema.
3. **Additive foundation migration:** create shared Account, membership and Workspace records without editing historical migrations.
4. **Security foundation:** enable RLS, minimal grants and narrow transactional operations; test cross-tenant denial before application use.
5. **Dry-run backfill:** report eligibility, counts, duplicates, orphans, Project conflicts and expected changes; no writes.
6. **Backfill execution:** resumable batches with durable checkpoints and per-Principal idempotency; only after separate authorization.
7. **Reconciliation:** prove one Personal Account per eligible Principal, one default Workspace per Account, valid memberships and no legacy ownership drift.
8. **Project mapping:** separately dry-run and then authorize additive ProjectScopeBinding population.
9. **Application adoption:** separately plan authenticated adapters and parity tests. Existing legacy authorization remains active until acceptance.
10. **Runtime unblocking:** only after Account/Workspace physical ownership is accepted and verified, return to WP-17.2 runtime schema finalization.

Rollback/disable strategy:

- Before backfill, additive schema can be left unused or disabled without touching legacy data.
- After backfill, do not delete ownership rows blindly. Disable new readers/writers, preserve mapping/evidence, and reconcile forward or use a reviewed compensating migration.
- Never reverse by rewriting or deleting legacy `user_id`, wallet, payment, subscription or Project ownership.
- Every phase has pre/post counts, checksums or deterministic reconciliation queries and a documented stop condition.
- Live rollback is not authorized by this design.

## 9. Acceptance and verification matrix

| Area | Positive evidence | Negative / concurrency evidence |
|---|---|---|
| Personal Account | one complete Account/Workspace foundation per eligible Principal | concurrent rerun cannot duplicate Personal Account or default Workspace |
| Organization | multiple Principals can join with explicit acceptance | no email-domain auto-join; last active owner cannot be revoked |
| Account roles | only defined Account capabilities succeed | member/billing_manager cannot perform owner-only operations |
| Workspace isolation | active Workspace member accesses scoped resource | Account member without Workspace membership is denied |
| Revocation | membership revocation blocks next operation | stale token/session and racing request cannot preserve revoked authority |
| Workspace ownership | Workspace remains within one Account | cross-Account reassignment/FK mismatch rejected |
| Project compatibility | legacy owner retains access after mapping | unrelated Account member gains no access from mapping |
| Backfill | rerun resumes and reconciles same mapping | conflicting Principal/Account mapping is quarantined, not overwritten |
| Lifecycle | suspended/closed Principal or Account is denied | partial provisioning cannot become active |
| RLS | intended trusted operation works | anon/authenticated direct mutation and cross-tenant read denied |
| Finance | existing financial tests and ownership remain unchanged | no new balance/settlement/ledger mutation path |
| Regression | existing Auth, Project, Admin Task, Finance and CONNECTOR unit suites pass | no changes to legacy Admin `tasks`, `agent_executions` or `ecosystem-v1` |

Concurrency tests must use independent database sessions. Sequential unit tests are not sufficient for uniqueness, last-owner protection, default Workspace creation, revocation and backfill races.

## 10. Open decisions submitted for explicit approval

Historical decision snapshot — the following recommendations were subsequently accepted and are now binding under the acceptance record below:

1. **Workspace membership:** independent explicit membership (recommended) rather than automatic access inherited from Account membership.
2. **Account roles:** owner, admin, billing_manager, member; exact capabilities to be mapped to policy actions.
3. **Workspace roles:** owner, admin, editor, contributor, viewer; exact capabilities to be mapped to policy actions.
4. **Default Workspace:** exactly one per Account, created with Account provisioning; no global or shared default Workspace.
5. **Project mapping:** one Account + one Workspace binding per legacy Project in the first transition; no multi-Workspace Project support.
6. **Personal Account owner:** exactly one designated primary Principal, automatically owner of its default Workspace.
7. **Organization ownership:** at least one active owner at all times; transactional transfer/revocation protection.
8. **Billing:** remains Principal/legacy-domain-owned for now; Account billing is a separate future decision.

## 11. Exit criteria and current disposition

The logical WP-17.2A.1 design is accepted. It is not a physical-schema or implementation approval.

Still blocked:
- actual deployed database catalog verification;
- final physical names/types/constraints/RLS;
- SQL migration authoring;
- Personal Account backfill;
- Project scope population;
- application authorization adoption;
- WP-17.2 runtime persistence.

No SQL, application code, live database, financial record, provider, external infrastructure or production environment is modified by this design package.

**Historical decision request:** the eight decisions in Section 10 have since been accepted and are binding. This superseding status is recorded below; physical design and implementation remain separate authorization gates.


## 12. Final acceptance and supersession reconciliation — 2026-12-19

The eight foundational decisions in Section 10 are **ACCEPTED AND BINDING**. The original recommendation language and decision request are retained as historical process context only; they are not pending decisions.

The accepted decisions are:
1. Explicit independent Workspace membership; Account membership does not automatically grant Workspace content access.
2. Account roles: owner, admin, billing_manager, member.
3. Workspace roles: owner, admin, editor, contributor, viewer.
4. Exactly one default Workspace per Account.
5. At the first transition stage, at most one Account and one Workspace binding per legacy Project.
6. Exactly one designated primary Principal for each Personal Account; that Principal is Account owner and default Workspace owner.
7. Every Organization Account retains at least one active owner.
8. Finance remains under existing legacy/domain ownership; Account billing is a separate future decision.

These decisions are read together with accepted D-01—D-08 (WP-17.2A.5), the accepted lifecycle baseline (WP-17.2A.6), and the normative capability/resource authorization baseline (WP-17.2A.7).

Physical schema details remain blocked pending authorized catalog evidence and separate design/implementation approval. This document does not authorize SQL/DDL, migrations, backfill, application enforcement, live database access or mutation, Finance changes, provider activation, Local Agent/Computer Use activation, deployment or changes to ecosystem-v1.
