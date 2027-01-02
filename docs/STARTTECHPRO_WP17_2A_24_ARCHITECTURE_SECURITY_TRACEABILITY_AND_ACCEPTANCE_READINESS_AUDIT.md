# WP-17.2A.24 — Architecture Security Traceability and Acceptance Readiness Audit

**Status: CROSS-DOCUMENT TRACEABILITY AUDIT COMPLETE — OWNER DECISIONS AND EVIDENCE GAPS REMAIN OPEN; NOT ACCEPTED**  
**Branch:** connector/architecture-foundation  
**Baseline HEAD verified before creation:** 08156619f24578f0317c201c2a863541b8f0fb43  
**Prerequisite CI:** WP-17.2A.23 / run #979 — both jobs completed SUCCESS.  
**Scope:** read-only cross-document reconciliation and acceptance-readiness analysis. No implementation, schema, SQL/DDL, migration, API, worker, queue, outbox, lease, device pairing, provider connection or production activation is authorized.

## 1. Purpose and executive conclusion

WP-17.2A.19–.23 created a connected set of decision registers, domain-boundary audits, trusted-execution proposals and a threat-model/test matrix. This audit checks whether those artifacts form a coherent, traceable basis for future owner decisions.

**Conclusion: the architecture is directionally consistent, but it is not ready for implementation authorization.**

The primary ownership boundaries are preserved and the major security themes are represented. However:
1. Most detailed Policy & Security, Task Runtime and Local Execution contract decisions remain open.
2. WP-17.2A.23 lists 28 threats and 32 tests, but does not provide a complete threat → test → authoritative owner → prerequisite decision → evidence chain.
3. Several controls are target requirements whose enabling decisions remain open. They must not be treated as controls already available.
4. Some adversarial cases are only partially tested or not directly represented: confused-deputy delegation, cross-scope pairing, local process tampering, audit reconstruction, model/provider substitution and compromised domain adapters.
5. OS-dependent local enforcement, update trust, stop latency, independent verification and evidence retention cannot be finalized before the supported OS and accountable owners are selected.
6. WP-17.2A.8 remains blocked. WP-17.2B remains blocked.

No document in this sequence proves that a trusted Local Agent, Policy & Security runtime, durable Task Runtime, or adversarial test suite is implemented.

## 2. Documents reconciled

| Artifact | Blob SHA | Role | Status carried forward |
|---|---|---|---|
| WP-17.2A.12 Policy & Security owner decision acceptance | 70172225efeab7dad50251848be3b95f755f6bd7 | Accepts one shared logical Policy & Security owner; physical placement deferred | Accepted only within stated scope |
| WP-17.2A.13 authoritative records/lifecycle contract | 32093809db5fb632b01d6bf591b08549a2c63bc3 | Four proposed authoritative record families and lifecycles | Proposal; D-13.1—D-13.10 open |
| WP-17.2A.18 Task Runtime recovery/terminalization matrix | e84f1ede64bfc7470f02b1c693687643665aa210 | Retry, effect uncertainty, resume and terminalization | Proposal; TR-01—TR-04 open |
| WP-17.2A.19 consolidated owner response register | 19f36d4cf5e1f4451365a0a7f9699682b5181a37 | Consolidated D-13/TR decisions and WP-17.2A.8 gate | No owner decisions recorded |
| WP-17.2A.20 cross-domain transaction/effect audit | 72b3def26c155bef0df1584ef7d549d040126915 | Finance, provider effects, provisioning and domain ownership | Read-only audit; owner review required |
| WP-17.2A.21 Local Executor / Computer Use audit | b84081277803093ead176de7c56e3ce5e73c54ca | Existing-code reality check and hybrid first-slice boundary | Read-only audit; no implementation |
| WP-17.2A.22 trusted local execution contract brief | d65c0c80c74176fe533ea97d495632db110d538f | Proposed command, device, consent, verifier and stop contracts | EXD-01—EXD-14 open |
| WP-17.2A.23 threat model and adversarial matrix | 525980c83b46d50ddc4fd93e214d0fc45c1c927f | 28 threats, 32 proposed tests and fail-closed invariants | Proposal; not accepted |

This audit relies on the exact document versions identified above. It is not a new source-code audit or live-system inspection.

## 3. Accepted decisions versus proposals

### 3.1 Accepted and preserved

