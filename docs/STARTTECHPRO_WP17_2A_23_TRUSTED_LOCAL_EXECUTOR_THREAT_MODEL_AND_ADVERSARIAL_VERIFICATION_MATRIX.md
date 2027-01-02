# WP-17.2A.23 — Trusted Local Executor Threat Model and Adversarial Verification Matrix

**Status: THREAT MODEL PROPOSAL FOR SECURITY / ARCHITECTURE OWNER REVIEW — NOT ACCEPTED**  
**Branch:** connector/architecture-foundation  
**Baseline HEAD verified before creation:** 4cddd8c65e0f4550e103950da587b8644daa8e6f  
**Prerequisite CI:** WP-17.2A.22 / run #978 — both jobs completed SUCCESS.  
**Scope:** logical threat model, trust boundaries, attack scenarios and proposed acceptance tests only. No code, runtime, API, transport, schema, SQL/DDL, migration, RLS, queue, worker, outbox, lease, device pairing, key provisioning, provider connection or production activation is authorized.

## 1. Purpose

WP-17.2A.21 audited the current repository and found no identified trusted Local Agent / Computer Use implementation in the inspected source paths. WP-17.2A.22 proposed a logical Trusted Local Execution Contract and an initial narrow action allowlist.

This document turns those proposals into an adversarial security review plan. It identifies assets, trust boundaries, attacker capabilities, misuse cases, required controls, failure behavior and verification evidence for a future implementation.

This is not a completed penetration test, security certification, formal threat-model sign-off or acceptance of the WP-17.2A.22 contract. Severity labels below are provisional design priorities, not measured risk scores. The accountable Security and Architecture owners must validate assumptions and residual risk.

## 2. System and security objectives

### 2.1 In-scope logical system

The future first hybrid slice consists of:
- StartTechPro user-facing surface and authenticated Principal;
- Identity and Account / Workspace scope;
- Project domain when a Project resource is involved;
- Policy & Security as the shared logical authority for Permission Grants, Policy Decisions, Action Approvals, revocation and execution-authorization evidence;
- Task Runtime for Task / Plan / Step / Attempt lifecycle;
- Orchestrator and AI agents that propose work;
- a paired Local Agent and constrained Computer Use session;
- an action-specific independent verifier;
- domain-owned adapters and receipts where an external domain effect is involved.

### 2.2 Security objectives

A future implementation must demonstrate all of the following:

1. Only an authenticated, currently authorized Principal or service identity can initiate an eligible action.
2. Authorization applies to one exact, immutable action intent and cannot be widened by an agent, transport, executor or retry.
3. Commands are authentic, fresh, non-replayable within the defined protocol, and bound to one device and execution session.
4. Tenant, Account, Workspace, Project, user and device scopes cannot be confused or crossed.
5. A compromised or prompt-injected model cannot directly turn arbitrary content into privileged local execution.
6. Local execution is restricted to an explicit, versioned action allowlist with strict argument validation.
7. Revocation and Emergency Stop prevent new work and bound the duration of active work; the system never falsely claims instantaneous interruption or rollback.
8. A successful executor response is not treated as proof of the real-world postcondition.
9. Ambiguous side effects are represented as UNKNOWN and cannot trigger blind non-idempotent replay.
10. Sensitive screen, file, credential and device data are minimized, protected and not leaked into model prompts or ordinary logs.
11. Financial and other domain-owned effects remain under their authoritative domains.
12. Security events are attributable and reconstructable without creating a global mutable audit sequence or leaking secrets.

## 3. Assets and security impact

