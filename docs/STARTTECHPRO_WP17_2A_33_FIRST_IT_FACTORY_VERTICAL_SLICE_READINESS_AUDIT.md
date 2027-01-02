# WP-17.2A.33 — First IT Factory Vertical Slice Readiness Audit

**Status:** ARCHITECTURE DEFINED — FIRST HYBRID VERTICAL SLICE NOT IMPLEMENTATION-READY  
**Branch:** `connector/architecture-foundation`  
**Baseline HEAD:** `8a9f0b1bb6d121a4304d7c7dc345d354ac4dae6b`  
**CI baseline:** WP-17.2A.32, run 988, SUCCESS (TypeScript/lint/production build; PostgreSQL migrations and refund integrity).  
**Purpose:** assess whether the first bounded IT Factory scenario can be safely implemented from the current source and accepted architecture, distinguish existing capabilities from design-only requirements, and define evidence-based readiness gates.  
**Nature:** read-only source and architecture audit. No runtime, schema, API, device or provider implementation is authorized by this document.

## 1. Executive determination

The first IT Factory vertical slice is directionally consistent with the product architecture, but it is **not ready for implementation or end-to-end execution**.

The accepted product architecture requires a hybrid path through the existing StartTechPro ecosystem:

1. user request on an existing StartTechPro surface;
2. Principal / Account / Workspace resolution;
3. durable Task and versioned ExecutionPlan;
4. policy-gated, bounded read;
5. typed command to a paired Local Agent;
6. Computer Use on one selected desktop OS;
7. creation of a new artifact in a user-selected folder;
8. independent verification of the resulting artifact;
9. evidence and outcome linked to the common Task timeline / audit.

The repository currently provides some pure domain primitives and useful fail-closed boundaries, but it does not provide the durable coordinator, accepted authorization chain, trusted local executor, artifact lifecycle, or independent verifier needed to run that path.

**Decision:** continue with prerequisite closure and bounded technical feasibility work. Do not create a UI-only imitation, simulate a successful local action, or start physical WP-17.2B implementation.

## 2. Product and architecture invariants

The slice must preserve the accepted ADR-002 direction:

- StartTechPro remains one ecosystem; CONNECTOR is an internal capability, not a separate product/backend.
- Existing Identity, Account, Workspace, Project, Finance and Task authorities are reused; no parallel domain is introduced.
- The first vertical slice includes both cloud control and a real local executor. A cloud-only demo is not acceptance of the hybrid slice.
- The model proposes and plans; it does not grant itself permissions or approve actions.
- Cloud Policy & Security and local enforcement must both permit an action.
- The initial action is limited to reading a user-selected file and creating a **new** artifact in a user-selected folder. No overwrite or deletion.
- The verifier must independently inspect the actual artifact; agent self-report is not proof.
- No payments, refunds, infrastructure provisioning, domain registration, publication, messaging, arbitrary shell, unrestricted browser/UI control or destructive operations.
- OS support is selected only after a platform feasibility spike and owner decision.
- User approval remains required for consequential actions; no autonomous deployment or publication.

## 3. Source baseline inspected

The following files were inspected at baseline HEAD. Blob SHAs are recorded to make the audit reproducible.

| Source | Blob SHA | Evidence used |
|---|---|---|
| `docs/ADR-002-UNIFIED-ECOSYSTEM-INTEGRATED-COMPUTER-USE.md` | `1c73bb3a5b62dcd0b47d6e0e0aef1e5371814437` | Unified ecosystem, hybrid first slice and exclusions |
| `docs/MTS-03-COMPUTER-USE-LOCAL-AGENT.md` | `495ba37ccfa63126aaca82cbdeb0917dfa324e8a` | Pairing, typed command, local policy, file safety, verifier and stop requirements |
| `docs/MTS-04-DEVICES-INTEGRATIONS-AUTOMATION-WORKSPACE-MEMORY.md` | `953a83ad2808ebf9bdb5b6cd554a4cb653bb1dd7` | Device and shared workspace integration direction |
| `packages/ecosystem-runtime/src/task.ts` | `27c99635961e73496cca7340f9d08b49d9d26615` | Pure Task aggregate and scope validation |
| `packages/ecosystem-runtime/src/execution-plan.ts` | `cde7708393ed0913a36a08999a1434c98363cf6c` | Plan graph, dependencies and snapshot validation |
| `packages/ecosystem-runtime/src/step-state-machine.ts` | `c8799ff7a921cd2061c7fece4bd9238478a69090` | Pure Step transitions; approval boolean limitation |
| `packages/ecosystem-runtime/src/attempt.ts` | `fe5c8ad8c436fd3e1a63082ad00e1a6916076759` | Pure Attempt lifecycle and ordinal validation |
| `packages/orchestrator/src/orchestrator.ts` | `ee097562d4cf681b29a7e29dcc7c230b04dcad76` | In-memory orchestration and simulated agent invocation |
| `packages/orchestrator/src/agents.ts` | `6096b0d492f26bfff5744683470bd7f084cfb1a6` | Agent catalogue and default chain prompts |
| `packages/orchestrator/src/provisioner.ts` | `142d9a511b8562fa8200c233fcea7d60e91ac80c` | Simulation separated from disabled live provisioning |
| `apps/portal/src/app/api/projects/create/route.ts` | `94026b2c9470bfcc4098c0f7f5f9fdf514e9fbaa` | Authenticated fail-closed 503 for project provisioning |
| `apps/portal/src/app/api/orchestrator/provision/route.ts` | `db71406ed693b23b9638f45244098d7c097cb100` | Authenticated fail-closed 503 for provisioning |

