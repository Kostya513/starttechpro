# WP-17.2A.4 — Account / Workspace Role-to-Capability Matrix

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-17.2A.4  
**Status:** HISTORICAL DESIGN INPUT — superseded by accepted normative WP-17.2A.7  
**Branch:** `connector/architecture-foundation`  
**Baseline:** `f0f547b862323abf78863d71d40370f06454942c`  
**Scope:** define a consistent capability model for the eight accepted WP-17.2A.1 domain decisions  
**Excluded:** SQL/DDL, migrations, live database access or mutation, application enforcement, Finance changes, production rollout and changes to `ecosystem-v1`

## 1. Purpose and governing rules

This document records the original drafting-stage role-to-capability proposal. Its role mappings and resource-authorization content were subsequently consolidated, reviewed and accepted in WP-17.2A.7 as the normative design baseline. This document is retained for historical traceability only; it is not a competing policy source, an authorization implementation or a grant of production permissions.

The following rules are normative design constraints:

1. A role is a named bundle of capabilities, not an authorization bypass.
2. Account membership and Workspace membership are independent. Account membership alone never grants Workspace content access.
3. Account governance permissions and Workspace content permissions are separate dimensions.
4. Account owners/admins may administer Workspace membership as a governance operation without receiving Workspace content access. Any self-enrollment into content access must be an explicit, auditable WorkspaceMembership grant.
5. Billing Manager is limited to approved billing-facing capabilities; it does not gain general Finance ledger, wallet, payout, refund, investment or payment mutation authority.
6. CONNECTOR privileged actions remain subject to shared Policy Decisions, Action Approvals, execution scope and audit controls. No Account or Workspace role alone bypasses these controls.
7. Project scope binding is metadata, not an access grant. Existing `projects.user_id` authorization remains in force until separately migrated and parity-tested.
8. All authorization is evaluated server-side from the authenticated Principal and current lifecycle/membership state. Client-supplied role, Account, Workspace or Principal identifiers are not proof of authority.
9. Deny by default. Unknown, suspended, expired, revoked or inconsistent memberships grant no capability.
10. High-risk operations require atomic invariants and audit records, not only UI hiding.

## 2. Account capability matrix — proposal

Legend: **Yes** = role may initiate the capability subject to lifecycle and policy checks; **Own** = limited to own membership/profile or explicitly scoped records; **No** = not granted by this role. A Yes does not override approvals or other domain controls.

| Capability | Owner | Admin | Billing Manager | Member |
|---|---:|---:|---:|---:|
| Read Account profile and status | Yes | Yes | Yes | Yes |
| Update ordinary Account profile/settings | Yes | Yes | No | No |
| Change Account lifecycle (suspend, archive, close) | Yes | No | No | No |
| Invite Account members | Yes | Yes | No | No |
| Accept own invitation / leave Account | Own | Own | Own | Own |
| Change non-owner member roles | Yes | Yes | No | No |
| Suspend/revoke non-owner memberships | Yes | Yes | No | No |
| Grant or revoke Owner role | Yes, controlled transfer | No | No | No |
| Transfer ownership | Yes, protected workflow | No | No | No |
| View billing profile and billing status | Yes | Yes | Yes | No |
| Manage billing contact / billing metadata | Yes | Yes | Yes | No |
| View invoices / billing statements | Yes | Yes | Yes | No |
| Initiate approved subscription/plan changes | Yes | Yes | Yes | No |
| Initiate payment-method change | Yes, step-up/policy | Yes, step-up/policy | Yes, step-up/policy | No |
| View general Finance ledger / wallet / payout data | No implicit grant | No implicit grant | No implicit grant | No |
| Execute refunds, payouts, transfers or ledger adjustments | No role-only grant | No role-only grant | No role-only grant | No |
| Create or administer Workspaces | Yes | Yes | No | No |
| Administer Workspace memberships (governance only) | Yes | Yes | No | No |
| Read Workspace content | Only with explicit WorkspaceMembership | Only with explicit WorkspaceMembership | Only with explicit WorkspaceMembership | Only with explicit WorkspaceMembership |
| Run privileged CONNECTOR actions | No role-only grant | No role-only grant | No role-only grant | No role-only grant |

**Important qualification:** “Owner” means Account governance owner, not universal reader of all Workspace content. The accepted independent-membership rule remains in force.

## 3. Workspace capability matrix — proposal

