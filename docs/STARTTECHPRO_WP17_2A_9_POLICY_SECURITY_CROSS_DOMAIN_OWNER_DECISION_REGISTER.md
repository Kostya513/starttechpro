# WP-17.2A.9 — Policy & Security / Task Runtime / Finance Cross-Domain Owner Decision Register

Status: **decision-ready architecture synthesis — owner decisions remain open; no implementation authorization**
Branch: `connector/architecture-foundation`
Baseline: WP-17.2A.9 synthesis of §§21–23 in `CONNECTOR_WP17_1_APPROVAL_ATTEMPT_PLAN_ACTIVATION_EVENT_CONTRACT_PROPOSAL.md`
Verified branch HEAD before creation: `efa016cf664bb9db7f1ffcf92e446aa698144f26`
Latest prerequisite CI: run #959 (`52004514456`) — completed SUCCESS.

## 1. Purpose and decision boundary

This record consolidates the source findings from:
- §21 — Policy & Security owner-surface inventory;
- §22 — cross-application authorization surface;
- §23 — privileged API and Financial boundary.

Its purpose is to turn those findings into a small, explicit set of owner decisions before any executable authorization contract or implementation is proposed.

This is not an approval of a new package, service, schema, endpoint, event vocabulary, persistence design or runtime change. Recommendations below are proposals for the architecture owner to accept, reject or amend. No decision is treated as approved merely because it appears in this register.

## 2. Evidence established by the audits

The reviewed checked-in sources support these bounded conclusions:

1. The accepted architecture assigns PermissionGrant, PolicyDecision, Action Approval and execution-authorization authority to one logical **Policy & Security** bounded context.
2. The inspected `packages/` and application surfaces do not expose an authoritative, general-purpose CONNECTOR Policy & Security implementation.
3. Legacy Principal lifecycle checks, Project `user_id` predicates, `ADMIN_EMAILS` allowlists, UI middleware and the legacy human-review pause are distinct controls. None is an Action Approval or general action-level Policy Decision.
4. The financial pricing policy in Financial Engine and policy evidence in Financial Ledger are Finance-domain mechanisms, not CONNECTOR action authorization.
5. Service-role clients are privileged server credentials. They are not user, agent, Task or device capabilities. Each server handler using them remains a critical authorization boundary.
6. Finance owns wallet/ledger mutation, payment intent, refund eligibility, settlement and financial reconciliation. A generic CONNECTOR approval must not directly mutate financial state.
7. Task Runtime owns Task/Plan/Step/Attempt/Event lifecycle and consumes minimal trusted authorization evidence. It must not own or duplicate Approval or PolicyDecision records.
8. The current `approvalVerified` boolean in pure-domain transitions is not authoritative proof. A trusted adapter must resolve and validate the real approval/policy evidence and revalidate at execution time.
9. The Portal provisioning route remains fail-closed; legacy Internal Admin task/agent history is not the CONNECTOR Durable Task Runtime.
10. These are checked-in source observations only. They do not establish deployed catalog state or production enforcement.

## 3. Owner decision register

All rows below remain **OPEN** until an explicit owner decision is recorded.

| ID | Decision required | Recommended direction for review | Evidence required to close |
|---|---|---|---|
| D-09.1 | Canonical physical owner of Policy & Security | Keep one logical bounded context. The inspected existing app/package surfaces do not establish a suitable authoritative implementation. Select an existing owner only if its shared-consumer authority and dependency direction are demonstrated; otherwise authorize a separately governed implementation boundary as a distinct decision. Do not assume a package name or service deployment. | Named owner, physical location, authoritative responsibilities, consumer/dependency map and explicit approval. |
| D-09.2 | Authoritative records and lifecycle | Policy & Security owns PermissionGrant, PolicyDecision, Approval and revocation/consumption semantics. Identity remains authoritative for Principal; Account/Workspace remain shared foundations. | Accepted record identities, lifecycle/revision model, source-of-truth rules, expiry/revocation and one-time-consumption semantics. |
| D-09.3 | Trusted application interface | Define one server-side contract consumed by Portal, Internal, Orchestrator and Task Runtime. It must resolve authenticated actor, authoritative resource/domain, action intent, current policy and approval evidence. Callers cannot supply a trusted boolean or self-assert authority. | Typed contract, trust assumptions, service identity model, error/deny semantics, freshness requirements and cross-application tests. |
| D-09.4 | Task Runtime integration | Task Runtime consumes a minimal immutable evidence reference/decision result; it does not persist or own Approval/PolicyDecision aggregates. Authorization is revalidated at claim and immediately before consequential dispatch. | Accepted evidence fields and provenance, Task/Step binding, action digest/version binding, policy revision, expiry/revocation handling and race tests. |
| D-09.5 | Finance command boundary | Any CONNECTOR-initiated financial operation must enter through a narrow Finance-owned command boundary with Finance's own authorization, idempotency and reconciliation. Generic Task, Account/Workspace, Agent or device authority cannot write the Ledger. | Explicit allowlist/exclusion list of operations, service authentication, scoped authority, Finance evidence references, cancellation/unknown-outcome semantics and negative tests. |
| D-09.6 | Legacy application and privileged-service transition | Preserve current Principal-owned Project checks, specialized account-closure workflow, admin admission and service-role patterns until a separately approved additive migration. Do not reinterpret them as CONNECTOR grants. | Compatibility plan, route-by-route authorization ownership, service-role containment/audit plan and regression matrix. |
| D-09.7 | Event vocabulary and deterministic transaction semantics | Keep the existing TaskEvent envelope and per-Task sequence. Do not implement Approval payload/builders, candidate Attempt events, Plan activation events or multi-event ordering until the owning contracts and event facts are accepted. | Explicit vocabulary decision, payload/evidence contract, deterministic event ordering, atomic transaction requirements and test vectors. |
| D-09.8 | WP-17.2A exit prerequisite | Keep WP-17.2A.8 blocked until an authorized operator supplies the approved sanitized read-only deployed-catalog export and it is reconciled with checked-in migrations. | Operator-produced export and reconciliation record. CI or checked-in migrations do not substitute for deployed-state evidence. |

