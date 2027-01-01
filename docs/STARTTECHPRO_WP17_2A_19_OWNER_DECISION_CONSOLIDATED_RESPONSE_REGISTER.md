# WP-17.2A.19 — Consolidated Owner Decision Response Register

**Status: DECISION WORKSHEET — NO OWNER DECISIONS RECORDED**

**Branch:** `connector/architecture-foundation`  
**Baseline HEAD reviewed:** `955a11f246c5a76e130d35c10b808df99500aefc`

## 1. Purpose and authority

This register consolidates the outstanding architecture-owner and accountable-domain-owner decisions from WP-17.2A.13–.18. It is a response worksheet, not an acceptance record. It records no approval on behalf of any owner.

For each item, the accountable owner must select exactly one disposition:

- **ACCEPT** — accept the cited proposal without change.
- **AMEND** — provide complete replacement wording; the proposal is not accepted as written.
- **REJECT** — reject the proposal and state the replacement rule or explain why no replacement is needed.
- **DEFER** — leave the decision open, identify the missing input, accountable person/role and review condition.

A blank field, silence, a commit, a successful CI run, or a general request to continue is not acceptance.

## 2. Existing accepted decisions — preserved, not reopened

The following decisions remain accepted within their stated scope:

- WP-17.2A.1 and WP-17.2A.3 foundational Identity / Account / Workspace architecture.
- WP-17.2A.5 D-01—D-08 shared ownership and security invariants.
- WP-17.2A.6 and .7 lifecycle and role/capability architecture baselines.
- WP-17.2A.12 Option B: one shared logical Policy & Security bounded context; physical placement deferred.

This register does not amend those decisions. Any proposed change must be explicit and separately reviewed.

## 3. Policy & Security decisions D-13.1—D-13.10

| ID | Decision required | Source proposal / brief | Accountable owner(s) | Current status |
|---|---|---|---|---|
| D-13.1 | Four distinct authoritative record families and their single logical owner | WP-17.2A.13 § lifecycle contract; WP-17.2A.14 §3 | Architecture + Policy & Security | OPEN |
| D-13.2 | Permission Grant lifecycle, revisions, scope and revocation consistency | WP-17.2A.13; WP-17.2A.14 §4 | Policy & Security + Identity/Account/Workspace | OPEN |
| D-13.3 | Immutable Policy Decision, allow/deny/hold semantics and freshness/re-evaluation | WP-17.2A.13; WP-17.2A.14 §5 | Policy & Security | OPEN |
| D-13.4 | Exact-action Approval lifecycle, approver eligibility, separation of duties and consumption | WP-17.2A.13; WP-17.2A.14 §6 | Policy & Security + application/security owners | OPEN |
| D-13.5 | Canonical Action Intent representation, digest algorithm/version and cross-language vectors | WP-17.2A.16 §4; WP-17.2A.17 §3 | Policy & Security + executor/domain owners | OPEN |
| D-13.6 | Execution Claim linearization, one-time semantics, concurrency and crash recovery | WP-17.2A.16 §5; WP-17.2A.17 §4 | Policy & Security + Task Runtime + executor owners | OPEN |
| D-13.7 | Authenticated workload/service identity and trusted executor boundary | WP-17.2A.16 §6; WP-17.2A.17 §5 | Security + platform/runtime owners | OPEN |
| D-13.8 | Minimal Task Runtime authorization-evidence references and revalidation | WP-17.2A.16 §7; WP-17.2A.17 §6 | Policy & Security + Task Runtime | OPEN |
| D-13.9 | Finance-owned command allowlist and independent financial authorization | WP-17.2A.16 §8; WP-17.2A.17 §7 | Finance + Policy & Security | OPEN |
| D-13.10 | Authoritative audit facts, correlation with TaskEvent and no competing event sequence | WP-17.2A.16 §9; WP-17.2A.17 §8 | Policy & Security + Task Runtime | OPEN |

### Required response for each D-13 item

Record the following in the final acceptance artifact:

- **Disposition:** ACCEPT / AMEND / REJECT / DEFER
- **Accepted or replacement wording:** complete normative statement, not a shorthand label
- **Rationale:** why this rule is required
- **Owner:** accountable role and named decision-maker
- **Dependencies:** decisions or evidence required first
- **Security / failure behavior:** explicit fail-closed or recovery behavior where relevant
- **Verification evidence:** tests, invariants or review evidence required before implementation

### Cross-domain invariants that must not be weakened

1. Identity authenticates principals; Account/Workspace define ownership and membership; neither is replaced by Policy & Security.
2. Policy & Security evaluates permissions and action authorization evidence; it does not become the owner of neighboring domain resources.
3. Task Runtime consumes verifiable references/evidence; caller-supplied booleans are not proof of authorization.
4. Finance independently authorizes financial commands and remains the authority for ledger and money movement.
5. Missing, stale, revoked, mismatched or unverifiable authorization evidence fails closed.
6. Approval of a goal or task is not blanket approval of every consequential action derived from it.
7. Revocation cannot falsely claim that an already accepted external side effect was undone.

## 4. Task Runtime decisions TR-01—TR-04

