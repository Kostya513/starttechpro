# WP-17.2A.30 — End-to-End Trust Boundary and Authority Matrix

**Status:** CROSS-DOMAIN AUTHORITY MATRIX RECORDED — OWNER ACCEPTANCE, DEPLOYED-CATALOG EVIDENCE AND IMPLEMENTATION GATES REMAIN OPEN  
**Branch:** `connector/architecture-foundation`  
**Baseline HEAD:** `f632dfd9609dc7f36d9ab0497f4890426e4787b6`  
**Inputs:** WP-17.2A.12–.29, with emphasis on .20–.29.  
**Purpose:** consolidate who is authoritative for identity, scope, policy, approval, task execution, external effects, verification and evidence; identify handoff contracts and unresolved decisions.  
**Nature:** architecture synthesis and decision-support artifact only. It is not an owner acceptance record or implementation authorization.

## 1. Executive conclusion

The repository contains real, useful foundations:
- authenticated Principal resolution in Portal and Internal application routes;
- Principal-scoped ownership predicates in multiple Portal domains;
- coarse Internal administrator gating;
- dedicated lifecycle and Finance RPC boundaries;
- idempotent payment/refund intents and conservative provider reconciliation;
- a pure-domain Task Runtime package with validated Task/Plan/Step/Attempt/Event primitives;
- CI coverage for TypeScript, lint, production build and PostgreSQL migration/refund integrity.

The repository does **not** yet demonstrate a complete CONNECTOR end-to-end trusted execution chain. In particular:
- there is no accepted common Policy & Security contract and implementation;
- Account/Workspace deployed ownership is not reconciled;
- the durable Task/Plan/Step/Attempt persistence and coordination layer is not implemented;
- no production durable worker/queue/lease/fencing/recovery path is demonstrated;
- legacy Orchestrator is in-memory/simulation-oriented;
- no trusted paired Local Agent / Computer Use execution path is implemented;
- independent verifier ownership and evidence contracts remain incomplete;
- artifact/storage and realtime tenant boundaries are not established by the inspected source;
- effective deployed grants, default privileges, role memberships, RLS and deployed-only objects have not been reconciled.

Therefore, the correct next milestone is owner decision closure and evidence readiness, not activating autonomous execution or starting physical persistence.

## 2. Authority matrix

