# WP-17.2A.35 — Project Version and Artifact Integration Boundary Audit

**Status:** SOURCE-VERIFIED COMPATIBILITY FINDINGS — OWNER DECISIONS OPEN  
**Branch:** `connector/architecture-foundation`  
**Audited baseline HEAD:** `404634c88949d8a5f1e5d830712a1928486f46f3`  
**CI evidence:** WP-17.2A.34 / run 990 — SUCCESS (TypeScript, unit tests, lint, production build, PostgreSQL migrations, financial/refund integrity and project-version atomicity/concurrency checks).  
**Purpose:** determine precisely what the existing Project Version domain can contribute to CONNECTOR Artifacts, and which authority, authorization and lifecycle semantics must remain separate.  
**Nature:** read-only source audit and integration-boundary recommendation. No implementation is authorized.

## 1. Executive finding

The repository has a concrete, tested Project Version capability, but the currently inspected API and RLS model is Principal-owned and Project-bound. It is not a general Account/Workspace-scoped Artifact API.

The existing capability should be reused for its actual responsibility:
- version history for an existing Project;
- project-scoped parent/branch/version sequencing;
- project file-change payloads;
- idempotent and atomic creation of a Project Version.

CONNECTOR must not:
- rename Project Version to Artifact;
- store arbitrary Task outputs in `project_versions.files`;
- treat a project-version receipt as a generic Artifact creation receipt;
- assume Principal ownership is equivalent to Account/Workspace membership;
- infer that a JSONB file diff is an independently verifiable local file;
- expose the service-role Project Version RPC as a general agent capability.

**Recommendation:** retain Project Version as the Project domain's authoritative change-history aggregate. Define a distinct Artifact identity/lifecycle only if and when the accountable shared Artifact owner accepts it. Connect the two through explicit typed references and domain authorization, not table reuse or shared mutable ownership.

## 2. Exact source evidence

### 2.1 Project Version schema

File: `supabase/migrations/004_project_versions.sql`  
Blob SHA: `93d4b4e534d61c6eae68b5ea2fbc605c9a4e7103`

The migration defines:
- `project_versions.id` as UUID primary key;
- mandatory `project_id` with `ON DELETE CASCADE`;
- per-project `version_number`, optional parent version and branch;
- title, description, author, agent name and commit status;
- `files JSONB` documented as an array of `{path, type, diff, content}`;
- RAG context, A/B test and performance metadata;
- project-scoped RLS policies based on `projects.user_id = auth.uid()`;
- a service-role full-access policy.

Consequences:
1. Project Version identity is subordinate to a Project.
2. Deleting a Project cascades to its Project Versions under this migration's declared FK.
3. The files payload is structured project-change data; it is not a binary object store contract.
4. The inspected RLS predicate grants visibility through the legacy project Principal owner, not through an accepted Account/Workspace membership contract.
5. This audit does not establish the deployed database's effective grants or whether later deployed changes differ.

### 2.2 Atomic creation and idempotency

File: `supabase/migrations/020_atomic_project_version_creation.sql`  
Blob SHA: `cad78c06461a866bcab84abe06daa6eb40131d6a`

The migration defines:
- `project_version_creation_receipts` keyed by `(project_id, idempotency_key)`;
- receipt payload equality on replay;
- serialization through a row lock on the owning Project;
- parent version must belong to the same Project;
- atomic insertion of Project Version and receipt;
- `create_project_version` as SECURITY INVOKER with pinned search_path;
- execution revoked from PUBLIC, anon and authenticated, granted to service_role;
- restricted access to receipts;
- a trigger assigning version number for direct inserts.

This is a good Project-domain primitive. Its idempotency key, payload and locking semantics are project-version-specific. Do not reuse it for device file creation, artifact bytes, storage uploads or Task dispatch.

### 2.3 Current Portal read API

File: `apps/portal/src/app/api/live-editor/versions/route.ts`  
Blob SHA: `89d2de6936e45ec4af576b7d2d76ad97cd6aba7b`