This is a targeted source review, not a claim that every file or every possible execution path in the repository has been exhaustively audited.

## 4. Current capability assessment

### 4.1 Shared Task domain primitives — PARTIAL FOUNDATION

Present:
- Task aggregate with Principal / Account / optional Workspace and Project scope;
- deterministic validation and immutable data envelopes;
- versioned ExecutionPlan and DAG validation;
- Step transition rules and dependency checks;
- Attempt lifecycle and per-Step ordinal validation;
- canonical Task event envelope and sequence checks.

Not established by these primitives:
- durable storage and transactional coordination across Task / Plan / Step / Attempt / Event;
- atomic outbox, leases, fencing, worker ownership or crash recovery;
- cross-process idempotency and dispatch guarantees;
- authoritative membership, Policy Decision, Action Approval and one-time Execution Claim verification;
- proof that a Task may be terminalized only after all external effects are reconciled.

A pure state machine is not a durable runtime.

### 4.2 Existing Orchestrator — NOT A TRUSTED EXECUTION RUNTIME

Source inspection confirms:
- orchestration state is held in a process-local object and Maps;
- chain and steps are constructed in memory;
- the agent call path is explicitly simulated outside production;
- production agent invocation throws when a provider is not configured;
- the catalogue defines roles/prompts and suggested models, not authenticated executor identities or enforceable capabilities.

It must not be used as the first-slice execution authority or represented as a durable production agent runtime.

### 4.3 Local Agent and Computer Use — DESIGN ONLY

MTS-03 defines important requirements, but this audit did not find a demonstrated implementation of:
- secure device pairing and key lifecycle;
- authenticated, expiring, nonce-protected command dispatch;
- cloud and local policy enforcement;
- a selected OS adapter with enforceable file boundary;
- safe new-file creation and overwrite prevention;
- local process integrity and trustworthy execution receipts;
- independently governed verifier;
- Emergency Stop behavior across queued, running and disconnected states.

No OS is selected. No local agent pairing or device test is claimed.

### 4.4 Artifact lifecycle and verification — NOT ESTABLISHED

The first slice needs an artifact contract covering:
- artifact identity and owner scope;
- source Task / Plan / Step / Attempt references;
- selected destination authorization;
- create-new semantics and collision handling;
- bounded file type and size;
- content digest and metadata;
- temporary-write / atomic-finalize behavior where supported;
- authoritative storage and access policy;
- independent read-back and content verification;
- evidence retention and privacy.

This audit does not identify an accepted shared artifact authority and end-to-end local-to-cloud artifact lifecycle sufficient for the first slice. The artifact domain must be identified and reused or explicitly accepted; do not create a parallel generic storage system.

### 4.5 Project provisioning — SAFELY UNAVAILABLE

The project creation and orchestrator provisioning routes return authenticated 503 responses with `PROVISIONING_UNAVAILABLE`. The package provisioner separates simulation from live provider operations and deliberately fails closed. This is a correct safety boundary, not a missing shortcut to bypass.

The first artifact-creation slice must not invoke project provisioning, create infrastructure, register domains or connect new providers.

## 5. Readiness matrix

