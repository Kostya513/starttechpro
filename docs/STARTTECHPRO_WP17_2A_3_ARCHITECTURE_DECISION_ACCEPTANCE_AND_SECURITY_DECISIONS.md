# WP-17.2A.3 — Architecture Decision Acceptance & Remaining Security Decisions

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-17.2A.3  
**Status:** FOUNDATIONAL AND SECURITY DESIGN DECISIONS ACCEPTED; PHYSICAL IMPLEMENTATION CATALOG-GATED  
**Branch:** `connector/architecture-foundation`  
**Baseline:** `f0d211ecc1a6df6ae86f8cf7e83d391042d71a8f`  
**Authority:** explicit user approval in the project conversation on 2026-12-19  
**Scope:** record acceptance of WP-17.2A.1's eight domain decisions and define remaining decision gates before physical schema finalization  
**Excluded:** SQL/DDL, migrations, live database access or mutation, backfill, application changes, Finance changes, deployment, provider selection and changes to `ecosystem-v1`

## 1. Acceptance record

The user explicitly confirmed all eight WP-17.2A.1 architecture decisions in full. They are accepted as the domain baseline for the shared StartTechPro Identity / Account / Workspace foundation:

1. **Independent Workspace membership.** Account membership does not automatically grant access to Workspace content. Workspace membership is explicit.
2. **Account roles.** The initial role set is `owner`, `admin`, `billing_manager`, and `member`. Effective capabilities must be centrally mapped to policy actions.
3. **Workspace roles.** The initial role set is `owner`, `admin`, `editor`, `contributor`, and `viewer`. Effective capabilities must be centrally mapped to policy actions.
4. **Default Workspace.** Every operational Account has exactly one active default Workspace.
5. **Legacy Project transition.** The initial Project scope binding is one Account + one Workspace per Project. It is additive and does not independently grant access or replace legacy `projects.user_id` authorization.
6. **Personal Account ownership.** Every Personal Account has exactly one designated primary Principal; that Principal is its owner and an owner of its default Workspace.
7. **Organization ownership.** An operational Organization Account must always retain at least one active owner. Ownership transfer and last-owner revocation must be transactionally safe.
8. **Finance boundary.** Existing Finance ownership and financial records remain unchanged. Account billing is a separate future domain decision and is not introduced by this package.

These decisions settle the domain direction. They do not approve physical DDL, data migration, application adoption, or production rollout.

## 2. Canonical domain interpretation

- Principal remains the authenticated actor identity; the current human Principal ID remains `auth.users.id` unless a separately approved identity architecture changes that.
- Account is the ownership, commercial and administrative boundary.
- AccountMembership grants Account-level capabilities only.
- Workspace belongs to exactly one Account and is a collaboration/content authorization boundary.
- WorkspaceMembership is explicit and independently revocable.
- ProjectScopeBinding is migration metadata only; it is not an authorization grant.
- CONNECTOR consumes these shared ecosystem entities and must not create parallel identity, Account or Workspace records.

## 3. Secondary decisions still required

The following topics were identified in WP-17.2A.2. They are not silently decided by acceptance of the eight primary decisions.

### 3.1 Organization Account owners and Workspace content

**Recommendation:** an Organization Account owner does not automatically receive content membership in every Workspace. Account governance authority and Workspace content access remain separate. If an owner needs content access, create an explicit WorkspaceMembership with the appropriate Workspace role.

Reason: this preserves least privilege and makes every content-access grant visible, revocable and auditable.

### 3.2 Account administrators and Workspace membership administration

**Recommendation:** an Account owner/admin may administer Workspace membership as a governance capability without automatically receiving Workspace content access. The operation must be recorded with actor, target Principal, Workspace, role, reason/provenance and timestamp. An Account admin must not be able to grant themselves content access invisibly; any self-enrollment is an explicit membership event subject to policy.

Reason: operational administration should not imply access to confidential Workspace data.

### 3.3 Principal closure and ownership continuity