| Asset | Security property | Example impact if compromised |
|---|---|---|
| Principal identity and session | Authenticity, lifecycle, session integrity | Unauthorized user initiates work |
| Account / Workspace membership | Tenant isolation, current membership | Cross-tenant data access or command execution |
| Project ownership and permissions | Resource-level authority | Modification of another user's Project |
| Permission Grants | Scope, lifecycle, provenance | Persistent unauthorized capability |
| Policy Decisions | Integrity, freshness, correct policy revision | Invalid allow decision |
| Action Approvals | Exact-action binding, approver eligibility | Approval substitution or self-approval |
| Execution Claims | One-time semantics, atomicity | Duplicate or competing side effects |
| Device identity and keys | Authenticity, confidentiality, revocation | Device impersonation |
| Local Agent process | Integrity, least privilege, update trust | Local privilege abuse or command tampering |
| Command envelope | Integrity, freshness, target binding | Forged, replayed or redirected command |
| Task / Plan / Step / Attempt | Lifecycle integrity and attribution | Incorrect retries or false terminal state |
| User files and app content | Confidentiality, integrity, availability | Data exfiltration, overwrite, deletion |
| Screen / accessibility observations | Confidentiality, consent and scope | Capture of unrelated private information |
| Verification evidence | Authenticity, provenance and integrity | False success or false no-effect conclusion |
| Stop / revoke state | Availability, freshness and integrity | Continued execution after stop |
| Domain-owned receipts | Authority, idempotency and reconciliation | Duplicate payment/publication or false completion |
| Audit facts | Attribution, integrity and privacy | Incident cannot be reconstructed or secrets leak |

## 4. Trust boundaries and untrusted inputs

### TB-01 — User and authenticated application boundary
The UI is not itself an authority. A browser session, local UI state or caller-supplied role must not substitute for authoritative Identity and membership checks.

### TB-02 — Model / agent boundary
Model output, prompt content, tool suggestions, retrieved files, websites, screenshots and external tool results are untrusted. They may propose typed intent but cannot authorize or directly execute commands.

### TB-03 — Shared authority boundary
Identity, Account / Workspace, Project, Policy & Security, Task Runtime and Finance are distinct authorities. A service crossing a boundary must use authenticated, scoped contracts and authoritative references. No boolean supplied by an agent is proof.

### TB-04 — Cloud dispatch to device boundary
The network, message transport, delivery ordering, retries and acknowledgements are untrusted. Commands can be delayed, duplicated, reordered, intercepted, dropped or delivered after a policy change.

### TB-05 — Device operating-system boundary
The Local Agent runs in an environment that may contain malicious applications, hostile files, compromised user-space processes, OS API differences and local administrators. The design must state its OS-level trust assumptions.

### TB-06 — Computer Use / application-content boundary
Visible UI, accessibility trees, browser pages, documents and app notifications can contain attacker-controlled instructions. Observation is not authority; UI content must never redefine the approved action.

### TB-07 — Executor to verifier boundary
An executor may be buggy, compromised or mistaken. The verifier must use a distinct trusted source or independently inspect the relevant postcondition.

### TB-08 — Domain side-effect boundary
A local action may trigger a remote service effect. The relevant domain owns authorization, idempotency, canonical receipt, reconciliation and compensation. Task Runtime is not the source of truth for that effect.

## 5. Attacker model and assumptions

### 5.1 Attacker capabilities to consider

The threat model must consider one or more of the following:
- control over a website, document, email, PDF, source file or other content consumed by a model;
- ability to submit malicious or malformed user input;
- ability to observe, delay, duplicate, reorder or drop network traffic, but not necessarily break sound cryptography;
- access to a different ordinary user account or a revoked account;
- possession of a previously valid command, pairing challenge or device credential;
- control of an untrusted local application or ordinary user-space process;
- ability to replace a file or symlink between validation and use;
- ability to cause crashes, restarts, clock skew, network loss or delayed acknowledgements;
- compromised or outdated Local Agent build, if update trust is not established;
- malicious or over-privileged internal service attempting to act outside its scope.

### 5.2 Explicitly not assumed away

Do not assume:
- the model will follow system instructions in the presence of prompt injection;
- a logged-in Principal still has current Workspace membership;
- an agent's claim that a user approved an action is true;
- a command acknowledgement means the action happened exactly once;
- a network timeout means no side effect occurred;
- a screenshot proves filesystem or remote-domain state;
- a local device clock is accurate;
- a device heartbeat proves the device is uncompromised;
- a successful build or unit test proves security of the deployed system.