| Slice capability | Current evidence | Required closure | Readiness |
|---|---|---|---|
| Existing authenticated StartTechPro surface | Existing Portal auth patterns; this slice has no accepted request contract | Define request entry and authorization boundary without adding a parallel identity | PARTIAL |
| Principal / Account / Workspace scope | Logical architecture accepted; deployed catalog export not reconciled | D-13.11 / WP-17.2A.8 and authoritative membership contract | BLOCKED |
| Durable Task / Plan / Step / Attempt | Pure package exists | TR-01—TR-04, D-13.8 and separately authorized persistence/runtime proposal | BLOCKED |
| Policy / Approval / Claim | Option B logical owner accepted; detailed records and lifecycle remain proposals | D-13.1—D-13.10 owner dispositions, including Finance boundary | BLOCKED |
| Typed command contract | MTS-03 design describes fields and validation | EXD decisions; canonical intent/digest; authenticated service/device identity | BLOCKED |
| Local Agent pairing | Design only | EXD-01—EXD-14, threat acceptance, key custody and selected OS | BLOCKED |
| OS file adapter | No accepted OS or verified implementation | Platform spike, allowlist, traversal/symlink/TOCTOU tests, no-overwrite proof | BLOCKED |
| Artifact authority | End-to-end lifecycle not demonstrated | Artifact owner, scope, storage, retention, digest and read-back contract | BLOCKED |
| Independent verifier | Requirement exists; trusted implementation/authority not established | Verifier owner, independent source and accepted postconditions | BLOCKED |
| Task timeline / audit evidence | Pure event envelope exists; end-to-end causal chain not demonstrated | D-13.10, TR event semantics, evidence integrity/privacy | BLOCKED |
| Emergency Stop | Design requirement only | EXD/TM decisions, local/offline semantics and measurable SLO | BLOCKED |
| Hybrid end-to-end tests | AV-01—AV-40 are proposed specifications | Owner acceptance, isolated test harness, real implementation and retained evidence | NOT EXECUTED |

## 6. Required end-to-end contract

The first-slice contract should be decomposed into explicit stages. The following is a target acceptance flow, not an implemented flow.

| Stage | Input | Required authority / check | Output evidence | Fail-closed behavior |
|---|---|---|---|---|
| 1. Request intake | User goal and requested artifact | Authenticated Principal; bounded request validation | Request reference and correlation ID | Reject unauthenticated or malformed request |
| 2. Scope resolution | Principal and resource context | Authoritative Account / Workspace membership and resource scope | Scope snapshot/version reference | Deny on missing, stale or ambiguous scope |
| 3. Task and plan | Validated request | Durable Task Runtime; immutable Plan version and dependencies | Task / Plan / Step identities | No execution without durable accepted plan |
| 4. Policy evaluation | Exact proposed read/create actions | Policy & Security grant and decision; required approval | Immutable decision and action-intent reference | Hold/deny on stale or incomplete evidence |
| 5. Device authorization | Selected paired device/session | Device identity, current pairing, scope, capabilities and revoke state | Device/session binding | Reject unknown, revoked or mismatched device |
| 6. Dispatch claim | Exact action and approved intent | One-time Execution Claim, nonce, expiry, idempotency and fencing | Claim and dispatch references | Only one valid claim may cross dispatch boundary |
| 7. Local read | User-selected file | Visible consent, path allowlist, file-type/size bounds, local policy | Minimal read receipt and content digest | No path escape, hidden capture or secret-store access |
| 8. Artifact create | User-selected destination and bounded content | Create-new only, collision-safe path handling, local confirmation if required | New artifact ID/path and digest | Never overwrite; collision returns conflict |
| 9. Independent verification | Expected postconditions and artifact reference | Verifier independent of agent/model result | Read-back digest, content assertions and verifier decision | Task remains unverified/unknown on missing or mismatched evidence |
| 10. Finalization | All stage evidence | Task Runtime terminalization gate and domain evidence | Task timeline and audit correlation | No success on unresolved attempt/effect |
| 11. Stop/recovery | Stop, disconnect, crash or revoke signal | Cloud and local stop policy, fencing and reconciliation | Stop/unknown/reconciled evidence | Do not blindly retry unknown external effect |

## 7. Minimal safe action scope

The first-slice action catalogue should be limited to:

**Allowed only after the gates are accepted and implementation separately authorized**
- observe only the user-selected application/window under visible session consent;
- read one explicitly selected file within an authorized folder, with file type and size limits;
- create one new artifact under a user-selected folder;
- read the newly created artifact back and verify it;
- attach minimal evidence to the Task.

**Excluded**
- arbitrary shell, terminal or scripts;
- unrestricted browser or UI automation;
- reading arbitrary directories, credential stores or unrelated user files;
- overwrite, append to existing files, delete, rename or move;
- install software, elevate privileges, change OS security settings;
- send messages, publish, deploy, buy domains or provision infrastructure;
- payment, refund, wallet or other financial operation;
- autonomous follow-on improvements or deployment.

The exact file types, maximum sizes, folder selection model, consent UX and OS-specific filesystem guarantees are owner decisions, not values inferred by this audit.

## 8. Blocking decisions and evidence

The following gates remain relevant:

1. **D-13.11 / WP-17.2A.8:** authorized operator supplies sanitized read-only deployed catalog; reconcile actual deployed privileges and objects against checked-in migrations.
2. **D-13.1—D-13.10:** accept Policy & Security authoritative records, action digest, claim semantics, workload identity, Task evidence and Finance boundary individually.
3. **TR-01—TR-04:** accept replan/retry, external effect uncertainty, resume/requeue and complete-history terminalization.
4. **EXD-01—EXD-14:** accept device identity/pairing, command integrity, local enforcement, verifier, privacy, supported OS, stop and update trust.
5. **TM-01—TM-12:** accept platform threat assumptions, residual risk, stop SLO and evidence.
6. **AV-01—AV-40:** accept each adversarial test contract; execute only against an authorized implementation in an isolated environment.
7. **Artifact authority:** identify and approve the existing domain owner and contract; no parallel Artifact/Storage source of truth.
8. **Separate WP-17.2B proposal and authorization:** no persistence or runtime work until all applicable prerequisites are reconciled.

The owner roles identified in prior documents are not proof that named accountable individuals have accepted these decisions.

## 9. Recommended next work, in dependency order

### Track A — External evidence and shared foundations
- Obtain and validate the authorized sanitized catalog export.
- Reconcile Principal, Account/Workspace ownership, deployed grants, default ACLs, RLS, Storage and realtime.
- Record deployed-only objects and differences; do not infer missing production state from repository files.

### Track B — Authorization and durable runtime contracts
- Resolve D-13.1—D-13.10 and TR-01—TR-04 individually.
- Define exact action intent, digest vectors, approval eligibility, one-time claim boundary, workload identity and fail-closed behavior.
- Define durable Task recovery and cross-domain effect reconciliation.

### Track C — Local platform feasibility
- Compare supported desktop OS options against native file APIs, accessibility, process isolation, key storage, signing/update, packaging, consent and stop guarantees.
- Select one OS only through explicit owner decision after evidence-based spike.
- Do not install or pair an agent as part of this documentation stage.

### Track D — Artifact and verifier contract
- Identify the authoritative artifact domain and existing storage capability.
- Specify create-new collision semantics, content digest, safe finalization, access/retention and read-back.
- Assign verifier ownership and define checks independent from agent/model self-report.

### Track E — Bounded implementation proposal
- Reconcile all accepted contracts into one minimal vertical slice proposal.
- Define exact code/package boundaries, threat tests, observability, rollback, privacy and test environment.
- Obtain explicit authorization before any implementation commit.

Do not generate additional near-duplicate readiness documents. The next meaningful closure should be the actual catalog artifact, explicit owner decisions, platform spike evidence or a separately authorized implementation proposal.

## 10. CI interpretation

WP-17.2A.32 commit `8a9f0b1bb6d121a4304d7c7dc345d354ac4dae6b` passed CI run `53299752987` (run 988):
- Typecheck, lint and production build — SUCCESS.
- PostgreSQL migrations and refund integrity — SUCCESS.

This confirms the configured repository checks at that commit. It does **not** run the first-slice hybrid E2E, prove a Local Agent exists, test a selected OS, verify artifact creation, close owner decisions or authorize implementation.

## 11. Explicit non-actions

This audit did not:
- change application code, tests, package manifests, schema, SQL/DDL, migrations or RLS;
- query or connect to any live database;
- request or use credentials;
- connect Supabase, Yandex, Firebase or another new provider;
- pair a device, install an agent or perform Computer Use;
- create an artifact on a user's device;
- execute payment, refund, provisioning, publication, messaging or other external effects;
- modify Financial Core / Ledger;
- modify `ecosystem-v1`;
- authorize WP-17.2B, production activation or production-readiness claims.

## 12. Final status

**The first IT Factory vertical slice is architecturally specified but implementation-blocked.**

- Existing pure Task / Plan / Step / Attempt primitives: PRESENT.
- Durable Task Runtime: NOT IMPLEMENTED.
- Accepted end-to-end Policy / Approval / Claim contract: OPEN.
- Trusted Local Agent / Computer Use: DESIGN ONLY.
- Selected desktop OS: NOT SELECTED.
- Artifact lifecycle and independent verifier: NOT ESTABLISHED.
- Hybrid E2E tests: NOT EXECUTED.
- Deployed catalog reconciliation: BLOCKED pending authorized export.
- WP-17.2B implementation authorization: NOT GRANTED.

The correct next action is prerequisite closure, not a mock demo or premature executor implementation. StartTechPro remains one ecosystem; CONNECTOR's hybrid IT Factory objective is preserved without introducing parallel identity, workspace, task, finance or storage authorities.