Observed GET behavior:
- obtains authenticated user through server Supabase client;
- requires `projectId`;
- queries `projects` by both ID and `user_id = user.id`;
- returns 404 if the Principal does not own the project;
- reads up to 100 `project_versions` for that Project;
- returns version metadata and the JSONB `files` payload.

Consequences:
- this is a Project Version history read API, not Artifact retrieval;
- it has no Artifact ID, Task/Plan/Step/Attempt provenance, content digest verification or independent verifier result;
- access is based on legacy Principal ownership, not the approved future Account/Workspace membership model;
- it cannot be reused unchanged for Organization Accounts, delegated Workspace members or non-Project Artifacts;
- this source review covers this route only and does not claim every Portal authorization path has identical behavior.

### 2.4 Existing CI tests

File: `supabase/tests/project_version_atomicity.sql`  
Blob SHA: `9671f4e7187675569ff1d8568570f129894e564c`

The configured test verifies:
- service-role-only RPC execution and receipt access;
- SECURITY INVOKER on the RPC;
- project-row locking and receipt usage;
- same-key/same-payload idempotent replay;
- same-key/different-payload rejection;
- sequential per-project version numbering;
- parent Project consistency;
- missing Project rejection;
- trigger-based sequencing for direct inserts.

The concurrency test is also part of CI run 990. These checks validate Project Version creation behavior, not local file creation, Artifact authorization, storage isolation or independent verification.

## 3. Responsibility boundary

| Concern | Existing Project Version | Proposed CONNECTOR Artifact |
|---|---|---|
| Primary identity | Project Version ID | Separate opaque Artifact ID |
| Required owner | Project | Authoritative domain owner; Account/Workspace scope subject to accepted membership |
| Project dependency | Mandatory | Optional Project reference |
| Purpose | Version/change history | Produced or referenced object lifecycle |
| Content representation | JSONB project files/change payload | Metadata plus separately governed content storage |
| Idempotency | Project + request key | Exact action / Artifact operation idempotency, separately designed |
| Provenance | Project author/agent/version metadata | Task, Plan, Step, Attempt, exact authorization, executor and verifier |
| Integrity | Atomic creation and relational consistency | Independently computed content digest and postconditions |
| Verification | No independent file verifier established by this schema | Separate verifier evidence required |
| Deletion semantics | Project FK cascade in migration 004 | Retention, revoke, expire, delete and audit policy require owner decision |
| Access | Legacy project Principal ownership RLS | Classification- and purpose-bound authorization |

## 4. Safe integration patterns

These patterns are recommendations for owner review, not accepted implementation decisions.

### Pattern A — Project Version references an Artifact

When a CONNECTOR Task produces an artifact that is part of a Project change:
- Artifact remains independently identified and governed;
- Project Version records the project change;
- Project Version may reference one or more Artifact IDs through a typed, authorized relationship;
- Project Version creation remains within the Project domain;
- Artifact verification remains owned by the Artifact/verifier contract;
- Project Version success must not imply Artifact verification unless the verifier evidence is explicitly checked.

### Pattern B — Artifact exists without a Project

A generated document, report, design asset or other output may not belong to an existing Project:
- it still needs an owning domain and authorized Account/Workspace scope;
- it must not be forced into a synthetic Project merely to reuse Project Version storage;
- its Task provenance and verification remain available independently of project history.

### Pattern C — Project Version contains inline diffs

For ordinary source-code/project editing, the existing `project_versions.files` payload can continue to represent the project's change set under existing domain controls. It should not be overloaded with arbitrary binary files, device screenshots, large generated files or secrets.

## 5. Account / Workspace compatibility gap

The current API and migration 004 use `projects.user_id` / `auth.uid()` as the access relationship. The accepted WP-17.2A logical direction introduces Account and Workspace membership as distinct shared ownership/access authorities.

