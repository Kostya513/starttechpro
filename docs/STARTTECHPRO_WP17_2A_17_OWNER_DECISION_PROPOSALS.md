# WP-17.2A.17 — Owner Decision Proposals

**Project:** StartTechPro / CONNECTOR  
**Work package:** WP-17.2A.17  
**Status:** PROPOSALS FOR EXPLICIT OWNER REVIEW — NOT ACCEPTED  
**Branch:** `connector/architecture-foundation`  
**Verified pre-write HEAD:** `7ed71f8634b342f0585f2cab1b4783675bae8703`  
**CI baseline:** WP-17.2A.16, run #972, SUCCESS  
**Related documents:** WP-17.2A.13, .14, .15 and .16

## 1. Purpose

WP-17.2A.16 mapped the nine Task Runtime recovery gaps to open Policy & Security decisions D-13.5—D-13.10 and identified four additional Task Runtime decisions TR-01—TR-04.

This document converts those open questions into concrete candidate dispositions for review by the architecture owner. It is not an acceptance record. No proposal becomes binding unless the owner explicitly accepts or amends it and the result is recorded in a separate decision-acceptance artifact.

**No implementation is authorized by this document.**

## 2. Proposed decision summary

| ID | Proposed disposition | Rationale / required constraint |
|---|---|---|
| D-13.5 | Versioned canonical Action Intent; deterministic canonical JSON; SHA-256 digest; published cross-language vectors | Exact-action binding, deterministic verification, safe exclusion of secrets |
| D-13.6 | One claim per consequential dispatch/Attempt; atomic claim winner; explicit consumed-before-dispatch boundary; ambiguous crash becomes UNKNOWN pending reconciliation | At-most-one authorization claim; no false claim that DB transaction and external effect are atomic |
| D-13.7 | Authenticated short-lived workload/service identity, audience- and scope-bound; mechanism selected later | Caller-supplied worker labels are not identity; avoid provider lock-in |
| D-13.8 | Task Runtime stores immutable references/version markers and verified outcome evidence, never copied authorization authority; fail closed on stale/missing evidence | Policy & Security remains the authority |
| D-13.9 | Deny by default; Finance-owned command allowlist and independent authorization/idempotency/reconciliation | Ledger remains the only money-movement source of truth |
| D-13.10 | Separate authoritative audit facts per bounded context; stable correlation IDs; no assumed global event order | No competing TaskEvent or Policy audit authority |
| TR-01 | Retry through a new immutable Plan revision and replacement Step identity, linked to the failed Step | Preserve terminal history; never reopen failed Step |
| TR-02 | Add evidence-backed dispatch/effect classification separate from coarse Attempt lifecycle status | Timeout/abandonment alone cannot prove no effect |
| TR-03 | Define a distinct resume event and explicit transition contract for waiting/retrying Tasks | Initial start and resume are not the same fact |
| TR-04 | One trusted Task Runtime terminalization coordinator validates complete authoritative history and unresolved dispatch/reconciliation work | Prevent success/cancel/failure based on partial history or booleans |

All entries are recommendations for owner review, not accepted decisions.

## 3. D-13.5 — Canonical Action Intent and digest

### Proposed disposition

Adopt a versioned, bounded Action Intent envelope with deterministic canonical serialization and a cryptographic digest. A reasonable candidate is JSON Canonicalization Scheme (RFC 8785) with SHA-256, subject to implementation compatibility review and owner approval.

The envelope should bind, at minimum:
- action contract identifier and version;
- action type and security-relevant normalized parameters;
- authoritative resource identity and scope;
- requester/subject and applicable Account/Workspace/Project context by stable reference;
- Task, Plan revision, Step and Attempt references when execution is Task-originated;
- executor/adapter/device/session constraints where they change the security meaning of the action;
- policy-relevant limits and preconditions.

Secrets, credentials, access tokens, raw private payloads and unrestricted prompt text must not be embedded. Sensitive values should be represented only through safe opaque references or approved commitments; low-entropy secrets must not be naively hashed.

Canonicalization version, digest algorithm, field normalization, omitted-vs-null semantics, parameter schema and test vectors must be immutable for each contract version.

### Owner must confirm or amend

1. Is RFC 8785 + SHA-256 acceptable as the initial canonicalization candidate?
2. Which action envelope fields are universal, and which belong to domain-specific schemas?
3. Which sensitive values may be represented by opaque reference, and which must be excluded entirely?
4. What is the version migration and compatibility policy?

## 4. D-13.6 — Execution Claim linearization and crash semantics

### Proposed disposition

Use one authoritative, concurrency-safe claim for each consequential dispatch attempt. Policy & Security owns claim authority. Task Runtime owns Attempt identity, lease and fencing. The claim must be bound to the exact Action Intent digest and authenticated executor identity.

The contract should distinguish:
- eligible for claim;
- claimed by one execution identity;
- consumed / dispatch authorization committed;
- invalidated before dispatch;
- outcome unknown pending reconciliation;
- resolved with attributable evidence.

