# WP-17.2A.5 — Shared Ownership Decision Register

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-17.2A.5  
**Status:** ACCEPTED AND BINDING DECISION REGISTER — historical recommendation wording superseded  
**Branch:** `connector/architecture-foundation`  
**Baseline:** `f8950cb93b6dce7cdc30dc69d95a010fd50dad83`  
**Scope:** record accepted governance, lifecycle, authorization and resource-boundary decisions before separately gated physical schema design  
**Excluded:** SQL/DDL, migrations, live database access or mutation, application enforcement, Finance changes, production rollout and changes to `ecosystem-v1`

## 1. Purpose

WP-17.2A.1 accepted the eight foundational Account / Workspace decisions. WP-17.2A.4 translated the role model into a proposed capability matrix. Several consequential details remain unresolved.

This register separates:
- accepted constraints that must not be reopened implicitly;
- recommendations for unresolved decisions;
- consequences and validation criteria;
- explicit acceptance gates.

A recommendation in this document is not an accepted architecture decision and does not authorize implementation.

## 2. Accepted baseline — do not silently change

1. Workspace membership is explicit and independent. Account membership does not grant content access to every Workspace.
2. Account roles: `owner`, `admin`, `billing_manager`, `member`.
3. Workspace roles: `owner`, `admin`, `editor`, `contributor`, `viewer`.
4. Exactly one default Workspace per operational Account.
5. Initially, one Account + one Workspace binding per legacy Project.
6. Exactly one designated primary Principal for a Personal Account; that Principal is its Owner and default Workspace Owner.
7. An Organization Account must retain at least one active Owner.
8. Finance remains on current legacy/domain ownership; Account billing is a separate future decision.
9. Current Principal identity remains `auth.users.id`; no unnecessary parallel Principal identity is introduced.
10. Project scope binding is additive metadata and does not itself grant access.
11. CONNECTOR remains an internal functional subsystem of StartTechPro, not a separate application or duplicate identity/account system.

## 3. Decision register

### D-01 — Account governance versus Workspace content access

**Recommendation:** Account Owner/Admin may administer Workspace membership as a governance capability, but receives no Workspace content access unless separately granted explicit WorkspaceMembership.

**Why:** governance and data access are different authorities. This avoids silently making Account-wide membership a content-access bypass.

**Required behavior:**
- membership administration is authorized against Account governance capability and the target Workspace's parent Account;
- content reads/writes require explicit active WorkspaceMembership;
- self-enrollment, if permitted by policy, creates an explicit membership and audit event;
- membership revocation immediately denies subsequent protected requests, subject to transaction/session consistency controls.

**Acceptance tests:** Account Owner without WorkspaceMembership cannot read Workspace content; Account Admin can administer membership but cannot read content; explicit membership enables only the granted Workspace capabilities.

### D-02 — Organization Account Owner access to Workspaces

**Recommendation:** no automatic Workspace content membership. Organization Account Owner receives governance authority only; Workspace Owner/Admin/Editor/etc. content capabilities require explicit WorkspaceMembership.

**Why:** preserves the accepted independent-membership model and least privilege. Account ownership must not create invisible cross-Workspace access.

**Required behavior:** Workspace ownership is a separate explicit role assignment. Account governance cannot be interpreted as implicit Workspace Owner.

**Acceptance tests:** organization owner without WorkspaceMembership is denied content access; explicit Workspace Owner membership grants only the defined Workspace capability set.

### D-03 — Principal closure and ownership continuity

**Recommendation:** Principal closure must not cascade-delete or silently orphan Account, Workspace, Project, Finance or CONNECTOR records. Require a validated ownership transfer or separately approved exceptional disposition before final closure where the Principal is a critical owner.

**Why:** Principal identity lifecycle and business-resource ownership have different lifetimes. Cascading deletion would create destructive cross-domain side effects.

**Required behavior:**
- detect Personal Account primary ownership and Organization Account last-owner status;
- detect Workspace ownership and other resource-specific critical ownership;
- transfer ownership to an eligible active Principal, or place the affected scope in a restricted governance state pending approved disposition;
- keep closure request/event records separate from Account/Workspace entities;
- do not rewrite Finance ownership in this work package.

**Acceptance tests:** closure cannot remove the last Organization Account Owner; Personal Account cannot be silently orphaned; unresolved ownership blocks finalization; transfer is atomic and audited; unrelated Principal data is not cascaded away.