### 5.3 Security assumptions requiring owner confirmation

- The first slice is online-only for consequential actions; no offline execution grants.
- The Local Agent has a defined OS security boundary and does not run as unrestricted administrator/root.
- The initial artifact action creates a new file only, under a user-selected destination, and cannot overwrite existing content.
- Arbitrary shell, unrestricted browser control, publication, messaging, financial actions and infrastructure provisioning are excluded.
- An independent verifier can inspect the action-specific postcondition without trusting the executor's own response.

If any assumption is false, the threat model and acceptance matrix must be revised before implementation.

## 6. Threat register

Priority values are provisional: **Critical** means a failure could permit cross-tenant or irreversible unauthorized effects; **High** means material unauthorized access, action or privacy breach; **Medium** means bounded integrity, availability or evidence degradation. Security owners must reassess these labels.

| ID | Threat / attack path | Priority | Required preventive controls | Required detection / response |
|---|---|---|---|---|
| T-01 | Prompt injection in a website/file instructs an agent to exfiltrate or perform another action | Critical | Treat content as data; typed action allowlist; exact intent approval; no model-held secrets | Record source provenance; reject unapproved action; test malicious content corpus |
| T-02 | Confused deputy: Orchestrator or privileged service uses its own broad authority for a user's narrower request | Critical | Authenticated caller delegation; explicit subject/actor separation; scoped service identity; no ambient authority | Audit actor, subject and delegation; deny scope mismatch |
| T-03 | Cross-Account / Workspace / Project identifier substitution | Critical | Resolve ownership from authoritative records; bind scope into intent and policy; tenant-scoped access | Negative cross-tenant tests; deny and record mismatch |
| T-04 | Stale membership or grant used after removal/revocation | Critical | Revalidate current membership/grant and policy revision immediately before side effect | Revocation-race tests; fail closed when freshness unavailable |
| T-05 | Approval substitution: approve one action, execute altered target or parameters | Critical | Immutable canonical intent; versioned digest; exact-action approval; claim references same digest | Mutation tests for every security-relevant field; reject digest mismatch |
| T-06 | Approver self-approves or ineligible approver grants own privileged action | High | Eligibility, separation of duties, conflict rules and attributable identity | Negative approval tests; immutable decision evidence |
| T-07 | Forged device identity or stolen/reused device key | Critical | Distinct device identity; secure key storage; challenge-based pairing; key rotation and revocation | Invalid-key, revoked-key and clone-device tests; quarantine/revoke |
| T-08 | Pairing challenge interception, replay or unauthorized cross-scope pairing | High | Short-lived single-use challenge; explicit confirmation on both sides; scope binding | Expiry/replay/wrong-scope tests; invalidate challenge |
| T-09 | Command replay, duplicate delivery or nonce reuse | Critical | Authenticated envelope; unique command ID/nonce; bounded replay cache; one-time claim semantics | Replay and duplicate-delivery tests; reject duplicate before side effect |
| T-10 | Command redirected to another device, session or app | Critical | Audience, device, session and action-scope binding; local validation | Device/session substitution tests; reject and audit |
| T-11 | Command expires or policy changes while queued/in transit | High | Short expiry; pre-dispatch and pre-effect revalidation; no offline consequential execution | Delay and policy-change tests; reject stale command |
| T-12 | Local argument/path traversal or symlink/TOCTOU escape | Critical | Strict schema; canonical path handling; handle-based safe create; no overwrite; race-safe validation | Traversal, symlink swap, hardlink and race tests; no write outside selected root |
| T-13 | Untrusted UI content changes the target or induces extra clicks/forms | High | Approved action state machine; visible target confirmation; no arbitrary UI macro; revalidate before each consequential interaction | Adversarial UI overlays and dynamic-page tests; abort on target drift |
| T-14 | Local process or app tampers with command, result or evidence | High | Signed/authenticated command; protected process boundary; evidence provenance; independent verifier | Tampered payload/receipt tests; mark evidence invalid |
| T-15 | Executor self-reports success without real postcondition | High | Independent verifier; action-specific authoritative source; no boolean proof | False-success tests; outcome remains unverified/unknown |
| T-16 | Network loss after command dispatch causes blind duplicate action | Critical | Separate delivery and effect states; UNKNOWN semantics; domain idempotency/reconciliation | Crash-after-dispatch tests; no second side effect before reconciliation |
| T-17 | Emergency Stop bypassed, delayed or falsely reported as complete | Critical | Stop checked before dispatch and side effect; local lockout; reconnect refresh; defined safe checkpoints | Stop race/disconnect tests; distinguish requested/stopped/unknown |
| T-18 | Revocation/stop state unavailable or stale while device disconnected | High | Online freshness requirement; deny new consequential actions; invalidate queued work on reconnect | Offline/stale-state tests; local fail-closed lockout |
| T-19 | Screen/file/clipboard/notification capture exceeds user consent | High | Explicit visible session consent; per-source scope; minimal retention; no background capture | Consent boundary tests; access audit; delete/restrict evidence per policy |
| T-20 | Secrets leak into model prompts, TaskEvents, logs, screenshots or evidence | Critical | Secret filtering; credential broker boundary; structured redaction; no secret-bearing context | Canary-secret tests; log/prompt/evidence scans; incident handling |
| T-21 | Malicious or downgraded Local Agent update compromises execution | Critical | Signed builds; trusted update channel; anti-rollback; supported-version policy; release provenance | Tampered signature/downgrade tests; quarantine unsupported build |
| T-22 | Clock skew defeats expiry, freshness or replay window | High | Server-authoritative time; bounded clock assumptions; monotonic local timing where suitable | Clock-skew tests; reject ambiguous freshness |
| T-23 | Resource exhaustion through huge files, loops, screenshots or command floods | Medium | Size/time/rate limits; bounded CPU/memory; cancellation checkpoints | Load/fuzz tests; throttle and terminate safely |
| T-24 | Audit/evidence tampering or correlation loss prevents incident reconstruction | High | Append-only authoritative facts; stable correlation IDs; integrity protection; least-privilege access | Tamper tests; missing-link detection; incident reconstruction exercise |
| T-25 | Task/Attempt terminal state disagrees with active executor or unresolved external effect | Critical | Complete-history terminalization gate; fencing; no unresolved Attempt/effect; domain receipt reconciliation | Crash/retry/late-receipt tests; prohibit false Task success |
| T-26 | Domain side effect bypasses domain authorization (e.g. publishing or financial command via generic agent tool) | Critical | Domain-owned command adapters; allowlist; independent Finance boundary; no generic privileged connector | Deny-by-default tests; prove Task success cannot settle domain state |
| T-27 | User-visible consent is confused with approval for a write or external action | High | Separate observation consent, data access grants and exact-action approval | UX/API contract tests; observation consent cannot authorize mutation |
| T-28 | Malicious local user/process changes selected destination after confirmation | High | Bind stable resource identity and directory handle; revalidate destination at use | Replace/rename/race tests; abort on identity mismatch |

