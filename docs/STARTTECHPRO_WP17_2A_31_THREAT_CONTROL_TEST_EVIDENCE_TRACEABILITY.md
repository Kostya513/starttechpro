# WP-17.2A.31 — Threat, Control, Test and Evidence Traceability

**Status:** TRACEABILITY MATRIX RECORDED — THREAT MODEL AND TESTS NOT OWNER-ACCEPTED OR EXECUTED  
**Branch:** `connector/architecture-foundation`  
**Baseline HEAD:** `a69ed16b905ad1b556e0331fce8b5b12714255de`  
**Source baseline:** WP-17.2A.23 (threats T-01—T-28, proposed tests AV-01—AV-32) and WP-17.2A.24 (owner mapping and proposed AV-33—AV-40), reconciled with WP-17.2A.30.  
**Purpose:** make the threat → preventive control → adversarial test → accountable owner → retained evidence chain explicit, expose coverage gaps and define what must be accepted before any implementation proposal.  
**Nature:** documentation and traceability only. This is not a threat-model sign-off, test execution report, security certification, owner decision or implementation authorization.

## 1. Executive result

The existing threat model defines 28 threats and 32 proposed adversarial tests. The subsequent readiness audit identified eight additional cases. This document consolidates all 40 cases into a traceability view.

The key distinction is:

- **Specified:** a threat, control expectation or test scenario is documented.
- **Mapped:** a proposed test and accountable owner are identified.
- **Accepted:** the accountable owner has explicitly approved the normative control and acceptance criteria.
- **Executed:** the test has run against an implementation in an isolated environment.
- **Verified:** retained evidence has been reviewed and the expected result confirmed.

For this matrix, the 40 tests are specified or proposed, but none is represented as executed or passed by this document. Owner acceptance remains open. CI success for repository typecheck/build/migration integrity does not execute this adversarial matrix.

## 2. Status vocabulary

| Status | Meaning |
|---|---|
| SPECIFIED | Threat/control/test expectation exists in architecture documents |
| PARTIAL MAPPING | Related test exists, but direct scenario or evidence is missing |
| GAP | No direct adversarial test covers the threat |
| PROPOSED | Additional test AV-33—AV-40 proposed by WP-17.2A.24 |
| OWNER ACCEPTANCE OPEN | Normative control, owner, threshold or evidence contract is not accepted |
| NOT EXECUTED | No future implementation test result is claimed |

No row below should be read as production coverage.

## 3. Threat-to-control-to-test-to-owner matrix