The precise linearization point must be specified. A candidate is a single atomic Policy & Security state transition that consumes the claim immediately before a trusted executor accepts a dispatch request. The external side effect is not part of that database transaction.

If the process crashes after consumption and before a trustworthy dispatch receipt, the outcome is UNKNOWN unless authoritative evidence proves dispatch did not occur. Recovery must reconcile using domain/executor idempotency and status mechanisms. It must not mint a parallel claim or blindly retry.

Every new consequential dispatch retry receives a new Attempt and a new claim/evaluation as policy requires. Human approval reuse is a separate policy decision and must remain bound to the exact approved action and retry scope.

### Owner must confirm or amend

1. Is claim uniqueness one-per-Attempt/dispatch?
2. What exact state transition is the linearization point?
3. What is the recovery contract for crashes before dispatch, during dispatch and after external acceptance?
4. Which domain owns reconciliation and supplies authoritative proof?
5. Can any approval cover more than one Attempt, and if so under what bounded policy?

## 5. D-13.7 — Authenticated service identity

### Proposed disposition

Require a platform-authenticated, short-lived service identity with explicit audience, action scope and revocation semantics. The identity must distinguish the human requester, approver, orchestrating service, Task worker and actual executor. The exact technology is deferred until platform/security feasibility review.

A worker ID, agent name, device label, caller-supplied service string or Task ownership value is never authentication. The trusted executor must independently enforce the scoped action at the side-effect boundary and return attributable evidence. Stale fencing/lease context must reject late state commits.

### Owner must confirm or amend

1. Which existing platform trust mechanism can issue and validate service identities?
2. What identities and delegation relationships must be represented?
3. Which executor classes can attest no-effect, completed-effect and unknown-effect outcomes?
4. What are the rotation, revocation, compromise and device-loss procedures?

## 6. D-13.8 — Task Runtime evidence contract

### Proposed disposition

Task Runtime stores references to authoritative Policy & Security records, including stable IDs and relevant immutable revision/version markers. It does not duplicate grants, approvals or decisions as a local source of truth.

Revalidate authorization at claim acquisition and immediately before dispatch. Revalidation must cover exact Action Intent, policy freshness, grant and membership/resource facts, approval validity, executor identity, device/session, Task cancellation state and current Attempt lease/fencing context.

The terminalization boundary must evaluate complete Attempt history and unresolved dispatch/outbox/reconciliation work using trusted evidence. A caller-supplied `approvalVerified` or `reconciliationVerified` boolean is not evidence.

Missing, stale, revoked, mismatched, unavailable or contradictory evidence fails closed. An already completed external effect remains completed even if cancellation or revocation occurs later; compensation is a separate domain operation.

### Owner must confirm or amend

1. Which references/revisions are mandatory?
2. Which trusted component verifies evidence authenticity and freshness?
3. What is the exact pre-dispatch revalidation sequence?
4. What proof is required to resolve an Attempt and terminalize a Step/Task?
5. How are policy-service outages and evidence-retention expiry represented?

## 7. D-13.9 — Finance command boundary

### Proposed disposition

Adopt deny-by-default for financial commands. Finance owners define and maintain any narrowly scoped command allowlist. Every financial command is independently authenticated and authorized by Finance, with Finance-owned business rules, amount/limit checks, idempotency, provider evidence and reconciliation.

Policy & Security may provide an authorization reference as an input, but cannot replace Finance authorization. Task Runtime cannot mutate Ledger, infer settlement or treat a generic Task success as proof of a financial outcome. Generic cancellation cannot reverse money movement.

### Owner must confirm or amend

1. Which command types are in scope, denied or explicitly excluded?
2. Which account, subject, amount, currency, limit and business-rule constraints apply?
3. What is Finance's authoritative command and reconciliation reference contract?
4. Which minimal financial outcome may Task Runtime consume without exposing Finance internals?

## 8. D-13.10 — Audit ownership and correlation

### Proposed disposition

Maintain separate authoritative audit facts:
- Policy & Security owns Grant, Decision, Approval, claim and authorization evidence history.
- Task Runtime owns Task/Plan/Step/Attempt lifecycle and the TaskEvent sequence.
- Executor/domain adapters own attributable side-effect receipts and domain reconciliation evidence.
- Finance owns financial command and Ledger/provider reconciliation history.

Correlate through stable identifiers and explicit references. Do not assume a global sequence across bounded contexts. Every event/reference must preserve provenance, actor/service identity, causal context, privacy classification and retention policy. A TaskEvent is not proof of an authorization claim or external side effect unless it points to verifiable authoritative evidence.

### Owner must confirm or amend

1. Which facts are persisted in each authority?
2. Which stable IDs and references appear in both contexts?
3. How are causal ordering and delayed cross-context delivery represented?
4. Are Attempt lifecycle events TaskEvents, Policy audit facts, or both as separate facts with explicit correlation?
5. What retention, redaction and access controls apply?