| Concern | Authoritative owner / source | Existing evidence | Required CONNECTOR handoff | Current gap / gate |
|---|---|---|---|---|
| Principal identity | Existing authentication / Identity foundation | Portal handlers call `auth.getUser()`; Internal `requireAdmin()` derives authenticated user | Trusted server adapter derives immutable actor identity from verified session/service identity | Authentication alone does not grant resource permission; no universal trusted actor envelope accepted |
| Principal lifecycle | Existing lifecycle domain and its RPCs | Closure/lifecycle migrations and route-specific checks | Domain adapter queries authoritative lifecycle state at command time | Not a generic Policy Decision; route coverage and consistency remain domain-owned |
| Account ownership | Shared Account domain (design accepted) | Logical Account/AccountMembership model and roles accepted; legacy records remain Principal-centric | Resolve authoritative Account and membership, validate role and status | WP-17.2A.8 deployed catalog gate open; no physical schema approved |
| Workspace access | Shared Workspace domain (design accepted) | Logical Workspace/WorkspaceMembership model accepted | Resolve Workspace membership and content permission separately from Account governance | No deployed membership records or RLS design verified |
| Resource ownership | Owning domain: Projects, Partner, Support, Finance, etc. | Multiple Principal `user_id` filters and domain-specific checks | Domain validates resource identity, owner, state and tenant scope | Existing `user_id` filters cannot be reinterpreted as Account/Workspace authorization |
| Policy evaluation | Shared logical Policy & Security bounded context (Option B accepted) | Architectural decision WP-17.2A.12; lifecycle proposal WP-17.2A.13/.14 | Evaluate capability against actor, resource, exact action, context, policy version and current facts | D-13.1–D-13.10 open; no physical placement or implementation approved |
| Permission Grant | Policy & Security | Proposed record family and lifecycle in WP-17.2A.13/.14 | Return scoped, attributable grant evidence; support suspension/revocation/expiry | Canonical scope, identity, delegation and digest decisions open |
| Policy Decision | Policy & Security | Proposed immutable allow/deny/hold decision | Bind decision to exact request and policy version/freshness | Re-evaluation and freshness/claim boundary decisions open |
| Action Approval | Policy & Security, with eligible human approver | Proposed exact-action-bound approval and separation of duties | Verify approver eligibility, separation of duties, expiry, revocation and exact action | D-13.1–D-13.4 and dependent lifecycle decisions open; no approval implementation |
| Execution Claim | Policy & Security + Task Runtime coordination | Proposed one-time execution claim / authorization evidence | Atomically claim the exact authorized command before dispatch; prevent replay/duplicate execution | D-13.5–D-13.8 and crash/linearization semantics open |
| Task lifecycle | CONNECTOR Task Runtime | WP-17.1 pure-domain primitives and tests | Persist task state, plan snapshot, step/attempt transitions, cancellation and terminalization | WP-17.2B blocked; pure primitives are not durable runtime |
| Dispatch and recovery | Durable Task Runtime | Architecture design only | Leases, fencing, outbox, idempotent dispatch, crash recovery and reconciliation | TR-01–TR-04 open; no worker/queue/lease implementation |
| Orchestration | Orchestrator / planning layer | Existing legacy in-memory simulation | Produce plans and typed commands; never bypass Policy, Task Runtime or domain authorities | Existing package is not production durable execution; legacy disposition open |
| Local execution | Paired Local Agent + Computer Use | Architecture and proposed allowlist/threat model only | Authenticate device/session, enforce local scope, accept typed expiring command, return evidence | EXD-01–EXD-14 and TM decisions open; no device pairing/runtime |
| External provider effect | Effect-owning domain adapter | Finance-specific payment/refund controls; provisioning fail-closed | Execute only domain-authorized command; use provider idempotency and canonical reconciliation | No generic provider executor; provider adapters/infra not authorized |
| Financial movement | Financial Core / Ledger | Existing atomic RPCs, obligation/payment/refund integrity tests | Finance independently authorizes and settles; Task Runtime stores references/evidence only | D-13.9 open; do not move money authority into Policy or Task Runtime |
| Independent verification | Owning domain or independent verifier appropriate to effect | Some domain-specific provider canonical retrieval; no universal verifier | Verify actual effect from authoritative source, independent of executor assertion | Owner, evidence source, independence, freshness and failure semantics incomplete |
| Artifacts / files | Future Artifact + Storage authority | No generic storage/tenant authorization contract established by inspected source | Bind owner/scope/classification, immutable evidence, retention, export/download audit | STORAGE-01 and deployed Storage catalog evidence open |
| Realtime events | Resource-owning domain + subscription authorization | No common realtime tenant boundary demonstrated in inspected source | Authorize channel and each resource subscription against current membership/scope | REALTIME-01 open; no realtime implementation approved |
| Audit and evidence | Domain audit authorities + common causality contract | Audit log RPC hardening and domain receipts exist | Reconstruct actor → scope → policy → approval → claim → dispatch → effect → verification | No common causal envelope or complete cross-domain reconstruction |
| Emergency stop | Policy & Security + Task Runtime + Local Agent | Requirements in threat model only; current maintainer is not a stop system | Stop new dispatch, revoke claims/leases, signal local executor, reconcile in-flight effects | EXD/TM decisions and stop SLO open; no production stop mechanism |

## 3. Required end-to-end command contract

The following is the target logical sequence. Each stage is a trust boundary and must fail closed when required evidence is missing, stale, revoked, mismatched or unverifiable.