| ID | Decision required | Source proposal | Accountable owner(s) | Current status |
|---|---|---|---|---|
| TR-01 | Retry/replan semantics after failed Step, including Plan revision activation and explicit lineage | WP-17.2A.17 §9; WP-17.2A.18 §4 | Task Runtime + architecture | OPEN |
| TR-02 | Attempt lifecycle versus external-effect classification and evidence-backed retry gate | WP-17.2A.17 §10; WP-17.2A.18 §5 | Task Runtime + executor/domain owners | OPEN |
| TR-03 | Resume/requeue state transitions and canonical event semantics | WP-17.2A.17 §11; WP-17.2A.18 §6 | Task Runtime | OPEN |
| TR-04 | Complete-history terminalization gate across Plans, Attempts, effects and cancellation/reconciliation | WP-17.2A.17 §12; WP-17.2A.18 §7 | Task Runtime + Policy & Security + executor owners | OPEN |

### TR-specific questions that must be answered explicitly

**TR-01 — Retry and lineage**
- How does a Task enter a state from which a new immutable Plan may be activated, given the current `activateTaskPlan()` guard?
- Does retry create a new Plan revision and replacement Step identity?
- What authoritative lineage links the replacement Step to the failed Step?
- Which dependencies and postconditions are re-evaluated?
- Which retry limits and approval rules apply?

**TR-02 — External effect**
- Which evidence distinguishes `not_dispatched`, `effect_confirmed`, `no_effect_confirmed` and `outcome_unknown`?
- Which domain owns each receipt or reconciliation fact?
- Is retry prohibited while outcome is unknown, except for an explicitly accepted idempotent replay contract?
- How are late provider responses and duplicate delivery handled?

**TR-03 — Resume**
- Is resume always `waiting/retrying -> queued -> running`, represented by existing queued/started events?
- Or is a distinct resume event required, with its own exact state transition and replay semantics?
- Which event sequence is canonical and how is it made atomic with state changes?

**TR-04 — Terminalization**
- What complete history must the trusted terminalization coordinator inspect?
- How are active Attempts, stale leases/fencing tokens, pending dispatch/outbox records and unresolved external effects excluded?
- What evidence is required for cancellation, partial success and success?
- Which domain owns reconciliation and compensation facts?

## 5. D-13.11 — Deployed-catalog prerequisite

| ID | Required evidence | Accountable party | Status |
|---|---|---|---|
| D-13.11 / WP-17.2A.8 | Sanitized, read-only deployed catalog export collected by an authorized operator through the already approved administrative process and supplied as a controlled file | Authorized database operator + architecture owner | BLOCKED pending export |

This is not an owner preference that can be waived by a documentation decision. The repository migration audit is not evidence of the deployed catalog. ChatGPT must not connect to the live database, request credentials, create a connector or run the operator queries.

After receipt, the artifact must be checked for sanitization, provenance, read-only attestation and completeness before reconciliation against checked-in migrations.

## 6. Dependency and decision order

1. Resolve D-13.1—D-13.4: authoritative records and their lifecycles.
2. Resolve D-13.5—D-13.8: exact-action binding, execution claims, trusted identity and Task Runtime evidence.
3. Resolve D-13.9 independently with Finance: preserve its command and ledger authority.
4. Resolve D-13.10: audit ownership and TaskEvent correlation.
5. Resolve TR-01—TR-04 against the accepted Policy & Security contracts.
6. Obtain and reconcile D-13.11 deployed-catalog evidence.
7. Reconcile all accepted logical contracts and prerequisite results into a separate WP-17.2B implementation proposal.
8. Obtain separate explicit authorization before any physical schema, persistence, SQL/DDL, RLS, migration, worker, queue, outbox, lease or runtime implementation.

The order is a review sequence, not a claim that one decision automatically accepts another.

## 7. Decision record template

Use one record per decision or a single signed record with a distinct response for every ID.

| Field | Required value |
|---|---|
| Decision ID | D-13.x or TR-xx |
| Disposition | ACCEPT / AMEND / REJECT / DEFER |
| Exact accepted/replacement wording | Full normative text |
| Rationale | Reason and trade-offs |
| Accountable owner | Role and decision-maker |
| Dependencies | IDs and evidence |
| Verification requirements | Test/review scenarios |
| Decision date / revision | Recorded by owner |
| Evidence reference | Controlled document or review record |

A future acceptance artifact must list every ID individually. It must not infer acceptance for unaddressed rows.

## 8. Implementation and infrastructure boundary

This worksheet authorizes documentation and owner review only. It does not authorize:

- source-code or package implementation;
- physical Account/Workspace or Policy & Security schema;
- SQL, DDL, migrations, RLS or database access;
- persistence, API, queue, outbox, worker, lease or runtime activation;
- Supabase credentials or new Supabase connection;
- Yandex, Firebase or other infrastructure provisioning;
- changes to Financial Core/Ledger;
- changes to `ecosystem-v1`;
- production-readiness claims.

WP-17.2B remains blocked until WP-17.2A prerequisites are satisfied and separate implementation authorization is recorded.

## 9. Exit criteria for this worksheet

This worksheet is ready for owner review when every open item has a named accountable owner, a disposition path, source references and explicit dependencies. It is **not** complete as an acceptance artifact until the owners' responses are recorded in a separate decision record.

No owner decision is recorded by this document.