The following remain accepted within their explicit scope:
- foundational Identity / Account / Workspace logical architecture and D-01—D-08 ownership/security invariants;
- WP-17.2A.12 Option B: one shared logical Policy & Security bounded context, with physical placement deferred;
- Financial Core / Ledger remains authoritative for money movement and financial state;
- existing domain owners retain their own resources, effects, idempotency and reconciliation;
- CONNECTOR Task Runtime is distinct from internal administrative task records;
- ecosystem-v1 remains outside the working branch and must not be modified or merged.

### 3.2 Not accepted

The following must not be presented as approved:
- D-13.1—D-13.10 authoritative record and Policy & Security lifecycle details;
- TR-01—TR-04 retry, effect, resume and terminalization contracts;
- EXD-01—EXD-14 trusted local execution decisions;
- TM-01—TM-12 threat-model assumptions, risk methodology and acceptance gates;
- concrete digest algorithm, claim linearization, service identity, device-key lifecycle, command protocol, OS enforcement, stop latency, verifier design or retention policy.

The accepted logical ownership of Policy & Security does not approve its physical schema, APIs, implementation or every proposed record lifecycle.

## 4. End-to-end authority traceability

| Stage / concern | Authoritative owner | Consumers / collaborators | Must never become authoritative |
|---|---|---|---|
| Principal authentication and identity lifecycle | Identity | Application, Policy & Security, Task Runtime | Model, Local Agent self-assertion |
| Account / Workspace membership and scope | Account / Workspace | Project, Policy & Security, Task Runtime | Caller-supplied tenant ID or role string |
| Project ownership and resource lifecycle | Project domain | Policy & Security, Task Runtime, executor adapter | Generic Task Runtime |
| Permission Grant / Policy Decision / Action Approval / Execution Claim | Shared logical Policy & Security owner | Task Runtime, trusted dispatch, Local Agent | Orchestrator, model, executor |
| Task / Plan / Step / Attempt lifecycle | CONNECTOR Task Runtime | Orchestrator, dispatch adapter, verifier | Finance or device-local mutable state |
| Intent proposal and planning | Orchestrator / AI agents | User, Policy & Security, Task Runtime | Orchestrator cannot grant authority |
| Device identity and local enforcement | Future Device Management / trusted Local Agent boundary; placement undecided | Policy & Security, Task Runtime | Agent catalogue or heartbeat |
| Local action execution | Constrained Local Agent / Computer Use | Task Runtime, verifier | Model-generated arbitrary instructions |
| Postcondition verification | Independent action-specific verifier; owner must be assigned per action | Task Runtime, domain owner | Executor self-report alone |
| Payment, refund, wallet, obligation and settlement | Finance / Financial Core | Task Runtime through authorized domain interface | Generic agent or Task status |
| Hosting / domain / publication effects | Respective infrastructure/product domain; not approved for first slice | Orchestrator only after domain authorization | Generic Local Agent |
| Security/audit facts | Each authoritative domain for its own facts; correlation contract open | Task Runtime and security operations | Competing global event sequence |

Task Runtime coordinates work and records references/evidence. It does not absorb ownership of membership, approvals, device trust, financial truth, provider state or domain compensation.

## 5. Threat-to-test-to-owner traceability

The mapping below connects WP-17.2A.23 threats to its proposed tests and the owners required to define the controls. Test references are requirements, not executed tests.