## 4. Recommended ownership and trust flow

The following is the recommended logical responsibility split, subject to owner acceptance:

- **Identity:** authenticates and resolves Principal identity and lifecycle.
- **Account / Workspace foundation:** resolves authoritative memberships, roles, lifecycle and scoped ownership.
- **Policy & Security:** resolves grants, resource/action policy, Approval lifecycle, revocation and execution-authorization evidence.
- **Project domain:** remains owner of Project lifecycle and existing ownership semantics until an additive migration is approved.
- **Task Runtime:** owns Task, Plan, Step, Attempt, event sequence, idempotency, lease/fencing, cancellation and recovery; consumes trusted authorization evidence.
- **Orchestrator:** coordinates use cases and calls narrow domain-owned ports; it cannot manufacture authority or use service-role credentials as an execution privilege.
- **Local Agent / Computer Use / service adapters:** enforce the authenticated, scoped, expiring command at the actual execution boundary and return evidence; they cannot issue grants or approvals.
- **Finance:** owns all financial commands and money movement, including its own authorization, idempotency, provider reconciliation and ledger integrity.
- **Portal / Internal:** are application surfaces and consumers of shared server-side authority, not independent policy sources.

Recommended consequential-action sequence:

`Authenticated Principal → authoritative Account/Workspace + resource resolution → canonical Action Intent → Policy Decision → required exact-action Approval → execution authorization claim → Task Runtime dispatch → final pre-dispatch revalidation → domain-owned command → independent outcome verification/reconciliation → canonical Task evidence`

For a Finance operation, the domain-owned command and all money movement remain inside Finance. Policy & Security evidence is an input to Finance's own authorization boundary, not a replacement for it.

## 5. Mandatory contract properties before implementation

Any future accepted interface must demonstrate:

- deny by default for missing, unknown, stale, mismatched, expired, revoked or already-consumed evidence;
- exact binding to actor, Task/Step, action, tool, resource, canonical parameter digest, scope and relevant policy version;
- separation of approval authority from execution authority and required segregation of duties;
- revocation and expiry freshness at claim and immediately before dispatch;
- replay resistance, one-time consumption and concurrency-safe claims;
- trusted service identity and least privilege for privileged server operations;
- no raw credentials, secrets, unrestricted prompts or sensitive payloads in events/evidence;
- domain ownership of side effects and idempotency;
- explicit handling of cancellation after command acceptance and unknown external-effect outcomes;
- independent verification; worker/agent self-report is not sufficient to mark a Task successful;
- cross-Principal and cross-Workspace isolation;
- Finance negative tests proving that generic CONNECTOR roles, Task ownership, Agent identity and Local Agent device grants cannot authorize wallet/refund/payout/transfer/investment mutations.

## 6. Explicit non-decisions

This register does **not** decide:
- whether the physical Policy & Security implementation is an existing app service, a new shared package, a separately deployed service or another governed boundary;
- any package name, database table, schema, SQL/DDL, migration, RLS policy, repository or endpoint;
- the final Action Intent canonical serialization or digest test vectors;
- Approval status transitions, exact identifiers or one-time claim persistence mechanism;
- candidate Attempt event names, payload fields or Plan activation event name;
- a Finance CONNECTOR command allowlist;
- a provider, queue, cloud, database or deployment target.

Those require explicit owner decisions and separate implementation authorization.

## 7. Ordered next steps

1. Architecture owner closes D-09.1: identify the canonical Policy & Security implementation owner and physical boundary.
2. The named owner closes D-09.2 and D-09.3: authoritative records, lifecycle and trusted cross-application interface.
3. Task Runtime and Policy & Security owners jointly close D-09.4 and D-09.7: minimal evidence contract and event/transaction semantics.
4. Finance owner closes D-09.5 with a narrow operation scope and Finance-owned authorization contract.
5. Application owners close D-09.6 with a compatibility and regression plan.
6. Authorized operator supplies the WP-17.2A.8 sanitized deployed-catalog export; reconcile it before declaring WP-17.2A exit.
7. Only after the relevant decisions and prerequisite gates are accepted may a separate, narrowly scoped implementation proposal be prepared.

Do not begin WP-17.2B persistence or physical schema work before the WP-17.2A.8 gate and separate implementation authorization.

## 8. Safety and scope

This record is documentation-only. It does not authorize or perform:
- Supabase/live database access, credential requests or database queries by ChatGPT;
- SQL/DDL, migrations, schema, RLS or persistence changes;
- new Policy & Security, Approval or Finance runtime code;
- Task Runtime workers, queues, APIs, outbox, leases or production activation;
- Yandex resources or any other provider connection;
- changes to Financial Core/Ledger;
- changes to `ecosystem-v1`, deployment or production rollout.

The working branch remains `connector/architecture-foundation`. Preserve one-file-per-commit and wait for complete CI before another repository write.
