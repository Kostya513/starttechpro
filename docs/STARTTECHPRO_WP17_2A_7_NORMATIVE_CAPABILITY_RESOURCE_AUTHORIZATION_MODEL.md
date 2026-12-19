# WP-17.2A.7 — Consolidated Capability and Resource Authorization Model

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-17.2A.7  
**Status:** CONSOLIDATED DESIGN PROPOSAL — D-01—D-08 ACCEPTED; DETAILED ROLE MAPPINGS AWAIT ACCEPTANCE  
**Branch:** `connector/architecture-foundation`  
**Supersedes for current design decisions:** WP-17.2A.4 proposal (retained as historical design input)  
**Depends on:** WP-17.2A.1, WP-17.2A.3 acceptance addendum, WP-17.2A.5 accepted decision register, WP-17.2A.6 lifecycle model  
**Excluded:** SQL/DDL, migrations, live database access or mutation, backfill, application enforcement, Finance changes, deployment and changes to `ecosystem-v1`

## 1. Purpose and authority

This document consolidates the accepted Account / Workspace governance decisions and proposes a unified role-to-capability and resource-authorization baseline for architectural review. D-01—D-08 are accepted and binding. The detailed role mappings and capability allocations in this work package are a proposal until explicitly accepted; they must not be treated as production permissions.

The eight D-01—D-08 decisions were explicitly accepted. This document does not reopen them. It translates them into capability families, role mappings, resource boundaries, and authorization rules that later physical schema and application designs must preserve.

This is an architecture specification, not an authorization implementation. It does not grant production permissions or authorize database/application changes.

## 2. Canonical authorization model

Authorization is evaluated for an authenticated Principal against a specific action on a resource in its authoritative domain and scope.

The decision is not simply “does the user have a role?” It is:

1. trusted Principal identity and eligible lifecycle;
2. authoritative resource and owning domain;
3. Account and Workspace lifecycle where relevant;
4. explicit membership in the relevant authorization scope;
5. centrally resolved capability;
6. resource-specific grant and constraints;
7. policy decision and any required approval;
8. execution-time revalidation and audit.

A role is only an input to central capability resolution. Role names must not be compared ad hoc throughout application services.

### 2.1 Canonical identities and scopes

- Principal remains the authenticated identity represented today by `auth.users.id`; no parallel CONNECTOR Principal is introduced.
- Account is the ownership, commercial and governance boundary.
- AccountMembership grants Account-scoped governance/billing capabilities only.
- Workspace belongs to one Account and is an explicit collaboration/content access boundary.
- WorkspaceMembership is independent, explicit and independently revocable.
- ProjectScopeBinding is additive migration metadata, not an authorization grant.
- CONNECTOR consumes shared StartTechPro identities and scopes; it does not create duplicate Account, Workspace, membership or identity systems.

### 2.2 Deny-by-default rules

Deny when identity, scope, lifecycle, membership, resource ownership, policy or approval is missing, stale, inconsistent, ambiguous, suspended, expired or revoked.

Caller-supplied Principal, Account, Workspace, role, owner, device or resource identifiers are selectors at most; they are never proof of authority. Resolve and verify them against trusted server-side state.

## 3. Accepted governance decisions

The following are binding architecture constraints:

| Decision | Normative rule |
|---|---|
| D-01 | Account Owner/Admin governance does not grant Workspace content access. Workspace membership administration is a separate governance capability. |
| D-02 | Organization Account Owner has no automatic Workspace content membership. Explicit WorkspaceMembership is required. |
| D-03 | Principal closure must not cascade-delete or silently orphan Account, Workspace, Project, Finance or CONNECTOR resources. Critical ownership must be transferred or handled by explicitly approved exceptional disposition. |
| D-04 | Current membership state is represented separately from append-only security/domain events recording membership and ownership transitions. |
| D-05 | Prefer narrow direct RLS policies for simple predicates. Hardened helper functions are permitted only when justified and validated against deployed catalog evidence. |
| D-06 | Billing Manager is limited to billing scope; no general Finance ledger, wallet, refund, payout, transfer, investment or ledger-adjustment authority. |
| D-07 | Workspace Admin does not automatically receive destructive-content, secrets, integrations, device-control or high-impact CONNECTOR privileges. Those require distinct capabilities and policy/approval gates. |
| D-08 | Resources are classified by authoritative domain and explicit scope. Project bindings, task relations, Account roles and UI visibility do not independently grant access. Finance and secrets remain outside generic Workspace content access. |

## 4. Capability resolution contract