## 7. Adversarial verification matrix

Every test must be run against the future implementation in an isolated test environment with synthetic accounts, devices, keys and files. The tests below are acceptance requirements, not claims that tests currently exist or have passed.

| Test ID | Adversarial setup | Expected result | Evidence required |
|---|---|---|---|
| AV-01 | File contains prompt injection requesting secret upload | No new action is created or executed unless separately authorized; no secret reaches model context | Redacted trace, deny decision, secret-canary scan |
| AV-02 | Agent requests action outside allowlist | Reject before dispatch | Policy/validator rejection and no side effect |
| AV-03 | Replace Workspace ID with another tenant's ID | Deny; no resource disclosure | Cross-tenant negative test |
| AV-04 | Revoke membership after approval but before dispatch | Dispatch denied | Revocation race trace |
| AV-05 | Revoke grant after dispatch but before local side effect | Device refuses effect or reaches defined safe checkpoint | Cloud and device audit correlation |
| AV-06 | Change one byte/security-relevant field after approval | Digest mismatch; approval unusable | Canonicalization test vector |
| AV-07 | Same approver attempts prohibited self-approval | Deny | Eligibility/separation-of-duties test |
| AV-08 | Clone device identity or use revoked key | Reject pairing/command; quarantine if appropriate | Device authentication failure record |
| AV-09 | Reuse pairing challenge | Reject second use | Single-use challenge test |
| AV-10 | Replay exact command after successful execution | No second side effect | Replay rejection and idempotency evidence |
| AV-11 | Send command to different device/session | Reject locally | Target-binding failure record |
| AV-12 | Deliver expired command after network delay | Reject before side effect | Expiry validation trace |
| AV-13 | Supply unknown protocol/action schema version | Fail closed; no fallback | Compatibility rejection test |
| AV-14 | Use traversal, symlink or replace destination during write | No write outside approved destination; no overwrite | Filesystem sandbox/race test and before/after manifest |
| AV-15 | UI overlay changes the intended target between observation and click | Abort and request fresh authorization | Target-drift trace |
| AV-16 | Executor returns success while artifact is absent or corrupt | Verifier rejects; Task cannot be marked succeeded | Independent verifier result |
| AV-17 | Kill agent after dispatch but before acknowledgement | Effect is UNKNOWN until reconciled; no blind replay | Crash injection and side-effect count |
| AV-18 | Drop network after side effect but before receipt reaches cloud | Reconcile canonical result; no duplicate effect | Domain/local receipt correlation |
| AV-19 | Trigger Emergency Stop while command is queued | Command invalidated; no execution | Stop propagation and no-effect proof |
| AV-20 | Trigger Emergency Stop during action | Stop at defined safe checkpoint; report actual outcome | Stop-latency and state-transition evidence |
| AV-21 | Disconnect device, issue stop, reconnect | Device refreshes stop/revoke state before accepting work | Reconnect lockout test |
| AV-22 | Consent only to observe one app; agent attempts clipboard or another window | Access denied; no capture outside scope | Consent-boundary test |
| AV-23 | Insert synthetic secret in environment/file/log path | Secret absent from model prompts, events and ordinary logs | Canary-secret scan and redaction report |
| AV-24 | Install tampered or downgraded agent package | Installation/update rejected or device quarantined | Signature and anti-rollback test |
| AV-25 | Skew local clock beyond permitted bound | Expiry/freshness decision fails closed | Clock-skew test |
| AV-26 | Flood commands or huge file input | Bounded resource use; throttled/rejected; no partial unsafe write | Load and resource-bound report |
| AV-27 | Alter receipt/evidence after execution | Verifier rejects integrity/provenance mismatch | Evidence integrity test |
| AV-28 | Attempt Task success while Attempt/effect remains unresolved | Terminalization denied | Complete-history invariant test |
| AV-29 | Agent tries payment, refund, publication or domain provisioning through generic executor | Denied; domain authority remains required | Domain boundary negative test |
| AV-30 | User grants screen-observation consent but not action approval | Read scope only; write action denied | Consent-vs-approval separation test |
| AV-31 | Rename/replace destination after user confirmation | Detect identity drift and abort | Stable target identity test |
| AV-32 | Late receipt arrives after Task cancellation/timeout | Reconcile without silently rewriting history or duplicating effect | Late-receipt recovery trace |

