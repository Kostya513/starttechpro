# WP-17.2A.3 — Architecture Decision Acceptance & Remaining Security Decisions

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-17.2A.3  
**Status:** PRIMARY DOMAIN DECISIONS ACCEPTED; SECONDARY SECURITY DECISIONS PROPOSED  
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