| Threat | Required control boundary | Proposed test(s) | Accountable owner(s) | Evidence required to verify | Traceability state |
|---|---|---|---|---|---|
| T-01 Prompt injection | Treat retrieved/user content as data; typed allowlist; no model authority or model-held secrets | AV-01, AV-02 | Orchestrator / AI + Policy & Security | Malicious corpus, provenance trace, deny decision, secret-canary scan | PARTIAL MAPPING; source/secret assertions need acceptance |
| T-02 Confused deputy | Separate actor and subject; explicit scoped delegation; no ambient service authority | AV-02, AV-03; AV-33 | Identity + Policy & Security + service owner | Delegation token/context, actor-subject binding, scope-denial trace | GAP in direct test; AV-33 PROPOSED |
| T-03 Cross-tenant substitution | Resolve Account/Workspace/Project ownership authoritatively; bind scope at every handoff | AV-03; AV-11; AV-36 | Account / Workspace + resource domain + Policy & Security | Synthetic cross-tenant fixtures, denied access/dispatch, no-disclosure assertion | MAPPED; pairing-specific extension proposed |
| T-04 Stale membership or grant | Revalidate current membership/grant and policy freshness at last safe point before effect | AV-04, AV-05, AV-21 | Account / Workspace + Policy & Security | Revocation race trace, authoritative version/timestamp, no-effect evidence | PARTIAL; linearization/freshness open |
| T-05 Approval/action substitution | Canonical immutable intent; versioned digest; approval and claim reference identical intent | AV-06 | Policy & Security | Canonicalization vectors, per-field mutation tests, digest mismatch denial | OWNER ACCEPTANCE OPEN |
| T-06 Ineligible/self-approver | Approver eligibility, separation of duties and conflict rules | AV-07 | Policy & Security | Positive/negative eligibility fixtures, attributable approval decision | OWNER ACCEPTANCE OPEN |
| T-07 Forged device/stolen key | Device identity, protected key custody, rotation, revocation and authenticated pairing | AV-08 | Security + Device Management | Invalid/revoked/clone-key test records, quarantine/revocation evidence | PARTIAL; custody and recovery open |
| T-08 Pairing interception/cross-scope pairing | Short-lived single-use challenge, explicit two-sided confirmation, Account/Workspace binding | AV-09; AV-36 | Device Management + Identity + Account / Workspace | Challenge lifecycle, replay rejection, cross-scope denial and invalidation | GAP for cross-scope; AV-36 PROPOSED |
| T-09 Command replay/duplicate delivery | Authenticated envelope, unique command/nonce, one-time claim and idempotent dispatch | AV-10, AV-17; AV-39 | Policy & Security + Task Runtime + Local Agent | Replay/duplicate traces, claim winner/loser, side-effect count | PARTIAL; claim atomicity and crash boundary open |
| T-10 Device/session redirection | Bind command audience, device, session, action and target; local validation | AV-11 | Local Agent + Security | Wrong-device/session rejection, command binding record | MAPPED; NOT EXECUTED |
| T-11 Expiry/policy change in transit | Short expiry; revalidate policy and scope before dispatch and effect; fail closed | AV-12, AV-13 | Policy & Security + Local Agent | Delay/version mutation tests, stale-command denial trace | OWNER ACCEPTANCE OPEN |
| T-12 Path traversal/symlink/TOCTOU | Strict arguments; stable directory identity; safe create/no overwrite; OS-specific race protection | AV-14, AV-31 | Local Agent + selected OS platform owner | Sandboxed filesystem manifest, traversal/symlink/race tests, no outside write | OS NOT SELECTED; platform guarantees open |
| T-13 Hostile UI target drift | Typed action state machine; visible target confirmation; revalidate target before interaction | AV-15 | Computer Use + Security | Adversarial overlay/dynamic UI replay, target-drift abort trace | OWNER ACCEPTANCE OPEN |
| T-14 Local process/app tampers with command or evidence | Authenticated command, process boundary, provenance-bound receipt, independent verification | AV-27; AV-34 | Device Management + Local Agent + verifier | Tamper injection, signature/provenance rejection, no-effect proof | GAP for direct process tampering; AV-34 PROPOSED |
| T-15 Executor false success | Independent verifier checks action-specific postcondition from authoritative source | AV-16 | Independent verifier owner + Task Runtime | Deliberately false executor result and independent verifier rejection | Verifier authority/independence open |
| T-16 Network loss after dispatch | Distinguish delivery from effect; UNKNOWN state; domain reconciliation; no blind replay | AV-17, AV-18 | Task Runtime + Local Agent + effect-owning domain | Crash/network fault injection, canonical receipt correlation, side-effect count | OWNER ACCEPTANCE OPEN; TR-02 open |
| T-17 Emergency Stop bypass/delay/false completion | Stop checks at dispatch/effect boundaries; local lockout; explicit stop state and SLO | AV-19, AV-20, AV-21 | Policy & Security + Task Runtime + Local Agent | Stop race/disconnect test, measured latency, requested/stopped/unknown evidence | Stop hierarchy/SLO open |
| T-18 Stale stop/revoke while disconnected | Online freshness for consequential actions; reject offline/stale grants; refresh on reconnect | AV-21 | Local Agent + Policy & Security | Offline/reconnect test, stale queue invalidation, lockout evidence | Online-only rule requires acceptance |
| T-19 Capture beyond consent | Explicit visible consent per source; narrow observation scope; minimization and retention | AV-22, AV-30 | Privacy + UX + Local Agent | Source-by-source access log, out-of-scope capture denial, retention proof | Consent/retention decisions open |
| T-20 Secret leakage | Secret boundary/broker, structured redaction, minimal prompts/events/logs | AV-23 | Security + Privacy + model integration owner | Canary scan across prompts, TaskEvents, logs, screenshots and evidence | Redaction/retention contract open |
| T-21 Compromised/downgraded update | Signed builds, trusted update provenance, anti-rollback, supported-version enforcement | AV-24 | Device Management + Security / release owner | Tampered signature and downgrade tests, quarantine record | Trust chain/platform not selected |
| T-22 Clock skew | Server-authoritative expiry/freshness; bounded clock assumptions; monotonic timing where applicable | AV-25 | Policy & Security + Local Agent protocol owner | Skewed-clock fixtures and fail-closed decision trace | Time semantics open |
| T-23 Resource exhaustion | Bounded file size, time, rate, CPU/memory and cancellation checkpoints | AV-26 | Local Agent + Task Runtime | Load/fuzz report, measured resource limits, safe cancellation trace | Quantitative thresholds absent |
| T-24 Audit tampering/correlation loss | Append-only owner facts, stable correlation IDs, integrity checks, least-privilege access | AV-27; AV-35 | Domain audit owners + Policy & Security + Task Runtime | Tamper/reorder/omission exercise, reconstructed causality chain, gap detection | GAP for full reconstruction; AV-35 PROPOSED |
| T-25 Terminal state with unresolved work | Complete-history gate; fencing; no active attempt or unknown effect; domain reconciliation | AV-28, AV-32; AV-40 | Task Runtime + effect-owning domain + Local Agent | Crash/late-result traces, attempt lineage, no false terminalization | TR-01—TR-04 open; late-result extension proposed |
| T-26 Generic executor bypasses domain authority | Domain-owned allowlisted adapters; independent Finance and resource-domain authorization | AV-29; AV-38 | Finance + relevant domain + Policy & Security | Denied out-of-scope adapter call, authoritative domain receipt/denial | Compromised-adapter test proposed |
| T-27 Observation consent mistaken for action approval | Separate observation consent, data grant and exact-action approval | AV-30 | Policy & Security + Privacy + UX | Contract tests proving read consent cannot authorize mutation | MAPPED; approval contract open |
| T-28 Destination changed after confirmation | Bind stable target identity/handle and revalidate at use | AV-31 | Local Agent + selected OS platform owner | Rename/replace/race test, identity mismatch and abort evidence | OS-specific guarantees open |

