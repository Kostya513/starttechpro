# WP-17.2A.13 — Policy & Security Authoritative Records and Lifecycle Contract

Status: **design proposal for owner review; lifecycle decisions are not yet accepted**
Branch: `connector/architecture-foundation`
Baseline HEAD verified before creation: `3a46dac138f7cc33fd491d044c4c8cb7e68783af`
Prerequisite CI: run #963 (`52012696097`) — completed SUCCESS.
Depends on:
- `docs/STARTTECHPRO_WP17_2A_12_POLICY_SECURITY_OWNER_DECISION_ACCEPTANCE.md`
- `docs/STARTTECHPRO_WP17_2A_11_POLICY_SECURITY_OWNER_DECISION_BRIEF_AND_TRUSTED_INTERFACE_PROPOSAL.md`
- `docs/STARTTECHPRO_WP17_2A_9_POLICY_SECURITY_CROSS_DOMAIN_OWNER_DECISION_REGISTER.md`

## 1. Purpose and decision boundary

WP-17.2A.12 accepted one shared logical Policy & Security bounded context. This document advances the next unresolved decision: which authoritative records that context owns, what facts each record represents, and how their lifecycles interact.

The goal is to make the contract reviewable across Identity, Account/Workspace, Project, Task Runtime, Finance, applications and trusted executors without selecting a physical implementation.

This document distinguishes:
- **Established boundary** — already accepted in WP-17.2A.12.
- **Proposed contract** — a recommendation for owner review, not an accepted runtime rule.
- **Open decision** — requires explicit approval by the named owner(s).

Nothing in this proposal authorizes code, package creation, schema, persistence, SQL/DDL, migrations, RLS, endpoints, queues, outbox, workers, leases, provider connections or production activation.

## 2. Established authority boundaries

The following ownership is carried forward and is not reopened here:

| Domain | Authoritative responsibility | Must not be delegated to |
|---|---|---|
| Identity | Principal authentication and Principal lifecycle | caller-supplied actor IDs, Task Runtime or Agent |
| Account / Workspace foundation | Account and Workspace ownership, membership, roles and lifecycle | Policy & Security inventing membership facts |
| Project | Project lifecycle, data and authoritative resource ownership facts | generic Workspace role or Task creator assertion |
| Policy & Security | common Permission Grants, Policy Decisions, Action Approvals, revocation and execution-authorization evidence | applications, Orchestrator, workers, Agents or devices |
| Task Runtime | Task, Plan, Step, Attempt, lease/fencing, retry, cancellation, TaskEvent sequence and recovery | Policy & Security owning execution lifecycle |
| Finance | financial command authorization, payment/refund/settlement, Ledger and reconciliation | generic CONNECTOR approval or Task/Workspace role |
| Trusted executor / domain adapter | enforce scoped commands at the actual side-effect boundary and return evidence | self-issued approval or self-asserted capability |

Policy & Security resolves authoritative facts through narrow trusted interfaces. It does not become the source of truth for Principal, membership, Project or Finance records.

## 3. Proposed authoritative record catalogue

The following four record families are proposed as the minimum coherent model. Names are conceptual domain terms, not approved table, type, package or API names.

| Record family | What it proves | Authority | Mutability proposal |
|---|---|---|---|
| Permission Grant | A subject has a bounded capability under a defined scope and conditions | Policy & Security, based on authoritative subject/resource facts | lifecycle changes are explicit; history retained |
| Policy Decision | A specific action-intent evaluation produced an allow/deny/hold result against identified policy and fact revisions | Policy & Security | immutable decision snapshot |
| Action Approval | An eligible human/authority approved one exact, bounded action intent | Policy & Security | append-only lifecycle facts; no rewriting of prior decision |
| Execution Claim / Authorization Evidence | A specific trusted execution identity acquired one-time, short-lived authority to dispatch the approved/evaluated action | Policy & Security | one-time state progression; immutable claim identity and audit facts |

These records must not be collapsed into one generic `authorized=true` flag. They answer different questions:
- Grant: **what capability may this subject exercise?**
- Decision: **does this exact action satisfy current policy?**
- Approval: **has the required eligible approver approved this exact intent?**
- Claim: **which execution identity has acquired the one-time right to dispatch it?**