Before Project Version or Artifact access is exposed to Organization Account members, the implementation must define:
- how an authenticated Principal resolves the Account and Workspace containing the Project;
- whether the Project has an explicit Account/Workspace binding and which record is authoritative;
- which Workspace role permits read, create-version, approve, export and delete operations;
- how revocation and membership changes affect in-flight reads and downloads;
- how legacy Principal-owned Projects migrate without silently granting broader access;
- how project-specific authorization composes with Policy & Security exact-action decisions.

No migration, RLS policy or physical ownership binding is approved here. The deployed catalog export remains required under WP-17.2A.8 before physical schema work.

## 6. Explicit non-equivalences

The following equivalences are rejected:

- `project_versions.id` ≠ Artifact ID.
- `project_versions.files` ≠ binary/object storage.
- `project_version_creation_receipts` ≠ Artifact operation receipt.
- Project ownership ≠ general Account/Workspace membership.
- Agent name / author metadata ≠ authenticated executor identity.
- Successful Project Version insert ≠ successful local file write.
- Successful local write receipt ≠ independent verification.
- Content digest equality ≠ semantic correctness or safety.
- Task Event JSON ≠ Artifact content store.
- Project Version status `approved` ≠ CONNECTOR Action Approval or Execution Claim.

## 7. Owner decisions and acceptance

No owner decision is accepted by this audit. The following items require explicit disposition:

| ID | Decision |
|---|---|
| PVA-01 | Confirm Project Version remains sole authority for project change history |
| PVA-02 | Confirm whether Project Versions may hold typed references to shared Artifact IDs |
| PVA-03 | Identify the owning domain for Project-to-Artifact relationship and authorization |
| PVA-04 | Define Account/Workspace scope and legacy Project compatibility before multi-member access |
| PVA-05 | Define whether inline `files` payload is limited to bounded text/diff metadata and supported source files |
| PVA-06 | Define lifecycle behavior when a Project is archived/deleted but an Artifact has independent retention requirements |
| PVA-07 | Define independent verifier evidence required before a Project Version can reference a verified output |
| PVA-08 | Confirm that Project Version idempotency and Artifact operation idempotency remain separate |
| PVA-09 | Identify existing deployed storage capabilities from authorized sanitized catalog/config evidence |
| PVA-10 | Assign owner for cross-domain consistency and audit causality |

PVA decisions do not replace ART-01—ART-14, D-13.1—D-13.11, TR-01—TR-04, EXD-01—EXD-14 or TM-01—TM-12.

## 8. Implementation gate

This audit supports a narrow conclusion: the existing Project Version capability is reusable for Project change history and should be preserved. It does not authorize implementation of an Artifact domain or changes to Project Version.

Before implementation:
1. obtain and reconcile the authorized sanitized deployed catalog export;
2. accept Artifact owner and lifecycle decisions;
3. accept Project/Artifact relationship and Account/Workspace authorization decisions;
4. accept Policy & Security, Task Runtime and trusted executor contracts;
5. accept verifier ownership and postconditions;
6. produce a bounded implementation plan with explicit code and data ownership, migration strategy (if any), tests, rollback and operational evidence;
7. obtain separate explicit implementation authorization.

WP-17.2B remains blocked. No physical schema, SQL, DDL, migration, RLS, storage bucket, API or runtime implementation is authorized by this audit.

## 9. Explicit non-actions

No source code, tests, application routes, packages, schema, SQL/DDL, migrations or RLS were changed. No live database or deployed storage was queried. No credentials were requested or used. No provider was connected. No files were uploaded or created on a user device. Financial Core / Ledger and `ecosystem-v1` were not modified. No owner decision was accepted and no production-readiness claim is made.

## 10. Determination

The Project Version domain is a valid existing foundation for project change history, backed by atomicity and concurrency checks. It is not a generic Artifact system. The safest architecture is to preserve this domain, define an independently owned Artifact lifecycle, and connect them through typed references with explicit cross-domain authorization and independent verification.

The next closure should be accountable owner decisions and authorized deployed-catalog evidence, not a rewrite of the Project Version model and not a parallel file store.