## 9. TR-01 — Retry after failed Step

### Proposed disposition

Keep failed Steps terminal. A retry creates a new immutable Plan revision and a new Step identity, linked to the prior failed Step by explicit retry lineage. It also creates a new Attempt and requires fresh policy evaluation/claim for the new dispatch.

The new Plan revision must preserve the original Plan snapshot and dependency semantics. The contract must define how unaffected Steps are referenced or copied, how downstream dependencies are rebound, and how retry limits and idempotency are enforced.

This is preferred over reopening a terminal Step because it preserves the audit history and makes the retried execution graph explicit. It is not approved until the architecture owner accepts the lineage and dependency model.

### Owner must confirm or amend

- Is a new Plan revision + replacement Step the chosen retry representation?
- How are unchanged Steps and dependency edges carried into the new revision?
- Is retry lineage one-to-one, one-to-many or bounded by policy?
- What are retry limits and plan activation rules?

## 10. TR-02 — Attempt outcome classification

### Proposed disposition

Keep Attempt lifecycle status separate from evidence-backed effect classification. The classification should not be inferred solely from `failed`, `timed_out` or `abandoned`.

Candidate effect classes:
- `not_dispatched`: trusted evidence proves no dispatch occurred;
- `effect_confirmed`: authoritative receipt/status proves effect occurred;
- `no_effect_confirmed`: domain reconciliation proves no effect occurred;
- `outcome_unknown`: effect cannot yet be determined and reconciliation is required.

Each classification must reference its evidence source, actor/service, observation time and domain reconciliation reference. Only the domain owner can attest the external effect truth.

### Owner must confirm or amend

- Are these four classes sufficient and mutually exclusive?
- Which evidence sources qualify for each?
- Which classes permit retry, and what additional authorization is required?

## 11. TR-03 — Resume event semantics

### Proposed disposition

Define a distinct Task resume fact for a Task returning from `waiting` or `retrying` to active execution. Initial start and resume must not share an ambiguous event meaning. Event cursor/revision rules remain monotonic and immutable; repeated resume attempts must be idempotently distinguishable.

The exact event name, payload and allowed state transition matrix require owner review alongside the existing canonical event vocabulary.

### Owner must confirm or amend

- Is a dedicated resume event required?
- Which transitions constitute resume versus retry scheduling?
- What event is emitted when the Task resumes but no Step can yet dispatch?

## 12. TR-04 — Complete-history terminalization gate

### Proposed disposition

Create one trusted Task Runtime application/domain coordination boundary for terminalization. Before committing a terminal Task outcome, it must validate:
- the complete active Plan revision and all relevant Steps;
- the complete authoritative Attempt history;
- absence of active or stale-authority leases that can still commit;
- cancellation intent and stop/reconciliation state;
- unresolved dispatch/outbox work;
- evidence-backed external effect classification for every consequential Attempt;
- required postcondition verification;
- the legal Task transition and next TaskEvent cursor.

The Task/Step/Attempt state change, TaskEvent append and Task Runtime outbox facts must remain atomic within Task Runtime's own transaction boundary. Policy & Security claim authority and external side effects are coordinated through references and recovery protocols, not presumed to share that transaction.

### Owner must confirm or amend

- Is the complete-history terminalization coordinator the required boundary?
- Which records are in its authoritative read set?
- What is the serialization/CAS rule for competing terminalization requests?
- What happens when a side-effect outcome remains unknown?

## 13. Required acceptance record

For each D-13 and TR decision, the owner must record one of:
- ACCEPT — accept the proposal as written;
- AMEND — accept only with explicitly written replacement wording;
- REJECT — record the reason and replacement direction;
- DEFER — name the blocking evidence/owner and next review condition.

A decision is not accepted by silence, by this document's commit, or by a successful CI run. D-13.1—D-13.4 remain governed by their existing decision status and are not changed here.

## 14. Gates and explicit exclusions

Until explicit decisions are recorded:
- D-13.5—D-13.10 remain OPEN;
- TR-01—TR-04 remain OPEN;
- WP-17.2A.8 remains blocked pending sanitized read-only deployed-catalog export supplied by the authorized operator;
- WP-17.2B remains blocked pending catalog reconciliation and separate implementation authorization.

This document authorizes no code, package, API, RPC, adapter, worker, queue, outbox, lease, persistence, SQL/DDL, schema, migration, RLS, database connection, provider connection, infrastructure provisioning or production activation.

No Supabase connection or credentials are requested. No Yandex resources are provisioned. Financial Core/Ledger remains unchanged and authoritative. Existing Identity, Account, Workspace, Project, Policy & Security, Finance and Task domains are not duplicated. `ecosystem-v1` remains untouched.

Continue only on `connector/architecture-foundation`, one file/commit at a time, with complete CI required before the next repository write.