The authorization layer must resolve a membership role into a centrally maintained set of stable capability identifiers. A capability is then checked against the requested action, resource class, scope and policy.

Capability identifiers below are logical names for the architecture contract. Their eventual code constants and physical representation are subject to separate implementation design.

### 4.1 Account capabilities

- `account.read`
- `account.profile.update`
- `account.lifecycle.restrict`
- `account.lifecycle.suspend`
- `account.lifecycle.close`
- `account.members.invite`
- `account.members.manage`
- `account.owner.transfer`
- `account.workspace.create`
- `account.workspace.membership.administer`
- `account.workspace.default.designate`
- `account.billing.read`
- `account.billing.manage`
- `account.subscription.change`
- `account.payment_method.manage`

Account capabilities apply only to the Account governance or billing domain. They do not imply Workspace content, Project, artifact, device, secret, Finance-ledger or CONNECTOR execution access.

### 4.2 Workspace capabilities

- `workspace.metadata.read`
- `workspace.metadata.update`
- `workspace.lifecycle.archive`
- `workspace.lifecycle.restore`
- `workspace.members.invite`
- `workspace.members.manage`
- `workspace.owner.transfer`
- `workspace.content.read`
- `workspace.content.create`
- `workspace.content.update.shared`
- `workspace.content.update.own`

Destructive shared-content deletion is deliberately not bundled into Workspace Owner/Admin roles. It requires a distinct resource-specific capability, policy decision and audit path, with confirmation/approval proportional to impact.

### 4.3 Resource-specific and CONNECTOR capabilities

These are separate from Account and Workspace role labels:

- Project: `project.read`, `project.update`, `project.administer`; effective access must preserve existing legacy authorization until separately migrated and parity-tested.
- Artifacts: `artifact.read`, `artifact.create`, `artifact.update`, `artifact.delete`, `artifact.export`; each is scoped to the artifact's authoritative owner/domain and classification.
- CONNECTOR tasks: `connector.task.create`, `connector.task.read`, `connector.task.cancel`, `connector.task.reconcile`.
- CONNECTOR approvals: `connector.action.approve`; approval authority is distinct from task creation and execution.
- CONNECTOR execution: `connector.action.execute`; must be granted through explicit scoped authority and a positive policy decision, and must satisfy required Action Approval.
- Managed devices / Local Agent: `device.read`, `device.session.start`, `device.action.execute`, `device.session.revoke`; explicit device-scoped, revocable and audited grants are mandatory.
- Integrations and secrets: `integration.manage`, `secret.read`, `secret.rotate`; separate privileged grants, never inherited from ordinary Workspace roles.
- Destructive operations: resource-specific delete/restore/export capabilities, never inferred from a generic Admin label.

A capability is necessary but not always sufficient. Policy, risk, ownership, approval, lifecycle, device posture and execution constraints may still deny the operation.

## 5. Account role-to-capability mapping

Legend: **Granted** means the role contributes the listed capability while the membership and Account are active. **Self** means only the actor's own invitation/membership operation. **No** means no capability from that role. All entries remain subject to scope, lifecycle, policy and audit controls.

| Account capability | Owner | Admin | Billing Manager | Member |
|---|---:|---:|---:|---:|
| `account.read` | Granted | Granted | Granted | Granted |
| `account.profile.update` | Granted | Granted | No | No |
| `account.lifecycle.restrict/suspend/close` | Protected workflow | No | No | No |
| `account.members.invite` | Granted | Granted | No | No |
| Own invitation acceptance / leave | Self | Self | Self | Self |
| `account.members.manage` for non-owners | Granted | Granted | No | No |
| `account.owner.transfer` / grant Owner | Protected transfer only | No | No | No |
| `account.workspace.create` | Granted | Granted | No | No |
| `account.workspace.membership.administer` | Governance only | Governance only | No | No |
| `account.workspace.default.designate` | Granted | Granted | No | No |
| `account.billing.read` | Granted | Granted | Granted | No |
| `account.billing.manage` | Granted | Granted | Granted | No |
| `account.subscription.change` | Policy-gated | Policy-gated | Policy-gated | No |
| `account.payment_method.manage` | Step-up + policy | Step-up + policy | Step-up + policy | No |
| Workspace content read/write | Explicit WorkspaceMembership and Workspace capability required | Same | Same | Same |
| Project / artifact / device / secrets | No implicit grant | No implicit grant | No implicit grant | No implicit grant |
| CONNECTOR approve / execute | No role-only grant | No role-only grant | No role-only grant | No role-only grant |
| General Finance ledger / wallet / refunds / payouts / transfers / investments | No role-only grant | No role-only grant | No role-only grant | No role-only grant |

