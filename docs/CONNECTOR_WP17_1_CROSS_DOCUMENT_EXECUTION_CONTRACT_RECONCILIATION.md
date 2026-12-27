# CONNECTOR WP-17.1 — Cross-Document Execution Contract Reconciliation

**Status:** Documentation-only reconciliation and decision map. This document does not approve any open owner decision or authorize implementation.  
**Branch:** `connector/architecture-foundation`  
**Inspected branch HEAD:** `625f3966e543d076f538d53fb3212ee02530819e`  
**Scope:** WP-17.1 pure-domain Task/Step/Attempt/event contract, Policy & Security boundary, Finance boundary, and WP-17.2 prerequisite gates.

## 1. Purpose

The preceding reviews examined TaskEvent vocabulary, Approval evidence, Attempt outcomes, Step lifecycle, retry ordering, leases/fencing, Policy & Security ownership and Finance command boundaries in separate documents. This reconciliation identifies what is already binding, what remains only a proposal, and where the contracts must meet before implementation.

This is not a replacement for the source decision records. Where a proposal conflicts with an accepted decision, the accepted decision record prevails. Where two proposals leave a question open, this document keeps it open rather than inventing an answer.

## 2. Authoritative decisions that are already binding

### 2.1 Task Runtime event foundation

The accepted WP-17.1 Task Event Reconciliation Decisions remain authoritative:

- One canonical TaskEvent envelope; no separate StepEvent or AttemptEvent envelope.
- One contiguous sequence per Task.
- Task, Account and optional Workspace scope are derived from validated Task aggregates, never caller-supplied independently.
- Event payloads are bounded, immutable, strictly validated and schema-versioned.
- Step and Attempt facts, if approved, use the same TaskEvent envelope and Task sequence.
- Actor vocabulary is `principal`, `worker`, `device`, `system`; infrastructure-specific mapping belongs at a trusted adapter.
- `task.requested` is Task creation; `task.plan.created` is immutable Plan snapshot creation.
- `task.created`, `task.status_changed` and `task.plan_activated` are not canonical aliases.

The approved Task vocabulary currently contains:
`task.requested`, `task.planning.started`, `task.plan.created`,
`task.approval.required`, `task.approval.decided`,
`task.queued`, `task.started`, `task.waiting`, `task.retrying`,
`task.cancelling`, `task.step.started`, `task.step.completed`,
`task.step.failed`, `task.replanned`,
`task.verification.started`, `task.verification.passed`,
`task.verification.failed`, `task.cancel.requested`,
`task.succeeded`, `task.partially_succeeded`, `task.cancelled`,
`task.failed`, and `task.expired`.

No Attempt-specific event name or Plan activation event name has been approved. Candidate names in review documents are not canonical and must not be emitted or added to the type union.

### 2.2 Policy & Security logical ownership

WP-17.2A.12 explicitly accepted Option B: one shared logical Policy & Security bounded context is the single authority for common CONNECTOR grants, capability evaluation, Policy Decisions, Action Approvals, approver eligibility, exact-action binding, freshness, revocation/expiry, execution claims and authorization evidence.

That acceptance did not choose a package, service, database, schema, transport or deployment topology. Task Runtime owns Task/Plan/Step/Attempt/lease/retry/cancellation/event lifecycle and consumes minimal trusted evidence; it does not own Approval or Policy Decision records. Policy & Security does not own execution lifecycle.

### 2.3 Finance authority

Finance retains exclusive ownership of financial authorization and money movement: payment intent, wallet/Ledger mutation, refund eligibility/execution, settlement, idempotency and reconciliation. A common CONNECTOR Policy & Security decision or approval cannot replace Finance's independent authorization of a financial command. Task Runtime may record progress and trusted references; it must not settle money or claim a financial state transition.

### 2.4 Safety gates

- WP-17.2A.8 is not complete until an authorized operator supplies a sanitized, read-only deployed-catalog export through the approved administrative transfer path and that export is reconciled with checked-in migrations.
- WP-17.2B durable persistence remains blocked until the prerequisite gate is satisfied and a separate implementation authorization is granted.
- No live database access, credentials, Supabase connection, Yandex provisioning, SQL/DDL, migrations, RLS, queues, workers, outbox, lease service or production activation is authorized by these reviews.
- `ecosystem-v1` remains untouched.

## 3. Cross-domain responsibility and evidence flow

The following is a logical responsibility sequence, not an accepted API or transaction implementation:

1. Identity authenticates the Principal and establishes lifecycle status.
2. Account/Workspace and the resource-owning domain resolve authoritative membership, ownership, resource identity and scope.
3. Orchestrator creates a bounded execution plan and Task Runtime owns Task/Plan/Step/Attempt progression.
4. Policy & Security evaluates the exact action intent, current policy and required approval; it owns approval and execution-authorization facts.
5. A trusted execution gateway validates the exact action binding and revalidates policy, membership, grant, approval, expiry/revocation and execution identity immediately before consequential dispatch.
6. Task Runtime validates its own Task/Plan/Step/Attempt revision and lease/fencing context.
7. The trusted executor/adapter dispatches only the scoped command and reports authenticated, bounded evidence.
8. The resource-owning domain records the authoritative side-effect receipt. Finance does this independently for financial commands.
9. Task Runtime records Attempt/Step/Task facts and references to evidence; independent verification decides whether required postconditions hold.

No domain may manufacture another domain's fact. A TaskEvent is not an Approval record, an approval is not an execution claim, an Attempt success is not Step verification, and a Step success is not Task success.

## 4. Reconciled Task → Step → Attempt semantics

The checked-in pure runtime and the event reviews establish these distinctions:

| Concern | Current/accepted boundary | Unresolved contract |
|---|---|---|
| Task lifecycle | Canonical Task states and approved Task event vocabulary | Multi-fact durable transaction and crash-recovery implementation |
| Step lifecycle | Step state machine supports waiting, re-queue, verification and terminal states | No canonical Step waiting/re-queue fact; retryable Attempt failure cannot use terminal Step-failed fact |
| Attempt lifecycle | Attempt has created/leased/running and terminal outcomes; ordinal and active-attempt invariants exist | No accepted Attempt event vocabulary/builders; durable lease/fencing/receipt contract absent |
| Step start binding | Current `task.step.started` builder accepts no Attempt and emits no `attemptId` | Owner must decide exact Attempt binding or an alternative explicit fact model |
| Step completion | Builder requires matching succeeded Attempt and Step already in verifying; emits `attemptId` | Independent verifier evidence and durable atomic commit still need contract |
| Step failure | Builder requires matching failed Attempt and terminalizes Step | Must not be used for every retryable failed Attempt |
| Task completion | Requires independent verification of required postconditions | Durable orchestration/recovery remains unimplemented |

A failed Attempt is an execution-try outcome, not automatically a failed Step or Task. Retry, replan, wait, cancellation or terminal failure is an Orchestrator decision based on trusted result evidence, policy and side-effect reconciliation. A retry creates a new Attempt with the next ordinal; prior Attempt history is preserved.

The current pure functions and single-event builders do not implement atomic multi-aggregate persistence, event append, outbox commit, durable lease/fencing or external-effect receipts. These must not be represented as existing capabilities.

## 5. Approval and execution authorization reconciliation

The following distinctions are mandatory:

- **Policy Decision:** whether the exact action intent satisfies current policy.
- **Action Approval:** whether an eligible authority approved that exact intent where approval is required.
- **Execution Claim / Authorization Evidence:** whether one specific trusted execution identity acquired scoped, short-lived authority to dispatch.
- **Task Attempt / Lease:** which execution try and worker currently own Task Runtime progress.
- **Side-effect receipt:** what the resource-owning domain actually accepted or performed.
- **Verification:** whether independent postconditions hold.

A caller-supplied `approvalVerified` boolean is not proof. The pure Task/Step transition APIs currently accept such a boolean, but it cannot establish an authoritative Approval, policy freshness, expiry/revocation, exact-action binding or one-time claim. This is a known limitation, not a trusted security boundary.

The approved Task event names `task.approval.required` and `task.approval.decided` remain reserved. Their typed payloads, builders and evidence preconditions remain open. Policy & Security's own audit facts must not create a competing TaskEvent sequence.

The Action Approval proposal's SHA-256/domain-separated digest construction is still a proposal. Canonical serialization standard, digest version, null/absent semantics and cross-language test vectors are not accepted. Do not silently reuse the Financial Engine's canonical JSON/digest implementation as the CONNECTOR Action Intent contract: Finance evidence digests and Action Intent digests have distinct owners and purposes unless a separately approved shared standard says otherwise.

