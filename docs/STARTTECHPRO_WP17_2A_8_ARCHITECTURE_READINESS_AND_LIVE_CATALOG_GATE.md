# WP-17.2A.8 — Architecture Readiness, Acceptance Boundaries & Live Catalog Gate

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-17.2A.8  
**Status:** ARCHITECTURE ACCEPTANCE COMPLETE — LIVE CATALOG GATE OPEN  
**Branch:** `connector/architecture-foundation`  
**Baseline:** WP-17.2A.1—WP-17.2A.7  
**Purpose:** define the exact conditions to close the shared Identity / Account / Workspace architecture-preparation stage and safely begin physical design  
**Excluded:** database connection, SQL execution, DDL, migrations, backfill, application enforcement, Finance changes, deployment and any change to `ecosystem-v1`

## 1. Executive disposition

The repository design package now contains:
- accepted foundational Identity / Account / Workspace decisions;
- accepted shared-ownership security decisions D-01—D-08;
- a logical relational and security blueprint;
- the accepted Account / Workspace / Membership lifecycle baseline;
- the accepted normative role-to-capability and resource-boundary baseline;
- a documented source audit of the checked-in migration set and legacy Principal ownership.

The architecture acceptance review is complete: WP-17.2A.6 and WP-17.2A.7 were explicitly accepted and recorded in WP-17.2A.3. The repository design package is ready for evidence-based catalog reconciliation. It is **not** sufficient to author physical schema or migrations because the deployed database catalog has not been obtained and reconciled.

### Current status

| Area | Disposition | Evidence / next condition |
|---|---|---|
| Canonical Principal | Repository baseline established | `auth.users.id`; no second CONNECTOR Principal |
| Account / Workspace domain rules | Foundational decisions accepted | WP-17.2A.1 and acceptance record |
| Security invariants D-01—D-08 | Accepted | WP-17.2A.5 and acceptance addendum |
| Relational model | Logical design only | WP-17.2A.2; physical names/types catalog-dependent |
| Lifecycle model | Accepted architecture baseline | WP-17.2A.6 and WP-17.2A.3 acceptance addendum |
| Capability/resource model | Accepted normative design baseline | WP-17.2A.7 and WP-17.2A.3 acceptance addendum |
| Checked-in migration audit | Completed for 23 repository migrations | WP-17.2A source audit |
| Deployed database catalog | Not inspected | Authorized read-only snapshot required |
| SQL / migration design | Blocked | Do not start until all gates below pass |
| Durable Runtime persistence | Blocked | Shared ownership foundation and DB catalog prerequisites |

## 2. What is complete and what is not

### 2.1 Complete as repository design work

1. WP-17.2A.1 — foundational Account / Workspace decisions.
2. WP-17.2A.2 — logical relational model and security blueprint.
3. WP-17.2A.3 — architecture decision acceptance record.
4. WP-17.2A.4 — historical role/capability proposal, superseded by the accepted normative WP-17.2A.7 baseline.
5. WP-17.2A.5 — accepted D-01—D-08 shared-ownership decision register.
6. WP-17.2A.6 — accepted lifecycle architecture baseline.
7. WP-17.2A.7 — accepted normative role-to-capability and resource authorization baseline.

### 2.2 Explicitly not complete

- The detailed lifecycle and capability/resource design baselines have been explicitly accepted and recorded in WP-17.2A.3.
- Physical details that depend on the deployed catalog, existing RLS, grants, or actual application behavior remain subject to evidence-based reconciliation.
- No authorized live catalog snapshot has been inspected.
- No deployed-vs-repository migration drift analysis has been performed.
- No physical relational schema, RLS design or migration plan is approved.
- No application authorization enforcement or data backfill is implemented.

## 3. Final architecture acceptance checklist

The following checklist records the accepted design baseline. Acceptance of D-01—D-08 and WP-17.2A.6/.7 is preserved; catalog-dependent physical details remain open.

### A. Foundational model

- [x] Principal remains the authenticated identity represented by `auth.users.id`.
- [x] One shared Account and Workspace model is used across StartTechPro.
- [x] Workspace membership is explicit and independent from Account membership.
- [x] Exactly one default Workspace per operational Account.
- [x] Personal Account has exactly one designated primary Principal.
- [x] Organization Account retains at least one active Owner.
- [x] Initial Project transition supports one Account + one Workspace binding.
- [x] Account-based Finance ownership migration is excluded from this package.