**Recommendation:** Principal closure must not cascade-delete Account, Workspace, Project or Finance ownership. Before final closure of a Principal who is a Personal Account primary owner or the last Organization Account owner, the system must require a valid ownership transfer or an explicitly approved exceptional disposition. While unresolved, the affected Account should enter a restricted/suspended governance state according to a documented lifecycle policy; historical data remains subject to retention and legal hold. The existing Principal closure lifecycle remains authoritative for the Principal itself.

Reason: account ownership cannot be orphaned, and legal/retention obligations must not be bypassed by identity deletion.

### 3.4 Membership history model

**Recommendation:** use current-state membership rows for efficient authorization, supplemented by append-only membership/security events for audit history. Do not make event replay the only source for every authorization check in the first implementation. Define retention, actor attribution, event ordering and tamper-resistance before implementation.

Reason: this provides simple current authorization state while preserving a durable explanation of grants, role changes, suspension and revocation.

### 3.5 RLS implementation strategy

**Recommendation:** prefer direct, narrowly scoped RLS policies for simple row-ownership and membership predicates. Use helper functions only where they materially reduce duplicated complex predicates and can be made safe with fixed `search_path`, least-privilege ownership/grants, explicit actor resolution and negative tests. Final choice is catalog-dependent and must be validated against the deployed schema, grants, existing policies and function behavior.

Reason: neither a blanket helper-function architecture nor duplicated complex policy logic should be imposed before inspecting the actual database.

## 4. Permission model requirement

Role labels are not permissions by themselves. Before SQL or application implementation, produce a capability matrix covering at least:

- Account read/update and lifecycle operations;
- Account member invitation, acceptance, role change, suspension and revocation;
- owner transfer and last-owner protection;
- Workspace create, rename, archive, restore and default designation;
- Workspace member invitation, role change and revocation;
- Workspace content read/create/update/delete by resource class;
- Project visibility and legacy ownership parity;
- billing visibility and allowed Finance request operations;
- CONNECTOR task creation, approval, execution, cancellation and artifact access.

The matrix must distinguish: **who can administer membership**, **who can read content**, **who can mutate content**, and **who can approve/execute privileged actions**. No role should implicitly bypass Policy, Approval, Finance or CONNECTOR execution controls.

## 5. Required evidence before physical schema

The repository audit covers checked-in migrations only; it is not evidence of the deployed database catalog. Before authoring DDL, obtain an authorized read-only catalog snapshot and reconcile it with repository migrations, including:

- schemas, relations, columns and data types;
- PK, unique, FK, check and exclusion constraints;
- FK delete/update actions and indexes;
- RLS enabled/forced state and complete policy expressions;
- grants, default privileges and sequence privileges;
- triggers and trigger functions;
- SECURITY DEFINER functions, owners and `search_path`;
- Auth identity mapping and Principal lifecycle dependencies;
- relevant legacy ownership references and migration history/drift.

If this evidence is unavailable, physical schema design remains blocked. Do not infer live state from local CI or checked-in migration files.

## 6. Next gated sequence

1. Review and accept/amend the five secondary recommendations in Section 3.
2. Complete the role-to-capability matrix.
3. Obtain and reconcile the authorized read-only deployed catalog.
4. Finalize physical names, types, keys, constraints, indexes, RLS and grants against that catalog.
5. Produce a migration, backfill, rollout, rollback and verification plan.
6. Request separate explicit approval before any SQL migration or application implementation.

## 7. Safety and repository boundaries

- Work only in `connector/architecture-foundation`.
- Never modify, merge into or retarget work toward `ecosystem-v1`.
- Do not create another branch or PR as part of this work package.
- Do not modify Finance records, existing Project ownership, Principal closure records or legacy Admin `tasks`.
- No live database access/mutation, SQL, backfill, application route, provider, deployment or production activation is authorized here.

## 8. Current disposition

**WP-17.2A.1:** eight primary domain decisions accepted.  
**WP-17.2A.2:** logical relational/security blueprint remains the design baseline.  
**WP-17.2A.3:** acceptance record and secondary recommendations documented.  
**Physical schema / SQL:** blocked on secondary decision closure and authorized live catalog evidence.  
**WP-17.2 durable persistence:** remains blocked until shared Account/Workspace ownership is physically established and accepted.



