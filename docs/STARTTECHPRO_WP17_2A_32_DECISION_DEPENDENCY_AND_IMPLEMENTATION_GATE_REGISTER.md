# WP-17.2A.32 — Decision Dependency and Implementation Gate Register

**Status:** DEPENDENCY REGISTER RECORDED — ALL UNRESOLVED OWNER DECISIONS REMAIN OPEN  
**Branch:** `connector/architecture-foundation`  
**Baseline HEAD:** `59001fbc4a9e8656a834b8530275b046cac80289`  
**Sources:** WP-17.2A.19, .22, .23, .24, .29, .30 and .31; prior accepted decisions WP-17.2A.1/.3/.5/.6/.7/.12.  
**Purpose:** establish a single dependency-aware register of unresolved decisions, required evidence, accountable owner roles, parallel workstreams, hard blockers and implementation gates.  
**Nature:** planning and decision-control documentation only. This document accepts no decision, assigns no named individual, and authorizes no implementation.

## 1. Executive determination

The current work has reached a documentation and architecture-readiness boundary, not a production implementation boundary.

The repository has:
- an accepted logical Identity / Account / Workspace architecture;
- an accepted logical Policy & Security bounded-context direction (Option B), with physical placement deferred;
- a pure-domain Task Runtime package and tests;
- source-grounded audits of application authorization, Finance/provider effects, legacy Orchestrator and current security foundations;
- a consolidated trust-boundary matrix;
- a 28-threat / 40-proposed-test traceability model.

The unresolved work is not one undifferentiated checklist. It has four classes of dependency:

1. **External evidence gate:** authorized sanitized deployed-catalog export (D-13.11 / WP-17.2A.8).
2. **Normative owner decisions:** Policy & Security (D-13.1—D-13.10), Task Runtime (TR-01—TR-04), trusted local execution (EXD-01—EXD-14), threat/risk acceptance (TM-01—TM-12).
3. **Domain-specific source follow-ups:** application API, legacy execution, Storage and Realtime.
4. **Separate implementation authorization:** only after the preceding evidence and decisions are reconciled into a bounded WP-17.2B proposal.

A green CI run verifies the repository's configured checks. It does not close any of these owner decisions, prove deployed catalog state, execute AV-01—AV-40, or authorize persistence/runtime implementation.

## 2. Accepted decisions — preserved, not reopened

The following decisions remain accepted only within their recorded scope:

| Decision | Accepted result | Boundary |
|---|---|---|
| WP-17.2A.1 / .3 | Foundational Identity / Account / Workspace logical architecture | Does not prove deployed schema or authorize DDL |
| WP-17.2A.5 D-01—D-08 | Shared ownership and security invariants | Remain constraints on future design |
| WP-17.2A.6 / .7 | Lifecycle and role/capability architecture baselines | Not a physical schema approval |
| WP-17.2A.12 | Option B: one shared logical Policy & Security bounded context | Physical placement deferred; no package/schema/service authorized |

No later proposal is accepted merely because it is included in this register. Changes to an accepted decision require explicit amendment and a separate decision record.

## 3. Master decision inventory

### 3.1 Policy & Security — D-13.1—D-13.10