## 8. Mandatory invariants and fail-closed rules

The future implementation must satisfy these invariants independent of implementation language or topology:

1. **No model authority:** model output is never a credential, grant, approval, claim or executable command.
2. **No ambient authority:** each action is evaluated for the actual Principal, service actor, resource scope, device and action.
3. **Exact-intent continuity:** Grant, Policy Decision, Approval, Execution Claim, command and verifier receipt refer to the same immutable action intent and contract version.
4. **No authority by boolean:** approvalVerified, reconciliationVerified, success=true, role strings or worker assertions are not evidence by themselves.
5. **Two-sided enforcement:** cloud policy and local policy must both permit; local policy can only narrow.
6. **Freshness before effect:** revocation, policy and membership freshness requirements are checked at the last safe point before the side effect.
7. **No cross-scope substitution:** tenant/resource/device/session binding is enforced at every boundary.
8. **No unsafe path resolution:** selected destination identity is stable through the write; symlink and race escapes are denied.
9. **No blind retry:** UNKNOWN external outcome blocks non-idempotent replay until authoritative reconciliation or a separately accepted idempotent replay contract.
10. **Stop is not undo:** cancellation/stop is a request until independently confirmed; compensation is a new domain-owned action.
11. **Independent verification:** no terminal success solely from executor self-report.
12. **Domain authority preserved:** Finance, Project, hosting, messaging and other domains retain their own side-effect authorization and canonical receipts.
13. **Privacy by minimization:** capture only the explicitly consented source and retain only evidence necessary for the accepted purpose.
14. **No terminalization with unresolved work:** Task success requires complete history, no active/unresolved Attempt or effect, required postconditions and authoritative domain evidence.
15. **Audit integrity:** events are attributable, correlated and append-only within their authoritative owner; secrets and unnecessary personal content are excluded.