A positive Policy Decision does not imply an Approval exists. An Approval does not imply current policy still allows execution. Neither alone constitutes an execution claim.

## 4. Permission Grant — proposed lifecycle

### 4.1 Proposed record meaning

A Permission Grant is a bounded authorization fact. It should identify, directly or by immutable references:
- grant identity and revision;
- subject kind and subject identity (for example Principal or explicitly governed service/device identity);
- capability/action family;
- resource owner/domain and resource reference;
- explicit scope, with no implicit inheritance across Account, Workspace, Project, Finance or device boundaries;
- grantor and grant basis;
- effective time, optional expiry and current lifecycle state;
- constraints such as allowed executor, environment, risk ceiling or usage limits where applicable;
- provenance and correlation/audit references.

A grant must not encode a secret or act as a bearer credential. Possession of a grant identifier is not authority.

### 4.2 Proposed lifecycle

| State/fact | Meaning | Proposed rule |
|---|---|---|
| Created | Grant was issued by an authorized grant authority | immutable issuance fact |
| Active | Grant is currently eligible for evaluation | only within effective interval and current revision |
| Suspended | Grant is temporarily unusable | deny while suspended; preserve history |
| Revoked | Grant was explicitly withdrawn | terminal for that grant identity; replacement requires a new grant or governed revision |
| Expired | Effective expiry has passed | deny; expiry must be evaluated from trusted time |
| Superseded | A newer grant revision/replacement governs | old revision remains auditable and is not silently rewritten |

The exact state representation (state column versus event-derived projection), whether suspension is reversible, and whether revisions reuse an identity remain open. The semantic facts must remain distinguishable even if a future storage design uses a compact representation.

### 4.3 Required invariants

1. Grant scope is explicit and resolved against authoritative resource ownership.
2. A Workspace role is not automatically a capability for secrets, integrations, devices, destructive actions or Finance operations.
3. Grant creation, suspension, revocation and replacement require an authenticated eligible authority.
4. Revocation/suspension must become effective at a defined consistency boundary; stale caches cannot silently authorize.
5. Expiry is fail-closed and evaluated using trusted server time.
6. A grant cannot authorize a subject, resource, action or executor outside its binding.
7. Grant changes are attributable and auditable; previous facts are not erased.

## 5. Policy Decision — proposed lifecycle and semantics

### 5.1 Decision snapshot

A Policy Decision is an immutable evaluation result for one canonical action intent. Proposed minimum references:
- decision identity and policy revision;
- authenticated Principal/subject and authenticated calling-service identity;
- action identifier and action-contract version;
- resource owner/domain, resource identity and resolved scope;
- Task, Step and immutable Plan references where Task-bound;
- canonical action-intent digest and digest-scheme identifier, once separately approved;
- relevant Grant references/revisions and authoritative membership/resource fact revisions;
- required approval status/reference;
- executor/tool/device constraints;
- outcome: allow, deny or hold;
- stable reason category, decision timestamp and bounded validity;
- provenance/correlation identifiers.

Do not copy raw credentials, access tokens, passwords, private keys, unrestricted prompts or sensitive action parameters into the decision record. A digest does not make low-entropy secrets safe to disclose; secret-bearing inputs must be excluded or represented by a safe opaque reference under an approved contract.

### 5.2 Proposed outcome semantics

- **allow** — policy evaluation passed at the recorded revision and fact snapshot. It is not a perpetual or standalone dispatch authorization.
- **deny** — the evaluated action is not permitted under the known policy/facts.
- **hold** — evaluation cannot safely conclude, for example because required evidence is missing, stale, unavailable or approval is pending. Hold is non-authorizing.

Unknown policy versions, unknown action versions, malformed evidence, missing scope, unavailable authoritative dependencies and contradictory facts must not default to allow.

### 5.3 Immutability and reevaluation

A decision should not be edited in place when policy or facts change. A new evaluation creates a new decision identity referencing the new policy/fact revisions and, where useful, the prior decision it supersedes.

A decision may be marked operationally stale or superseded by a separate fact/projection, but its original outcome and evidence snapshot remain immutable.