| ID | Required owner decision | Primary accountable roles | Depends on | Blocks / enables | Status |
|---|---|---|---|---|---|
| D-13.1 | Four distinct authoritative record families and single logical owner | Architecture + Policy & Security | Accepted Option B | Baseline for D-13.2—D-13.10 | OPEN |
| D-13.2 | Permission Grant identity, scope, lifecycle, revision and revocation consistency | Policy & Security + Identity / Account / Workspace | D-13.1; accepted ownership model | D-13.3, D-13.4, scope freshness | OPEN |
| D-13.3 | Immutable Policy Decision; allow/deny/hold, freshness and reevaluation | Policy & Security | D-13.1, D-13.2 | D-13.4—D-13.8; authorization chain | OPEN |
| D-13.4 | Exact-action Approval lifecycle, approver eligibility, separation of duties and consumption | Policy & Security + application/security owners | D-13.1—D-13.3 | D-13.5—D-13.8; approval-required actions | OPEN |
| D-13.5 | Canonical Action Intent, digest version/algorithm and cross-language vectors | Policy & Security + executor/domain owners | D-13.1—D-13.4; canonical action fields | D-13.6, EXD command binding, AV-05/06 | OPEN |
| D-13.6 | Execution Claim linearization, one-time semantics, concurrency and crash recovery | Policy & Security + Task Runtime + executor owners | D-13.3—D-13.5; TR-02/TR-04 coordination | Safe dispatch and AV-39 | OPEN |
| D-13.7 | Authenticated workload/service identity and trusted executor boundary | Security + platform/runtime owners | Identity model; device/workload trust assumptions | D-13.8; EXD pairing/command identity | OPEN |
| D-13.8 | Minimal Task Runtime authorization evidence references and revalidation | Policy & Security + Task Runtime | D-13.3—D-13.7; TR-02/TR-04 | Durable Task admission/dispatch contract | OPEN |
| D-13.9 | Finance-owned command allowlist and independent financial authorization | Finance + Policy & Security | WP-17.2A.20 Finance audit; D-13.1 boundary | Any future Finance-facing adapter; does not move ledger authority | OPEN |
| D-13.10 | Authoritative audit facts, correlation with TaskEvent and privacy | Policy & Security + Task Runtime + domain audit owners | D-13.1—D-13.8; TR event semantics | Audit reconstruction AV-35 and verifiable completion | OPEN |

**Invariant:** D-13.9 is an independent Finance decision, not a subordinate approval inside generic Policy & Security. Finance remains the authority for financial commands and money movement.

### 3.2 Task Runtime — TR-01—TR-04

| ID | Required owner decision | Primary accountable roles | Depends on | Blocks / enables | Status |
|---|---|---|---|---|---|
| TR-01 | Retry/replan semantics, immutable Plan lineage, dependency rebinding and retry limits | Task Runtime + Architecture | WP-17.1 state machines; WP-17.2A.18 recovery audit | New Plan/Step revision semantics | OPEN |
| TR-02 | Attempt lifecycle vs external effect; authoritative evidence; UNKNOWN and safe retry gate | Task Runtime + executor/domain owners | D-13.6—D-13.8; Finance/provider effect findings | Prevents blind retries after uncertain effects | OPEN |
| TR-03 | Resume/requeue transitions and canonical event semantics | Task Runtime | TR-01, TR-02; event ownership under D-13.10 | Durable resume/recovery contract | OPEN |
| TR-04 | Complete-history terminalization across Plans, Attempts, effects, cancellation and reconciliation | Task Runtime + Policy & Security + executor/domain owners | TR-01—TR-03; D-13.6, D-13.8, D-13.10 | Safe success/failure/cancel terminalization | OPEN |

### 3.3 Trusted Local Execution — EXD-01—EXD-14

The owner response brief contains 14 separate decisions. Their exact individual dispositions must be recorded one by one; a range-level response is insufficient.

| Dependency group | Decision IDs | Required decision area | Primary accountable roles | Status |
|---|---|---|---|---|
| Identity, scope and pairing | EXD-01, EXD-03 | Device/account/workspace binding, pairing, device identity and key lifecycle | Identity + Account / Workspace + Device Management + Security | OPEN |
| Stop, freshness and command integrity | EXD-02, EXD-04, EXD-05, EXD-06 | Emergency Stop, command envelope, exact-action binding, expiry and revocation | Policy & Security + Task Runtime + Local Agent | OPEN |
| Delivery and effect semantics | EXD-07, EXD-08 | Command delivery, Attempt mapping, network loss, effect uncertainty and reconciliation | Task Runtime + Local Agent + effect-owning domain | OPEN |
| Verification and privacy | EXD-09, EXD-10 | Independent verifier, observation consent, capture boundaries and data retention | Verifier owner + Privacy + UX + Security | OPEN |
| First-slice scope and platform | EXD-11, EXD-13 | Action allowlist, supported OS selection and OS-specific enforcement | Local Agent + selected OS/platform owner + Security | OPEN |
| Supply chain and risk | EXD-12, EXD-14 | Stop behavior/SLO, update trust, threat-model and residual-risk acceptance | Security + Device Management + accountable risk owner | OPEN |

This grouping is for dependency planning only. It does not replace the exact EXD-01—EXD-14 questions or establish that any owner has accepted a proposal.