### B. Accepted security invariants

- [x] Account governance does not imply Workspace content access.
- [x] Organization Account Owner has no automatic Workspace content membership.
- [x] Principal closure must not orphan or cascade-delete critical resources.
- [x] Current membership state is separate from append-only security/domain events.
- [x] Prefer narrow direct RLS policies; helpers require justification and catalog review.
- [x] Billing Manager has no general Finance ledger or money-movement authority.
- [x] Workspace Admin does not inherit destructive, secrets, integration, device or high-impact CONNECTOR privileges.
- [x] Resource authorization follows the authoritative domain and explicit scope.

### C. Accepted lifecycle and authorization design baseline

- [x] WP-17.2A.6 lifecycle state vocabulary, transition constraints, ownership continuity and membership lifecycle semantics accepted.
- [x] WP-17.2A.7 Account and Workspace role-to-capability mappings accepted as the normative design baseline.
- [x] Privileged resource-specific capability boundaries for Projects, artifacts, devices, integrations/secrets and CONNECTOR accepted.
- [x] Task creation, cancellation, reconciliation, action approval and action execution remain distinct authorization capabilities.
- [x] Invitation, re-invitation, expiry, suspension and revocation semantics accepted as part of the lifecycle baseline.
- [x] Organization Account Owner / Workspace membership separation and protected ownership-transfer workflow accepted.

The exact accepted document revisions and scope are recorded in WP-17.2A.3. Acceptance does not substitute for deployed-catalog evidence or authorize physical implementation.

## 4. Live database catalog gate — export only, no ChatGPT provider connection

This gate does **not** authorize or require ChatGPT to connect to Supabase, create a Supabase integration, receive credentials, create cloud resources or operate a live database connection. Supabase is a legacy implementation dependency only, not the selected target infrastructure. The accepted infrastructure decision is recorded in ADR-001 and the CONNECTOR Master Architecture: no new Supabase/Firebase/Yandex Cloud or other infrastructure connection now; future Yandex services require a separate technology study and approval.

For this work package, the only acceptable catalog evidence is a sanitized, read-only export independently collected by an authorized database operator through an already approved administrative process and supplied as a file. If such an export is unavailable or not authorized, the gate remains blocked. No ChatGPT connector or direct database connection will be created to obtain it.



The repository audit is not evidence of the deployed database. Before physical schema design, an authorized operator must provide a sanitized, read-only catalog snapshot from the actual target database.

### 4.1 Required access properties

- Read-only database principal, scoped to catalog inspection and narrowly approved aggregate metadata.
- No service-role key, owner credential or general application credential in ChatGPT messages.
- No user passwords, access tokens, payment data, secrets, email lists or row-level business data in the export.
- No INSERT, UPDATE, DELETE, DDL, migration, function invocation with side effects or transaction that changes state.
- Record database identity, server version, capture time and migration history source.
- If a read-only access path is not approved or available, keep the gate blocked. Do not infer deployed state from repository files or CI.

### 4.2 Required catalog coverage

1. Database identity, PostgreSQL version, installed extensions and schemas.
2. All relevant relations, columns, types, nullability, defaults, generated/identity properties and ownership.
3. Primary keys, unique constraints, foreign keys, check constraints and FK delete/update actions.
4. Index definitions and validity.
5. RLS enabled/forced flags and complete policy expressions, roles, commands and permissive/restrictive mode.
6. Table, column, schema, sequence and function grants; default privileges.
7. Triggers, trigger functions, function owners, SECURITY DEFINER flags and function search_path configuration.
8. Auth identity tables/relations, relevant FK dependencies, profile and Principal lifecycle triggers.
9. All legacy Principal ownership references relevant to Projects, Finance, support and CONNECTOR dependencies.
10. Migration history table and deployed migration versions/checksums, where available.
11. Aggregate row-count estimates and orphan/duplicate diagnostics only where approved; no raw personal/business rows.
12. Evidence of any schema objects not represented in checked-in migrations.

### 4.3 Reconciliation output

The catalog review must produce:
- repository migration object vs deployed object matrix;
- missing, additional and drifted columns/constraints/indexes/policies/triggers/functions;
- exact legacy ownership/FK dependency graph;
- actual RLS/grant boundary assessment;
- discrepancies and uncertainty register;
- explicit go/no-go recommendation for physical design.

Every finding must be tagged as **verified deployed**, **verified repository**, **inferred**, or **unknown**. Inference must never be presented as deployed fact.

