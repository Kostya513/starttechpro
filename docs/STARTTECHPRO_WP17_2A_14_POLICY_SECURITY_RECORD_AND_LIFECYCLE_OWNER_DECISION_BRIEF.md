# WP-17.2A.14 — Policy & Security Record and Lifecycle Owner Decision Brief

**Status:** decision brief for explicit owner review; no decisions in this document are accepted.  
**Branch:** `connector/architecture-foundation`  
**Verified baseline HEAD:** `395db637209f491017dbba2853bc38dc4c0f7d9b`  
**Purpose:** prepare D-13.1—D-13.4 for explicit architecture-owner decisions.  
**Source contract:** `WP-17.2A.13` (blob `32093809db5fb632b01d6bf591b08549a2c63bc3`).

## 1. Decision boundary

WP-17.2A.12 accepted Policy & Security as one shared **logical** bounded context. It did not authorize a physical package, service, schema, API, database or runtime implementation.

WP-17.2A.13 proposed four authoritative record families and their lifecycles. D-13.1—D-13.4 remain OPEN. This brief makes those decisions easier to review; it does not accept them on the owner's behalf.

Only the architecture owner and accountable domain owners may accept, reject or amend the recommendations below. A future acceptance record must name each decision and its exact accepted wording. Silence, continued work, CI success or a recommendation in this brief is not approval.

## 2. Decisions requested at a glance

| ID | Decision required | Recommendation for review | Accountable owners |
|---|---|---|---|
| D-13.1 | Authoritative record families and ownership | Keep four distinct record families with one Policy & Security authority | Architecture owner + Policy & Security owner |
| D-13.2 | Permission Grant lifecycle | Explicit scope and attributable lifecycle facts; fail closed on suspend/revoke/expiry; preserve history | Policy & Security + Identity/Account/Workspace owners |
| D-13.3 | Policy Decision lifecycle | Immutable evaluation snapshot with allow/deny/hold; stale evidence requires reevaluation | Policy & Security owner |
| D-13.4 | Action Approval lifecycle and eligibility | Exact-action binding; immutable decision history; separate one-time Execution Claim; default no self-approval for consequential actions | Policy & Security + application/security owners |

## 3. D-13.1 — Four authoritative record families

### Recommended decision

Accept four semantically distinct record families owned by the single logical Policy & Security bounded context:

1. **Permission Grant** — capability granted to a subject for an explicit action/resource/scope and conditions.
2. **Policy Decision** — immutable result of evaluating one exact Action Intent against a specific policy and authoritative fact snapshot.
3. **Action Approval** — attributable approval/rejection/revocation facts for one exact bounded Action Intent where policy requires human or other eligible authority.
4. **Execution Claim / Authorization Evidence** — one specific trusted execution identity's concurrency-controlled, short-lived authority to dispatch the exact evaluated/approved action.

### Why separation matters

These records answer different questions and must not collapse into an `authorized=true` field:

- Grant: what capability is available?
- Decision: does this exact action satisfy current policy?
- Approval: did an eligible approver approve this exact intent?
- Claim: which execution identity acquired dispatch authority?

A positive Decision is not an Approval. An Approval is not a current Policy Decision. Neither alone is a dispatch claim.

### Ownership boundaries

- Identity remains authoritative for Principal authentication and lifecycle.
- Account/Workspace remains authoritative for membership, roles and ownership facts.
- Project remains authoritative for Project lifecycle and resource facts.
- Policy & Security owns common grants, decisions, approvals, revocation and execution-authorization evidence.
- Task Runtime owns Task/Plan/Step/Attempt, leases/fencing, retries, cancellation, recovery and TaskEvent sequence.
- Finance retains independent authorization and exclusive ownership of money movement and Ledger state.
- Trusted executors enforce scoped commands and return attributable evidence; they cannot issue their own approvals.

### Explicit alternatives for owner choice

- **Option A — accept four separate semantic families (recommended):** preserve distinct authority and lifecycle semantics.
- **Option B — combine some records into one aggregate:** not recommended unless the owner demonstrates that immutable decision history, one-time claims, independent revocation and concurrency semantics remain separately enforceable and auditable.
- **Option C — defer the record model:** keep WP-17.2B blocked and do not implement authorization records until the owner is ready.

**Owner response required:** accept A, select B with a written invariants proof, or defer via C.

## 4. D-13.2 — Permission Grant lifecycle

### Recommended decision

Accept the following semantic facts as distinct and attributable:

- **Issued** — an eligible authority creates a grant with explicit subject, capability, resource owner/domain, resource reference, scope, conditions, grantor and effective interval.
- **Active** — the grant is eligible for evaluation only within its effective interval and current revision.
- **Suspended** — the grant is temporarily unusable; evaluation fails closed while suspended.
- **Revoked** — the grant is withdrawn; no new authorization may rely on it.
- **Expired** — trusted server time has passed the effective expiry.
- **Superseded** — a replacement grant/revision governs; prior history remains available for audit.

These are semantic facts, not an approved enum or storage model. A future implementation may represent them through events, state projection or another approved design.

### Required invariants

1. Scope is explicit; no implicit inheritance across Account, Workspace, Project, Finance, device or secret boundaries.
2. Grant identifiers are references, not bearer credentials.
3. A Workspace role does not automatically authorize secrets, integrations, device control, destructive actions or financial operations.
4. Grant creation, suspension, revocation and replacement require an authenticated eligible authority.
5. Expiry uses trusted time and fails closed.
6. Revocation/suspension has a defined consistency boundary; stale caches cannot silently authorize.
7. Every lifecycle change is attributable; prior facts are not rewritten or erased.

### Remaining choices

| Question | Recommended answer | Still needs owner decision |
|---|---|---|
| Is suspension reversible? | Yes, only through a separately attributable authorized reactivation fact; never erase suspension history | Yes |
| Does replacement mutate a grant identity? | Prefer a new immutable revision/replacement reference, preserving old history | Yes |
| What is revocation consistency? | Define a bounded authoritative freshness/linearization guarantee; if unavailable, fail closed | Yes |
| How are expiry and revocation projected? | Keep semantic facts distinct even if a compact projection is used | Yes |

**Owner response required:** accept/revise the lifecycle and decide the four remaining choices. Do not infer a specific table, event name or storage representation.

## 5. D-13.3 — Immutable Policy Decision and freshness

### Recommended decision

Accept an immutable Policy Decision snapshot for one canonical Action Intent, with exactly three semantic outcomes:

- **allow** — evaluation passed against the recorded policy and fact snapshot; not a perpetual or standalone dispatch authorization.
- **deny** — the action is not permitted under the evaluated policy/facts.
- **hold** — required evidence is missing, stale, unavailable, pending or contradictory; non-authorizing.

Each decision should reference, as applicable:
- decision identity and policy revision;
- authenticated subject and authenticated calling-service identity;
- action identifier and contract version;
- resource owner/domain, resource identity and resolved scope;
- Task, Step and immutable Plan references where Task-bound;
- Action Intent digest scheme/version once separately approved;
- relevant Grant references/revisions and authoritative membership/resource fact revisions;
- required Approval status/reference;
- executor/tool/device constraints;
- stable reason category, decision time, bounded validity and correlation/provenance.

### Required invariants

1. A decision is never edited in place when policy or facts change; reevaluation creates a new decision.
2. A decision's original outcome and evidence snapshot remain auditable.
3. `allow` is not equivalent to permission to dispatch at any later time.
4. Membership, Grant, resource lifecycle, policy revision, Approval, cancellation and executor/device facts are revalidated at defined claim and pre-dispatch boundaries.
5. Unknown policy/action versions, missing scope, malformed or unavailable evidence and contradictory facts never default to allow.
6. No plaintext secrets, credentials, unrestricted prompts or sensitive action parameters are copied into the decision record.
7. A digest does not make low-entropy secrets safe; secret-bearing input must be excluded or represented through an approved safe opaque reference.

### Explicit alternatives

- **Option A — immutable snapshots with allow/deny/hold (recommended).**
- **Option B — mutable decision record updated in place:** reject; it destroys the historical evaluation fact and weakens auditability.
- **Option C — only a transient response with no durable decision identity:** defer; cannot meet the accepted audit/freshness requirements for consequential CONNECTOR actions.

**Owner response required:** accept A or defer C. Any alternative must preserve immutable historical evidence and explicit reevaluation.

## 6. D-13.4 — Action Approval lifecycle and approver controls

### Recommended decision

An Action Approval approves one exact bounded Action Intent, not a broad natural-language goal, open-ended Task or mutable plan.

Its binding should include, directly or by immutable safe references:
- Action Intent digest and digest-scheme/version;
- action identifier and contract version;
- target resource and authoritative scope;
- Task/Step/Plan references where applicable;
- bounded parameters or safe parameter digest;
- target tool/adapter/executor/device constraints where applicable;
- risk/effect classification;
- expiry and applicable one-time-use policy;
- approver identity, assurance context and separation-of-duties result.

Any security-relevant bound-field change invalidates the approval for the changed intent. Replanning cannot silently inherit an approval for a different action.