### 3.4 Threat and risk acceptance — TM-01—TM-12

| Dependency group | IDs | Required outcome | Primary accountable roles | Status |
|---|---|---|---|---|
| Platform assumptions and OS security | TM-01—TM-03 | Explicit OS/process/filesystem/device trust assumptions | Security + Local Agent + selected OS owner | OPEN |
| Distributed failures and adversarial coverage | TM-04—TM-07 | Accepted threat scenarios, replay/recovery/fencing coverage and evidence | Security + Task Runtime + executor/domain owners | OPEN |
| Audit, privacy and evidence | TM-08—TM-09, TM-11 | Evidence integrity, causality, minimization, consent and retention | Security + Privacy + domain audit owners | OPEN |
| Emergency stop and residual risk | TM-10, TM-12 | Stop hierarchy/SLO, severity, risk acceptance authority and release thresholds | Security + accountable risk owner + Local Agent | OPEN |

All TM IDs must receive explicit dispositions. AV-01—AV-40 are proposed test cases, not test results.

### 3.5 Deployed catalog — D-13.11 / WP-17.2A.8

| Required artifact | Accountable party | Validation before use | Status |
|---|---|---|---|
| Sanitized, read-only deployed catalog export from the authorized operator using the approved administrative process | Authorized database operator + architecture owner | Provenance, read-only attestation, completeness, sanitization and reconciliation against checked-in migrations | BLOCKED pending artifact |

This prerequisite cannot be substituted by repository migrations, CI, assumptions or a new connector. ChatGPT must not access the live database, request credentials or run operator queries.

### 3.6 Application / execution / storage / realtime follow-ups

| Register | Scope | Primary accountable roles | Dependency / expected closure | Status |
|---|---|---|---|---|
| API-01—API-08 | Route-level authorization, admin task relationship validation, Partner side effects/lifecycle, Origin/CSRF review, redirect target validation, contact grants and admin data minimization | Portal/Internal owners + Security + relevant domain owners | Source-level review and targeted isolated tests; distinguish confirmed defect from review question | OPEN |
| EXEC-01—EXEC-03 | Legacy Orchestrator, maintainer/monitoring and execution ownership boundaries | Orchestrator + Task Runtime + Operations owners | Explicit legacy disposition and future owner map; no assumption that simulation is production runtime | OPEN |
| STORAGE-01 | Artifact storage ownership, tenant isolation, access, retention and audit | Artifact/Storage owner + Security + Privacy | Deployed catalog evidence plus logical ownership and access contract | OPEN |
| REALTIME-01 | Channel/resource subscription authorization and membership freshness | Realtime/platform owner + resource-domain owners | Deployed publication/catalog evidence and per-resource authorization contract | OPEN |
| CATALOG-01 | Reconcile deployed grants/default ACLs/role memberships/RLS/Storage/realtime and deployed-only objects | Authorized database operator + architecture owner | D-13.11 sanitized export | BLOCKED |

The API inventory includes review items that are not proven vulnerabilities. No finding should be upgraded to a confirmed exploit without direct evidence.

## 4. Dependency graph and critical path

The logical dependency graph is:

```text
Accepted foundations (Identity / Account / Workspace + Option B)
                         |
                 D-13.1 record ownership
                         |
            +------------+-------------+
            |                          |
       D-13.2 Grant                D-13.7 Workload identity
            |                          |
       D-13.3 Policy Decision          |
            |                          |
       D-13.4 Approval                 |
            |                          |
       D-13.5 Canonical Action Intent  |
            +-------------+------------+
                          |
                  D-13.6 Execution Claim
                          |
                  D-13.8 Task evidence
                          |
               TR-01 / TR-02 / TR-03
                          |
                       TR-04
                          |
           bounded WP-17.2B proposal gate

D-13.9 Finance boundary -------------- independent parallel decision
D-13.10 Audit semantics -------------- integrates with D-13 + TR
EXD-01—EXD-14 ------------------------ local executor contract, depends on identity,
                                       authorization, task/effect and verifier contracts
TM-01—TM-12 / AV-01—AV-40 ------------ risk/test acceptance across all boundaries
D-13.11 / CATALOG-01 ----------------- external deployed-catalog evidence gate
API / EXEC / STORAGE / REALTIME ------- domain follow-ups; some depend on catalog evidence

All prerequisite lanes converge
          |
separate WP-17.2B proposal and architecture review
          |
explicit implementation authorization
          |
only then: physical persistence / SQL / DDL / RLS / workers / dispatch
```