## 5. Read-only PostgreSQL catalog query pack

The following statements are an optional collection template for an authorized database operator. They are read-only SELECT statements and are **not to be executed by this work package**. Adapt only after the database owner approves the target and scope. Run under the approved read-only principal.

### 5.1 Database and session identity

```sql
SELECT
  current_database() AS database_name,
  current_user AS inspection_role,
  current_setting('server_version') AS server_version,
  current_timestamp AS captured_at;
```

### 5.2 Schemas and relations

```sql
SELECT
  n.nspname AS schema_name,
  c.relname AS relation_name,
  c.relkind AS relation_kind,
  pg_get_userbyid(c.relowner) AS relation_owner,
  c.reltuples::bigint AS estimated_rows,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
  AND n.nspname NOT LIKE 'pg_toast%'
  AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
ORDER BY n.nspname, c.relname;
```

### 5.3 Columns, types and defaults

```sql
SELECT
  table_schema,
  table_name,
  ordinal_position,
  column_name,
  data_type,
  udt_schema,
  udt_name,
  is_nullable,
  column_default,
  is_identity,
  identity_generation,
  is_generated,
  generation_expression
FROM information_schema.columns
WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
ORDER BY table_schema, table_name, ordinal_position;
```

### 5.4 Constraints and referential actions

```sql
SELECT
  ns.nspname AS schema_name,
  cls.relname AS table_name,
  con.conname AS constraint_name,
  con.contype AS constraint_type,
  pg_get_constraintdef(con.oid, true) AS definition,
  con.convalidated AS validated
FROM pg_constraint con
JOIN pg_class cls ON cls.oid = con.conrelid
JOIN pg_namespace ns ON ns.oid = cls.relnamespace
WHERE ns.nspname NOT IN ('pg_catalog', 'information_schema')
ORDER BY ns.nspname, cls.relname, con.conname;
```

### 5.5 Indexes

```sql
SELECT
  ns.nspname AS schema_name,
  tbl.relname AS table_name,
  idx.relname AS index_name,
  index_meta.indisprimary AS is_primary,
  index_meta.indisunique AS is_unique,
  index_meta.indisvalid AS is_valid,
  index_meta.indisready AS is_ready,
  index_meta.indislive AS is_live,
  pg_get_indexdef(index_meta.indexrelid) AS index_definition
FROM pg_index index_meta
JOIN pg_class tbl ON tbl.oid = index_meta.indrelid
JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
JOIN pg_class idx ON idx.oid = index_meta.indexrelid
WHERE ns.nspname NOT IN ('pg_catalog', 'information_schema')
  AND ns.nspname NOT LIKE 'pg_toast%'
ORDER BY ns.nspname, tbl.relname, idx.relname;
```

### 5.6 RLS policies

```sql
SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
ORDER BY schemaname, tablename, policyname;
```

### 5.7 Triggers

```sql
SELECT
  ns.nspname AS schema_name,
  cls.relname AS table_name,
  trg.tgname AS trigger_name,
  pg_get_triggerdef(trg.oid, true) AS trigger_definition,
  proc_ns.nspname AS function_schema,
  proc.proname AS function_name
FROM pg_trigger trg
JOIN pg_class cls ON cls.oid = trg.tgrelid
JOIN pg_namespace ns ON ns.oid = cls.relnamespace
JOIN pg_proc proc ON proc.oid = trg.tgfoid
JOIN pg_namespace proc_ns ON proc_ns.oid = proc.pronamespace
WHERE NOT trg.tgisinternal
  AND ns.nspname NOT IN ('pg_catalog', 'information_schema')
ORDER BY ns.nspname, cls.relname, trg.tgname;
```

### 5.8 Function security metadata

```sql
SELECT
  ns.nspname AS schema_name,
  proc.proname AS function_name,
  pg_get_userbyid(proc.proowner) AS function_owner,
  proc.prosecdef AS security_definer,
  proc.proconfig AS function_settings,
  pg_get_function_identity_arguments(proc.oid) AS identity_arguments
FROM pg_proc proc
JOIN pg_namespace ns ON ns.oid = proc.pronamespace
WHERE ns.nspname NOT IN ('pg_catalog', 'information_schema')
ORDER BY ns.nspname, proc.proname;
```

Function source text should be exported only if specifically authorized and sanitized. Never export embedded credentials or secret values.

### 5.9 Object grants