## 9. WP-17.2A.5 decision acceptance addendum — 2026-12-19

The user explicitly accepted all eight recommendations D-01 through D-08 in the WP-17.2A.5 Shared Ownership Decision Register.

Their status is now **ACCEPTED ARCHITECTURE DECISIONS** and supersedes the earlier "recommendation" / "still required" status recorded in Sections 3 and 8 above. The earlier text is retained as historical context for the decision process.

Accepted outcomes:

1. Account Owner/Admin governance authority does not imply Workspace content access. Workspace content access requires explicit active WorkspaceMembership.
2. Organization Account Owner has no automatic Workspace content membership; any content access requires explicit WorkspaceMembership.
3. Principal closure must not cascade-delete or orphan Account, Workspace, Project, Finance or CONNECTOR resources. Critical ownership must be transferred or handled through an explicitly approved exceptional disposition before final closure.
4. Current-state membership records are supplemented by append-only security/domain events for membership and ownership transitions.
5. Prefer narrow direct RLS policies for simple predicates; use hardened helper functions only when justified and validated against the deployed catalog.
6. Billing Manager is limited to the defined billing scope and does not receive general Finance ledger, wallet, refund, payout, transfer, investment or ledger-adjustment authority.
7. Workspace Admin does not automatically receive destructive-content, secrets, integrations, device-control or high-impact CONNECTOR privileges; these require distinct capabilities and policy/approval gates.
8. Resources are classified by authoritative domain and explicit scope. Project bindings, task relations, Account roles and UI visibility do not independently grant resource access. Finance and secrets remain outside generic Workspace content access.

These accepted decisions close the D-01—D-08 decision gate. They do **not** authorize SQL/DDL, migrations, backfill, live database mutation, application enforcement, Finance changes or deployment.

## 10. Updated disposition

- WP-17.2A.1 foundational Account / Workspace decisions: **ACCEPTED**.
- WP-17.2A.5 D-01 through D-08: **ACCEPTED**.
- Role-to-capability matrix WP-17.2A.4: **must be reconciled as a normative matrix against the accepted decisions**.
- Account / Workspace / Membership lifecycle vocabulary and transition invariants: **next design artifact; subject to review**.
- Physical schema / SQL: **BLOCKED** until authorized read-only deployed-catalog evidence is obtained and reconciled.
- Durable Task Runtime persistence: **BLOCKED** until shared Account / Workspace ownership is physically established and separately accepted.


## 11. WP-17.2A.6 and WP-17.2A.7 architecture acceptance addendum — 2026-12-19

The user explicitly accepted the WP-17.2A.6 Account, Workspace and Membership Lifecycle Model and the WP-17.2A.7 Normative Capability and Resource Authorization Model as the architecture basis for subsequent implementation.

Accepted source artifacts:
- WP-17.2A.6: `docs/STARTTECHPRO_WP17_2A_6_ACCOUNT_WORKSPACE_MEMBERSHIP_LIFECYCLE_MODEL.md`, accepted source commit `59ff88c48b98286d1e791a47f340387a9b0c289a`.
- WP-17.2A.7: `docs/STARTTECHPRO_WP17_2A_7_NORMATIVE_CAPABILITY_RESOURCE_AUTHORIZATION_MODEL.md`, accepted source commit `19b1fbbde8f660e4ec5e4a541940454070b8d7d6`.

Acceptance scope:
1. The lifecycle state vocabulary, transition rules, invariants, ownership continuity requirements and membership lifecycle model in WP-17.2A.6 are accepted as the shared Identity / Account / Workspace foundation design baseline.
2. The consolidated capability identifiers, role-to-capability mapping proposals, resource authority boundaries, authorization decision order and verification scenarios in WP-17.2A.7 are accepted as the normative authorization design baseline.
3. The previously accepted foundational decisions and D-01—D-08 remain binding. In particular, Account governance does not imply Workspace content access; Workspace membership remains explicit; Principal closure cannot orphan shared resources; Finance and secrets remain governed by their authoritative domains; privileged CONNECTOR actions remain separately gated.
4. WP-17.2A.7 is the consolidated current authorization model. WP-17.2A.4 remains historical input and is not an independent competing policy baseline.
5. Any implementation-level detail that depends on the deployed catalog, physical schema, existing RLS, grants, or actual application behavior remains subject to evidence-based reconciliation. Acceptance of the architecture does not authorize guessing deployed state.

