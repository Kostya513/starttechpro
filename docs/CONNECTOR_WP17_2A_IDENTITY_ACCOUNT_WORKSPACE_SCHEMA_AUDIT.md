# WP-17.2A — Identity, Account and Workspace physical schema audit

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-17.2A  
**Status:** repository-source audit completed; live catalog verification BLOCKED / NOT PERFORMED  
**Branch:** `connector/architecture-foundation`  
**Audit baseline:** `a543b6252bc7a229cdd7c0f2cc6efb1a77f96cba`  
**Scope:** all 23 checked-in Supabase migrations, SQL test bootstrap, relevant identity/account-closure application routes and architecture contracts  
**Non-goals:** no schema changes, migrations, data backfill, provider configuration, live database access or production changes

## 1. Executive conclusion

The checked-in repository does **not** contain a physical ecosystem-wide Account / Workspace ownership model.

The current Principal is the authenticated Supabase Auth identity (`auth.users.id`). The `profiles` record is a one-to-one profile extension. The `principal_lifecycle` record is a shared lifecycle control for that Principal. None of these is a canonical Account aggregate.

The tables `account_closure_requests` and `account_closure_events` represent requests and evidence for closing a Principal's access/lifecycle. They do not represent Accounts, Account membership, Organizations or Workspaces.

The checked-in migration history contains no definitions for:
- `accounts`;
- `account_memberships`;
- `workspaces`;
- `workspace_memberships`;
- `project_scope_bindings`.

The architecture ERD already identifies those as proposed shared ecosystem records, not existing physical tables. The current source audit confirms that distinction.

**Disposition:** the physical ownership prerequisite in WP-17.2 is not satisfied. Do not implement runtime persistence tables or backfill until the shared ownership model is separately designed, reviewed and approved, and the actual target database catalog is verified.

## 2. Evidence reviewed

### 2.1 Complete checked-in migration inventory

All 23 files in `supabase/migrations` were enumerated and reviewed for table definitions, foreign-key ownership, identity references, RLS enablement and policies:

1. `001_financial_architecture.sql`
2. `002_legal_compliance.sql`
3. `003_payments_subscriptions.sql`
4. `004_project_versions.sql`
5. `005_analytics.sql`
6. `006_admin_tables.sql`
7. `007_support_tickets.sql`
8. `008_security_payment_hardening.sql`
9. `009_partner_referral_attribution.sql`
10. `010_welcome_notification_idempotency.sql`
11. `011_contact_intake_rate_limit.sql`
12. `012_payment_intent_idempotency.sql`
13. `013_yookassa_refund_lifecycle.sql`
14. `014_yookassa_refund_receipt_status.sql`
15. `015_refund_debt_ledger_type.sql`
16. `016_refund_operation_receipt_semantics.sql`
17. `017_audit_log_rpc_hardening.sql`
18. `018_identity_trust_consent_foundation.sql`
19. `019_rpc_trust_boundary_hardening.sql`
20. `020_atomic_project_version_creation.sql`
21. `021_account_closure_foundation.sql`
22. `022_principal_lifecycle_privileged_guards.sql`
23. `023_financial_obligation_ledger_foundation.sql`

Relevant source files:
- `supabase/tests/bootstrap.sql`;
- `apps/portal/src/lib/principal-lifecycle.ts`;
- `apps/portal/src/app/api/account/closure/route.ts`;
- `docs/STARTTECHPRO_P0_RELATIONAL_OWNERSHIP_ERD_RLS.md`;
- `docs/STARTTECHPRO_CURRENT_DOMAIN_ARCHITECTURE.md`;
- `docs/STARTTECHPRO_P0_ACCOUNT_CLOSURE_RUNTIME_AUDIT.md`;
- `docs/STARTTECHPRO_WP13A_ACCOUNT_CLOSURE_TECHNICAL_DESIGN.md`;
- `docs/STARTTECHPRO_SQL_RLS_FINANCIAL_LIFECYCLE_AUDIT.md`;
- `docs/CONNECTOR_WP17_2_DURABLE_TASK_RUNTIME_DESIGN_AND_TECHNICAL_PLAN.md`.

### 2.2 What the current schema actually establishes

| Concept | Physical evidence | Assessment |
|---|---|---|
| Principal / Auth identity | `auth.users.id` | Current canonical authenticated identity |
| Profile | `profiles.id → auth.users.id` | One-to-one profile extension, not Account |
| Principal lifecycle | `principal_lifecycle.principal_id → auth.users.id` | Shared lifecycle control; not Account |
| Closure request | `account_closure_requests.principal_id` | Principal closure request, not Account aggregate |
| Closure event | `account_closure_events` | Closure evidence for Principal lifecycle |
| Account | No table in checked-in migrations | Designed only |
| AccountMembership | No table in checked-in migrations | Designed only |
| Workspace | No table in checked-in migrations | Designed only |
| WorkspaceMembership | No table in checked-in migrations | Designed only |
| Project scope binding | No table in checked-in migrations | Designed only |
| Admin Task | `tasks` | Internal Admin task domain; must not be reused |
| Historical agent execution | `agent_executions` | Existing legacy/admin execution history; must not be repurposed |
| Execution Runtime Task | No durable runtime tables found | WP-17.2 target, not yet implemented |

