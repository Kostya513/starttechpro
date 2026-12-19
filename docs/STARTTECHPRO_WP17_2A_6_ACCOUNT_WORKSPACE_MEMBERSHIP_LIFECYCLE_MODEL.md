# WP-17.2A.6 — Account, Workspace and Membership Lifecycle Model

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-17.2A.6  
**Status:** ACCEPTED LIFECYCLE ARCHITECTURE BASELINE — no physical implementation authorized  
**Branch:** `connector/architecture-foundation`  
**Decision baseline:** WP-17.2A.1 and accepted WP-17.2A.5 D-01—D-08  
**Scope:** define lifecycle vocabulary, invariants, transitions and security effects for shared Account / Workspace / Membership domains  
**Excluded:** SQL/DDL, migrations, live database access or mutation, application enforcement, Finance changes, deployment and changes to `ecosystem-v1`

## 1. Purpose and principles

This document translates accepted ownership and authorization decisions into a lifecycle model suitable for later physical schema design.

The model follows these principles:

1. Lifecycle state is authoritative and server-controlled.
2. Missing, unknown, inconsistent, suspended or revoked states fail closed.
3. Membership administration and content authorization remain separate.
4. Account governance does not imply Workspace content membership.
5. Ownership transfer and last-owner protection are atomic invariants.
6. Principal closure does not cascade-delete business resources.
7. Every security-sensitive transition has an append-only event in the same transaction as the state change.
8. Finance ownership and existing Finance records remain outside this lifecycle model.
9. State transitions are explicit commands, not arbitrary status updates.
10. Physical enum values, columns and constraints remain subject to live catalog reconciliation.

## 2. Principal lifecycle dependency

Principal remains the authenticated identity represented by `auth.users.id` in the current repository model.

Account and Workspace lifecycle decisions must consult the authoritative Principal lifecycle. A Principal that is inactive, suspended, pending closure or closed cannot be treated as an eligible actor or owner merely because a membership row exists.

Recommended authorization precondition:
- authenticated Principal exists;
- Principal lifecycle permits the requested operation;
- Account and Workspace are in states permitting the operation;
- relevant membership is active;
- required capability and policy/approval checks pass.

Principal closure remains a distinct lifecycle. This document does not redefine the Principal closure workflow or its persistence.

## 3. Account lifecycle

### 3.1 Proposed states

| State | Meaning | Authorization effect |
|---|---|---|
| `provisioning` | Account creation transaction is being established | No ordinary user access; only tightly scoped creation workflow |
| `active` | Account is operational | Normal Account governance capabilities may be evaluated |
| `restricted` | Account remains retained but a governance/ownership issue limits operations | Only explicitly permitted recovery, ownership-transfer, audit and support actions |
| `suspended` | Account operations are administratively or security suspended | Deny ordinary operations; permit narrowly defined recovery and audit |
| `closing` | Approved closure workflow is in progress | Deny new work and new memberships; allow required reconciliation and retention operations |
| `closed` | Account is closed and retained according to policy | No ordinary access; limited compliance/audit access only |

State names are logical vocabulary, not approved SQL enum literals.

### 3.2 Core invariants

- An operational Account has exactly one active default Workspace.
- A Personal Account has exactly one designated primary Principal, who is its Owner.
- An Organization Account always has at least one active Owner while operational.
- An Account in `restricted`, `suspended`, `closing` or `closed` cannot accept ordinary new work.
- No Account transition silently deletes Workspace, Project, Finance or CONNECTOR data.
- Account closure cannot complete while critical ownership dependencies remain unresolved, except through an explicitly approved exceptional disposition.
- A state change must be authorized by an actor with the relevant Account governance capability and must emit an audit event.

### 3.3 Proposed transitions