| Capability | Owner | Admin | Editor | Contributor | Viewer |
|---|---:|---:|---:|---:|---:|
| Read Workspace metadata | Yes | Yes | Yes | Yes | Yes |
| Read authorized Workspace content | Yes | Yes | Yes | Yes | Yes |
| Update Workspace metadata/settings | Yes | Yes | No | No | No |
| Archive/restore Workspace | Yes | No (proposal) | No | No | No |
| Designate Workspace as Account default | No (Account governance operation) | No | No | No | No |
| Invite/remove Workspace members | Yes | Yes | No | No | No |
| Change non-owner Workspace roles | Yes | Yes | No | No | No |
| Grant/revoke Workspace Owner | Yes, protected transfer | No | No | No | No |
| Create content/resources | Yes | Yes | Yes | Yes, scoped | No |
| Edit shared content/resources | Yes | Yes | Yes | No by default | No |
| Edit own contributed drafts | Yes | Yes | Yes | Yes, scoped | No |
| Delete shared content/resources | Yes, policy/audit | Yes, policy/audit | No by default | No | No |
| Manage integrations/secrets | Separate capability + approval | Separate capability + approval | No | No | No |
| Approve privileged CONNECTOR actions | Separate approval grant | Separate approval grant | No role-only grant | No role-only grant | No role-only grant |
| Execute privileged CONNECTOR actions | Separate execution grant + policy | Separate execution grant + policy | No role-only grant | No role-only grant | No role-only grant |

Workspace Owner and Workspace Admin must be explicit Workspace members. Account Owner/Admin authority to administer Workspace membership does not automatically grant Workspace content access.

## 4. Capability families and enforcement boundaries

The implementation should avoid scattering role-name comparisons through services. Resolve roles into stable capability identifiers, then evaluate the requested action against resource scope, lifecycle, policy and approval.

Proposed capability families:

- `account.read`, `account.profile.update`, `account.lifecycle.manage`;
- `account.members.invite`, `account.members.manage`, `account.owner.transfer`;
- `account.billing.read`, `account.billing.manage`, `account.subscription.change`, `account.payment_method.manage`;
- `workspace.create`, `workspace.metadata.update`, `workspace.archive`, `workspace.default.designate`;
- `workspace.members.invite`, `workspace.members.manage`, `workspace.owner.transfer`;
- `workspace.content.read`, `workspace.content.create`, `workspace.content.update.shared`, `workspace.content.update.own`, `workspace.content.delete`;
- resource-specific capabilities for Project, artifact, integration and device access;
- CONNECTOR capabilities for task creation, approval, execution, cancellation, reconciliation and artifact access, each additionally constrained by Policy and Action Approval.

Capability identifiers are illustrative stable names; final names and resource taxonomy require a separate review.

## 5. Critical invariants and workflows

### 5.1 Account owner continuity

- An operational Organization Account must retain at least one active Owner.
- Owner transfer is an explicit workflow, not an ordinary role edit.
- Transfer must atomically establish the successor and demote/revoke the predecessor as intended.
- Concurrent transfers or last-owner revocation must fail safely through transaction-level consistency.
- No Admin, Billing Manager or Member can grant themselves Owner.

### 5.2 Personal Account invariants

- Exactly one primary Principal per Personal Account.
- The primary Principal is the Account Owner.
- The primary Principal has explicit Owner membership in the default Workspace.
- Principal closure cannot silently orphan the Personal Account; transfer or a separately approved disposition is required.

### 5.3 Workspace membership and Account governance

- Account Owner/Admin may invite, change or revoke Workspace memberships as a governance capability.
- Such administration does not grant content membership to the acting administrator.
- Self-grant of Workspace content access must create an explicit membership record and audit event and must be evaluated by policy.
- Workspace Owner/Admin roles require explicit WorkspaceMembership.
- Account billing roles do not imply Workspace membership.

### 5.4 Finance boundary

- Billing-facing capabilities may call approved Finance interfaces but do not mutate Finance-owned records directly.
- Refund, payout, wallet, transfer, investment and ledger operations remain governed by their existing domain authorization and approval model.
- Account billing data and legacy Principal-owned financial records are not migrated or re-owned by this work package.

### 5.5 CONNECTOR boundary

- Account/Workspace roles provide scope context, not blanket permission to operate tools or devices.
- Task creation, approval, execution, cancellation, reconciliation and artifact access are distinct actions.
- High-impact actions require policy evaluation and, where configured, explicit Action Approval.
- Local Agent / Computer Use authority is separately scoped, revocable and auditable.

