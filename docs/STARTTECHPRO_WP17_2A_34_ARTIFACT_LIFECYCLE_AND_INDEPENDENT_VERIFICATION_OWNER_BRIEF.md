# WP-17.2A.34 — Artifact Lifecycle and Independent Verification Owner Brief

**Status:** SOURCE AUDIT COMPLETE — ARTIFACT AUTHORITY AND LIFECYCLE OWNER DECISIONS OPEN  
**Branch:** `connector/architecture-foundation`  
**Audited baseline HEAD:** `9f902521f5d4281d8b6929058e2584873d98689b`  
**Pre-write branch HEAD:** verified equal to audited baseline.  
**Purpose:** distinguish existing project-version history from a CONNECTOR artifact authority; define the minimum lifecycle, provenance, integrity and independent verification contracts required for the first bounded IT Factory slice.  
**Nature:** architecture / owner decision brief only. This document does not accept decisions or authorize code, storage, database, API, device or provider implementation.

## 1. Executive determination

StartTechPro has a project-versioning domain. It does **not**, on the inspected source evidence, have an established universal CONNECTOR Artifact authority or a proven end-to-end local-file artifact lifecycle.

The distinction is material:

- `project_versions` represents a versioned change to an existing project, including a JSONB `files` payload.
- The first CONNECTOR IT Factory slice needs a verifiable output artifact that may exist outside a project, originate from a Task execution, be created on a selected local device, and be independently read back and checked.
- A Task event is a record of execution history; it must not become the file/blob store.
- A file path or storage URL is a locator, not an artifact identity or proof of content.
- An executor's claim that a file was created is not independent verification.

**Recommendation:** define a shared logical Artifact domain contract and an independent Verification Evidence contract, while deferring physical placement and storage choice until the existing deployed catalog and domain ownership are reconciled. Reuse the existing project-version domain for project changes; do not repurpose it as a generic file store and do not create a second competing project-version system.

No new package, table, bucket, schema, API, endpoint, device agent or provider integration is approved by this brief.

## 2. Source baseline and evidence

The following source files were checked at the audited baseline. Their blob identifiers are included for reproducibility.

| Source | Blob SHA | Finding |
|---|---|---|
| `supabase/migrations/004_project_versions.sql` | `93d4b4e534d61c6eae68b5ea2fbc605c9a4e7103` | Project-scoped version history; JSONB `files` stores change payloads; ownership is linked to `projects` |
| `supabase/migrations/020_atomic_project_version_creation.sql` | `cad78c06461a866bcab84abe06daa6eb40131d6a` | Atomic/idempotent project-version creation; project row lock serializes inserts; receipt is service-role only |
| `packages/ecosystem-runtime/src/task.ts` | `27c99635961e73496cca7340f9d08b49d9d26615` | Task carries request digest/reference and scope; no Artifact identity or binary content contract |
| `packages/ecosystem-runtime/src/canonical-task-event.ts` | `418a088836b38ab1e51f4e8b650ab245693e52fe` | Task event payload is bounded JSON; event envelope includes classification and causal metadata; not a binary object store |
| `docs/STARTTECHPRO_WP17_2A_29_CROSS_APP_EXECUTION_STORAGE_AND_REALTIME_BOUNDARY_AUDIT.md` | `3014dbd666b5c42ee6e155169b3cad579b486aeb` | Previous path/migration audit found no dedicated checked-in Storage bucket or realtime publication migration; deployed state remains unknown |

The recursive source tree at the audited baseline was complete (452 entries, not truncated). A path-level inventory did not identify a dedicated generic Artifact package or standalone storage/realtime implementation module. This is not proof that no relevant helper or deployed capability exists elsewhere. GitHub code search did not return usable results for the storage/upload queries in this audit; therefore no exhaustive source-wide absence claim is made.

The deployed database catalog, effective grants/default ACLs, object-storage buckets and policies, and any externally managed storage configuration have not been inspected. WP-17.2A.8 remains the authoritative reconciliation gate.

## 3. Existing Project Version authority — preserve, do not overload

### 3.1 What exists

Migration 004 creates `project_versions` with:
- UUID identity;
- mandatory `project_id` foreign key;
- per-project version number and parent version;
- branch, title, description, author, agent name and status;
- JSONB `files` change payload and RAG context;
- project-scoped RLS policies.

Migration 020 adds:
- a project-version creation receipt keyed by project and idempotency key;
- a project-row serialization point;
- parent-version/project consistency validation;
- request-payload equality on idempotent replay;
- an atomic service-role-only creation RPC;
- restricted access to the receipt and function.

This is meaningful infrastructure and must remain the authority for **project-version changes**.

### 3.2 What it does not establish

