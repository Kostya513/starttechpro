# WP-17.2A.22 — Trusted Local Execution Contract: Owner Decision Brief

**Status: DESIGN PROPOSAL FOR EXPLICIT OWNER REVIEW — NOT ACCEPTED**  
**Branch:** `connector/architecture-foundation`  
**Baseline HEAD verified before creation:** `688641b0db57519805cc6b74518e5cce1b6d49b8`  
**Prerequisite CI:** WP-17.2A.21 / run #977 — both jobs completed SUCCESS.  
**Scope:** logical contract and owner decisions only. No implementation, physical topology, transport, schema, API, database or provider is selected or authorized.

## 1. Purpose

WP-17.2A.21 established that the checked-in Orchestrator is an in-memory/simulation-oriented legacy component and that no trusted Local Agent / Computer Use implementation was identified in the inspected source paths.

This brief proposes the minimum logical contract required before a future local executor can safely receive and perform a command on a user's device.

The contract must preserve the accepted StartTechPro / CONNECTOR authority boundaries:

- Identity authenticates Principals and service identities.
- Account / Workspace establish ownership and membership.
- Project owns Project resources and lifecycle.
- Policy & Security is the single logical authority for common Permission Grants, Policy Decisions, Action Approvals, revocation and execution-authorization evidence.
- Task Runtime owns Task / Plan / Step / Attempt execution lifecycle and consumes authorization evidence; it does not own policy or domain state.
- Orchestrator proposes and coordinates work; it cannot grant itself authority.
- Local Agent / Computer Use is a constrained executor; it cannot approve itself or manufacture authorization evidence.
- Each domain owns its own external effects, idempotency, reconciliation and compensation. Finance remains independently authoritative for money movement.

This is a decision brief, not an acceptance record. No decision below is accepted merely because this document is committed or CI passes.

## 2. Proposed logical interaction model

The proposed command path is:

1. **Intent formation:** an agent or user proposes a typed action. Model output is untrusted input and is never executed directly.
2. **Scope resolution:** authenticated Principal, Account, Workspace, Project (when applicable), target device and Task/Plan/Step are resolved from authoritative domain facts.
3. **Policy evaluation:** Policy & Security evaluates the exact action intent, caller identity, resource scope, current grants, policy revision and any approval requirement.
4. **Approval:** if required, an eligible human approves the exact immutable action intent. Approval of a goal, Task or Plan is not blanket approval of every action.
5. **Execution claim:** the authoritative claim mechanism prevents competing dispatches from consuming the same one-time authorization. Its atomicity and crash semantics are subject to D-13.6.
6. **Dispatch:** Task Runtime or its trusted dispatch adapter sends a short-lived, authenticated command to the exact paired device/session.
7. **Local enforcement:** the Local Agent validates issuer, device/session binding, command schema, expiry, replay protection, local policy and current stop/revocation state before any side effect.
8. **Execution:** only an explicitly allowed action type and bounded arguments may be performed. The executor does not reinterpret arbitrary natural-language instructions as commands.
9. **Independent verification:** a verifier checks the actual postcondition. The executor's own success message is not sufficient evidence.
10. **Receipt and audit:** the Task Runtime records lifecycle facts and references to authoritative policy, approval, claim and evidence records. Domain-owned receipts remain with their domain.
11. **Reconciliation:** on timeout, disconnect or uncertain completion, the result becomes `outcome_unknown` until authoritative evidence resolves it. No blind replay of a non-idempotent action.

This flow is logical. It does not prescribe whether the future implementation is in-process, a service, a local daemon, a WebSocket, polling, push delivery or another transport.

## 3. Authority and responsibility matrix

| Actor / domain | Owns or may do | Must not do |
|---|---|---|
| User / authorized Principal | Express intent, grant consent, approve an exact action when eligible, request stop | Treat a broad goal as approval of all derived actions |
| Identity | Authenticate Principal and service identities; manage Principal lifecycle | Decide resource permissions or action policy |
| Account / Workspace | Establish membership, roles, ownership and scope facts | Mint execution approvals or authorize device commands |
| Project domain | Establish Project resource state and Project-specific permissions/effects | Delegate Project authority to generic Task status |
| Policy & Security | Evaluate grants/policy; own Action Approval and execution-authorization evidence; revoke | Execute device commands or own Task lifecycle |
| Task Runtime | Own Task/Plan/Step/Attempt state; coordinate dispatch and record evidence references | Mint policy decisions, treat booleans as proof, own domain side effects |
| Orchestrator / AI agents | Propose plans and typed action candidates; explain results | Hold broad privileged credentials, approve themselves, dispatch arbitrary model text |
| Local Agent | Authenticate its device identity; validate and execute allowed commands; report bounded receipts | Widen permissions, change action parameters, approve itself, claim unverified domain outcomes |
| Computer Use adapter | Observe and interact only within a granted app/session/action scope | Become an unrestricted desktop-control or arbitrary shell facility |
| Domain adapter | Authorize and execute its own domain command; provide canonical receipt/reconciliation | Treat a Task success state as domain success |
| Independent verifier | Check expected postconditions using a trusted source independent of executor self-report | Accept a self-reported success flag as sole evidence |