1. **Intent intake:** capture user goal, requested outcome and explicit constraints. Model output is untrusted intent, never authority.
2. **Actor resolution:** trusted server-side authentication resolves Principal and service identity. Caller-supplied actor IDs are not trusted.
3. **Scope resolution:** authoritative Identity / Account / Workspace / resource domains resolve current membership and ownership. No inferred access from project IDs or legacy Principal filters.
4. **Planning:** Orchestrator creates a proposed plan with typed actions, dependencies, targets, data classification, expected effects and risk.
5. **Policy evaluation:** Policy & Security evaluates actor, scope, exact action, target, context, current grant and policy version. A decision is immutable and attributable.
6. **Approval, when required:** eligible human approves the exact action and target, with separation of duties, expiry and revocation semantics. Broad goal/task approval is insufficient for high-impact actions.
7. **Durable task admission:** Task Runtime persists task/plan/step/attempt intent and idempotency before dispatch. Task state must not be inferred from worker claims.
8. **One-time execution claim:** coordination atomically verifies and claims the authorization evidence for this exact dispatch, preventing replay or concurrent duplicate dispatch.
9. **Typed dispatch:** trusted executor receives a narrow command bound to actor, account/workspace/resource, action, target, device/session, expiry, nonce and policy/approval evidence.
10. **Execution:** executor enforces local/device constraints and performs only the allowed operation. No model-generated arbitrary shell or broad UI authority.
11. **Independent verification:** the authoritative domain or independent verifier checks the real effect, not merely the executor's success message.
12. **Atomic outcome recording:** attempt result, step transition, event and outbox/reconciliation state are coordinated durably. Unknown external effects are not blindly retried.
13. **User-visible result:** return artifact/evidence, changed resources, errors, cost and remaining actions; high-impact improvements/publication remain subject to user approval.
14. **Monitoring and evolution:** observe and propose improvements; re-enter policy/approval/dispatch for each consequential action. No autonomous deployment outside the granted authority.

This sequence is a target contract, not an assertion that these services or records already exist.

## 4. Domain separation rules

- **Identity** proves who the actor is; it does not decide every resource permission.
- **Account** governs account membership and governance; it does not automatically confer Workspace content access.
- **Workspace** governs scoped content membership; it does not automatically authorize Finance, secrets, devices or high-impact operations.
- **Policy & Security** evaluates permission and approval evidence; it does not own project, payment, referral or provider state transitions.
- **Task Runtime** owns execution lifecycle and coordination; it does not grant business permissions or move money.
- **Orchestrator** plans and decomposes; it does not bypass policy, claim, executor or domain controls.
- **Local Agent / Computer Use** executes a bounded command; it does not decide whether the user is entitled to request it.
- **Domain adapters** remain authoritative for their own effects and state.
- **Finance** independently authorizes financial commands and remains the only authority for money movement.
- **Verifier** confirms actual effects from an authoritative source; it must not simply trust executor/model output.
- **Audit** records enough attributable evidence to reconstruct the decision and effect while minimizing secrets and sensitive payloads.

## 5. Consolidated open-decision register

| Register | Items | Status | Required closure |
|---|---|---|---|
| Policy & Security owner decisions | D-13.1–D-13.10 | OPEN | Explicit owner acceptance of record identity, lifecycle, digest, claim linearization, trusted service identity, Task evidence interface, Finance boundary and audit/privacy ownership |
| Task Runtime decisions | TR-01–TR-04 | OPEN | Accepted recovery, retry, cancellation, terminalization and event/attempt coordination contract |
| Executor decisions | EXD-01–EXD-14 | OPEN | Device identity/pairing, local enforcement, consent, command allowlist, stop, OS support, updates and evidence contracts |
| Threat-model decisions | TM-01–TM-12 | OPEN | Risk acceptance, adversarial coverage, evidence, stop SLO and platform assumptions |
| Additional adversarial tests | AV-33–AV-40 | PROPOSED | Owner acceptance, implementation plan and isolated synthetic test evidence |
| Application follow-ups | API-01–API-08 | OPEN | Internal task relationship validation, Partner GET side effect/lifecycle, CSRF/Origin, admin data minimization, redirect allowlist, contact grants |
| Execution / storage / realtime | EXEC-01–03, STORAGE-01, REALTIME-01 | OPEN | Runtime ownership, legacy Orchestrator disposition, maintainer permissions, artifact access and channel authorization |
| Deployed catalog | WP-17.2A.8 / CATALOG-01 | BLOCKED | Authorized operator supplies sanitized read-only export through approved administrative process |

No owner decision is accepted by this matrix. A prior architecture acceptance (e.g. Option B as a logical bounded context) must not be misrepresented as acceptance of every proposed record schema, lifecycle detail or implementation.