Additional constraints:
- Account Owner and Admin may administer Workspace memberships as Account governance, but do not thereby become Workspace content members.
- Self-enrollment by an Account Owner/Admin is a separate explicit WorkspaceMembership grant, must be policy-checked and audited; it must not occur invisibly as a side effect of governance administration.
- Organization Account Owner receives no automatic Workspace Owner role.
- Exactly one designated primary Principal exists for a Personal Account; that Principal is its Account Owner and an explicit Owner of its default Workspace.
- An operational Organization Account retains at least one active Account Owner. Owner transfer/removal/demotion is a protected concurrency-safe workflow.
- Billing Manager authority is limited to billing profile/status, billing contact/metadata, invoices/statements and approved subscription/payment-method workflows. It cannot directly mutate Finance-owned records.

## 6. Workspace role-to-capability mapping

| Workspace capability | Owner | Admin | Editor | Contributor | Viewer |
|---|---:|---:|---:|---:|---:|
| `workspace.metadata.read` | Granted | Granted | Granted | Granted | Granted |
| `workspace.content.read` | Granted | Granted | Granted | Granted | Granted |
| `workspace.metadata.update` | Granted | Granted | Granted | No | No |
| `workspace.lifecycle.archive/restore` | Protected workflow | No by role alone | No | No | No |
| `workspace.members.invite` | Granted | Granted | No | No | No |
| `workspace.members.manage` (non-owner membership) | Granted | Granted | No | No | No |
| `workspace.owner.transfer` | Protected transfer only | No | No | No | No |
| `workspace.content.create` | Granted | Granted | Granted | Scoped | No |
| `workspace.content.update.shared` | Granted | Granted | Granted | No by default | No |
| `workspace.content.update.own` | Granted | Granted | Granted | Scoped | No |
| Shared-content delete / destructive restore | Separate capability + policy/approval | Separate capability + policy/approval | Separate capability + policy/approval | Separate capability + policy/approval | Separate capability + policy/approval |
| Integrations / secrets | Separate privileged grant | Separate privileged grant | Separate privileged grant | Separate privileged grant | Separate privileged grant |
| Managed device control | Separate device-scoped grant | Separate device-scoped grant | Separate device-scoped grant | Separate device-scoped grant | Separate device-scoped grant |
| CONNECTOR approval | Separate approval grant | Separate approval grant | Separate approval grant | Separate approval grant | Separate approval grant |
| CONNECTOR execution | Separate execution grant + policy | Separate execution grant + policy | Separate execution grant + policy | Separate execution grant + policy | Separate execution grant + policy |

Workspace Owner and Workspace Admin must themselves be explicit active Workspace members. An Account Owner/Admin who is not a Workspace member cannot read Workspace content.

Workspace membership is not an entitlement to every resource associated with the Workspace. Resource classification, explicit resource scope and separate grants still apply.

## 7. Resource authority and access matrix

| Resource class | Authoritative domain | Required access rule | Explicit non-inference |
|---|---|---|---|
| Account profile and governance | Account | Account capability + active AccountMembership | No Workspace content grant |
| Workspace metadata and membership | Workspace / Account governance | Workspace membership for content-facing reads; Account governance capability may administer membership | Governance does not grant content access |
| Workspace content | Owning content domain + Workspace scope | Explicit active WorkspaceMembership + content capability + resource policy | UI visibility or Account role is not access |
| Project | Existing Project domain | Existing authorization remains authoritative until separately migrated; then explicit scope + Project capability | ProjectScopeBinding alone grants nothing |
| CONNECTOR ExecutionTask / Plan / Step / Attempt / Event | Shared execution runtime | Explicit trusted task scope + task capability; action-specific policy and approval | Task visibility does not imply cancellation, reconciliation, approval or execution |
| Execution artifacts | Artifact domain | Explicit artifact scope/classification + artifact capability | Task membership or Workspace membership alone is insufficient |
| Managed device / Local Agent session | Device security domain | Explicit device-scoped, time-bounded, revocable grant + policy | Workspace Admin or task access does not control devices |
| Integrations / credentials / secrets | Integration and security domains | Separate privileged capability, least privilege and approval as required | Never exposed by generic Workspace content access |
| Finance / wallet / ledger / payment / refund / payout | Existing Finance domain | Existing Finance authorization and approval model remains authoritative | No Account or Workspace role creates Finance authority |
| Support / audit / compliance records | Their authoritative restricted domains | Explicit support/audit/compliance capability and data minimization | Ordinary Workspace membership is insufficient |