This is a dependency model, not a claim that every item is strictly serial. D-13.9, parts of D-13.10, application follow-ups and threat-owner assignment can progress in parallel where their prerequisites are available. They cannot be silently skipped at the final acceptance gate.

## 5. Recommended execution sequence

### Phase A — Assign owners and prepare evidence

1. Record a named accountable decision-maker for every owner role in the decision register. The current repository only identifies role-level owners; it does not establish individual assignments.
2. Confirm who may accept residual security risk and who may approve release/stop thresholds.
3. Obtain the D-13.11 sanitized deployed-catalog artifact from the authorized operator.
4. Validate provenance, read-only attestation, sanitization and completeness before analyzing the export.
5. Reconcile deployed grants, default ACLs, role memberships, RLS, Storage, realtime and deployed-only objects with the checked-in migration history.

**Exit:** owner roster and accepted evidence provenance exist; deployed differences are recorded without inventing missing state.

### Phase B — Accept shared authorization semantics

6. Resolve D-13.1—D-13.4 in dependency order: record ownership, grant, policy decision, approval.
7. Resolve D-13.5 canonical Action Intent and digest vectors.
8. Resolve D-13.7 authenticated workload/executor identity in coordination with the platform trust model.
9. Resolve D-13.6 claim linearization, one-time semantics and crash/concurrency behavior.
10. Resolve D-13.8 Task Runtime evidence references and revalidation.
11. Resolve D-13.9 with Finance independently.
12. Resolve D-13.10 audit ownership, correlation and privacy.

**Exit:** each decision has an explicit ACCEPT / AMEND / REJECT / DEFER disposition, normative text, rationale, accountable named owner, dependencies and verification requirements. No group-level shorthand acceptance.

### Phase C — Accept execution and recovery contracts

13. Resolve TR-01—TR-04 against the accepted D-13 contracts and cross-domain effect findings.
14. Resolve EXD-01—EXD-14 individually, including supported OS, pairing, local enforcement, verifier, consent and Emergency Stop.
15. Resolve TM-01—TM-12, including residual risk, offline behavior, measurable stop SLO and platform assumptions.
16. Accept AV-01—AV-40 as test specifications, with isolated synthetic fixtures, evidence format, reviewers and PASS/FAIL/BLOCKED criteria.
17. Close API-01—API-08 and EXEC-01—EXEC-03 with source evidence and owner disposition.
18. Close STORAGE-01 and REALTIME-01 after catalog reconciliation and domain ownership decisions.

**Exit:** a coherent, accepted end-to-end command contract exists and every required adversarial test has a defined owner and evidence contract. Tests are still NOT EXECUTED until an authorized implementation exists.

### Phase D — Separate implementation proposal and authorization

19. Reconcile accepted decisions and catalog findings into a bounded WP-17.2B proposal.
20. Define exact domain/package boundaries, additive schema approach, ownership/RLS strategy, transaction invariants, rollback plan, migration order, concurrency model and verification plan.
21. Re-check no duplicate Identity, Account, Workspace, Project, Policy & Security, Finance or Task authority is introduced.
22. Obtain a separate explicit implementation authorization.
23. Only then may the specifically authorized physical persistence or runtime slice begin.

**Exit:** authorization names the permitted scope, files/domains, exclusions, validation and rollback requirements. It is not a blanket authorization for all future CONNECTOR capabilities.

## 6. Decision response format and closure rules

Every ID must have its own recorded disposition. Required fields:

| Field | Required content |
|---|---|
| Decision ID | Exact ID, e.g. D-13.5 or EXD-04 |
| Disposition | ACCEPT / AMEND / REJECT / DEFER |
| Normative wording | Complete accepted or replacement rule |
| Rationale | Security/functionality trade-offs |
| Accountable owner | Role and named decision-maker |
| Dependencies | Exact upstream IDs and evidence |
| Failure behavior | Fail-closed, retry, reconciliation or stop semantics |
| Verification | Test IDs, fixtures, expected result and evidence |
| Residual risk | Explicitly accepted risk, owner and review date |
| Revision | Decision date and controlled artifact reference |