The inspected schema does not establish:
- a project-independent Artifact identity;
- Account/Workspace-scoped artifact ownership independent of a Project;
- a binary/object storage contract;
- safe local device file creation;
- content-addressed identity or immutable content digest contract;
- artifact retention, quarantine, deletion or legal hold lifecycle;
- artifact access purpose and time-bounded download capability;
- provenance from Task → Plan → Step → Attempt → executor → output;
- independent read-back verification;
- a verifier identity separate from the producing executor;
- cross-device artifact transfer or synchronization.

Do not add these semantics by overloading `project_versions.files`, and do not use `project_version_creation_receipts` as generic artifact idempotency receipts.

### 3.3 Required boundary

A project version may reference one or more Artifact identities as inputs/outputs once the authoritative relationship is approved. The Project Version remains the record of a project change; Artifact remains the identity and lifecycle of a produced object. A Task event records causality and evidence references, not the object bytes.

## 4. Proposed logical Artifact contract (owner decision required)

The following is a proposal for owner review, not an accepted schema.

### 4.1 Identity and scope

Each Artifact should have:
- opaque immutable Artifact ID;
- authoritative owning domain and owner reference;
- Principal attribution (creator/requester) where applicable;
- Account and Workspace scope resolved from authoritative membership;
- optional Project reference, without requiring every Artifact to belong to a Project;
- classification and handling policy;
- created time and lifecycle state.

The Artifact ID must not be a path, filename, URL, bucket key or content digest. A digest can be used to verify bytes, but must not replace authorization or ownership.

### 4.2 Provenance

For a CONNECTOR-produced Artifact, provenance should link:
- originating Task and immutable Plan version;
- producing Step and Attempt;
- exact approved action / execution claim reference;
- executor type and authenticated device/session identity, where local execution is used;
- source inputs as references, not copied secrets;
- output content digest and byte length;
- creation timestamp and correlation/causation references;
- verifier run and verification result.

Provenance should be append-only or otherwise tamper-evident. Corrections should create new evidence, not rewrite historical claims.

### 4.3 Content and storage separation

Artifact metadata and object bytes are separate concerns:
- Artifact metadata is the authority for identity, ownership, classification, provenance and lifecycle.
- Content storage is an implementation detail selected only after the storage owner, deployed capabilities, access model, region, encryption, retention and threat model are approved.
- A storage locator is opaque and must not grant access by itself.
- User-visible download/read access must be purpose-bound, scope-checked and time-limited where a signed capability is used.
- Task events should store bounded references, digests and classification metadata, never file bytes or bearer URLs.
- Secrets, credentials, unrestricted screenshots and unrelated user data must not be copied into artifact metadata or task events.

The current audit does not select Supabase Storage or any other provider. No new storage connection is authorized.

### 4.4 Lifecycle proposal

Proposed logical states:

1. `requested` — a bounded output is planned but does not yet exist.
2. `creating` — a specific authorized attempt has claimed the exact create action.
3. `quarantined` — bytes exist but are not yet trusted or user-visible.
4. `verifying` — independent read-back and postcondition checks are running.
5. `available` — integrity, scope and required verification have passed.
6. `rejected` — verification or policy checks failed; access is blocked.
7. `revoked` — access is withdrawn, without erasing historical provenance.
8. `expired` — retention policy ended availability.
9. `deleted` — content deletion was authorized and confirmed, with minimal non-content audit tombstone retained where required.

The lifecycle must define transitions, actors, preconditions, idempotency, retry behavior and race handling. `unknown` / reconciliation-required outcomes must be represented where the storage side effect may have occurred but cannot be confirmed. An unknown create must not be blindly retried to a potentially different path.

A new file created by the first slice should be create-only. Existing destination collision returns conflict; it must never silently overwrite, append, rename or delete.

## 5. Independent verification contract

### 5.1 Independence requirement

The producer and verifier must not share the same trust assertion. A local agent saying “created successfully”, a model summary, a successful process exit code, or an event emitted by the same executor is insufficient.

The verifier must obtain the resulting object through an independently authorized read path and evaluate explicit postconditions. Where technically feasible, the verifier should be a separate component/process with a separately scoped identity and access grant.

The exact physical separation and owner are open decisions. The first slice must not mark an Artifact available or a Task succeeded until the accepted verifier contract has passed.

### 5.2 Minimum verification assertions for first slice

For a create-new file action, verification should establish:

1. expected destination is within the user-selected and authorized folder;
2. final path is the exact path authorized for this action;
3. no pre-existing file was overwritten;
4. object exists and is readable through the independent read path;
5. actual byte length equals the recorded length and is within the approved limit;
6. independently computed digest equals the producer's declared digest;
7. media type / file type matches the bounded allowlist;
8. required content-level postconditions pass (not just existence);
9. Artifact scope and Task/Plan/Step/Attempt provenance are consistent;
10. no secret or unrelated file content was captured in evidence.

