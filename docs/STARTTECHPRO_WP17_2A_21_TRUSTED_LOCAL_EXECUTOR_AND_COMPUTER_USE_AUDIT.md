# WP-17.2A.21 — Trusted Local Executor and Computer Use Source Audit

Status: **READ-ONLY SOURCE AUDIT COMPLETE — ARCHITECTURE FINDINGS FOR OWNER REVIEW; NOT ACCEPTED**
Branch: `connector/architecture-foundation`
Baseline HEAD verified before creation: `a2bfa7d1f9ea6476892d30bf043408183aa59ef8`
Prerequisite CI: run #976 — completed SUCCESS (typecheck/lint/production build; PostgreSQL migrations/refund integrity).
Scope: checked-in source and architecture documents only. No live database, device, local agent, external provider or production environment was accessed.

## 1. Purpose and decision boundary

This audit examines the boundary between CONNECTOR Task Runtime / Orchestrator / Policy & Security and a future trusted Local Agent / Computer Use executor.

The objective is to distinguish:
- accepted architecture that already constrains the design;
- existing code that actually runs today;
- documented future capabilities that are not implemented;
- missing contracts that must be decided before a safe hybrid execution implementation.

This is a source audit, not a threat-model sign-off or implementation plan approval. It authorizes no code, package, API, schema, SQL/DDL, migration, RLS, worker, queue, outbox, lease, device pairing, provider connection, terminal/browser automation or production activation.

## 2. Repository baseline and inspected sources

Branch HEAD was verified as `a2bfa7d1f9ea6476892d30bf043408183aa59ef8`. The branch listing also confirmed `ecosystem-v1` remains a separate branch and was not modified.

Inspected source/document files and blob SHAs:

| File | Blob SHA | Audit use |
|---|---|---|
| `docs/ADR-002-UNIFIED-ECOSYSTEM-INTEGRATED-COMPUTER-USE.md` | `1c73bb3a5b62dcd0b47d6e0e0aef1e5371814437` | Accepted unified-ecosystem and hybrid first-slice decisions |
| `docs/MTS-03-COMPUTER-USE-LOCAL-AGENT.md` | `495ba37ccfa63126aaca82cbdeb0917dfa324e8a` | Intended Local Agent / Computer Use design |
| `docs/MTS-04-DEVICES-INTEGRATIONS-AUTOMATION-WORKSPACE-MEMORY.md` | `953a83ad2808ebf9bdb5b6cd554a4cb653bb1dd7` | Device/integration conceptual architecture |
| `docs/CONNECTOR_DOMAIN_API_SECURITY_AUDIT.md` | `a05e0884034797edc98dfa4f76816ae31cf7f606` | Existing API/domain/security baseline |
| `apps/internal/src/app/api/admin/agents/route.ts` | `f2b4d6449d606b00f57672bf6828f30d97436296` | Existing admin agent-history endpoint |
| `packages/orchestrator/src/agents.ts` | `6096b0d492f26bfff5744683470bd7f084cfb1a6` | Agent catalogue and default prompts |
| `packages/orchestrator/src/orchestrator.ts` | `ee097562d4cf681b29a7e29dcc7c230b04dcad76` | Current in-memory agent orchestration |
| `packages/orchestrator/src/types.ts` | `1545c16b159536ca12b1d734a2eac207290b5d19` | Agent and chain data contracts |
| `packages/orchestrator/src/interfaces.ts` | `8fec20c51b75b970bceb40178cfd13f5f4164add` | Existing external service interface shapes |
| `packages/orchestrator/src/mock-apis.ts` | `0458063f48dafcfd9e63cbc44c1cfbd92e8f1027` | Mock provider behavior |
| `packages/orchestrator/src/maintainer.ts` | `4f351821655926c0ad9c641d4aa6739f690e9f98` | Monitoring/recovery placeholder behavior |
| `apps/portal/src/app/api/orchestrator/provision/route.ts` | `db71406ed693b23b9638f45244098d7c097cb100` | Current provisioning endpoint behavior |
| `docs/STARTTECHPRO_WP17_2A_12_POLICY_SECURITY_OWNER_DECISION_ACCEPTANCE.md` | `70172225efeab7dad50251848be3b95f755f6bd7` | Accepted Policy & Security ownership boundary |
| `docs/STARTTECHPRO_WP17_2A_13_POLICY_SECURITY_AUTHORITATIVE_RECORDS_AND_LIFECYCLE_CONTRACT.md` | `32093809db5fb632b01d6bf591b08549a2c63bc3` | Proposed grant/decision/approval/claim record families |