| From | To | Trigger / guard |
|---|---|---|
| none | `provisioning` | Valid Account creation command |
| `provisioning` | `active` | Owner membership and exactly one default Workspace established atomically |
| `provisioning` | `restricted` | Provisioning inconsistency requiring repair |
| `active` | `restricted` | Ownership continuity or governance invariant cannot currently be satisfied |
| `active` | `suspended` | Authorized security / administrative suspension |
| `restricted` | `active` | Invariant restored and authorized reactivation |
| `restricted` | `suspended` | Explicit suspension decision |
| `suspended` | `active` | Suspension lifted after checks |
| `suspended` | `restricted` | Suspension lifted but ownership/governance issue remains |
| `active` | `closing` | Authorized closure request; preconditions checked |
| `restricted` | `closing` | Exceptional closure only after required ownership disposition |
| `closing` | `closed` | All required closure, retention and reconciliation checks complete |
| `closing` | `active` / `restricted` | Closure cancelled or blocked; restore only after invariant checks |

No direct transition from `closed` back to `active` is proposed. Reopening, if ever required, should be a distinct audited recovery process rather than an ordinary status flip.

## 4. Workspace lifecycle

### 4.1 Proposed states

| State | Meaning | Authorization effect |
|---|---|---|
| `provisioning` | Workspace and its initial owner membership are being created | No ordinary content access |
| `active` | Workspace is operational | Explicit active WorkspaceMembership may authorize content capabilities |
| `restricted` | Workspace has a governance or ownership issue | Deny ordinary writes; allow scoped recovery and audit |
| `suspended` | Workspace access is administratively/security suspended | Deny ordinary content operations |
| `archived` | Workspace is retained but no longer operational | Read-only only if explicit archive-read policy and membership allow it |
| `closing` | Workspace closure and resource disposition are in progress | Deny new work; allow controlled reconciliation |
| `closed` | Workspace is closed and retained under policy | No ordinary access |

### 4.2 Core invariants

- Workspace belongs to exactly one Account for its entire lifetime; transfer to another Account is not an ordinary update and is out of scope.
- Workspace content access requires explicit active WorkspaceMembership, regardless of Account role.
- An Account owner/admin can administer Workspace membership as governance, but cannot thereby read Workspace content.
- Workspace Owner role is explicit. It is not inferred from Account Owner.
- The default Workspace must be active for an Account to be operational. Account restriction/suspension may be required if no valid default Workspace remains.
- Archive, suspension and closure do not delete underlying resources or bypass retention.
- Workspace deletion is not a normal lifecycle transition; physical deletion, if ever legally and technically permitted, requires a separate approved retention/disposition workflow.

### 4.3 Proposed transitions

| From | To | Trigger / guard |
|---|---|---|
| none | `provisioning` | Workspace creation within Account provisioning |
| `provisioning` | `active` | Workspace and initial owner membership established atomically |
| `provisioning` | `restricted` | Provisioning inconsistency |
| `active` | `restricted` | Ownership/governance invariant issue |
| `active` | `suspended` | Authorized security/admin suspension |
| `active` | `archived` | Authorized archive command; no prohibited active operations remain |
| `restricted` | `active` | Invariant restored |
| `restricted` | `suspended` | Explicit suspension |
| `suspended` | `active` / `restricted` | Suspension lifted after checks |
| `archived` | `active` | Authorized restore and owner/membership checks |
| `active` / `archived` / `restricted` | `closing` | Approved closure and resource disposition |
| `closing` | `closed` | Reconciliation and retention checks complete |
| `closing` | prior permitted state | Closure cancelled; invariants revalidated |

Archived Workspaces are not automatically readable by every Account member. Archive read access remains an explicit capability and membership decision.

## 5. Membership lifecycle

AccountMembership and WorkspaceMembership share lifecycle concepts but remain separate records and authorization domains.

### 5.1 Proposed states

| State | Meaning | Authorization effect |
|---|---|---|
| `invited` | Invitation issued but not accepted | No membership capabilities |
| `active` | Membership accepted and enabled | Role capabilities may be evaluated |
| `suspended` | Membership temporarily disabled | No ordinary membership capabilities |
| `revoked` | Membership explicitly terminated | No access; retained for audit |
| `expired` | Invitation expired before acceptance | No access; new invitation required |

An invitation may have an expiry timestamp; expiry must not be represented as active membership. A revoked membership is not reactivated by editing a status field; a new grant or explicit audited reactivation command is required according to policy.

### 5.2 Transition model