The validity interval is a freshness bound, not a guarantee that mutable facts remain true until expiry. Membership, grant, resource lifecycle, policy revision, approval status and cancellation must be rechecked at the defined claim and pre-dispatch boundaries.

## 6. Action Approval — proposed lifecycle

### 6.1 Exact-action binding

An Action Approval must approve one bounded Action Intent, not a broad natural-language goal or an open-ended Task.

The binding proposal includes:
- Action Intent digest and digest-scheme/version reference;
- action identifier and contract version;
- target resource and authoritative scope;
- Task/Step/Plan references where applicable;
- bounded parameter set or safe parameter digest;
- target tool/adapter/executor/device constraints where applicable;
- risk classification and requested effect;
- expiry and one-time-use policy;
- approver identity, assurance context and separation-of-duties result.

Changing any security-relevant bound field must invalidate the approval and require a new evaluation/approval. Replanning that changes the action intent must not silently inherit the old approval.

**Cryptographic canonicalization remains undecided.** This document does not select JSON canonicalization, CBOR, field ordering, Unicode normalization, number encoding, hash algorithm/domain separator or test vectors. Those must be agreed explicitly before a digest becomes executable authority.

### 6.2 Proposed approval lifecycle

| State/fact | Meaning | Execution consequence |
|---|---|---|
| Requested | Approval request created for an exact intent | no authority to execute |
| Approved | Eligible approver approved the exact bound intent | still requires current policy evaluation and execution claim |
| Rejected | Eligible approver explicitly rejected the request | deny; new request required for changed intent or reconsideration under policy |
| Revoked | Approval withdrawn by an authorized authority before/where revocation is still enforceable | no new claim; pre-dispatch revalidation must observe it |
| Expired | Approval validity window ended | no new claim |
| Superseded | Intent or governing request changed | old approval cannot authorize the replacement intent |
| Consumed | Approval was successfully bound to the permitted one-time execution claim | no second claim under the same one-time approval |

These are proposed semantic facts, not an approved enum. Whether `Consumed` is an Approval state or a derived fact linked to an Execution Claim remains an owner decision. Rejection, revocation, expiry and supersession must not erase the original approval history.

### 6.3 Approver eligibility and separation of duties

Eligibility must be evaluated from authoritative identity, membership, grant and policy facts at approval time. The policy must define:
- who may approve each risk/action class;
- whether the requester may approve their own action;
- whether executor/operator identity must differ from approver;
- required number/quorum of approvers for high-impact actions;
- treatment of service identities and emergency procedures;
- assurance/fresh-authentication requirements for sensitive actions.

Default recommendation: self-approval is denied for consequential actions unless an explicit, narrowly scoped policy exception is approved. An Agent, worker, Local Agent, service account or Task creator cannot become an approver merely by asserting a role.

## 7. Execution Claim and short-lived authorization evidence — proposed lifecycle

### 7.1 Distinct purpose

The Execution Claim is the concurrency-controlled bridge between a valid decision/approval and one specific dispatch attempt. It must be bound to:
- one execution identity and trusted calling service;
- Task, Step and immutable Plan version where Task-bound;
- Attempt identity when assigned by Task Runtime;
- exact Action Intent digest and scheme version;
- resource, scope, action, tool/adapter/executor and device/session;
- Policy Decision revision and required Approval reference;
- validity window, unique claim identity and audit provenance.

Task Runtime owns Attempt/lease/fencing lifecycle. Policy & Security owns the authorization claim. These are distinct identities and must not be conflated.

### 7.2 Proposed semantic progression

1. **Eligible** — current policy and required approval have been checked; no dispatch authority has yet been consumed.
2. **Claimed** — one authenticated execution identity atomically wins the one-time claim for the exact intent.
3. **Dispatch-authorized** — final pre-dispatch revalidation succeeds and the claim is consumed for this dispatch identity.
4. **Expired / Revoked / Invalidated** — claim can no longer authorize a new dispatch.
5. **Outcome-unknown / Reconciliation-required** — the dispatch boundary cannot prove whether the external side effect occurred; no blind retry is permitted.