## 4. Additional adversarial tests AV-33—AV-40

These eight tests close direct coverage gaps identified by WP-17.2A.24. They remain proposals, not accepted test specifications or executed tests.

| Test | Scenario and required fail-closed result | Owner(s) | Required retained evidence |
|---|---|---|---|
| AV-33 — Confused-deputy delegation | Service has broader privileges than user request; reject unless explicit current scoped delegation authorizes the exact action | Identity + Policy & Security | Actor/subject/delegation binding, exact scope and denial/allow trace |
| AV-34 — Local process tampering | Local process alters command bytes, target, parameters or receipt; reject integrity/provenance mismatch before consequential effect | Local Agent + Security | Original and tampered envelopes, integrity rejection, no-effect proof |
| AV-35 — Audit reconstruction | Remove, reorder or alter correlated security/Task/domain facts; detect inconsistency and do not claim verified completion | Domain audit owners + Task Runtime | Reconstruction report, missing-link detection and integrity evidence |
| AV-36 — Cross-scope pairing | Pair in one Account/Workspace and confirm in another; reject and invalidate challenge | Identity + Account / Workspace + Device Management | Pairing challenge scope, rejection and invalidation evidence |
| AV-37 — Model/provider substitution | Change provider/model/tool policy/prompt configuration between planning and action evaluation; re-evaluate policy and data handling, grant no inherited authority | AI Platform + Policy & Security | Configuration provenance, policy reevaluation and data-scope decision |
| AV-38 — Compromised domain adapter | Adapter exceeds allowlist or returns forged/stale domain evidence; domain rejects and Task remains unverified/UNKNOWN | Relevant domain owner + Security | Adapter identity, command/receipt validation, domain denial and UNKNOWN outcome |
| AV-39 — Duplicate concurrent dispatch | Two dispatchers race on same approved action/claim; at most one crosses side-effect boundary | Policy & Security + Task Runtime | Concurrency trace, unique claim winner, one-or-zero effect count |
| AV-40 — Late result from fenced executor | Old device/session returns after revocation, lease expiry or newer Attempt; reject stale state mutation and preserve result for reconciliation | Task Runtime + Local Agent | Fencing token/version, rejected late result, immutable evidence and reconciliation record |

## 5. Evidence contract by class

The exact formats and retention policy require owner decisions. The minimum evidence classes needed for later verification are:

1. **Identity and scope:** authenticated actor/service identity, authoritative Account/Workspace/resource references, membership/lifecycle revision and evaluation time. Do not use caller-supplied IDs as proof.
2. **Policy and approval:** exact action-intent version/digest, grant reference, immutable Policy Decision, approver identity/eligibility, approval scope, expiry/revocation state and policy revision.
3. **Claim and dispatch:** one-time claim identity, claim outcome, command ID/nonce, device/session audience, expiry, contract version and dispatch attempt correlation.
4. **Local execution:** agent build/provenance, device/session identity, allowlisted action and target binding, consent scope, start/stop checkpoints and bounded result metadata.
5. **Domain effect:** authoritative domain receipt/reference, idempotency key, canonical status and reconciliation evidence. Task Runtime must not invent domain success.
6. **Verification:** verifier identity, independence basis, authoritative evidence source, postcondition, freshness and explicit verified/failed/unknown result.
7. **Audit reconstruction:** stable correlation chain across actor → scope → policy → approval → claim → dispatch → attempt → domain effect → verifier result, with integrity and privacy controls.
8. **Adversarial test result:** test ID/version, fixture IDs (synthetic only), build/commit, environment, setup, expected/actual result, side-effect count, evidence artifact references and reviewer/owner disposition.