No component may collapse these authorities for convenience.

## 4. Proposed canonical action-intent binding

A permission decision, approval and execution claim must refer to the same immutable action intent. The candidate canonical intent should include at least:

- action contract identifier and version;
- action type;
- canonical target resource identifier and resource version where available;
- Account / Workspace / Project scope references as applicable;
- exact device identity and execution-session identity;
- bounded, schema-validated parameters;
- relevant Task ID, Plan ID and Plan version, Step ID and Attempt ID;
- expected postconditions and verifier contract version;
- requested data-access / screen-observation scope;
- explicit side-effect classification and reversibility classification.

The canonical digest must be computed over a versioned, deterministic representation. D-13.5 remains open: RFC 8785 canonical JSON plus SHA-256 is a candidate, not an accepted algorithm. Cross-language test vectors, Unicode handling, numeric representation, absent-vs-null fields, schema evolution and exclusion of secrets must be decided before implementation.

The digest must not include mutable delivery metadata such as transport retry count. Delivery envelope fields and action-intent fields must be distinguished so that re-delivery does not silently alter the approved action.

**Proposed invariant:** if any security-relevant action parameter, target, scope, device/session, contract version or postcondition changes, the digest changes and the prior approval/claim cannot authorize the changed action.

## 5. Proposed command envelope

A future command envelope should be authenticated and short-lived, and contain references rather than copied authority records:

| Field group | Minimum logical content |
|---|---|
| Protocol | protocol version, action-contract version, schema version |
| Command identity | command ID, nonce, issue time, expiry, idempotency identity |
| Issuer | authenticated service identity, audience and permitted command scope |
| Target | exact paired device ID and execution-session ID |
| Tenant/resource scope | Principal/Account/Workspace and applicable Project references |
| Execution context | Task ID, Plan ID/version, Step ID, Attempt ID |
| Intent binding | canonical action-intent digest and action type |
| Authorization evidence | references + versions for Grant, Policy Decision, Approval (if required), and Execution Claim |
| Limits | bounded duration, resource limits, app/path scope, data-observation scope |
| Integrity | cryptographic authentication/signature metadata and key identifier |

No raw password, provider credential, private key, refresh token or secret value may be embedded in a command, TaskEvent, model prompt or ordinary evidence payload.

The device must reject unknown protocol versions, unknown action types, malformed or over-sized arguments, expired commands, mismatched target/session, invalid issuer/audience, reused nonce/command IDs, invalid signatures, stale authorization and revoked device identity. It must not attempt a permissive fallback.

The exact cryptographic mechanism, key custody and rotation model are unresolved owner/technical decisions. This brief does not select a library, certificate authority, secure enclave, transport or cloud provider.

## 6. Proposed device identity and pairing lifecycle

Candidate device lifecycle:

`unregistered -> pairing_pending -> paired -> suspended/revoked -> retired`

A device must not become trusted merely because software is installed, a heartbeat is received, a user is logged in locally or the device claims its own capabilities.

Proposed minimum requirements:

1. Pairing is initiated by an authenticated Principal with authority over the target Account/Workspace.
2. The user confirms the pairing through an explicit, short-lived challenge on both the trusted account surface and the local device.
3. The device receives a distinct cryptographic identity; device identity is not the Principal identity.
4. Pairing records the owner/scope, device class, supported OS/runtime version, declared capability profile, key identifier and pairing provenance.
5. Capability declarations are versioned and treated as untrusted until checked against the supported Local Agent build and local enforcement implementation.
6. Device credentials are stored using an appropriate OS-protected facility; raw private keys are never returned to the cloud or exposed to model context.
7. Key rotation, suspension, revoke, lost-device handling and retirement have explicit semantics.
8. Revoke prevents new commands immediately at the authority boundary; local enforcement applies the newest known revoke/stop state and fails closed when freshness requirements cannot be met.
9. A device cannot transfer itself to another Account or Workspace without a new authorized pairing flow.