Rules:
- Silence, “continue”, green CI, a proposed brief or an architecture synthesis is not owner acceptance.
- A group response does not close unaddressed individual IDs.
- ACCEPT / AMEND / REJECT / DEFER must be recorded, not inferred.
- A deferred decision remains a blocker wherever a dependent capability needs it.
- Tests marked PASS require actual execution evidence; design prose is not test evidence.
- A catalog export is accepted only after provenance, sanitization and completeness checks.
- An accepted logical contract does not itself authorize physical implementation.

## 7. Hard implementation gates

| Gate | Required conditions | Current status |
|---|---|---|
| GATE-0 — Evidence | D-13.11 artifact supplied and reconciled; source/deployed differences understood | BLOCKED |
| GATE-1 — Authorization semantics | D-13.1—D-13.10 resolved; exact evidence/claim and Finance boundaries accepted | OPEN |
| GATE-2 — Runtime recovery | TR-01—TR-04 resolved; retry, unknown effects, resume and terminalization coherent | OPEN |
| GATE-3 — Trusted executor | EXD-01—EXD-14 resolved; OS/platform spike, verifier, consent and stop accepted | OPEN |
| GATE-4 — Threat/risk acceptance | TM-01—TM-12 resolved; AV-01—AV-40 specifications accepted and evidence defined | OPEN |
| GATE-5 — Domain boundaries | API/EXEC/STORAGE/REALTIME follow-ups dispositioned by owners | OPEN |
| GATE-6 — Implementation proposal | Bounded WP-17.2B proposal reviewed against accepted contracts and catalog | NOT STARTED |
| GATE-7 — Explicit authorization | Separate owner authorization for precise implementation scope | NOT GRANTED |

No downstream gate can be treated as passed by this register.

## 8. What may proceed in parallel now

Without changing code or crossing implementation gates, safe work can continue on:
- assigning named owners and preparing decision response records;
- preparing and validating the authorized operator's export handoff;
- targeted source/test review of API and legacy execution follow-ups;
- refining synthetic adversarial fixtures and evidence requirements;
- documenting Storage/Realtime authority requirements without assuming deployed state;
- keeping current CI green and checking architecture boundaries.

Do not create further near-duplicate audits merely to increase document count. The next substantial progress should be a real owner response, the authorized catalog artifact, or new source evidence that closes a listed gap.

## 9. Explicit exclusions

This register does not authorize:
- physical Account/Workspace or Policy & Security schema;
- WP-17.2B persistence, SQL/DDL, migration or RLS;
- queues, outbox, workers, leases, dispatch or runtime activation;
- Supabase credentials, connectors, live database connections or direct DB queries;
- Yandex, Firebase or other infrastructure/provider connections or provisioning;
- device pairing, key provisioning or real-device tests;
- payments, refunds, provisioning, domain purchase, publication, messaging or destructive operations;
- changes to Financial Core / Ledger;
- duplicate domain implementations;
- changes to `ecosystem-v1`;
- production activation or production-readiness claims.

## 10. Final status

**WP-17.2A.32 records the dependency-aware owner decision and implementation gate register.**

- Previously accepted logical foundations: preserved.
- D-13.1—D-13.10: OPEN.
- D-13.11 / WP-17.2A.8: BLOCKED pending authorized sanitized export.
- TR-01—TR-04: OPEN.
- EXD-01—EXD-14: OPEN.
- TM-01—TM-12: OPEN.
- AV-01—AV-40: proposed/specification status; NOT EXECUTED.
- API-01—API-08, EXEC-01—EXEC-03, STORAGE-01, REALTIME-01: OPEN.
- WP-17.2B: BLOCKED.
- Separate implementation authorization: NOT GRANTED.

No application code, SQL, DDL, migration, RLS, database state, provider configuration, worker, queue, device integration or production deployment was changed or accessed. No live database was queried. No owner decision was accepted on anyone's behalf. No new Supabase, Yandex, Firebase or other infrastructure connection was made. Financial Core was not modified. `ecosystem-v1` remains untouched.