Never retain raw secrets, unrestricted screen captures or full user files merely to satisfy traceability. Evidence must be purpose-bound and minimized.

## 6. Coverage and acceptance gaps

### G-01 — Owner acceptance is not established
The source documents map proposed owners, but no owner has accepted all 40 test contracts, control wording, severity, evidence or residual risk. An owner name in a matrix is not proof of acceptance.

### G-02 — Several tests are indirect
The most important direct gaps are:
- T-02: explicit actor/subject/delegation test (AV-33);
- T-08: cross-scope pairing (AV-36);
- T-14: local process tampering (AV-34);
- T-24: end-to-end audit reconstruction (AV-35);
- T-26: compromised domain adapter (AV-38);
- T-09: concurrent claim race (AV-39);
- T-25: late result from fenced executor (AV-40).

### G-03 — Test evidence formats and retention are not approved
The minimum evidence classes above are recommendations. Owners must define canonical identifiers, integrity, retention, privacy, access and deletion/exception semantics.

### G-04 — Platform-specific controls are unproven
Filesystem race safety, device key storage, process isolation, update trust, Computer Use scope and stop behavior depend on a selected supported OS and packaging model. No OS is accepted by this document.

### G-05 — Cross-version Task recovery contract remains open
TR-01—TR-04 must define replanning lineage, effect evidence, resume/requeue, fencing and terminalization before tests can be treated as implementation acceptance.

### G-06 — Authorization and claim semantics remain open
D-13.1—D-13.10 and EXD-01—EXD-14 remain open. In particular, canonical action digest, one-time claim linearization, trusted service identity, verifier evidence and Finance boundary must be accepted before implementation.

### G-07 — Risk and Emergency Stop acceptance remain open
Security owners must approve severity methodology, residual-risk authority, offline policy, stop hierarchy and measurable stop latency. Provisional Critical/High/Medium labels are not an accepted risk assessment.

## 7. Required closure sequence

1. Assign named accountable owners for each domain and test family; confirm who can accept residual risk.
2. Resolve D-13.1—D-13.10, TR-01—TR-04, EXD-01—EXD-14 and TM-01—TM-12.
3. Approve the exact normative control and expected fail-closed behavior for each AV-01—AV-40 test.
4. Approve synthetic fixture strategy, test isolation, evidence format, integrity, retention and reviewer responsibility.
5. Select and approve the first supported desktop OS and complete the platform feasibility spike.
6. Only after the prerequisite gates and separate implementation authorization, implement the smallest bounded testable slice.
7. Execute tests in isolated disposable environments; publish results as NOT RUN / PASS / FAIL / BLOCKED with evidence references. A test must never be marked PASS from a design description or a green generic CI run.
8. Review residual risks and stop conditions before any consequential execution capability is enabled.

## 8. Explicit non-actions and gates

This document does not authorize:
- any code or behavior change;
- schema, SQL/DDL, migration, RLS or database access;
- WP-17.2B persistence, queue, outbox, worker, lease, dispatch or production runtime;
- Supabase credentials, connector or live database connection;
- Yandex, Firebase or other infrastructure/provider connections;
- Local Agent pairing, key provisioning or real-device testing;
- external provider effects, payments, refunds, provisioning, publication or messaging;
- changes to Financial Core or Ledger;
- changes to `ecosystem-v1`;
- production activation or production-readiness claims.

WP-17.2A.8 remains blocked pending the authorized operator's sanitized read-only deployed-catalog export. WP-17.2B remains blocked pending catalog reconciliation, owner acceptance, prerequisite closure and separate implementation authorization.

## 9. Final status

**WP-17.2A.31 records a complete documentation-level mapping of 28 threats and 40 proposed adversarial tests to control boundaries, owners and required evidence.**

- Traceability document: complete.
- Threat-model owner acceptance: OPEN.
- AV-01—AV-32: specified, NOT EXECUTED.
- AV-33—AV-40: proposed, NOT EXECUTED.
- Security evidence contract: proposed, owner acceptance OPEN.
- Platform/OS acceptance: OPEN.
- WP-17.2A.8: BLOCKED pending authorized sanitized export.
- WP-17.2B: BLOCKED.

No application code, SQL, DDL, migration, RLS, database state, provider configuration, worker, queue, device integration or production deployment was changed or accessed. No live database was queried. No owner decision was accepted on the owner's behalf. No new Supabase, Yandex, Firebase or other infrastructure connection was made. Financial Core was not modified. `ecosystem-v1` remains untouched.