### 2.3 Principal and profile details

Migration 002 creates `profiles` with `id` referencing `auth.users(id)`. Migration 018 adds consent/trust records and the registration profile trigger; it does not create an ecosystem Principal projection or Account model.

Migration 021 creates `principal_lifecycle` with a primary key referencing `auth.users(id) ON DELETE RESTRICT`, backfills one lifecycle row per existing Auth user and installs a trigger for new users. Its own table comment explicitly describes it as a Principal lifecycle shared by Portal, Internal and CONNECTOR, not a parallel identity provider or Account table.

The current Portal lifecycle library resolves a Principal ID and reads `principal_lifecycle`. The closure API authenticates with Supabase Auth and reads/updates Principal closure requests through narrow RPCs. The current code therefore implements Principal lifecycle semantics, not multi-account membership semantics.

### 2.4 Legacy ownership and migration constraints

The current schema is substantially Principal-owned:
- `projects.user_id` references `auth.users.id` with `ON DELETE CASCADE`;
- wallets and wallet transactions use Auth Principal ownership;
- payments and subscriptions use Auth Principal ownership;
- partner, investment, license, support, analytics and Admin records retain legacy Principal attribution/ownership semantics.

Project versions are linked to existing Projects. Migration 022 guards project-version operations by resolving the legacy Project owner and checking Principal lifecycle.

These legacy references must not be bulk-renamed or rewritten as part of CONNECTOR persistence. A future Project-to-Account mapping must preserve current access semantics and cannot silently broaden project access.

### 2.5 Existing Admin task boundary

Migration 006 defines:
- `tasks` for Internal Admin work management;
- `agent_executions` for historical agent execution records.

These are not the canonical CONNECTOR Execution Task aggregate. WP-17.2 continues to require a separate `execution_tasks` model, but that model must reference the shared ecosystem Account/Workspace ownership once it exists.

### 2.6 RLS and test harness observations

The migration set enables RLS on many current tables and defines table-specific policies, generally based on `auth.uid()`, legacy `user_id`/Principal ownership or service-role operations. The checked-in model is not yet a shared Account/Workspace membership-based tenant boundary.

The SQL test bootstrap creates a local test surface for `auth.users`, `auth.uid()`, `auth.jwt()` and roles. It is a migration test fixture, not evidence of the actual deployed database catalog, grants, default privileges, exposed schemas, extensions or provider configuration.

The audit did not connect to a live Supabase/PostgreSQL database. Therefore, this report makes a claim about the checked-in repository source only, not about an external or deployed database.

## 3. Architectural implications

### 3.1 Do not equate Principal with Account

The target model must support:
- one Personal Account for every existing Principal;
- future Organization Accounts;
- multiple Principals as Account members;
- multiple Workspaces within an Account;
- explicit Workspace membership and access;
- future Projects and artifacts scoped to Account/Workspace without breaking legacy Principal ownership.

A Principal is an authenticated actor. An Account is the ecosystem ownership and commercial/administrative boundary. A Workspace is a collaborative operating scope. They are distinct domain concepts.

### 3.2 Do not reuse closure tables

The name `account_closure_requests` is historical/product terminology for a Principal closure request. Its FK, RPC behavior and application route are Principal-centric. It must not be used as evidence that an Account aggregate already exists, and must not be renamed or repurposed in this work package.

### 3.3 Do not insert runtime persistence ahead of ownership

Without canonical Account and Workspace keys:
- Task tenant ownership is ambiguous;
- cross-Account isolation cannot be expressed with trusted foreign keys;
- Workspace membership cannot be checked consistently;
- composite parent/child ownership constraints cannot be finalized;
- project scope and artifact ownership remain unresolved;
- future Organization Accounts would require another incompatible migration.

The runtime persistence package must remain blocked until these are resolved.

## 4. Required shared ownership design

A separate shared ecosystem identity/ownership design package must define, at minimum:

1. **Account**
   - stable immutable ID;
   - Personal / Organization type;
   - lifecycle and status;
   - designated primary Principal rules for Personal Accounts;
   - creation provenance and timestamps.

2. **AccountMembership**
   - Account ID + Principal ID uniqueness;
   - explicit role and membership state;
   - invitation/acceptance lifecycle if required;
   - revocation and audit semantics;
   - constraints ensuring exactly one active primary Principal for a Personal Account and no accidental duplicate Personal Account per Principal.

3. **Workspace**
   - stable ID and exactly one owning Account;
   - lifecycle/status;
   - default Workspace rules;
   - no implicit global Workspace access.

4. **WorkspaceMembership**
   - Workspace ID + Principal ID uniqueness;
   - explicit role/state;
   - parent Account consistency;
   - defined inheritance or independent membership semantics.

5. **Legacy Project compatibility**
   - additive `project_scope_bindings` or an equally explicit approved mapping;
   - one authoritative binding policy unless multi-Workspace Projects are explicitly approved;
   - preservation of existing `projects.user_id` checks during transition;
   - dual-read/authorization parity tests before changing any Project access path.