| Threat | Existing test mapping | Primary owner(s) | Enabling decisions | Status |
|---|---|---|---|---|
| T-01 Prompt injection | AV-01, AV-02 | Orchestrator / AI + Policy & Security | EXD-11, EXD-14, D-13.5 | Partial: source provenance and secret-boundary assertions need acceptance |
| T-02 Confused deputy | AV-02, AV-03 indirect | Identity + Policy & Security + service owner | D-13.7, EXD-04, EXD-05 | Gap: no direct actor/subject/delegation test |
| T-03 Cross-tenant substitution | AV-03 | Account / Workspace + resource domain + Policy & Security | D-13.2, D-13.3, EXD-01 | Mapped |
| T-04 Stale membership / grant | AV-04, AV-05, AV-21 | Account / Workspace + Policy & Security | D-13.2, D-13.3, EXD-06 | Partial: freshness and race linearization open |
| T-05 Approval/action substitution | AV-06 | Policy & Security | D-13.4, D-13.5, EXD-05 | Digest contract not accepted |
| T-06 Ineligible or self-approver | AV-07 | Policy & Security | D-13.4 | Eligibility model open |
| T-07 Forged device / stolen key | AV-08 | Security + Device Management | D-13.7, EXD-03, EXD-14 | Partial: key custody, rotation and recovery open |
| T-08 Pairing interception / cross-scope pairing | AV-09 replay only | Device Management + Identity + Account / Workspace | EXD-01, EXD-03, D-13.7 | Gap: wrong-scope and intercepted-challenge cases absent |
| T-09 Command replay / duplicate delivery | AV-10, AV-17 | Policy & Security + Task Runtime + Local Agent | D-13.6, EXD-04, EXD-07, TR-02 | Claim atomicity and crash boundary open |
| T-10 Device/session redirection | AV-11 | Local Agent + Security | EXD-04, EXD-05 | Mapped |
| T-11 Expiry / policy change in transit | AV-12, AV-13 | Policy & Security + Local Agent | D-13.3, D-13.6, EXD-06 | Freshness and version policy open |
| T-12 Path traversal / symlink / TOCTOU | AV-14, AV-31 | Local Agent + selected OS platform owner | EXD-11, EXD-13, TM-01 | OS-dependent; OS not selected |
| T-13 Hostile UI target drift | AV-15 | Computer Use + Security | EXD-09, EXD-10, EXD-11 | Target binding and observation consent open |
| T-14 Local process / app tampers with command or evidence | AV-27 evidence only | Device Management + Local Agent + verifier | EXD-03, EXD-04, EXD-09, EXD-14 | Gap: no direct local-process tampering test |
| T-15 Executor false success | AV-16 | Independent verifier owner + Task Runtime | EXD-09, D-13.8, TR-04 | Verifier independence/provenance open |
| T-16 Network loss after dispatch | AV-17, AV-18 | Task Runtime + Local Agent + effect-owning domain | D-13.6, D-13.8, TR-02, EXD-07/08 | Effect evidence contract open |
| T-17 Emergency Stop bypass / false completion | AV-19, AV-20, AV-21 | Policy & Security + Task Runtime + Local Agent | EXD-02, EXD-12, TM-10 | Stop hierarchy and maximum latency open |
| T-18 Stale stop/revoke while disconnected | AV-21 | Local Agent + Policy & Security | EXD-06, EXD-12 | Online-only behavior requires acceptance |
| T-19 Capture beyond consent | AV-22, AV-30 | Privacy + UX + Local Agent | EXD-10, EXD-11, TM-11 | Consent scope and retention open |
| T-20 Secret leakage | AV-23 | Security + Privacy + model integration owner | D-13.10, EXD-10, TM-11 | Redaction and retention contract open |
| T-21 Compromised / downgraded update | AV-24 | Device Management + Security / release owner | EXD-03, EXD-13, EXD-14, TM-01 | Signing and anti-rollback trust chain not selected |
| T-22 Clock skew | AV-25 | Policy & Security + Local Agent protocol owner | D-13.3, D-13.6, EXD-04 | Time semantics open |
| T-23 Resource exhaustion | AV-26 | Local Agent + Task Runtime | EXD-04, EXD-11, TM-12 | Quantitative limits absent |
| T-24 Audit tampering / correlation loss | AV-27 integrity only | Domain audit owners + Policy & Security + Task Runtime | D-13.10, D-13.8, TM-08 | Gap: no direct reconstruction test |
| T-25 Terminal state with unresolved work | AV-28, AV-32 | Task Runtime + effect-owning domain | TR-02, TR-04, D-13.8 | Cross-Plan contract open |
| T-26 Generic executor bypasses domain authority | AV-29 | Finance + relevant domain + Policy & Security | D-13.9, EXD-11, WP-17.2A.20 | Compromised adapter not directly tested |
| T-27 Observation consent mistaken for action approval | AV-30 | Policy & Security + Privacy + UX | D-13.4, EXD-10 | Mapped |
| T-28 Destination changed after confirmation | AV-31 | Local Agent + selected OS platform owner | EXD-11, EXD-13 | OS-specific guarantees open |

## 6. Additional adversarial cases required

WP-17.2A.23's 32 cases are a strong starting point. The following direct tests should be added before implementation acceptance. These are proposed extensions, not evidence that tests have run.