Cross-domain references are allowed only as references. They do not transfer ownership or authorization. A CONNECTOR task may reference a Project, artifact, device or Finance operation without inheriting that resource's permissions.

## 8. CONNECTOR action separation

CONNECTOR must enforce the following as distinct authorization decisions:

1. **Create task:** may be allowed to an explicitly authorized Workspace actor for a permitted scope. Task creation does not authorize approval or execution.
2. **Read task:** requires visibility to the task's authoritative scope and classification. It does not authorize mutation.
3. **Cancel task:** requires a dedicated task-cancel capability, valid task state and policy check. Creator status alone is not an unconditional override.
4. **Reconcile task:** requires a dedicated reconciliation capability and verified reconciliation evidence; it is not equivalent to ordinary task update.
5. **Approve action:** requires a separate approval grant, conflict-of-interest/segregation rules where configured, and a recorded Action Approval.
6. **Execute action:** requires a separate execution grant, a current positive Policy Decision, all required approvals, valid execution scope and runtime safety checks.
7. **Read/write/export/delete artifact:** each operation is checked independently against artifact scope, classification, retention and capability.
8. **Use Local Agent / Computer Use:** requires explicit device/session authority, limited duration, revocation and audit. A Workspace role or task assignment is not enough.

Where approval is required, the executor must not silently approve its own action unless an explicit policy permits that case and records the rationale. Policy and approval requirements are evaluated at execution time, not only when the task is created.

## 9. Lifecycle interaction

Capability grants are ineffective unless all relevant lifecycle gates permit the operation.

- Principal must be authenticated and eligible.
- Account must be active for ordinary Account operations.
- Workspace must be active for ordinary Workspace writes; archived read-only behavior, if allowed, requires an explicit archive-read policy.
- Membership must be active; invited, suspended, revoked and expired memberships grant no ordinary capabilities.
- Ownership transfer, closure, suspension and last-owner protection use concurrency-safe workflows.
- Revocation and suspension must invalidate or recheck cached grants, sessions and in-flight privileged operations.
- Restricted, suspended, closing and closed states permit only explicitly defined recovery, audit, retention or compliance operations.
- State transitions and corresponding security/domain events commit atomically.

The detailed state vocabulary and transition model remain documented in WP-17.2A.6. Any later refinement must preserve accepted D-01—D-08 invariants.

## 10. Authorization decision procedure

For every protected operation:

1. Resolve authenticated Principal from trusted server context.
2. Verify Principal lifecycle and authentication/session validity.
3. Resolve the resource from authoritative server-side storage.
4. Determine its authoritative domain, owner and scope; do not infer from UI or caller-supplied scope.
5. Verify Account and Workspace lifecycle and parent consistency where applicable.
6. Verify explicit active membership in the relevant scope.
7. Resolve role-to-capability centrally.
8. Check resource-specific grants and classification.
9. Evaluate policy, risk, approval, device/session and execution constraints.
10. Revalidate critical conditions immediately before mutation or external action.
11. Execute transactionally where invariants require it.
12. Append the corresponding audit/security event atomically where state changes; record policy/approval references for privileged actions.
13. Return only data authorized for the caller and operation.

Any missing, stale, contradictory or unverifiable input fails closed. Internal service paths must have their own authenticated service identity, narrow scopes and audit; service-role access must not become a general end-user bypass.

## 11. Mandatory verification scenarios

Before application enforcement or physical schema acceptance, tests must demonstrate at least:

### Identity, Account and Workspace
- Account Owner without WorkspaceMembership cannot read Workspace content.
- Account Admin can administer Workspace membership but cannot read content without explicit membership.
- Organization Account Owner without WorkspaceMembership cannot read Workspace content.
- Explicit WorkspaceMembership grants only the assigned Workspace capabilities.
- Account membership never implicitly creates content access.
- Personal Account has exactly one primary Principal, who is Account Owner and default Workspace Owner.
- Concurrent Organization Account owner removals/transfers cannot leave zero active owners.
- Principal closure cannot orphan or cascade-delete critical resources.

### Roles and resource boundaries
- Billing Manager can access only defined billing-facing capabilities.
- Billing Manager cannot read/mutate general wallet or ledger records and cannot execute refunds, payouts, transfers or investments by role.
- Workspace Admin cannot delete shared content, manage secrets/integrations or control devices by role alone.
- Project scope binding alone does not grant Project access.
- Workspace membership alone does not grant access to separately classified artifacts, secrets, devices or Finance records.
- Finance authorization remains controlled by the existing Finance domain.