A digest match proves byte equality relative to the digest, not that the content is safe, correct, non-malicious or semantically satisfies the user's request. Content-level verification and policy checks remain necessary.

### 5.3 Verification result

The result should be a structured, immutable evidence record containing:
- verifier identity/version;
- Artifact ID and expected object reference;
- verification policy/version;
- actual digest and byte length;
- assertion outcomes;
- timestamp and correlation reference;
- result: pass / fail / indeterminate;
- bounded failure reason and classification.

Do not embed full file contents, screenshots or bearer access URLs in the verification record. If a verifier cannot access the object or a check is indeterminate, the Artifact remains quarantined or reconciliation-required; the Task cannot report verified success.

## 6. First-slice file safety contract

The initial local action is intentionally narrow.

**Potentially allowed after all decisions and implementation authorization:**
- read one user-selected input file under explicit visible consent;
- create one new output file in one user-selected folder;
- verify the newly created output through an independent read path;
- attach minimal provenance and verification evidence to the Task timeline.

**Explicitly excluded:**
- arbitrary directory crawling;
- credential stores, browser profiles or unrelated personal data;
- shell, terminal, script execution or arbitrary process launch;
- overwrite, append, delete, rename or move;
- privilege elevation or OS security setting changes;
- unrestricted screenshots or screen recording;
- upload to a cloud provider before storage authority and consent are accepted;
- publication, deployment, messaging, domain registration, payments or provisioning.

The selected OS, supported file types, maximum size, folder authorization model, symlink/reparse-point behavior, path normalization and atomic-create guarantees require a separate platform spike and owner acceptance.

## 7. Cross-domain authority boundaries

| Concern | Authority | Artifact interaction |
|---|---|---|
| Principal identity | Existing Identity | Attribution only; identity does not itself grant resource access |
| Account / Workspace ownership and membership | Existing shared ownership domain, subject to WP-17.2A reconciliation | Resolves scope; no parallel membership model |
| Project change history | Existing Project / Project Version domain | Links project changes to Artifact references; does not become generic storage |
| Artifact identity and lifecycle | Proposed shared Artifact authority; owner not yet assigned | Owns metadata, classification, provenance, retention and availability |
| Content bytes | Existing or separately approved storage authority; not selected | Stores bytes; does not independently authorize access |
| Policy / Security | Shared Policy & Security bounded context, decisions pending | Authorizes exact read/create/download actions and verifier access |
| Task Runtime | CONNECTOR Task Runtime | Coordinates execution and references Artifact/evidence; not storage authority |
| Local Agent / Computer Use | Trusted executor, decisions pending | Performs bounded local read/create; cannot approve itself |
| Independent verifier | Separately governed verifier authority, owner pending | Reads back and checks actual output; cannot rely solely on producer claims |
| Finance | Existing Financial Core / Ledger | No Artifact authority over money movement; financial records remain independent |

No generic Workspace permission should implicitly grant access to secrets, device evidence, private screenshots, finance data or every Artifact in the Workspace. Classification and purpose-specific authorization are required.

## 8. Owner decisions requested (all OPEN)

The following questions require explicit accountable-owner responses. This brief does not accept any answer on behalf of an owner.

| ID | Decision required | Proposed default for review |
|---|---|---|
| ART-01 | Who owns the canonical Artifact domain and lifecycle? | One shared logical authority; physical placement deferred |
| ART-02 | Which existing domain/storage capability can be reused? | Inventory/reconcile before creating any new storage authority |
| ART-03 | Which scopes may own Artifacts? | Account/Workspace with optional Project reference, subject to authoritative membership |
| ART-04 | Which data classifications and handling rules apply? | At minimum public/internal/sensitive plus explicit restricted/secret handling |
| ART-05 | What is immutable identity vs mutable metadata? | Immutable Artifact ID and provenance; lifecycle changes append evidence |
| ART-06 | Which storage provider and region are permitted? | No provider selected until security, catalog and privacy review |
| ART-07 | Who authorizes read, create, download, export and deletion? | Policy & Security exact-action decisions; owner-domain checks remain mandatory |
| ART-08 | What retention, expiry, legal hold and deletion evidence are required? | Domain-specific policy; do not infer from Workspace membership |
| ART-09 | What verifier is independent enough for the first slice? | Separate verifier identity and independent read-back; exact process boundary pending |
| ART-10 | What constitutes semantic success for each supported artifact type? | Explicit per-type postconditions; existence/digest alone insufficient |
| ART-11 | What is the local/cloud trust boundary for content transfer? | No cloud upload until exact action, consent and storage access are approved |
| ART-12 | What is the unknown-outcome/reconciliation procedure? | Quarantine and reconcile; never blind retry or claim success |
| ART-13 | Which file types, size limits and OS are in the first allowlist? | Decide only after platform feasibility spike |
| ART-14 | What audit evidence may be retained and for how long? | Minimal classified evidence; no secrets, bearer URLs or unnecessary content |