The recursive repository tree was also inspected. Within the checked tree, the visible API route inventory contains the existing Portal business routes and Internal admin routes; no Local Agent, Computer Use, device pairing, device command, local executor, browser-control or terminal-control implementation path was identified. This is a path inventory, not proof that no indirectly named code exists anywhere in the repository.

## 3. Accepted architecture carried forward

### 3.1 Unified ecosystem

ADR-002 accepts StartTechPro as one product/domain/operational ecosystem. CONNECTOR is an internal capability, not a separate application, backend, database, identity system or second Workspace. Existing Project, Billing, Identity, Support and Operations domains retain their own sources of truth.

### 3.2 Hybrid first vertical slice

ADR-002 defines the intended first hybrid vertical:
1. User request through an existing StartTechPro surface.
2. Resolve Principal, Personal Account and Workspace scope.
3. Durable Task and versioned Plan in the shared Task Runtime.
4. Policy evaluation and permitted read.
5. Typed, constrained command to a paired Local Agent.
6. Computer Use within an approved session on one selected desktop OS.
7. Create/save an artifact.
8. Independent local verification of actual state.
9. Evidence, events and result recorded in the common Workspace/task timeline.

The Local Agent and Computer Use are part of the first verifiable hybrid slice, not a separate product.

### 3.3 Explicit first-slice exclusions

ADR-002 excludes:
- payments, wallets, subscriptions and refunds;
- new external infrastructure services or Yandex resource creation;
- arbitrary shell/terminal and unrestricted browser/UI control;
- autonomous publication, messaging, destructive deletion/overwrite and other critical external effects;
- universal control across all operating systems and applications.

The first desktop OS must be selected after a technical spike covering OS APIs, accessibility, security, packaging, signing, updates and consent UX.

### 3.4 Existing authority boundary

WP-17.2A.12 accepts one logical Policy & Security owner for common Permission Grants, Policy Decisions, Action Approvals, revocation and execution-authorization evidence. Identity owns authentication; Account/Workspace owns membership; Project owns project lifecycle; Task Runtime owns execution lifecycle; Finance independently owns financial authorization and money movement; Orchestrator coordinates but cannot mint authority; trusted executors enforce scoped commands and cannot approve themselves.

The WP-17.2A.13 record lifecycle remains a proposal, not accepted implementation semantics. In particular, canonical action-intent digest, one-time claim semantics, trusted service identity and the exact Task Runtime evidence contract remain owner decisions.

## 4. What the repository actually implements today

### 4.1 Existing Orchestrator is an in-memory agent-chain simulator

`packages/orchestrator/src/orchestrator.ts`:
- stores chain, agent state and short/long memory in process-local objects/Maps;
- creates a chain with `crypto.randomUUID()`;
- advances a local `currentStep` counter;
- calls `callAgent()`, which is explicitly documented as a simulation;
- returns simulated text in non-production and throws in production because a production LLM provider is not configured;
- pauses after selected agent roles for a simple human-review step;
- has no durable Task/Plan/Step/Attempt integration, authenticated command dispatch, device target, lease/fencing, approval evidence or independent action verifier.

This is useful legacy orchestration scaffolding, but it is not the CONNECTOR Durable Task Runtime and not a trusted executor.

### 4.2 Agent catalogue is configuration, not an execution-security boundary

`packages/orchestrator/src/agents.ts` defines static roles, provider/model labels, prompts and default production chains. The catalogue itself does not establish authenticated provider connectivity, scoped permissions, action-level approval, execution identity, idempotency, evidence provenance or a device-bound command contract.

The developer prompt mentions Supabase integration and the publisher prompt mentions Vercel/domain/SSL deployment. These are prompt instructions, not proof that those actions are safely implemented or authorized. They must not be interpreted as permission to connect infrastructure or bypass the current gates.

### 4.3 Existing agent API is historical admin read

`apps/internal/src/app/api/admin/agents/route.ts`:
- requires `requireAdmin()`;
- reads up to 500 rows from legacy `agent_executions`;
- returns historical input/output/status/cost metadata;
- does not register devices, dispatch commands, create durable CONNECTOR Tasks or enforce per-action authorization.

The existing `agent_executions` history must not be treated as a device registry or canonical Attempt store.

### 4.4 Existing service interfaces and mocks are not a safe execution adapter

`packages/orchestrator/src/interfaces.ts` describes domain, hosting, AI, Git and notification interfaces. The hosting interface includes operations such as project creation, deployment, environment-variable setting, domain assignment and project deletion. The current audit did not identify a Local Agent or Computer Use interface in this package.