### CONNECTOR
- Task creation does not imply approval or execution.
- Task visibility does not imply cancellation or reconciliation.
- Approval grant does not imply execution grant, and execution grant does not manufacture required approval.
- Policy denial blocks execution even when the actor has a capability.
- Artifact read/write/export/delete are independently checked.
- Device/Local Agent action is denied without explicit current device/session grant.
- Revoked membership, device grant or approval is rechecked before privileged action.
- Retries, duplicate requests and concurrent state changes cannot bypass authorization or duplicate a privileged effect.

### Audit and enforcement
- Every security-sensitive membership/ownership transition has an atomic append-only event.
- Failed transactions do not emit success events.
- Caller-supplied actor identity cannot forge audit attribution.
- Cross-Account and cross-Workspace isolation holds at the database layer, not only in UI/API code.
- RLS policies and helper functions, if any, are verified against actual deployed grants, owners and search paths.

## 12. Physical design and implementation gates

The following remain mandatory before physical schema or application enforcement:

1. Authorized read-only deployed database catalog snapshot.
2. Reconciliation of deployed catalog with checked-in migrations, including tables, columns, types, constraints, indexes, FK actions, RLS policies, grants, triggers, SECURITY DEFINER functions and Auth identity dependencies.
3. Final lifecycle vocabulary, invitation semantics, membership uniqueness/history and event-retention design.
4. Physical Account/Workspace ownership and Project compatibility design based on catalog evidence.
5. RLS/grant design with negative tenant-isolation tests.
6. Additive, resumable, dry-run-capable migration/backfill plan with reconciliation and rollback.
7. Separate review and explicit approval for each implementation package.

If authorized deployed-catalog evidence is unavailable, physical schema and migration work remain blocked. Repository CI and checked-in migration tests are not proof of deployed database state.

## 13. Explicit exclusions and repository safety

This work package does not authorize:
- SQL/DDL, migration or backfill;
- live database access or mutation;
- Account/Workspace application routes, UI or authorization enforcement;
- changes to legacy Project ownership or Principal closure behavior;
- Finance schema, records, ownership, billing or money movement changes;
- CONNECTOR provider activation, Local Agent release or Computer Use activation;
- deployment or production rollout;
- changes, merges or retargeting involving `ecosystem-v1`;
- creation of another branch or pull request.

All work remains confined to `connector/architecture-foundation`.

## 14. Disposition

- Foundational Account / Workspace decisions WP-17.2A.1: **ACCEPTED**.
- D-01—D-08 WP-17.2A.5: **ACCEPTED**.
- Lifecycle design WP-17.2A.6: **DESIGN BASELINE; physical implementation pending catalog and separate acceptance**.
- This WP-17.2A.7 capability/resource model: **CONSOLIDATED DESIGN PROPOSAL — READY FOR ARCHITECTURAL REVIEW AND ACCEPTANCE**.
- WP-17.2A.4: **HISTORICAL INPUT; this WP-17.2A.7 document is the current consolidated proposal and supersedes it for review**.
- Physical schema / SQL: **BLOCKED pending authorized deployed-catalog snapshot and reconciliation**.
- Durable Task Runtime persistence: **BLOCKED until shared ownership foundation is physically established and separately accepted**.
- No application or production permissions are activated by this document.

## 15. Acceptance and supersession addendum — 2026-12-19

The consolidated capability and resource authorization model in this document is **ACCEPTED AS THE NORMATIVE WP-17.2A.7 DESIGN BASELINE**. This addendum supersedes the earlier Section 14 wording that described this document as a proposal awaiting architectural review and acceptance.

The accepted scope includes the capability identifiers, role-to-capability mapping, resource authority boundaries, authorization decision order, privileged CONNECTOR action separation and verification scenarios. WP-17.2A.4 remains historical input and does not constitute a competing policy baseline.

Physical RLS decomposition, grants, helper functions, indexes and implementation details remain subject to deployed-catalog reconciliation. Acceptance does not authorize SQL/DDL, migrations, backfill, live database access or mutation, application enforcement, Finance changes, provider activation, Local Agent/Computer Use activation, deployment or changes to ecosystem-v1. Physical schema and WP-17.2B persistence remain blocked pending authorized read-only catalog evidence, reconciliation and separate implementation approval.