### D-04 — Membership current state and history

**Recommendation:** membership tables represent current authorization state; append-only security/domain events record invitations, acceptance, role changes, suspension, revocation, reactivation and ownership transfer.

**Why:** current-state queries remain simple while the audit trail preserves who changed access, what changed, when and under what authority.

**Minimum event attributes (subject to privacy/retention review):**
- event ID and event type;
- Account / Workspace scope where applicable;
- target Principal and membership identifier;
- actor Principal or authenticated system identity;
- prior and resulting role/state where appropriate;
- timestamp and correlation/request identifier;
- reason/reference and policy/approval reference where applicable.

Do not store secrets, authentication tokens or unnecessary personal data in events. Append-only semantics must be enforced beyond application convention.

**Acceptance tests:** every security-sensitive membership transition emits one durable event atomically; failed transactions emit neither state mutation nor success event; unauthorized actors cannot forge event actor identity.

### D-05 — RLS architecture

**Recommendation:** use narrow direct RLS policies for simple ownership/membership predicates. Use hardened helper functions only when complexity materially justifies them and after live catalog review.

**Why:** direct policies are easier to inspect; helper functions can centralize complex rules but introduce owner, privilege, search_path and recursion risks.

**Required controls:**
- fail closed on missing, inconsistent, suspended or revoked membership;
- derive Principal from authenticated server context, not caller-supplied IDs;
- review function owner, SECURITY DEFINER status, fixed safe search_path, grants and execution privileges;
- avoid broad service-role bypasses;
- test cross-Account and cross-Workspace isolation and revocation behavior;
- verify actual deployed policies and grants against the catalog snapshot before DDL.

**Acceptance tests:** direct SQL access cannot bypass application authorization; no cross-tenant read/write; helper functions expose only intended operations; revoked membership loses access.

### D-06 — Billing Manager capability boundary

**Recommendation:** Billing Manager can read billing profile/status, invoices/statements and initiate explicitly approved subscription or payment-method workflows. It receives no general Finance ledger, wallet, refund, payout, transfer, investment or ledger-adjustment permission.

**Why:** billing administration is not financial custody or general money movement. Existing Finance remains authoritative.

**Required behavior:** billing operations call approved domain interfaces; no direct mutation of Finance-owned records; payment-method and subscription changes remain subject to step-up/policy controls where required.

**Acceptance tests:** Billing Manager cannot read or mutate general wallet/ledger data; cannot execute refunds/payouts/transfers; allowed billing actions are scoped to the Account and audited.

### D-07 — Workspace Admin and destructive/privileged operations

**Recommendation:** Workspace Admin may administer Workspace membership and ordinary Workspace settings. Shared-content deletion, integrations, secrets, device control and high-impact CONNECTOR operations remain separate capabilities with policy/approval gates.

**Why:** a broad Admin role should not silently inherit irreversible or security-sensitive authority.

**Required behavior:** destructive actions require explicit resource-specific capabilities; integrations/secrets and managed devices use separate scoped grants; CONNECTOR task approval and execution remain distinct.

**Acceptance tests:** Workspace Admin cannot manage secrets or execute privileged device actions by role alone; destructive operations are denied without the dedicated capability and policy decision.

### D-08 — Resource taxonomy and ownership boundaries

**Recommendation:** classify resources by authoritative domain and access scope; do not assume every object visible in a Workspace is owned by the Workspace.

**Proposed initial classification:**

| Resource class | Authority / ownership rule | Workspace access rule |
|---|---|---|
| Workspace metadata and membership | Workspace / Account governance domain | Explicit Workspace membership for content; governance actions separately authorized |
| Project | Existing Project domain plus additive Project scope binding | Binding is not a grant; legacy authorization remains until parity-tested migration |
| CONNECTOR ExecutionTask / Plan / Step / Attempt / Event | Shared execution runtime, scoped to trusted Account/Workspace/Project context | Explicit task scope and capability; task visibility does not imply execution authority |
| Execution artifacts | Artifact domain with explicit owner/scope and retention | Explicit artifact read/write grant; no inference from task membership alone |
| Managed devices / Local Agent sessions | Device and agent security domain | Explicit device grant, short-lived/revocable authority and audit |
| Integrations / credentials / secrets | Integration/security domain | Separate privileged capability; never exposed through ordinary Workspace content access |
| Finance records | Existing Finance domain and current ownership | No automatic Workspace access or ownership migration |
| Support / audit records | Their authoritative domains with restricted visibility | Explicit support/audit capability and data minimization |