**Open decision EXD-01:** whether a device can be shared across multiple Principals/Workspaces, and if so, what explicit per-scope pairing and isolation rules apply. Proposed default: one explicit owner scope per pairing; no implicit cross-tenant sharing.

## 7. Proposed local enforcement and policy freshness

Authorization must be checked at two boundaries:

- **Cloud-side:** before dispatch, the trusted service revalidates authenticated caller/service identity, resource scope, current grant, policy decision, approval, claim and relevant Task/Plan/Step/Attempt state.
- **Device-side:** immediately before the side effect, the Local Agent validates command integrity, exact device/session, expiry, replay state, supported action schema, local user consent, local policy and latest available revoke/stop state.

Local policy may narrow cloud authorization but must never broaden it.

For the first implementation, consequential commands should require online authorization freshness. If the device cannot establish required freshness, it must not execute. Any future offline mode needs a separate risk decision defining bounded offline grants, maximum age, revocation exposure, allowed actions and reconciliation; it is not part of this proposal's initial scope.

A command approved for one device/session cannot be transferred to another device, session, app, path, target resource or Task attempt.

## 8. Proposed command and effect lifecycle

The following is a candidate dispatch/effect vocabulary, distinct from Task Attempt status:

| State | Meaning | Retry implication |
|---|---|---|
| `prepared` | Typed intent exists; no dispatch authorization consumed | May be edited before approval; edits create a new intent revision |
| `authorized` | Current policy/approval evidence accepted for exact intent | Must still pass claim and pre-dispatch revalidation |
| `claimed` | One-time execution claim acquired under accepted atomicity semantics | A competing dispatcher must not execute |
| `dispatched` | Command handed to transport; delivery/receipt may still be uncertain | Do not infer execution |
| `accepted_by_device` | Exact device authenticated and accepted the command envelope | Does not prove side effect |
| `executing` | Device reports action in progress | Cancellation is a request, not proof of stop |
| `effect_confirmed` | Independent verifier or authoritative domain receipt confirms the postcondition | Do not replay; record verified outcome |
| `no_effect_confirmed` | Trusted evidence confirms no side effect occurred | Retry only under new/current authorization and defined policy |
| `outcome_unknown` | Dispatch or execution may have occurred but cannot be proven either way | Block non-idempotent retry until reconciliation |
| `cancel_requested` | Stop/cancel request recorded | Does not claim execution has stopped |
| `cancelled_before_effect` | Trusted evidence proves action stopped before side effect | Terminal for that command |
| `failed_before_effect` | Trusted evidence proves failure before side effect | Retry may be considered under policy |
| `reconciled` | Authoritative evidence resolved an earlier unknown outcome | Follow the domain's authoritative outcome |

This lifecycle must not be conflated with Attempt lifecycle. An Attempt may time out while the external effect is `outcome_unknown`. Task Runtime must not map every transport error to a retryable Attempt failure.

The exact state machine, atomicity and persistence are not approved here. D-13.6 and TR-02 remain open.

## 9. Proposed independent verification and evidence

Verification must be separate from executor self-report.

For every allowed action, the contract must define:
- expected postcondition(s);
- authoritative verifier or observation source;
- evidence provenance and integrity;
- freshness and correlation to command/intent/Attempt;
- what constitutes positive proof, proof of no effect and unresolved ambiguity;
- evidence size, redaction, retention and access controls;
- privacy rules for screenshots, file contents and application data.

Candidate examples for a bounded artifact-creation action:
- verify the artifact exists under the exact approved destination;
- verify its content digest and expected format;
- verify no pre-existing file was overwritten;
- record only the minimum metadata/digest required, not unrestricted file contents.

A screenshot is not automatically proof of a filesystem or domain state. A Local Agent's `success: true` response is not independent verification. If a trustworthy verifier is unavailable, the outcome remains unverified/unknown.

## 10. Proposed Emergency Stop and cancellation contract

Emergency stop is a safety control, not an undo function.

Proposed behavior:

1. A user with authority can request stop for a device, execution session, Task or all CONNECTOR activity in a defined scope.
2. The authority boundary records the stop/revocation fact and prevents new dispatches in that scope.
3. Pending commands are invalidated before dispatch where possible.
4. The Local Agent checks stop state before accepting a command and immediately before each consequential side effect.
5. Active execution receives a cancellation signal; the agent stops at the safest defined checkpoint and reports whether it stopped before or after the side effect.
6. If disconnected, the device must enter a locally defined safe state; on reconnect it must fetch current revoke/stop state before accepting queued work.
7. The system distinguishes `cancel_requested`, `cancelled_before_effect`, `effect_confirmed` and `outcome_unknown`.
8. An already completed external side effect is not represented as reversed. Compensation is a new domain-owned operation requiring its own authorization.

The initial contract must not promise that a central stop can instantly interrupt every OS API call or reverse an already completed operation. The threat model must define maximum stop latency for each permitted action.

**Open decision EXD-02:** stop authority and scope hierarchy (single command, session, device, Workspace, Principal). Proposed default: any authenticated owner-level stop request narrows execution immediately; broader stop requires the corresponding Account/Workspace authority.

## 11. Proposed first-slice action allowlist

The first hybrid slice should be deliberately small and observable. Candidate actions:

| Action | Proposed initial disposition | Guardrails |
|---|---|---|
| Observe a user-selected app/window | Allow only after explicit visible consent | Active session, app/window scope, visible capture indicator, no background recording |
| Read a user-selected file | Allow only after explicit file selection | Exact path/file identity, size/type bounds, no secret harvesting |
| Create a new artifact in an explicitly selected workspace folder | Candidate allow after exact-action approval where policy requires | New unique path only; no overwrite, delete, execute or permission changes |
| Verify created artifact | Allow as read-only verification | Exact path, digest/format checks, bounded metadata |
| Edit/overwrite/delete existing files | Exclude initially | Requires separate risk and recovery design |
| Arbitrary terminal/shell execution | Exclude | Not part of first slice |
| Arbitrary browser navigation/form submission | Exclude | Browser access must be separately scoped and threat-modeled |
| Publish/deploy/register domain/send message | Exclude | Domain-owned authorization and external-effect reconciliation required |
| Finance/payment/refund/wallet/ledger operation | Exclude | Finance authority remains independent |
| Install software, elevate privilege, change OS security settings | Exclude | Separate privileged-operation design and explicit review |

This allowlist is a proposal. No listed action is authorized for implementation or production use by this document.

## 12. Privacy, user consent and secret boundaries

- Screen observation must be explicit, visible and limited to the active authorized session.
- Microphone, camera, clipboard, notifications, browser profile, password manager and unrelated windows are out of scope unless a separate permission contract explicitly covers them.
- The user must be able to see which device/session is active and which action is pending.
- Raw screen content and file contents must not be retained by default; use minimal redacted evidence.
- The agent must not scan unrelated user directories or enumerate unrelated accounts.
- No model prompt receives raw device credentials, private keys, passwords, provider secrets or unrestricted environment variables.
- User consent to observe a screen is not consent to modify files, submit forms, install software or publish content.
- Consent and action approval are distinct: consent establishes an allowed observation/access scope; approval authorizes a specific consequential action when required.

## 13. Security threat model to be completed before implementation

The detailed threat model must cover at least:

1. Prompt injection from files, websites, documents, screenshots and application content.
2. Confused deputy / privilege escalation through Orchestrator or a privileged service identity.
3. Forged device identity, stolen device key, pairing-code interception and key rollback.
4. Replay, duplicate delivery, stale command, nonce reuse and cross-session command substitution.
5. Cross-Account / Workspace / Project scope confusion and membership revocation races.
6. Approval substitution, changed parameters after approval, approver self-approval and policy revision races.
7. Local privilege escalation, path traversal, symlink escape, race-to-replace target and unsafe file type handling.
8. Malicious or compromised local process and false executor receipts.
9. Disconnected device, delayed stop, process crash and ambiguous external effects.
10. Screenshot/file-content leakage, secrets in logs/events and excessive evidence retention.
11. Agent/model provider outage, model substitution and untrusted tool output.
12. Update/signing compromise, downgrade and unsupported agent version.

For each threat, owners must define attacker capability, trust boundary, prevention, detection, recovery, test evidence and residual risk. This brief is not a completed threat model.

## 14. Owner decision register

Every item requires an explicit ACCEPT / AMEND / REJECT / DEFER response. A general request to continue, silence, code commit or green CI does not constitute acceptance.