```sql
SELECT
  table_schema,
  table_name,
  grantee,
  privilege_type,
  is_grantable
FROM information_schema.table_privileges
WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
ORDER BY table_schema, table_name, grantee, privilege_type;
```

```sql
SELECT
  routine_schema,
  routine_name,
  grantee,
  privilege_type,
  is_grantable
FROM information_schema.routine_privileges
WHERE routine_schema NOT IN ('pg_catalog', 'information_schema')
ORDER BY routine_schema, routine_name, grantee, privilege_type;
```

### 5.10 Schema, sequence, column and default privileges

```sql
SELECT
  ns.nspname AS schema_name,
  pg_get_userbyid(ns.nspowner) AS schema_owner,
  COALESCE(grantee.rolname, 'PUBLIC') AS grantee,
  privilege.privilege_type,
  privilege.is_grantable
FROM pg_namespace ns
CROSS JOIN LATERAL aclexplode(
  COALESCE(ns.nspacl, acldefault('n', ns.nspowner))
) AS privilege
LEFT JOIN pg_roles grantee ON grantee.oid = privilege.grantee
WHERE ns.nspname NOT IN ('pg_catalog', 'information_schema')
  AND ns.nspname NOT LIKE 'pg_toast%'
ORDER BY ns.nspname, grantee, privilege.privilege_type;
```

```sql
SELECT
  table_schema,
  table_name,
  column_name,
  grantee,
  privilege_type,
  is_grantable
FROM information_schema.column_privileges
WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
ORDER BY table_schema, table_name, column_name, grantee, privilege_type;
```

```sql
SELECT
  object_schema,
  object_name,
  grantee,
  privilege_type,
  is_grantable
FROM information_schema.usage_privileges
ORDER BY object_schema, object_name, grantee, privilege_type;
```

```sql
SELECT
  ns.nspname AS schema_name,
  cls.relname AS sequence_name,
  grantee.rolname AS grantee,
  privilege.privilege_type,
  privilege.is_grantable
FROM pg_class cls
JOIN pg_namespace ns ON ns.oid = cls.relnamespace
CROSS JOIN LATERAL aclexplode(COALESCE(cls.relacl, acldefault('S', cls.relowner))) AS privilege
LEFT JOIN pg_roles grantee ON grantee.oid = privilege.grantee
WHERE cls.relkind = 'S'
  AND ns.nspname NOT IN ('pg_catalog', 'information_schema')
ORDER BY ns.nspname, cls.relname, grantee.rolname, privilege.privilege_type;
```

```sql
SELECT
  defacl.defaclrole::regrole AS grantor_role,
  ns.nspname AS schema_name,
  defacl.defaclobjtype AS object_type,
  defacl.defaclacl AS default_acl
FROM pg_default_acl defacl
LEFT JOIN pg_namespace ns ON ns.oid = defacl.defaclnamespace
ORDER BY grantor_role::text, schema_name, object_type;
```

### 5.11 Installed extensions

```sql
SELECT
  extname,
  extversion,
  nspname AS extension_schema
FROM pg_extension
JOIN pg_namespace ON pg_namespace.oid = pg_extension.extnamespace
ORDER BY extname;
```

### 5.12 Migration history discovery

The migration-history relation name is not assumed. First identify candidate relations from the schema inventory. Export only migration identifiers, timestamps and checksums approved by the database owner; do not assume a particular migration tool or table name.

### 5.13 Database-level grants and role membership/attributes

```sql
SELECT
  db.datname AS database_name,
  COALESCE(grantee.rolname, 'PUBLIC') AS grantee,
  privilege.privilege_type,
  privilege.is_grantable
FROM pg_database db
CROSS JOIN LATERAL aclexplode(
  COALESCE(db.datacl, acldefault('d', db.datdba))
) AS privilege
LEFT JOIN pg_roles grantee ON grantee.oid = privilege.grantee
WHERE db.datname = current_database()
ORDER BY db.datname, grantee, privilege.privilege_type;
```

```sql
SELECT
  role_meta.rolname AS role_name,
  role_meta.rolsuper AS is_superuser,
  role_meta.rolinherit AS inherits_privileges,
  role_meta.rolcreaterole AS can_create_roles,
  role_meta.rolcreatedb AS can_create_databases,
  role_meta.rolreplication AS can_replicate,
  role_meta.rolbypassrls AS bypasses_rls,
  role_meta.rolcanlogin AS can_login
FROM pg_roles role_meta
ORDER BY role_meta.rolname;
```