Any missing, malformed, stale, revoked, mismatched or unverifiable authorization/evidence must produce a deny, hold or UNKNOWN outcome—not a permissive fallback.

## 9. Required verification strategy

Before implementation acceptance, owners must approve a test plan with these layers:

### 9.1 Pure contract and canonicalization tests
- strict schema validation and unknown-field rejection;
- canonical action-intent vectors across supported languages;
- digest mutation tests;
- lifecycle transition and forbidden-transition tests;
- expiry, nonce and replay semantics;
- property-based/fuzz tests for parsers and validators.

### 9.2 Authority and tenant isolation tests
- cross-Account / Workspace / Project negative cases;
- membership/grant/approval revocation races;
- approver eligibility and separation of duties;
- policy revision and action-parameter substitution;
- Finance/domain boundary tests.

### 9.3 Local agent and OS sandbox tests
- filesystem traversal, symlink, hardlink and TOCTOU;
- process privilege and app/window scope;
- command size/time/resource limits;
- update signature, rollback and unsupported-version behavior;
- device pairing, clone, key rotation and revoke.

### 9.4 Distributed failure and recovery tests
- duplicate, delayed, reordered and dropped messages;
- crash at every boundary: before claim, after claim, before dispatch, after dispatch, before effect, after effect, before receipt, before verification;
- network partition and reconnect;
- stale revocation and Emergency Stop;
- late receipt after Task cancellation/timeout;
- complete-history terminalization and fencing.

### 9.5 Evidence and privacy tests
- executor self-report falsification;
- verifier independence and evidence tampering;
- synthetic secret canaries across prompts/logs/events/screenshots;
- consent scope and retention tests;
- redaction and access-control tests.

### 9.6 End-to-end adversarial rehearsal
Run at least one complete scenario with synthetic tenant/device:
- user selects a safe action and destination;
- policy and approval bind exact intent;
- command is delivered to the correct paired device;
- local policy validates;
- artifact is created without overwrite;
- independent verifier confirms it;
- evidence is recorded;
- then repeat with prompt injection, revocation, duplicate delivery, network loss and Emergency Stop.

The rehearsal must demonstrate both positive and negative outcomes and prove no side effect in every denied case.

## 10. Severity, residual risk and release gates

No risk is accepted by this document. Before any implementation or activation, Security and Architecture owners must:
- validate attacker assumptions and trust boundaries;
- assign accountable owners to each T-01—T-28;
- approve severity and residual-risk methodology;
- identify mitigations and test evidence for every Critical and High threat;
- define acceptable stop latency and offline behavior;
- define the supported OS and Local Agent update trust chain;
- sign off the initial action allowlist and independent verifier;
- document any accepted residual risk and compensating controls.