6. **Principal mapping**
   - preserve `auth.users.id` as the current Principal identifier;
   - avoid an unnecessary second Principal identity table;
   - if a Principal projection is later required, define a unique immutable one-to-one mapping and migration/backfill.

7. **Authorization**
   - Account and Workspace membership resolution;
   - server-derived actor identity;
   - RLS strategy and narrow trusted server operations;
   - immediate membership revocation behavior;
   - no trust in caller-supplied Account, Workspace, role or Principal IDs.

8. **Personal Account backfill**
   - idempotent and resumable mapping for every existing Auth Principal;
   - dry-run counts, orphan detection and duplicate detection;
   - deterministic stable IDs;
   - no destructive update to existing `user_id` columns;
   - explicit handling of Auth users whose lifecycle is not active;
   - rollback/disable plan and data reconciliation report.

## 5. Required live catalog verification

Before SQL design or migration authoring, obtain an authorized read-only catalog snapshot from the actual target database. At minimum inspect:
- schemas and exposed API schemas;
- tables, columns, data types and nullability;
- primary, unique, foreign-key and check constraints;
- FK delete/update actions;
- indexes;
- RLS enabled/forced flags and every policy expression;
- table, sequence, schema and function privileges;
- default privileges by owner/schema;
- triggers and trigger functions;
- SECURITY DEFINER functions, owners and pinned search paths;
- Auth identity mapping and actual row counts needed for a safe backfill;
- migration history and any out-of-band schema drift.

Compare the live catalog against all 23 checked-in migrations. Record every difference before proposing DDL.

No database URL, password, service-role key or other secret should be pasted into chat. Use an approved read-only access mechanism or a sanitized catalog export. If no authorized live catalog is available, mark this gate blocked; do not infer deployed state from the repository.

## 6. WP-17.2A disposition and gates

| Gate | Result | Reason |
|---|---|---|
| Enumerate all checked-in migrations | PASS | 23 migration files enumerated |
| Inspect identity/profile/lifecycle source | PASS | Principal remains Auth identity; profile and lifecycle are extensions |
| Distinguish Account closure from Account | PASS | Closure records are Principal-centric |
| Search physical Account/Workspace schema in migrations | PASS | No canonical Account/Workspace tables found |
| Identify legacy ownership dependencies | PASS | Principal-based FK ownership remains |
| Confirm Admin Task boundary | PASS | `tasks` and `agent_executions` remain separate domains |
| Verify actual deployed database catalog | BLOCKED | No authorized live catalog access/snapshot |
| Approve shared Account/Workspace schema | PENDING | Requires separate design and explicit approval |
| Approve Personal Account backfill | PENDING | Requires data inventory, idempotency and rollback design |
| Finalize runtime composite FKs and tenant RLS | BLOCKED | Depends on approved canonical ownership schema |

## 7. Recommended next work package

**WP-17.2A.1 — Shared Ecosystem Identity, Account & Workspace Foundation Design**

Design-only scope:
- canonical domain contracts and lifecycle state machines;
- Account / AccountMembership / Workspace / WorkspaceMembership ERD;
- Principal-to-Personal-Account mapping;
- Organization Account readiness;
- default Workspace and membership semantics;
- Project compatibility mapping;
- tenant authorization and RLS threat model;
- idempotent backfill and rollback strategy;
- test matrix and implementation plan.

No migration, schema change or backfill is authorized by this audit. After the design is prepared, request approval before implementation.

Once the shared ownership model is approved and its physical implementation is separately accepted, return to WP-17.2 runtime schema finalization.

## 8. Final disposition

**Repository-source audit:** complete.  
**Canonical Account/Workspace physical model in checked-in migrations:** absent.  
**Current Principal model:** `auth.users.id`, with profile and lifecycle extensions.  
**Live database catalog:** not inspected.  
**Runtime persistence readiness:** blocked by shared ownership prerequisite.  
**Protected branch:** `ecosystem-v1` remains outside scope and must remain unchanged.

No application code, SQL, database, provider, financial record or external infrastructure was modified.


## 9. Follow-up disposition — 2026-12-19

This source audit records the checked-in repository state at the time it was performed. Its Section 7 recommendation to begin WP-17.2A.1 is historical and has been completed by the subsequent work packages.

Completed after this audit:
- WP-17.2A.1 — foundational Identity / Account / Workspace decisions accepted.
- WP-17.2A.2 — logical relational and security blueprint.
- WP-17.2A.3 — architecture decision acceptance record.
- WP-17.2A.5 — D-01—D-08 accepted.
- WP-17.2A.6 — lifecycle model accepted.
- WP-17.2A.7 — capability and resource authorization model accepted.
- WP-17.2A.8 — readiness and live-catalog acquisition gate documented.

The original audit limitation remains unchanged: it covers checked-in repository sources only. It does not establish the deployed database catalog. The next required evidence is an authorized, sanitized, read-only catalog snapshot reconciled against the checked-in migration history. Until that reconciliation is complete, physical schema and WP-17.2B durable persistence remain blocked.