```sql
SELECT
  granted_role.rolname AS granted_role,
  member_role.rolname AS member_role,
  grantor_role.rolname AS grantor_role,
  membership.admin_option
FROM pg_auth_members membership
JOIN pg_roles granted_role ON granted_role.oid = membership.roleid
JOIN pg_roles member_role ON member_role.oid = membership.member
JOIN pg_roles grantor_role ON grantor_role.oid = membership.grantor
ORDER BY granted_role.rolname, member_role.rolname;
```

These queries expose role and privilege metadata only. Do not export password verifiers, authentication secrets, role configuration values or credential material. If provider-managed role names are sensitive under the target environment's policy, pseudonymize consistently while preserving membership relationships and privilege attributes.

## 6. Safe handling and evidence format

The sanitized snapshot should be delivered as a controlled file artifact through an already approved administrative file-transfer process, not pasted as an unbounded chat transcript. This does not authorize creation of a ChatGPT connector or any new third-party integration.

Required manifest:
- target environment label (non-secret, e.g. staging or production-read-only);
- capture timestamp and PostgreSQL version;
- inspection role name (not credential);
- query-pack version and any deviations;
- included schemas and excluded sensitive fields;
- migration-history source;
- operator attestation that collection was read-only;
- checksum of the snapshot artifact.

Before analysis, verify that the snapshot contains no secrets or row-level personal/business data. If it does, stop and request a sanitized replacement.

## 7. Post-catalog work sequence

Once explicit design decisions and catalog evidence are available:

1. Reconcile the deployed catalog with all checked-in migrations and prior source audit.
2. Resolve physical naming, UUID/type, FK, index and RLS design without changing legacy ownership semantics accidentally.
3. Finalize Account/Workspace/Membership constraints and lifecycle enforcement.
4. Design additive, resumable and idempotent Personal Account + default Workspace provisioning/backfill.
5. Design Project scope binding and legacy authorization parity checks.
6. Design tenant isolation and RLS negative tests using real grants/policies.
7. Prepare a separate migration implementation package with rollback/reconciliation plan.
8. Obtain explicit approval for that package before any SQL/DDL or data mutation.
9. Only after the shared ownership foundation is physically established and verified, resume WP-17.2B durable Task Runtime persistence.

## 8. Stop conditions

Stop and keep physical design blocked if:
- deployed catalog access is unavailable or unauthorized;
- catalog export omits RLS policies, grants, FK actions or relevant triggers;
- deployed objects differ materially from repository migrations without an explained migration record;
- legacy ownership dependencies are incomplete;
- any proposed FK or cascade may delete/orphan legacy Projects or Finance resources;
- Account/Workspace access depends on caller-controlled identity or scope;
- cross-tenant isolation cannot be proven;
- accepted architecture decisions conflict with newly discovered deployed constraints or cannot be implemented without an unapproved change;
- any query or collection process requires privileged credentials or changes database state.

## 9. Repository safety and final disposition

- All work remains on `connector/architecture-foundation`.
- `ecosystem-v1` remains the default branch and has not been modified by this work package. GitHub API verification on 2026-12-19 reported `protected: false`; formal GitHub branch-protection rules are therefore not confirmed as enabled. The work procedure prohibits modifying, merging into or repurposing this branch.
- No additional branch or pull request is required for this design gate.
- No live database connection was made by this work package.
- No query in Section 5 was executed.
- No SQL/DDL, migration, backfill, application route, RLS policy, Finance operation, provider, Local Agent or deployment was changed.

**WP-17.2A.8 disposition:** repository-side architecture readiness and catalog acquisition requirements are documented. The architecture decision baseline (WP-17.2A.1 and WP-17.2A.5—.7) is accepted and recorded. The remaining WP-17.2A exit gate is successful reconciliation of an authorized deployed catalog against checked-in migrations. Until then, physical Account/Workspace schema and WP-17.2B persistence remain blocked.


## 10. Catalog collection clarification — 2026-12-19

The delivery mechanism is a controlled file artifact supplied through an already approved administrative transfer process. The phrase “approved connector” is not part of the permitted collection path and must not be interpreted as authorization to create a ChatGPT or third-party integration. The schema privilege inventory uses PostgreSQL catalog ACL metadata (`pg_namespace.nspacl` with the schema default ACL) rather than relying on a non-portable information-schema view name. All catalog queries remain operator-run, read-only templates; none are executed by ChatGPT in this work package.