The state labels are conceptual. In particular, the precise boundary between claim acquisition and consumption, and the treatment of a crash between consumption and actual external dispatch, require explicit owner agreement.

### 7.3 Concurrency and replay invariants

- At most one execution identity may win a one-time claim for the same approval/intent under the governing one-time policy.
- Duplicate requests with the same idempotency identity must return or resolve to the same logical claim outcome; they must not create parallel authority.
- A different intent digest, resource, executor, device, Task/Step/Plan or Attempt cannot reuse the claim.
- An expired, revoked, consumed or invalidated claim cannot be revived by retrying the same request.
- A retry that is a new consequential dispatch requires a new Task Runtime Attempt and a new authorization evaluation/claim under policy; whether an existing human Approval can cover a bounded retry series must be an explicit policy decision, never inferred.
- Stale workers and stale Task Runtime leases cannot use a claim after their execution identity/fencing context is invalidated.
- Claim acquisition and one-time consumption must be serialized by the authoritative Policy & Security boundary. The storage/transaction mechanism is not selected here.

### 7.4 External side-effect uncertainty

No authorization protocol can by itself guarantee exactly-once behavior in an external system.

If the process crashes after a claim is consumed but before the executor can prove dispatch outcome, the result is unknown. The system must:
1. retain the consumed claim and attributable dispatch identity;
2. enter reconciliation/hold rather than minting a parallel claim;
3. query the domain-owned adapter/provider using its authoritative idempotency and status mechanism, where supported;
4. record verified outcome evidence;
5. permit a new dispatch only after the domain owner proves that the previous effect did not occur and policy permits a new attempt.

Finance must perform its own provider reconciliation and idempotency. Generic CONNECTOR claim state cannot settle or reverse a financial transaction.

## 8. Revocation, expiry, policy revision and race handling

The proposal separates three moments:

| Boundary | Required check | Failure result |
|---|---|---|
| Evaluation | current actor/service, grants, membership/resource facts, policy revision and approval requirement | deny/hold; no authorization |
| Claim acquisition | decision freshness, approval validity/revocation, exact binding, one-time availability, current Task/Step/Plan/Attempt and execution identity | claim rejected; no dispatch authority |
| Immediately before consequential dispatch | revalidate revocation/expiry, policy and relevant fact revisions, device/session, cancellation, lease/fencing and exact digest | do not dispatch; invalidate/hold claim as governed |

Open race questions requiring explicit decisions:
- the consistency/freshness guarantee for revocation across application instances;
- the linearization point at which a claim is won and an Approval is considered consumed;
- whether revocation racing with a claim wins or loses at each defined boundary;
- behavior when policy revision changes after claim but before dispatch;
- behavior when membership or resource ownership changes during an in-flight external command;
- whether emergency revocation may invalidate already dispatch-authorized but not yet dispatched work;
- evidence required to distinguish not-dispatched from outcome-unknown.

Revocation cannot undo an already completed external side effect. After dispatch acceptance, cancellation/revocation becomes a domain-specific stop, compensation or reconciliation request; it is not a claim that the effect never happened.

## 9. Trusted service identity and evidence provenance

The interface must authenticate both:
- the human/Principal or governed non-human subject on whose authority the action is requested; and
- the calling service/executor that is asking to evaluate, claim or dispatch it.

A service-role credential, network location, package import, Task ID, Agent ID or caller-provided service name is not sufficient proof by itself.

The future contract must define service identity issuance, audience, key/credential rotation, environment binding, allowed operations, least privilege, revocation and audit attribution. Those mechanisms are not selected here.

Policy & Security must distinguish the **requesting actor**, **approver**, **calling service**, **execution identity** and **actual executor**. They may be the same only where explicit policy permits. Evidence must identify which identity performed each action.

## 10. Task Runtime integration proposal

Task Runtime remains authoritative for Task, Plan, Step, Attempt, lease/fencing, cancellation and TaskEvent sequence.

It should receive only minimal immutable authorization references/evidence, such as:
- Policy Decision reference and revision;
- Approval reference when required;
- Action Intent digest and scheme version;
- Execution Claim identity and dispatch identity;
- actor/service, resource/scope and executor references;
- validity/provenance metadata and correlation identifiers.