## 6. Authorization decision order

Every protected request should be evaluated in a deterministic order:

1. Authenticate the Principal.
2. Confirm Principal lifecycle permits the requested operation.
3. Resolve Account and Workspace from trusted server-side resource relationships; do not trust caller-provided scope IDs.
4. Confirm Account lifecycle and active AccountMembership where Account scope is required.
5. Confirm active Workspace and explicit WorkspaceMembership where Workspace content is requested.
6. Resolve the role into capability identifiers.
7. Check resource ownership/scope and operation-specific constraints.
8. Evaluate shared policy, risk, approval and execution constraints.
9. Perform the action transactionally where invariants require it.
10. Append an auditable security/domain event and return only authorized data.

Any failed or ambiguous step denies access. Service-role or trusted internal execution paths must be separately authenticated, narrowly scoped and audited; they must not become a general bypass.

## 7. Historical drafting-stage proposals — superseded

The following list records the original proposal state at the time this document was drafted. The relevant governance and lifecycle decisions were later accepted in WP-17.2A.5 and WP-17.2A.6; the consolidated capability and resource authorization baseline was accepted in WP-17.2A.7. This historical list must not be read as reopening those decisions.

1. **Account Owner/Admin and Workspace membership:** permit governance administration without implicit content access; require explicit auditable self-enrollment.
2. **Organization Owner content access:** no automatic content membership; explicit WorkspaceMembership is required.
3. **Principal closure:** require transfer or approved exceptional disposition before closure can orphan ownership; use a restricted governance state while unresolved.
4. **Membership history:** current-state membership rows plus append-only audit/security events.
5. **RLS strategy:** direct narrowly scoped policies for simple predicates; carefully hardened helper functions only where justified by complexity and verified against the live catalog.
6. **Billing Manager scope:** billing metadata, invoices/statements and approved subscription/payment-method workflows only; no general Finance ledger or money-movement authority.
7. **Workspace role details:** Workspace Admin may administer membership; shared-content delete and privileged integrations/secrets remain separately gated.
8. **Resource taxonomy:** define which artifacts, Projects, integrations, devices and CONNECTOR outputs are Workspace content and which have separate ownership/access rules.

## 8. Evidence and implementation gates

This matrix does not authorize implementation. Before physical schema or code:

- obtain an authorized read-only deployed database catalog snapshot;
- reconcile actual constraints, RLS policies, grants, triggers and security-definer functions with repository migrations;
- define lifecycle states and invitation/acceptance/revocation semantics;
- define resource taxonomy and map each resource class to read/write capabilities;
- define audit event fields, retention and immutable storage guarantees;
- test negative access cases, cross-Account and cross-Workspace isolation, revocation immediacy, concurrent owner transfer, Principal closure, and Finance/CONNECTOR boundary enforcement.

If deployed catalog evidence is unavailable, DDL and migration remain blocked.

## 9. Repository and safety boundaries

- Work only in `connector/architecture-foundation`.
- Do not modify, merge into or retarget toward `ecosystem-v1`.
- Do not create another branch or PR as part of this package.
- No SQL/DDL, migration, backfill, live database access/mutation, app enforcement, Finance changes or deployment is performed here.

## 10. Current disposition

- **WP-17.2A.1:** eight primary domain decisions accepted.
- **WP-17.2A.2:** logical relational/security blueprint retained as design baseline.
- **WP-17.2A.3:** acceptance record committed.
- **WP-17.2A.4:** historical design input; superseded by the accepted normative WP-17.2A.7 baseline.
- **Physical schema / SQL:** blocked on secondary decision closure and authorized deployed-catalog evidence.
- **WP-17.2 persistence:** remains blocked until shared Account/Workspace ownership is physically established and accepted.


## 11. Final supersession status — 2026-12-19

WP-17.2A.7 is the accepted normative capability and resource authorization baseline. The accepted WP-17.2A.5 D-01—D-08 decisions and WP-17.2A.6 lifecycle model remain binding. This WP-17.2A.4 document is retained solely as historical design input. Its earlier proposal and pending-acceptance wording is superseded and must not be treated as current status. No physical schema, SQL/DDL, migration, backfill, application enforcement, live database access or mutation, Finance change, provider activation or deployment is authorized by this historical document. The deployed-catalog gate and separate implementation approvals remain mandatory.