This acceptance authorizes the next design/reconciliation work only. It does **not** authorize SQL/DDL, migrations, backfill, live database mutation, application enforcement, Finance changes, provider activation, Local Agent or Computer Use activation, deployment, or changes to `ecosystem-v1`.

## 12. Updated WP-17.2A disposition

- WP-17.2A.1 foundational Identity / Account / Workspace decisions: **ACCEPTED**.
- WP-17.2A.5 D-01—D-08 shared ownership decisions: **ACCEPTED**.
- WP-17.2A.6 lifecycle model: **ACCEPTED AS ARCHITECTURE BASELINE**.
- WP-17.2A.7 capability and resource authorization model: **ACCEPTED AS NORMATIVE DESIGN BASELINE**.
- WP-17.2A.8 readiness and live catalog gate: **DOCUMENTED; live catalog evidence NOT YET PROVIDED OR VERIFIED**.
- Physical schema / SQL / backfill: **BLOCKED** pending authorized read-only live catalog acquisition and reconciliation.
- WP-17.2B durable persistence implementation: **BLOCKED** pending physical shared ownership foundation and separate implementation approval.

## 13. Supersession and final acceptance reconciliation — 2026-12-19

This addendum supersedes any earlier status wording in Sections 10 and 12 that described WP-17.2A.6 lifecycle decisions or WP-17.2A.7 authorization decisions as future work, proposals awaiting review, or not yet accepted.

- WP-17.2A.6 lifecycle model: **ACCEPTED AS ARCHITECTURE BASELINE**.
- WP-17.2A.7 capability and resource authorization model: **ACCEPTED AS NORMATIVE DESIGN BASELINE**.
- WP-17.2A.4 remains historical input; WP-17.2A.7 is the consolidated normative authorization baseline.
- WP-17.2A.8 repository readiness work is documented; authorized deployed-catalog evidence and reconciliation remain outstanding.
- Physical schema, SQL/DDL, migration/backfill and WP-17.2B persistence remain blocked pending catalog reconciliation and their respective separate approvals.

This status reconciliation changes documentation only and grants no implementation, database, deployment, provider, Finance or ecosystem-v1 permissions.


## 14. Current status summary — 2026-12-19

This summary is authoritative for the current WP-17.2A design status and supersedes earlier historical disposition snapshots in this document:

- WP-17.2A.1 foundational Identity / Account / Workspace decisions: **ACCEPTED AND BINDING**.
- WP-17.2A.2 logical relational/security blueprint: **ACCEPTED LOGICAL DESIGN BASELINE**; physical schema remains catalog-gated.
- WP-17.2A.5 D-01—D-08: **ACCEPTED AND BINDING**.
- WP-17.2A.6 lifecycle model: **ACCEPTED ARCHITECTURE BASELINE**.
- WP-17.2A.7 capability/resource authorization model: **ACCEPTED NORMATIVE DESIGN BASELINE**.
- WP-17.2A.4: **HISTORICAL INPUT**, superseded by WP-17.2A.7.
- WP-17.2A.8: repository readiness documented; authorized deployed-catalog export and reconciliation remain outstanding.
- WP-17.2A physical schema, SQL/DDL, migration and backfill: **BLOCKED** pending catalog reconciliation and separate implementation approval.
- WP-17.2B durable Task Runtime persistence: **BLOCKED** until the shared ownership foundation is physically established, reconciled and separately approved.

No Supabase connection, integration or credential collection is authorized or required. The only catalog-evidence path is a sanitized, read-only export independently collected by an authorized database operator through an already approved administrative process. No live database access or mutation, Finance change, provider activation, Local Agent/Computer Use activation, deployment or change to `ecosystem-v1` is authorized by this status summary.