It must not:
- create or mutate Permission Grants, Policy Decisions or Approval records;
- accept `approvalVerified` or similar booleans as proof;
- infer authority from Task creator, Account/Workspace role, Agent assignment or device registration;
- reuse an approval after a changed plan/action intent without policy-approved rebinding;
- mark a Task successful from worker self-report alone.

The existing pure-domain `approvalVerified` boolean is only a caller assertion/precondition. A trusted adapter must verify authoritative evidence before invoking a transition that depends on it. This proposal does not change current state machines or event builders.

The exact evidence schema, TaskEvent names/payloads, event ordering and atomic persistence contract remain separate D-09.4/D-09.7 decisions. No event vocabulary is approved here.

## 11. Finance integration boundary

Finance independently authorizes every Finance-owned command and remains the source of truth for all money movement.

For any future CONNECTOR-initiated Finance operation:
1. Policy & Security may provide an attributable common action decision/approval/claim as an input.
2. Finance authenticates the calling service and validates its own allowed command, subject, resource, amount/limits, business rules and idempotency.
3. Finance owns provider interaction, canonical provider reconciliation, ledger mutation and final financial evidence.
4. Task Runtime receives only a verified domain result/reference; it cannot directly mutate or infer Ledger state.

No Account Owner, Account Admin, Billing Manager, Workspace role, Task owner, Agent, Local Agent or generic CONNECTOR capability may independently authorize wallet mutation, refund, payout, transfer or investment operations.

The Finance command allowlist, excluded operations, service-auth contract, cancellation semantics and negative-test matrix remain open with the Finance owner. No Finance code or Ledger change is authorized.

## 12. Audit and data-minimization requirements

Proposed audit requirements:
- append-only attributable facts for grant issue/change, policy evaluation, approval request/decision/revocation, claim acquisition/consumption/expiry and reconciliation;
- stable identities and causal/correlation links across records without merging their ownership;
- trusted timestamps and explicit schema/contract versions;
- actor, approver, calling-service and executor attribution;
- explicit reason categories for allow/deny/hold and lifecycle transitions;
- no plaintext secrets, credentials, tokens, private keys or unnecessary sensitive payloads;
- retention, access, export and deletion policy governed by security/privacy requirements and applicable domain ownership.

An audit event is evidence of a fact, not the authority itself. TaskEvent remains the canonical Task Runtime event envelope; Policy & Security audit facts must not create a competing Task event sequence.

## 13. Failure-closed result taxonomy

The future interface should return stable typed outcomes, at minimum:
- unauthenticated actor;
- unauthenticated/unauthorized calling service;
- subject or resource not found/not visible;
- missing or out-of-scope capability;
- policy denied;
- approval required;
- approval missing, rejected, expired, revoked, superseded, mismatched or consumed;
- action digest/version mismatch;
- policy/fact revision stale;
- invalid or unavailable executor/device/session;
- Task/Step/Plan/Attempt/lease/fencing mismatch;
- claim conflict/replay/already consumed;
- cancellation or revocation observed before dispatch;
- outcome unknown/reconciliation required;
- malformed, unknown-version, contradictory or unverifiable evidence;
- Policy & Security unavailable.

No protected action may silently downgrade to legacy `ADMIN_EMAILS`, Principal ownership, Task creator, broad service-role access, worker assertion or an allow-by-default fallback. Availability failure is deny/hold.

## 14. Security acceptance matrix proposed for future implementation