## 6. Dependency-aware work sequence

### Gate A — Evidence and authority readiness
1. Assign accountable owners for Identity, Account/Workspace, Policy & Security, Task Runtime, Device Management, Privacy, AI Platform, Finance and effect-owning domains.
2. Obtain the authorized sanitized deployed-catalog export for WP-17.2A.8. ChatGPT does not connect to the database, request credentials or run operator queries.
3. Reconcile checked-in migrations with deployed grants, default ACLs, role memberships, RLS, Storage, realtime and deployed-only objects.
4. Resolve the API-01–API-08 and EXEC/STORAGE/REALTIME follow-ups with their owning teams.

### Gate B — Accept contracts
5. Resolve D-13.1–D-13.10 in dependency order, including the exact authorization evidence and one-time claim semantics.
6. Resolve TR-01–TR-04 against the accepted Policy & Security evidence interface.
7. Resolve EXD-01–EXD-14 and TM-01–TM-12, including platform spike, stop behavior, consent, verifier and adversarial evidence.
8. Accept AV-33–AV-40 and map every threat to tests, owners and retained evidence.

### Gate C — Separate implementation proposal
9. Prepare a bounded WP-17.2B proposal with exact package/domain boundaries, additive schema strategy, authorization/RLS approach, transactional invariants, migration/rollback plan and verification matrix.
10. Review against the existing Identity/Account/Workspace, Projects, Policy & Security, Task Runtime and Financial Core domains to prevent duplication.
11. Obtain separate explicit implementation authorization before any physical schema, SQL/DDL, migration, RLS, persistence or runtime work.

### Gate D — Incremental implementation and validation
12. Implement one bounded slice at a time, one file/commit per review cycle as required by repository workflow.
13. Run full CI and inspect all required jobs before the next commit.
14. Keep dispatch, provider effects, Local Agent, publication and autonomous evolution disabled until their own acceptance gates pass.

## 7. What can proceed without owner decisions

The following are safe architecture-only activities if they add concrete evidence and do not imply acceptance:
- reconcile and index source audit findings;
- document explicit owners and unresolved decisions for later review;
- inspect tests and source for coverage gaps without modifying behavior;
- prepare operator-facing export requirements without executing queries;
- refine test specifications and threat-to-evidence traceability;
- maintain CI and verify existing domain boundaries.

The following remain prohibited by current gates:
- physical Account/Workspace or Policy & Security schema;
- WP-17.2B persistence implementation, SQL/DDL, migration or RLS;
- queues, outbox, leases, workers, dispatch or production runtime activation;
- Supabase credentials, live database connection or direct DB queries;
- Yandex, Firebase or other infrastructure connections/provisioning;
- Finance/Ledger changes or generic money movement;
- device pairing, local executor activation or real-device tests;
- provisioning, domain purchase, publication, messaging, destructive operations or autonomous deployment;
- changes to `ecosystem-v1`.

## 8. Acceptance criteria for this matrix

This artifact is complete as a source-grounded synthesis when:
- each authority is mapped to its actual domain owner;
- existing controls are distinguished from proposed future controls;
- trust handoffs and evidence requirements are explicit;
- unresolved decisions and gates remain visible;
- no owner decision, live environment fact or implementation is invented.

This document meets those documentation criteria. It does not meet the prerequisite criteria for WP-17.2B.

## 9. Final status

**WP-17.2A.30 records the end-to-end authority and trust-boundary matrix.** It consolidates the recent source audits into one dependency-aware view and makes explicit the required chain from intent through verified effect.

**Architecture alignment:** consistent with the full CONNECTOR / IT Factory product direction.  
**Implementation readiness:** not established.  
**Owner decisions:** remain open.  
**WP-17.2A.8 deployed catalog:** blocked pending authorized sanitized export.  
**WP-17.2B:** remains blocked pending Gate A/B completion and separate implementation authorization.

No application code, SQL, DDL, migration, RLS, database state, provider configuration, credentials, worker, queue, device integration or production deployment was changed or accessed. No live database was queried. No decision was accepted on the owner's behalf. No new Supabase, Yandex, Firebase or other infrastructure connection was made. Financial Core was not modified. `ecosystem-v1` remains untouched.