One-time approval consumption and execution claim must remain distinct from Task Attempt retry. A new Task Attempt does not by itself grant a second external effect. The same execution identity may be reconciled idempotently; a genuinely new consequential dispatch requires a new authoritative authorization/claim under policy. Whether one human approval may cover a bounded retry series remains an explicit Policy & Security decision.

## 6. Diagnostic and event payload reconciliation

The Attempt review identifies an unresolved conflict:

- One candidate `task.attempt.failed` payload description requires a bounded `failureCode`.
- The compatibility-oriented Attempt status matrix leaves `failureCode` optional for `failed`.

Neither rule is accepted. Owners must choose whether the aggregate requires a code, whether the event carries a separate normalized outcome classification, or whether an explicit unclassified outcome is valid.

The candidate status/diagnostic matrix is also not accepted. In particular, `succeeded` carrying `failureCode` should be rejected by any future coherent contract, but this review does not authorize changing validators. Diagnostic references must be opaque, bounded, non-secret, tenant/resource scoped and access-controlled; raw logs, credentials, prompts and sensitive action parameters do not belong in TaskEvent.

Trusted result ingress must authenticate the executor/adapter and establish evidence provenance before the domain accepts an outcome. Caller-controlled provenance strings are not proof.

## 7. Atomic ordering, retry, lease and external-effect boundary

The durable contract must specify one consistent transaction/locking discipline for claim, start, result, retry, cancellation and recovery. It must serialize aggregate revision checks and per-Task event sequence allocation, and atomically commit the relevant snapshots, approved TaskEvent facts and outbox intents. The exact lock order, event order, idempotency receipt and crash-recovery rules remain open.

The following facts must not be conflated:

1. Retry policy decides whether another execution try is permitted.
2. Step becomes eligible/queued under validated dependencies and policy.
3. A new Attempt is recorded with the next ordinal.
4. A lease is claimed with authoritative fencing generation.
5. Executor start is evidenced against that Attempt and lease.
6. A terminal Attempt result is accepted from trusted ingress.
7. Side-effect outcome is confirmed or reconciled by the resource owner.
8. Step verification independently evaluates postconditions.
9. Task verification independently evaluates Task postconditions.

Lease ID, fencing generation, Attempt ID/ordinal and external command/effect idempotency identity are distinct identities. A worker lease alone cannot enforce one-time Approval consumption. A Policy & Security claim alone cannot establish the Task Runtime Attempt state. An unknown external-effect outcome must not trigger blind redispatch.

## 8. Open owner decision register — consolidated

All items below remain open unless an explicit acceptance record is created:

| Area | Open decision package | Existing references |
|---|---|---|
| Attempt diagnostics | Failure-code requirement, status/diagnostic compatibility, safe reference exposure | AO-01, AO-02 |
| Trusted execution evidence | Result ingress, executor identity, receipt and provenance by executor class | AO-03, AO-04 |
| Attempt facts | Candidate vocabulary, payloads and exact Attempt binding on Step start | AO-05, AO-06, SRO-01 |
| Step retry facts | Step waiting/re-queue facts; retryable Attempt failure without terminal Step failure | AO-07, SRO-02—SRO-05 |
| Multi-fact transaction | Deterministic event ordering, sequence allocation, atomicity, idempotency, lock order and crash recovery | AO-08, SRO-06—SRO-08 |
| Lease and external effect | Lease/fencing evidence, dispatch identity, side-effect receipt and unknown-outcome reconciliation | AO-09, SRO-09 |
| Approval/Policy lifecycle | Record families, grant lifecycle, immutable policy decision/freshness, approval lifecycle and approver eligibility | D-13.1—D-13.4 |
| Action Intent digest | Canonical serialization, digest version, test vectors and compatibility | D-13.5 |
| One-time execution claim | Claim linearization, concurrency, crash and unknown-outcome semantics | D-13.6 |
| Trusted service identity | Authenticated service/executor identity and trusted interface | D-13.7 |
| Task Runtime evidence interface | Minimal evidence references and revalidation boundary | D-13.8 |
| Finance integration | Finance command allowlist, Finance-side authorization and negative tests | D-13.9 |
| Audit event ownership | Policy & Security audit facts and their correlation to TaskEvent without a competing stream | D-13.10 |
| Finance command port | Authenticated caller, evidence references, cancellation/revocation after acceptance, unknown provider outcome | WP-17.2A.9 D-09.5 and Finance audit |
| Legacy app transition | Compatibility plan and route-by-route authorization ownership | D-09.6 |
| Deployed catalog prerequisite | Operator-supplied sanitized catalog export and reconciliation | D-09.8 / WP-17.2A.8 |