| Test family | Required negative/positive evidence |
|---|---|
| Scope isolation | cross-Principal, cross-Account, cross-Workspace and cross-Project requests are rejected unless explicitly granted |
| Grant lifecycle | suspended, revoked, expired and superseded grants cannot authorize |
| Decision freshness | changed policy, membership, ownership or resource state forces reevaluation |
| Approval binding | altered action, parameters, resource, scope, tool, device, Plan or digest is rejected |
| Approver controls | ineligible approver, self-approval and separation-of-duties violations are rejected |
| Approval lifecycle | rejected, revoked, expired, superseded and consumed approvals cannot authorize a new claim |
| Claim concurrency | concurrent claim attempts yield at most one winner for one-time authority |
| Replay resistance | duplicate and stale requests cannot mint parallel claims or dispatch identities |
| Pre-dispatch race | revocation, expiry, cancellation, policy change or device/session loss prevents dispatch when observed before the defined boundary |
| Crash uncertainty | consumed claim with unknown dispatch outcome enters reconciliation; no blind retry |
| Task Runtime boundary | boolean, Task ownership, worker/Agent assertion or stale lease cannot substitute for authoritative evidence |
| Finance boundary | generic CONNECTOR authority cannot mutate wallet/Ledger/refund/payout/transfer/investment state |
| Audit/privacy | attribution is complete; secrets and unnecessary sensitive data are absent |
| Availability | Policy & Security or evidence dependency failure fails closed |

These are acceptance requirements to refine with owners, not evidence that current code passes them.

## 15. Open owner decisions

| ID | Decision | Proposed accountable owners | State |
|---|---|---|---|
| D-13.1 | Accept/revise the four authoritative record families and their ownership | Architecture owner + Policy & Security owner | OPEN |
| D-13.2 | Accept Grant lifecycle semantics, revision and revocation consistency | Policy & Security + Identity/Account/Workspace owners | OPEN |
| D-13.3 | Accept immutable Policy Decision snapshot and freshness semantics | Policy & Security owner | OPEN |
| D-13.4 | Accept Approval lifecycle, approver eligibility, self-approval and consumption model | Policy & Security + application/security owners | OPEN |
| D-13.5 | Define canonical Action Intent serialization, digest scheme and test vectors | Policy & Security + executor/domain owners | OPEN |
| D-13.6 | Define claim linearization point, concurrency, crash and unknown-outcome semantics | Policy & Security + Task Runtime + executor owners | OPEN |
| D-13.7 | Define service identity and trusted executor interface | Policy & Security + platform/security owners | OPEN |
| D-13.8 | Accept Task Runtime evidence references and revalidation boundaries | Policy & Security + Task Runtime owners | OPEN |
| D-13.9 | Define Finance command allowlist and independent authorization integration | Finance owner | OPEN |
| D-13.10 | Define canonical audit facts and relation to TaskEvent without a competing event stream | Policy & Security + Task Runtime owners | OPEN |
| D-13.11 | Confirm WP-17.2A.8 deployed-catalog reconciliation evidence | Authorized operator + architecture owner | BLOCKED pending sanitized export |

No row is closed by this proposal. A later acceptance record must state the exact decisions accepted, rejected or deferred.

## 16. Ordered next steps and gates

1. Review D-13.1 through D-13.4 first: record ownership, grant/decision/approval lifecycles and approver controls.
2. Resolve D-13.5 and D-13.6 with trusted executor and Task Runtime owners; do not choose digest or claim transaction details by implication.
3. Resolve D-13.7 and D-13.8: authenticated service identity, minimal evidence and pre-dispatch revalidation.
4. Resolve D-13.9 with Finance; preserve independent Finance authorization and Ledger ownership.
5. Resolve D-13.10 without creating a second Task event envelope or sequence.
6. Obtain the authorized operator's sanitized read-only deployed-catalog export and complete WP-17.2A.8 reconciliation.
7. Only after explicit owner acceptance of the logical contracts and all WP-17.2A prerequisites, prepare a separate implementation proposal for review and authorization.

WP-17.2B remains blocked. This document does not close WP-17.2A or authorize persistence/schema work.

## 17. Explicit exclusions and repository safety

This is a documentation-only proposal. It does not authorize:
- new packages, services, endpoints, API contracts or runtime implementation;
- SQL/DDL, tables, schemas, migrations, RLS, repositories or persistence;
- queues, outbox, workers, leases, dispatchers or production activation;
- changes to Task state machines, Attempt transitions, TaskEvent vocabulary/builders or Finance;
- Supabase connection, credentials or live database queries by ChatGPT;
- Yandex or other provider/resource connections;
- changes to `ecosystem-v1`;
- duplicate Identity, Account, Workspace, Project, Finance, Approval, Policy or Task domains.

Work remains restricted to `connector/architecture-foundation`, one file/commit at a time, with full CI completion before another repository write.