| Test | Missing coverage | Expected fail-closed result | Owner |
|---|---|---|---|
| AV-33 — Confused-deputy delegation | Service uses its own broader privileges for a narrower user request; subject and actor differ | Reject unless explicit, current, scoped delegation authorizes exact action | Identity + Policy & Security |
| AV-34 — Local process tampering | Untrusted local process alters command bytes, target, parameters or executor receipt | Reject integrity/provenance mismatch; no consequential effect | Local Agent + Security |
| AV-35 — Audit reconstruction | Remove, reorder or alter correlated security/Task/domain facts | Detect missing/inconsistent evidence; do not assert verified completion | Domain audit owners + Task Runtime |
| AV-36 — Cross-scope pairing | Pairing initiated for one Account/Workspace and confirmed against another | Reject and invalidate challenge; no trusted pairing | Identity + Account / Workspace + Device Management |
| AV-37 — Model/provider substitution | Change model provider, model identity, tool policy or prompt configuration between planning and action evaluation | Re-evaluate policy and data handling; no inherited authority or secret scope | AI Platform + Policy & Security |
| AV-38 — Compromised domain adapter | Adapter attempts operation outside its allowlist or returns forged/stale domain evidence | Domain authority rejects; Task remains unverified/UNKNOWN | Relevant domain owner + Security |
| AV-39 — Duplicate concurrent dispatch | Two dispatchers race using the same approved action and claim identity | At most one claim winner crosses side-effect boundary | Policy & Security + Task Runtime |
| AV-40 — Late result from fenced executor | Old device/session returns result after revocation, lease expiry or newer Attempt | Reject stale state mutation; preserve evidence for reconciliation | Task Runtime + Local Agent |

## 7. Dependency and decision readiness

### 7.1 Policy & Security

| Decision | Required outcome | Current state |
|---|---|---|
| D-13.1—D-13.4 | Accept record families, Grant/Decision/Approval lifecycles and approver rules | OPEN |
| D-13.5 | Canonical Action Intent, digest version and cross-language vectors | OPEN |
| D-13.6 | Execution Claim atomicity, one-time use, concurrency and crash semantics | OPEN |
| D-13.7 | Authenticated workload identity and trusted executor identity | OPEN |
| D-13.8 | Minimal Task Runtime evidence references and revalidation | OPEN |
| D-13.9 | Finance command boundary and independent authorization | OPEN |
| D-13.10 | Authoritative audit facts, correlation and privacy | OPEN |
| D-13.11 / WP-17.2A.8 | Sanitized read-only deployed-catalog export and reconciliation | BLOCKED |

### 7.2 Task Runtime

| Decision | Required resolution | Current state |
|---|---|---|
| TR-01 | Replanning entry state, immutable Plan/Step lineage, dependency rebinding and retry limits | OPEN |
| TR-02 | Effect evidence, authoritative issuer, UNKNOWN semantics and safe replay gate | OPEN |
| TR-03 | Canonical resume/requeue state and event path | OPEN |
| TR-04 | Complete history, fencing, unresolved effect checks and terminalization boundary | OPEN |

### 7.3 Trusted local execution

EXD-01—EXD-14 remain open. Highest dependency concentration:
- EXD-01/03/04: scope, device identity, pairing and command envelope;
- EXD-05/07/08: exact intent, claim and effect/Attempt mapping;
- EXD-06/12: freshness, stop and cancellation;
- EXD-09/10: independent verification, consent and privacy;
- EXD-11/13/14: allowlist, OS selection and threat-model acceptance.

TM-01—TM-12 remain open. WP-17.2A.23 is a proposal; this audit does not accept its risk criteria.

## 8. Critical gaps before implementation planning

### G-01 — No end-to-end accepted authorization chain
The logical chain (identity/scope → grant/policy → exact approval → claim → command → local enforcement → independent verification → evidence) is described, but D-13.1—D-13.8 and EXD-03—EXD-09 are not accepted as a complete contract.

**Closure:** one explicit owner acceptance record with exact normative wording, failure behavior and cross-boundary test vectors.

### G-02 — No accepted cross-version Task recovery contract
WP-17.2A.18 identifies the retry/replanning mismatch. WP-17.2A.23 assumes complete-history terminalization as a security objective, but TR-01—TR-04 remain open.

**Closure:** resolve replanning state/lineage, effect evidence, resume event semantics and complete-history terminalization before durable dispatch implementation.