| From | To | Trigger / guard |
|---|---|---|
| none | `invited` | Authorized invitation |
| `invited` | `active` | Intended Principal accepts; identity binding and scope validated |
| `invited` | `expired` | Expiry reached |
| `invited` | `revoked` | Invitation withdrawn |
| `active` | `suspended` | Authorized security/governance action |
| `active` | `revoked` | Authorized revocation |
| `suspended` | `active` | Authorized reinstatement and Principal eligibility check |
| `suspended` | `revoked` | Authorized final revocation |
| `revoked` | `active` | Only via explicit reactivation/regrant command with audit; never by arbitrary update |
| `expired` | — | New invitation required |

### 5.3 Membership invariants

- At most one current membership row per Principal and scope, subject to the physical uniqueness model.
- An active membership requires an eligible active Principal.
- AccountMembership does not imply WorkspaceMembership.
- WorkspaceMembership must refer to a Workspace and Principal consistent with its parent Account; the exact relational enforcement must be designed against the live catalog.
- Role changes are explicit audited transitions, not silent overwrites.
- Invitation acceptance must bind to the intended authenticated Principal; caller-supplied Principal IDs are not trusted.
- Revocation denies subsequent protected operations; long-lived sessions, cached grants and in-flight actions must be invalidated or rechecked.
- No membership role grants access to Finance, secrets, managed devices or privileged CONNECTOR execution unless a separate scoped capability and policy decision permits it.
- Organization Account must retain at least one active Owner; the final Owner cannot be suspended, revoked or demoted without an atomic replacement or approved exceptional disposition.
- Personal Account primary Principal cannot be removed or demoted without a separately authorized ownership transfer process consistent with the accepted Personal Account invariant.

## 6. Ownership transfer lifecycle

Ownership transfer is a first-class security-sensitive workflow, not a role update.

Recommended phases:

1. **Requested:** an eligible initiating actor requests transfer and identifies the target Principal.
2. **Validated:** verify target Principal eligibility, Account membership eligibility, policy and required approvals.
3. **Prepared:** compute all affected ownership relations and verify no prohibited orphaning or privilege escalation.
4. **Committed:** atomically change the designated owner/primary Principal and required membership roles; write corresponding append-only events.
5. **Verified:** re-read authoritative state and assert owner-count, Personal Account and Workspace-owner invariants.
6. **Failed / cancelled:** no partial ownership change; emit a failure/cancellation event with safe reason metadata.

Required rules:
- Organization Account retains at least one active Owner throughout committed transitions.
- Personal Account has exactly one designated primary Principal.
- Personal Account primary Principal and default Workspace Owner relationship remain consistent.
- Transfer does not alter Finance ownership or historical financial attribution.
- Transfer does not automatically grant Workspace content membership beyond explicitly required and approved Workspace ownership assignments.
- Principal closure must wait for transfer completion or approved exceptional disposition where critical ownership is involved.

## 7. Atomicity, concurrency and event requirements

Every transition that changes authorization or ownership must use a concurrency-safe transaction:

- lock or compare-and-swap the relevant Account/Workspace/Membership revision;
- revalidate Principal eligibility and current membership state inside the transaction;
- enforce last-owner and primary-owner invariants under concurrency;
- apply the state/role change and append its audit event atomically;
- reject stale revision or conflicting transitions;
- avoid emitting a success event when the state mutation fails;
- return a stable domain error without leaking protected membership details.

Events should capture actor, target, scope, prior/new state and role, timestamp, correlation identifier, reason/reference and approval/policy reference where applicable. Secrets, tokens and unnecessary personal data must never be stored.

Append-only enforcement, event retention and tamper-resistance need to be implemented at the database privilege/trigger/policy layer after catalog review, not assumed from application code.

## 8. Authorization decision order

For a protected resource operation, the recommended evaluation order is:

1. Resolve authenticated Principal from trusted server context.
2. Verify Principal lifecycle and session/authentication validity.
3. Resolve resource and its authoritative domain/scope from server-side data.
4. Verify Account lifecycle.
5. Verify Workspace lifecycle and parent Account consistency where applicable.
6. Verify explicit membership state and role for the relevant scope.
7. Resolve the centralized capability for the action and resource class.
8. Apply resource-specific grants, policy decisions and required approvals.
9. Apply Finance, secrets, device and CONNECTOR privileged-action boundaries.
10. Record security-sensitive decisions and state transitions according to audit policy.