### Proposed semantic facts

- **Requested** — approval request exists; no execution authority.
- **Approved** — eligible approver accepted the exact bound intent; still requires current policy evaluation and a separate execution claim.
- **Rejected** — eligible approver rejected the request; no execution.
- **Revoked** — authorized authority withdrew approval where revocation remains enforceable; pre-dispatch revalidation must observe it.
- **Expired** — approval validity window ended.
- **Superseded** — intent or governing request changed; old approval cannot authorize the replacement intent.

**Consumed is deliberately not recommended as a mutable Approval state.** The preferred model is an immutable Approval decision plus a distinct one-time Execution Claim fact that references it. This preserves approval history and makes claim concurrency independently auditable. The owner must still decide whether the policy permits one human approval to cover a bounded retry series; this must never be inferred from Task Attempt retry.

### Approver eligibility and separation of duties

The policy must define:
- eligible approver by action/risk class;
- requester self-approval rules;
- whether approver must differ from executor/operator;
- quorum requirements for high-impact actions;
- treatment of service identities and emergency procedures;
- assurance or fresh-authentication requirements for sensitive actions.

**Recommended default:** deny self-approval for consequential actions unless a narrowly scoped, explicit policy exception is accepted. Agents, workers, Local Agents, service accounts and Task creators do not become approvers merely by asserting a role.

### Explicit alternatives

- **Option A — Approval history plus separate Execution Claim (recommended).**
- **Option B — consume/mutate Approval in place:** reject; conflates approval decision with dispatch concurrency and weakens audit.
- **Option C — broad approval at Task or goal level:** reject for consequential actions; it is not exact-action authorization.
- **Option D — defer approval lifecycle:** no consequential action may be implemented as authorized until a later accepted contract.

**Owner response required:** accept/revise the lifecycle; explicitly decide self-approval, executor/approver separation, quorum/assurance, revocation boundary and bounded retry-series policy.

## 7. Cross-decision dependencies and unresolved follow-on decisions

D-13.1—D-13.4 can be accepted at the logical-contract level without selecting physical implementation. They do not close:

- D-13.5: canonical Action Intent serialization, digest scheme and cross-language test vectors.
- D-13.6: claim linearization, concurrency, crash and unknown-outcome semantics.
- D-13.7: authenticated service identity and trusted executor interface.
- D-13.8: minimal Task Runtime evidence references and revalidation boundaries.
- D-13.9: Finance command allowlist and independent Finance authorization.
- D-13.10: Policy & Security audit facts and correlation with TaskEvent without a competing event stream.
- D-13.11 / WP-17.2A.8: operator-supplied sanitized deployed-catalog reconciliation.

Do not use a proposed digest, event name, lifecycle enum, package or persistence representation before its owner decision is accepted.

## 8. Acceptance record template

The owner should answer explicitly for each item:

| ID | Decision | Owner response |
|---|---|---|
| D-13.1 | Four record families and single logical owner | Accept / Amend / Reject / Defer |
| D-13.2 | Grant lifecycle, revision and revocation consistency | Accept / Amend / Reject / Defer |
| D-13.3 | Immutable allow/deny/hold Policy Decision and freshness | Accept / Amend / Reject / Defer |
| D-13.4 | Exact-action Approval, eligibility and separate claim semantics | Accept / Amend / Reject / Defer |

Any amendment must include the replacement wording and rationale. Any deferral must identify what remains blocked. Acceptance must be recorded in a separate decision record; this brief itself remains a proposal.

## 9. Ordered next steps

1. Review this brief and WP-17.2A.13 together.
2. Obtain explicit owner responses for D-13.1—D-13.4.
3. Record only accepted wording in a separate decision acceptance artifact.
4. Reconcile accepted decisions with D-13.5—D-13.10 before defining an executable trusted interface.
5. Keep WP-17.2A.8 blocked until the authorized operator supplies the sanitized deployed-catalog export.
6. Do not begin WP-17.2B persistence or physical schema work before the prerequisite gate and separate implementation authorization.

## 10. Safety and repository boundary

Documentation-only. This brief authorizes no:
- runtime code, package, API, worker, queue, outbox, lease or provider integration;
- SQL/DDL, schema, migrations, RLS, persistence or live database access;
- Supabase connection or credential request;
- Yandex provisioning or external infrastructure connection;
- change to Financial Core/Ledger;
- duplicate Identity, Account, Workspace, Project, Finance, Approval, Policy or Task authority;
- change to `ecosystem-v1`.

Continue only on `connector/architecture-foundation`, one file/commit at a time, and wait for complete CI before another repository write.