WP-17.2A.12 closes the logical Policy & Security owner choice (Option B); it does not close D-13.1—D-13.10 or authorize a physical implementation. Likewise, candidate recommendations in this reconciliation are not decisions.

## 9. Recommended sequence from this reconciliation

1. Obtain explicit owner decisions for the Policy & Security record/lifecycle package D-13.1—D-13.4.
2. Resolve Action Intent digest and one-time execution-claim protocol (D-13.5—D-13.7) with Task Runtime and trusted executor owners.
3. Resolve the minimal Task Runtime evidence interface and audit ownership (D-13.8, D-13.10).
4. Resolve Attempt diagnostic semantics and trusted result ingress (AO-01—AO-04).
5. Decide the Attempt event vocabulary and Step-start binding, then Step waiting/re-queue and retry facts (AO-05—AO-07, SRO-01—SRO-05).
6. Define a single deterministic transaction, lock-order, event-sequence, lease/fencing, idempotency and crash-recovery contract (AO-08—AO-09, SRO-06—SRO-09).
7. Resolve the Finance command allowlist and Finance-side authorization contract independently (D-13.9 and D-09.5).
8. Continue WP-17.2A.8 only when the authorized operator export is supplied; reconcile it before any physical Account/Workspace or Task Runtime schema work.
9. Prepare a separate, narrowly scoped implementation proposal only after the applicable decisions and prerequisite gates are accepted.

This sequence is deliberately architecture-first. It does not add speculative event names, packages, services or infrastructure merely to increase feature count.

## 10. Source baseline inspected

The reconciliation was checked against the following branch files and blob identities:

| Source | Blob SHA |
|---|---|
| `docs/CONNECTOR_WP17_1_TASK_EVENT_RECONCILIATION_DECISIONS.md` | `66f0449848edcb3c36ef848748b0fdb758ac1d25` |
| `docs/CONNECTOR_WP17_1_APPROVAL_ATTEMPT_PLAN_ACTIVATION_EVENT_CONTRACT_PROPOSAL.md` | `d86dd070c1749b34ff6e5553bea7ed9c651436c6` |
| `docs/CONNECTOR_WP17_1_ATTEMPT_OUTCOME_DIAGNOSTIC_AND_EVENT_CROSSWALK_REVIEW.md` | `66c33e74f4b5d61c618379fa497855bcb93972cc` |
| `docs/CONNECTOR_WP17_1_STEP_LIFECYCLE_RETRY_AND_EVENT_ORDERING_REVIEW.md` | `47a2fb35295105c832ac10296dc50fc6fd959571` |
| `docs/STARTTECHPRO_WP17_2A_13_POLICY_SECURITY_AUTHORITATIVE_RECORDS_AND_LIFECYCLE_CONTRACT.md` | `32093809db5fb632b01d6bf591b08549a2c63bc3` |
| `docs/STARTTECHPRO_WP17_2A_12_POLICY_SECURITY_OWNER_DECISION_ACCEPTANCE.md` | `70172225efeab7dad50251848be3b95f755f6bd7` |
| `docs/STARTTECHPRO_WP17_2A_8_ARCHITECTURE_READINESS_AND_LIVE_CATALOG_GATE.md` | `2de911b9befad92b3a62b74a018b606cfd63f5cb` |
| `packages/ecosystem-runtime/src/attempt.ts` | `fe5c8ad8c436fd3e1a63082ad00e1a6916076759` |
| `packages/ecosystem-runtime/src/step-state-machine.ts` | `c8799ff7a921cd2061c7fece4bd9238478a69090` |
| `packages/ecosystem-runtime/src/task-state-machine.ts` | `2c2321793fbb0e0b3eb640a841c642fca5e9ab37` |
| `packages/ecosystem-runtime/src/canonical-task-event.ts` | `418a088836b38ab1e51f4e8b650ab245693e52fe` |

## 11. Scope and acceptance boundary

This is a cross-document architecture reconciliation only. It does not close any owner decision, modify runtime source, introduce canonical event names, define an executable API, or authorize SQL/DDL, migrations, RLS, repositories, outbox, queues, workers, leases, provider/device integrations, live database access or production activation.

No Supabase connection or credentials were used or requested. No Yandex resources were created. Finance Core/Ledger ownership is unchanged. `ecosystem-v1` remains untouched.