Any missing, ambiguous, inconsistent or stale authorization input results in denial.

## 9. Required verification matrix

Before physical schema or application enforcement, tests must cover at least:

- Account owner without WorkspaceMembership cannot read Workspace content.
- Account admin can administer membership without implicit content access.
- Organization Account owner without WorkspaceMembership cannot read Workspace content.
- Workspace Admin cannot manage secrets or privileged devices by role alone.
- Billing Manager cannot read or mutate wallet/ledger or execute refunds/payouts/transfers.
- Account/Workspace suspension denies ordinary actions.
- Archived Workspace rejects writes and only allows explicitly approved read behavior.
- Revoked/suspended membership denies subsequent access, including cached/session paths.
- Invitation cannot be accepted by a different Principal.
- Concurrent removal/demotion of Organization Account's final two owners cannot leave zero active owners.
- Personal Account primary owner transfer is atomic and preserves exactly-one-primary invariant.
- Principal closure cannot orphan Account/Workspace/Project/Finance ownership.
- Project scope binding alone does not grant access.
- CONNECTOR task visibility does not imply approval or execution authority.
- Audit event and state transition commit or roll back together.
- Stale revisions and duplicate idempotency keys cannot cause duplicate transitions.

## 10. Open refinements before physical schema

This proposal establishes logical semantics but does not settle physical implementation details. The following must be finalized after authorized catalog evidence and review:

- exact Account/Workspace lifecycle states required by actual product workflows;
- whether membership invitations use a separate invitation entity or a membership row with invited state;
- exact uniqueness and historical-membership strategy;
- event schema, retention, partitioning and immutability enforcement;
- owner transfer approval requirements and exceptional disposition governance;
- archived Workspace read policy;
- exact service/system actor representation;
- RLS policy decomposition, helper function boundaries, grants and indexes;
- behavior for deletion, legal hold and retention expiry.

## 11. Explicit implementation boundary

This is a design artifact only. It does not authorize:
- SQL/DDL or migration creation;
- live database access or mutation;
- backfill or Project ownership rewrite;
- Account/Workspace application routes or UI;
- enforcement in current production application code;
- Finance ownership or billing implementation;
- Local Agent, Computer Use or CONNECTOR provider activation;
- deployment or changes to `ecosystem-v1`.

## 12. Current disposition

- WP-17.2A.1 foundational decisions: **ACCEPTED**.
- WP-17.2A.5 D-01—D-08: **ACCEPTED**.
- This lifecycle model: **ACCEPTED AS THE WP-17.2A.6 ARCHITECTURE BASELINE**.
- Physical schema / SQL / migrations / backfill: **BLOCKED** pending authorized deployed-catalog reconciliation and separate implementation approval.
- Durable Task Runtime persistence: **BLOCKED** until the shared ownership foundation is physically established, reconciled and separately approved.

The accepted logical lifecycle baseline is not reopened by the remaining physical implementation gates.

## 13. Acceptance and supersession addendum — 2026-12-19

The lifecycle model in this document is **ACCEPTED AS THE WP-17.2A.6 ARCHITECTURE BASELINE**. This addendum supersedes the earlier Section 12 wording that called the lifecycle vocabulary and transition model a proposal for review.

The accepted scope includes the lifecycle state vocabulary, transition rules, invariants, ownership continuity requirements, membership lifecycle semantics, authorization decision order and required verification scenarios. Implementation details explicitly listed in Section 10 remain subject to deployed-catalog reconciliation and subsequent physical design review; their existence does not reopen the accepted logical architecture.

The accepted design does not authorize SQL/DDL, migrations, backfill, live database access or mutation, application enforcement, Finance changes, provider activation, Local Agent/Computer Use activation, deployment or changes to ecosystem-v1. Physical schema and WP-17.2B persistence remain blocked pending authorized read-only catalog evidence, reconciliation and separate implementation approval.