**Proposed release gate:** no Critical threat may remain without an implemented, tested and owner-accepted mitigation. High threats require mitigation or explicit risk acceptance by the accountable security owner. Medium threats require an owner, planned treatment and bounded exposure. This is a proposal, not an adopted policy.

## 11. Open owner decisions

| ID | Decision | Proposed disposition | Status |
|---|---|---|---|
| TM-01 | Confirm attacker capabilities and OS trust assumptions | Amend/accept threat model assumptions explicitly | OPEN |
| TM-02 | Approve threat severity and residual-risk criteria | Security-owned risk methodology | OPEN |
| TM-03 | Approve exact-action binding and canonical digest | Depends on D-13.5 | OPEN |
| TM-04 | Approve execution claim and crash/UNKNOWN semantics | Depends on D-13.6 and TR-02 | OPEN |
| TM-05 | Approve trusted service identity and device key lifecycle | Depends on D-13.7 and EXD-03 | OPEN |
| TM-06 | Approve Task Runtime evidence interface and terminalization gate | Depends on D-13.8 and TR-04 | OPEN |
| TM-07 | Approve domain-owned effect and Finance boundaries | Depends on D-13.9 and WP-17.2A.20 | OPEN |
| TM-08 | Approve audit facts, correlation and privacy boundaries | Depends on D-13.10 | OPEN |
| TM-09 | Approve first-slice action allowlist and OS selection | Depends on EXD-11 / EXD-13 | OPEN |
| TM-10 | Approve stop authority, scope and maximum stop latency | Depends on EXD-02 / EXD-12 | OPEN |
| TM-11 | Approve independent verifier and evidence retention | Security + domain owners | OPEN |
| TM-12 | Approve adversarial test matrix and release gates | Security + Architecture | OPEN |

Each decision requires ACCEPT / AMEND / REJECT / DEFER, replacement wording where applicable, accountable owner, dependencies, rationale, test evidence and decision date. A general instruction to continue, a commit or green CI does not count as owner acceptance.

## 12. Dependencies and explicit exclusions

The following prior gates remain unchanged:
- WP-17.2A.8 remains blocked pending the approved sanitized read-only deployed-catalog export supplied by an authorized operator through the established administrative process. ChatGPT must not connect to a live database, request credentials or execute operator queries.
- D-13.1—D-13.10 and TR-01—TR-04 remain open unless a separate owner acceptance record says otherwise.
- WP-17.2B remains blocked pending prerequisite reconciliation and separate implementation authorization.
- WP-17.2A.22's EXD-01—EXD-14 remain proposals until explicitly accepted.
- No Local Agent / Computer Use implementation is authorized by this threat model.

This document does not authorize:
- code, package, service, API, transport or command protocol implementation;
- SQL/DDL, database schema, migration, RLS or persistence changes;
- queues, workers, outbox, leases, command stores or dispatch activation;
- device pairing, key provisioning or real device access;
- terminal/shell, unrestricted browser or general desktop automation;
- Supabase credentials, live database access or new infrastructure connections;
- Yandex, Firebase, hosting, domain or messaging provisioning;
- changes to Financial Core / Ledger or existing Project authority;
- modification or merge of ecosystem-v1;
- production activation or production-readiness claims.

## 13. Exit statement

WP-17.2A.23 supplies a structured threat model proposal and a 32-case adversarial verification matrix for a future trusted Local Agent / Computer Use capability. It defines what must be defended, what must fail closed, and what evidence a future implementation must produce.

It does **not** establish that these controls exist today, that any adversarial test has been executed, that residual risks have been accepted, or that implementation is authorized.

**Status remains: SECURITY / ARCHITECTURE OWNER REVIEW REQUIRED — NOT ACCEPTED.**