| ID | Decision required | Proposed default | Accountable owner(s) | Status |
|---|---|---|---|---|
| EXD-01 | Device sharing and tenant/scope binding | One explicit owner scope per pairing; no implicit cross-tenant sharing | Identity + Account/Workspace + Security | OPEN |
| EXD-02 | Emergency-stop authority and scope hierarchy | Owner-authorized stop narrows execution immediately; scope follows authoritative membership | Policy & Security + Task Runtime + Security | OPEN |
| EXD-03 | Device identity, pairing challenge and key lifecycle | Distinct device identity; explicit two-sided pairing; rotation/revoke lifecycle | Security + Device Management | OPEN |
| EXD-04 | Command envelope and protocol versioning | Authenticated, expiring, nonce-protected, device/session-bound typed envelope | Security + Task Runtime + Local Agent | OPEN |
| EXD-05 | Canonical action intent and digest | Versioned canonical representation; RFC 8785 + SHA-256 candidate only | Policy & Security + executor/domain owners | DEPENDS ON D-13.5 |
| EXD-06 | Policy freshness and local fail-closed behavior | Online revalidation before side effect in first slice | Policy & Security + Security | OPEN |
| EXD-07 | Execution Claim and crash semantics | One-time atomic claim; uncertain post-claim dispatch becomes UNKNOWN | Policy & Security + Task Runtime | DEPENDS ON D-13.6 |
| EXD-08 | Command/effect lifecycle and Task Attempt mapping | Separate state machines; never map unknown effect to ordinary retryable failure | Task Runtime + executor/domain owners | DEPENDS ON TR-02 |
| EXD-09 | Independent verifier and evidence provenance | Action-specific verifier; no executor self-report as sole proof | Task Runtime + Security + domain owners | OPEN |
| EXD-10 | Consent, screen observation and data retention | Visible, session-bound consent; minimal/redacted evidence | Security + Privacy + UX | OPEN |
| EXD-11 | Initial action allowlist | Narrow observe/read/create-new-artifact/verify scope; no shell or external effects | Product + Security + Architecture | OPEN |
| EXD-12 | Cancellation and emergency-stop semantics | Stop prevents new work; active work stops at safe checkpoint; no false undo claim | Task Runtime + Local Agent + Security | OPEN |
| EXD-13 | First desktop OS selection | Select only after OS/API/accessibility/security/packaging/signing/update spike | Architecture + Device Management | OPEN |
| EXD-14 | Threat model and adversarial acceptance criteria | Complete threat model and tests before implementation | Security + Architecture + executor owners | OPEN |

### Required response format

For every EXD item, record:
- disposition: ACCEPT / AMEND / REJECT / DEFER;
- exact accepted or replacement normative wording;
- rationale and trade-offs;
- accountable owner and decision-maker;
- dependencies;
- failure/deny/recovery behavior;
- required tests and security evidence;
- decision date and evidence reference.

D-13.5—D-13.8 and TR-02 remain upstream dependencies. This brief cannot override or silently accept them.

## 15. Dependency gates and implementation exclusions

The following prerequisites remain unchanged:

1. D-13.1—D-13.10 and TR-01—TR-04 require explicit owner decisions.
2. WP-17.2A.8 remains blocked until an authorized operator supplies the approved sanitized read-only deployed-catalog export through the established administrative process. ChatGPT must not connect to the live database, request credentials or execute operator queries.
3. WP-17.2B remains blocked pending prerequisite reconciliation and separate implementation authorization.
4. A physical Local Agent / Computer Use implementation requires a separate explicit authorization after the logical contract, threat model, device OS spike and action allowlist are accepted.

This document authorizes none of the following:
- code, package or service implementation;
- database schema, SQL/DDL, migration or RLS changes;
- APIs, transport, queue, outbox, worker, lease or command persistence;
- device pairing or key provisioning;
- terminal, shell, unrestricted browser or desktop automation;
- Supabase connection, credentials or live database access;
- Yandex, Firebase, hosting, domain or other infrastructure provisioning;
- changes to Financial Core / Ledger;
- changes to `ecosystem-v1`;
- production activation or production-readiness claims.

## 16. Exit criteria

WP-17.2A.22 is ready for owner review when:
- all EXD-01—EXD-14 have accountable owners and response fields;
- upstream D-13/TR dependencies are explicitly linked;
- the proposed command, authority, device, effect, evidence and stop boundaries are reviewed together;
- the first-slice action allowlist and threat model have a separately recorded acceptance;
- no unresolved ambiguity permits the Local Agent to broaden permissions or convert unknown effects into blind retries.

**Exit statement:** this brief proposes a coherent logical contract for a future trusted local executor. It does not mean that the contract has been accepted, that a device is trusted, that any command can currently be executed, or that implementation is authorized.