### G-03 — Local enforcement is not platform-grounded
Filesystem race safety, process isolation, screen/accessibility scope, device key storage, update verification and stop behavior depend on the selected OS and packaging model.

**Closure:** approve a platform spike and supported OS decision under EXD-13 before claiming those controls are implementable or verified.

### G-04 — Independent verification ownership is incomplete
The executor/verifier separation is required, but the owner and evidence authority vary by action. A created local artifact can be checked locally; a remote provider effect must be checked by its domain.

**Closure:** define verifier identity, evidence source, independence criteria, freshness, failure behavior and retention per allowed action.

### G-05 — Threat coverage lacks complete test/evidence traceability
Some controls have only indirect tests. A threat table alone does not establish that every failure mode has a reproducible negative test and retained evidence.

**Closure:** add/accept AV-33—AV-40, map every threat to one or more tests, name an owner and define the required evidence artifact.

### G-06 — Risk acceptance and stop SLO are undefined
WP-17.2A.23 proposes a Critical/High/Medium release gate but leaves risk methodology and maximum stop latency to owners.

**Closure:** Security owner approves risk scoring, residual-risk authority, stop-latency measurement and offline/disconnected policy.

### G-07 — Domain adapter trust and model/provider changes need explicit treatment
The domain boundary is sound in principle, but a compromised adapter or changed model/provider/tool configuration can alter assumptions about authority, data processing and evidence.

**Closure:** define adapter identity/allowlists and model/provider configuration provenance; add AV-37 and AV-38.

## 9. Recommended acceptance order

This is a dependency-aware review sequence, not an approval or implementation schedule:

1. Confirm accountable owners for Identity, Account/Workspace, Policy & Security, Task Runtime, Device Management, Privacy, AI Platform, Finance and each effect-owning domain.
2. Decide D-13.1—D-13.4.
3. Decide D-13.5—D-13.8 and dependent EXD-04—EXD-09.
4. Decide TR-01—TR-04 against the accepted Policy & Security evidence contract.
5. Decide D-13.9 with Finance and other domain owners; preserve WP-17.2A.20 boundaries.
6. Decide D-13.10, EXD-10 and TM-11.
7. Resolve device and OS trust: EXD-01—EXD-03, EXD-06, EXD-12—EXD-14 and TM-01.
8. Approve TM-01—TM-12, add/accept AV-33—AV-40 and assign evidence owners.
9. Complete WP-17.2A.8 only after the authorized operator supplies the sanitized read-only export.
10. Prepare a separate implementation proposal only after prerequisites and owner decisions are accepted; obtain separate explicit implementation authorization.

No step is automatically accepted by completion of a preceding documentation artifact.

## 10. Explicit gates and exclusions

- WP-17.2A.8 remains blocked until the authorized operator supplies the approved sanitized read-only deployed-catalog export through the established administrative process. ChatGPT must not connect to the live database, request credentials or execute operator queries.
- WP-17.2B remains blocked pending deployed-catalog reconciliation, prerequisite acceptance and separate implementation authorization.
- No schema, SQL/DDL, migration, RLS, persistence, API, package, queue, outbox, worker, lease or dispatch implementation is authorized.
- No Supabase credentials or live database access.
- No Yandex, Firebase or other infrastructure provisioning or provider connection.
- No Financial Core / Ledger changes; Finance remains authoritative.
- No duplicate Identity, Account, Workspace, Project, Policy & Security, Finance or Task domain.
- No Local Agent device pairing, key provisioning or real-device tests.
- No unrestricted shell, browser, publication, messaging, payments, refunds or provisioning in the first hybrid slice.
- No changes to ecosystem-v1.
- No production activation or production-readiness claim.

All future adversarial testing must use isolated disposable fixtures and synthetic tenants, devices, credentials and files. No tests against user devices, live customer data, production systems or external provider accounts are authorized by this document.

## 11. Exit statement

WP-17.2A.24 completes a cross-document traceability audit. It confirms that the principal authority boundaries are coherent, identifies where proposed controls depend on unaccepted decisions, maps the 28 existing threats to their proposed tests and owners, and identifies eight additional adversarial cases.

It does **not** close owner decisions, accept the threat model, prove implementation readiness, unblock WP-17.2A.8 or WP-17.2B, or authorize implementation.

**Status remains: ARCHITECTURE TRACEABILITY REVIEW COMPLETE — OWNER ACCEPTANCE AND PREREQUISITE EVIDENCE REQUIRED.**