The existing open decisions remain open: D-13.1—D-13.10, TR-01—TR-04, EXD-01—EXD-14 and TM-01—TM-12. ART decisions add detail to the first-slice Artifact boundary; they do not replace or implicitly resolve the existing owner decisions.

## 9. Acceptance and verification matrix

Before any Artifact implementation is proposed, owners should accept the relevant contracts and the implementation proposal should include at least these adversarial tests:

| Test | Required expected behavior |
|---|---|
| Cross-Account / Workspace artifact reference | Deny; no metadata or content disclosure |
| Revoked membership during download | Deny after authoritative re-evaluation |
| Expired or reused execution claim | Reject dispatch / create |
| Path traversal and encoded traversal | Reject before filesystem operation |
| Symlink / reparse-point escape | Reject; no write outside authorized root |
| Existing destination collision | Conflict; existing bytes unchanged |
| Concurrent duplicate create | One logical operation; idempotent result or conflict, never duplicate uncontrolled side effect |
| Crash after bytes created but before receipt | Quarantine/reconcile; no blind retry |
| Producer reports wrong digest | Independent verifier fails |
| Producer fabricates success event | No Artifact availability or Task success |
| Verifier unavailable | Indeterminate; no verified success |
| Content type / size mismatch | Reject or quarantine |
| Storage locator leakage | Locator alone cannot grant access |
| Expired/revoked access capability | Deny |
| Artifact scope changed by caller | Reject; immutable owner scope |
| Deletion while verifier/download active | Defined serialization/revocation behavior; preserve audit evidence |
| Sensitive content in event payload | Reject or redact before persistence |
| Task cancellation during create | Reconcile external effect; no false cancellation-success claim |

These are proposed test requirements, not executed tests. They should be integrated with the existing AV threat/test traceability register after owner acceptance, avoiding duplicate test identifiers and preserving the canonical threat matrix.

## 10. Dependency and implementation gate

The Artifact workstream is dependent on, not a shortcut around, the existing gates:

1. WP-17.2A.8 / D-13.11: authorized sanitized deployed-catalog export and reconciliation, including relevant storage objects, grants, policies, buckets and realtime metadata if present.
2. ART-01—ART-14: accountable owner dispositions and accepted logical contract.
3. D-13.1—D-13.10: accepted Policy & Security records, exact-action binding, claims, identity, Task evidence and Finance boundary.
4. TR-01—TR-04: accepted Task recovery, retry, resume and terminalization behavior.
5. EXD / TM decisions: trusted executor, platform, privacy, verifier, emergency stop and threat acceptance.
6. Explicit identification of existing artifact/storage capabilities and proof of their actual scope.
7. A bounded implementation proposal identifying exact files, domain owners, tests, migrations (if any), rollback and operational evidence.
8. Separate explicit authorization before any code, schema, SQL/DDL, API, storage provider, local agent or production changes.

WP-17.2B remains blocked. This brief does not authorize physical schema design, migration planning, bucket creation or storage-provider selection.

## 11. Explicit non-actions

This work did not:
- change source code, tests, package manifests or application routes;
- create a new Artifact package, schema, table, bucket or API;
- change `project_versions` or its creation RPC;
- create or modify SQL/DDL/migrations/RLS;
- connect to a live database or inspect deployed catalog state;
- request or use credentials;
- connect Supabase, Yandex, Firebase or another provider;
- install or pair a local agent or operate a user device;
- upload, read or create any user file;
- modify Financial Core / Ledger;
- modify `ecosystem-v1`;
- accept owner decisions or authorize WP-17.2B / production activation.

## 12. Determination

**Existing project-version history is real and should be preserved. A universal CONNECTOR Artifact lifecycle and independent verifier are not yet demonstrated.**

The next valid closure is not another generic architecture description and not premature storage implementation. It is:
- authorized deployed-catalog evidence;
- explicit Artifact authority and lifecycle owner decisions;
- identification of existing reusable storage/artifact capabilities;
- verifier ownership and accepted postconditions;
- then a bounded, separately authorized implementation proposal.

Until then, CONNECTOR must not claim that an agent-created file is a verified Artifact or that a Task succeeded merely because the executor reported success.