`packages/orchestrator/src/mock-apis.ts` provides development mocks. A mock returning success is not evidence that an external effect occurred. Production factories must remain fail-closed until separately reviewed adapters exist. No new provider adapter or external resource was connected in this audit.

### 4.5 Monitoring/recovery helpers are placeholders

`packages/orchestrator/src/maintainer.ts` returns synthetic development metrics and placeholder recovery outcomes. In production it returns unavailable/degraded states rather than performing configured recovery. It does not provide a trustworthy emergency-stop channel for local execution.

### 4.6 Provisioning remains unavailable

`apps/portal/src/app/api/orchestrator/provision/route.ts` authenticates the caller and returns HTTP 503 with `PROVISIONING_UNAVAILABLE`. The route explicitly states that no project or financial data is mutated. This is consistent with the existing fail-closed provisioning boundary.

## 5. Findings and gaps for owner review

| ID | Finding | Consequence | Required resolution before implementation |
|---|---|---|---|
| EX-01 | The documented Local Agent / Computer Use design has no identified implementation in the inspected tree. | The hybrid first slice is an architecture target, not a delivered capability. | Define and approve the smallest end-to-end contract and implementation boundary before code. |
| EX-02 | Existing Orchestrator state is in-memory and simulation-oriented. | It cannot serve as durable dispatch authority or recovery source of truth. | Keep it as legacy orchestration scaffolding or separately define a migration/adapter boundary; never infer durable execution from it. |
| EX-03 | Legacy `agent_executions` is admin-visible history, not canonical execution state. | Reusing it for device commands or Task Attempts would conflate distinct lifecycles and authorities. | Preserve the distinction; any future read adapter requires provenance and ownership review. |
| EX-04 | No device identity, pairing, key rotation, revoke or capability-attestation implementation was identified. | Installation or heartbeat cannot establish a trusted device. | Define device identity lifecycle, challenge/replay protection, user confirmation, revoke propagation and stale-capability behavior. |
| EX-05 | No typed local command protocol or local command validator was identified. | Model output or generic JSON must not be executable as a local instruction. | Define versioned action schemas, strict argument validation, path/app/action allowlists, bounded resource use and unknown-command rejection. |
| EX-06 | No command signature/authentication, expiry, nonce or device/session binding implementation was identified. | A queued, replayed, spoofed or cross-device command could not be safely distinguished. | Define authenticated short-lived command envelopes, anti-replay semantics, exact device/session binding and key rotation. |
| EX-07 | No integrated common Policy & Security decision / Action Approval / Execution Claim dispatch path was identified. | Existing human-review pause or booleans cannot authorize consequential local actions. | Resolve open WP-17.2A owner decisions and require server-side revalidation plus local policy enforcement at the side-effect boundary. |
| EX-08 | No independent local result-verification/evidence pipeline was identified. | Agent self-report cannot prove a file, UI or external state changed as intended. | Define before/after evidence, verifier independence, provenance, integrity, privacy minimization and failure semantics. |
| EX-09 | No Local Agent emergency-stop/revoke protocol was identified. | Central stop cannot yet be guaranteed for queued, running or disconnected devices. | Define stop propagation, local lockout, reconnect behavior and honest treatment of already irreversible external effects. |
| EX-10 | Existing hosting/domain interfaces include consequential external operations, while the first hybrid slice explicitly excludes publication and critical external effects. | Reusing these interfaces as unrestricted tools would exceed the approved first-slice risk boundary. | Keep them outside the first-slice executor allowlist; require domain-owned authorization, idempotency and reconciliation before future activation. |
| EX-11 | The existing human-review mechanism pauses after selected agent roles, not on an exact action intent. | It is not equivalent to Action Approval and cannot be reused as approval evidence. | Bind approvals to immutable action intent, resource, parameters, executor and relevant Task/Plan context under an accepted Policy & Security contract. |
| EX-12 | Existing in-memory short/long memory and legacy monitoring are not tenant-scoped durable audit/evidence. | They cannot be used as authoritative Workspace memory, audit, incident or execution evidence. | Keep memory/audit ownership in their accepted domains and define explicit provenance/retention/consent boundaries. |

These findings are limited to the inspected source paths and documented architecture. They do not assert that an undocumented external runtime or uninspected deployment does not exist.

## 6. Minimum trusted-execution invariants to carry into future design

The following are design requirements derived from the accepted architecture; this audit does not itself accept their detailed physical implementation:

1. **Authority separation:** Orchestrator proposes and coordinates; Policy & Security authorizes; Task Runtime owns execution lifecycle; trusted executor enforces; domain adapter owns its external side effect.
2. **No boolean authority:** caller-supplied roles, `approvalVerified`, worker assertions, Task ownership claims or agent self-report are not proof of permission.
3. **Exact-action binding:** authorization and approval must bind action-contract version, canonical intent, target resource/scope, security-relevant parameters, executor/tool/device and relevant Task/Step/Plan context.
4. **Two-sided enforcement:** current cloud policy and local device policy must both permit the action. Local policy may narrow cloud permission but must not broaden it.
5. **Short-lived and replay-resistant commands:** command identity, authenticated issuer, exact device/session, expiry, nonce and idempotency semantics must be validated locally.
6. **Fail closed:** missing, stale, revoked, expired, mismatched, malformed or unverifiable evidence blocks execution.
7. **Independent verification:** executor success response is not sufficient; verify the actual postcondition through a trusted verifier and record bounded evidence.
8. **Ambiguous outcome safety:** network loss after dispatch is UNKNOWN until reconciled. Do not blindly replay non-idempotent actions.
9. **Emergency stop:** stop prevents new dispatch, invalidates pending commands, signals active execution and establishes local lockout; it must not claim reversal of an already completed irreversible effect.
10. **Least privilege and visible consent:** explicit user consent for screen capture and sensitive data; narrow app/path/action scopes; terminal disabled by default; no unrestricted shell or UI control.
11. **No secret propagation:** models, prompts, Task events and evidence must not contain raw provider credentials, private keys, passwords or unrestricted secret-bearing data.
12. **Domain-owned effects:** Finance, Project provisioning, hosting, domain registration, messaging and other external domains retain their own authorization, idempotency, reconciliation and compensation rules.

## 7. Recommended next design sequence — not an implementation authorization

1. Close the open Policy & Security owner decisions that affect exact action intent, canonical digest, one-time execution claim, trusted service identity, Task Runtime evidence and audit semantics.
2. Reconcile WP-17.2A.8 only after the approved sanitized read-only deployed-catalog export is supplied by an authorized operator. This audit is not a substitute.
3. Define a **Local Execution Contract** at the logical level: actor/service identity, device/session identity, action schema, authorization evidence references, dispatch/receipt states, evidence provenance, cancellation and unknown-outcome semantics.
4. Define a narrowly bounded first-slice action catalogue. Exclude shell, arbitrary browser control, publication, messaging, destructive writes, Finance and external infrastructure provisioning.
5. Select one desktop OS only after the required OS/API/accessibility/security/packaging/signing/update/consent technical spike.
6. Produce a threat model and adversarial verification matrix for prompt injection, confused deputy, replay, device spoofing, cross-account access, local privilege escalation, path/symlink escape, stale grants, revoke races, disconnected stop and ambiguous external outcomes.
7. Obtain explicit owner acceptance and a separate implementation authorization before any Local Agent package, API, device registry, queue, worker, transport, schema or runtime code is created.

## 8. Explicit non-decisions and exclusions

This audit does not:
- accept or close D-13.1—D-13.10 or TR-01—TR-04;
- satisfy the WP-17.2A.8 deployed-catalog gate;
- authorize WP-17.2B or any persistence implementation;
- authorize a Local Agent package, Computer Use runtime, device pairing, transport, API, queue, worker, outbox, lease or command store;
- authorize arbitrary shell, terminal, browser or UI automation;
- connect Supabase, query a live database, request credentials or inspect production devices;
- connect Yandex, Firebase, hosting, domain, messaging or other new infrastructure providers;
- change Financial Core, Ledger, existing Project ownership or existing production feature gates;
- modify or merge `ecosystem-v1`;
- claim production readiness or a completed hybrid end-to-end workflow.

## 9. Exit statement

The architecture already establishes the correct direction: one StartTechPro ecosystem, a shared Task Runtime and Policy & Security authority, a constrained paired Local Agent, Computer Use on one selected desktop OS, independent verification and common evidence/audit.

The source audit confirms that the checked-in Orchestrator and agent-history API are not that trusted local execution system. They are legacy in-memory/simulation and historical-read components. The Local Agent, device trust, typed command protocol, policy/approval dispatch, local enforcement, independent verifier and emergency-stop path remain unimplemented or not identified in the inspected source.

**WP-17.2A.21 is a documentation-only source audit. Owner review is required. No implementation is authorized.**