**Required follow-up:** define exact resource identifiers, scope inheritance, artifact retention, cross-scope references, and read/write/export/delete capabilities before physical schema.

**Acceptance tests:** no access is inferred merely from a Project binding, task relation, Account role, or UI visibility; Finance and secrets remain outside generic Workspace content access.

## 4. Decision dependencies and order

The decisions are not independent. Recommended order:

1. Accept or amend D-01 and D-02 (governance versus content access).
2. Accept or amend D-03 (Principal closure and ownership continuity).
3. Accept or amend D-04 (membership history and audit invariants).
4. Accept or amend D-05 (RLS strategy), but do not finalize physical policy SQL until live catalog evidence is available.
5. Accept or amend D-06 and D-07 (sensitive capability boundaries).
6. Accept or amend D-08 (resource taxonomy), then derive the final capability-to-resource matrix.
7. Only after the above, prepare a physical schema proposal and a separate migration/backfill plan.

## 5. Implementation gates

Even after these decisions are accepted, physical implementation remains blocked until all of the following are satisfied:

- authorized read-only live database catalog snapshot is available;
- actual deployed catalog is reconciled with all checked-in migrations;
- Account / Workspace lifecycle vocabulary and membership state transitions are finalized;
- invitation, acceptance, suspension, revocation and reactivation semantics are specified;
- ownership transfer and Principal closure behavior is specified;
- resource taxonomy and capability mapping are accepted;
- RLS, grants, function hardening and service-role boundaries are reviewed against deployed state;
- migration/backfill is additive, resumable, dry-run capable and has reconciliation/rollback procedures;
- negative authorization, tenant isolation, concurrency and audit tests are defined.

No credentials or secrets should be pasted into chat. If an approved read-only catalog export/access mechanism is not available, mark the gate blocked rather than infer deployed state from repository source.

## 6. Repository safety boundary

- Work only in `connector/architecture-foundation`.
- Do not modify, merge into or retarget toward `ecosystem-v1`.
- Do not create another branch or PR as part of this package.
- No SQL/DDL, migration, backfill, live database access/mutation, application enforcement, Finance changes or deployment is performed here.

## 7. Current disposition

- Foundational Account / Workspace decisions: **ACCEPTED AND BINDING**.
- D-01 through D-08 in this register: **ACCEPTED AND BINDING**.
- WP-17.2A.6 lifecycle model: **ACCEPTED AS ARCHITECTURE BASELINE**.
- WP-17.2A.7 capability/resource authorization model: **ACCEPTED AS NORMATIVE DESIGN BASELINE**.
- WP-17.2A.4 role matrix: **HISTORICAL INPUT**, superseded as the consolidated authorization baseline by WP-17.2A.7.
- Physical schema / SQL / backfill: **BLOCKED** pending authorized deployed-catalog reconciliation and separate implementation approval.
- Durable Task Runtime persistence: **BLOCKED** until the shared ownership foundation is physically established, reconciled and separately approved.

The earlier recommendation language in Sections 4 and 5 records the decision process at drafting time. It does not mean D-01—D-08 remain pending.

## 8. Acceptance and supersession addendum — 2026-12-19

The D-01—D-08 recommendations in this register were explicitly accepted. Their status is **ACCEPTED AND BINDING**, not pending recommendations. The accepted decisions are recorded in the WP-17.2A.3 Architecture Decision Acceptance Record.

The earlier Sections 4, 5 and 7 preserve the original decision-process snapshot. Where they say that D-01—D-08 remain recommendations or require future acceptance, that wording is superseded by this addendum and the WP-17.2A.3 acceptance record.

The subsequent architecture baselines are also accepted:
- WP-17.2A.6 — Account, Workspace and Membership Lifecycle Model.
- WP-17.2A.7 — Consolidated Capability and Resource Authorization Model.

WP-17.2A.8 is the current readiness and live-catalog gate. No physical schema, migration, backfill, live database mutation, application enforcement, Finance change or deployment is authorized by acceptance of these design decisions.
