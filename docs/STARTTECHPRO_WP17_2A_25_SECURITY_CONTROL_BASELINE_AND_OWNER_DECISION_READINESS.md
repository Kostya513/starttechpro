# WP-17.2A.25 — Security Control Baseline and Owner Decision Readiness

**Status: TARGETED CHECKED-IN SOURCE BASELINE COMPLETE — IMPLEMENTATION AND OWNER DECISIONS NOT ACCEPTED**  
**Branch:** `connector/architecture-foundation`  
**Baseline HEAD verified before creation:** `d4050e5e2d7afccfa1069eb586bc791cfd0d5b4a`  
**Prerequisite CI:** WP-17.2A.24 / run #980 — both jobs completed SUCCESS.  
**Scope:** targeted read-only source/tree/test inspection plus this evidence record. No runtime, schema, SQL/DDL, migration, API, worker, queue, outbox, lease, device pairing, provider connection or production activation is authorized.

## 1. Purpose and conclusion

WP-17.2A.24 reconciled architecture documents and threat/test proposals. This work package checks a different question: **which relevant controls can be demonstrated in checked-in source and tests at the inspected commit?**

Conclusion: the repository contains a meaningful **pure in-memory Task/Plan/Step/Attempt domain foundation**, strict data validation, deterministic transition rules, event contracts and unit tests. It does **not** contain evidence of a durable, authenticated, policy-authorized, device-bound execution control plane.

The distinction is material:

- A domain transition guard is implemented code; it is not proof that an external approval was issued, is current, matches the exact action, or has been atomically claimed.
- A boolean such as `approvalVerified` or `reconciliationVerified` is caller-supplied evidence in a pure function; it is not a trusted Policy & Security verification.
- An immutable in-memory object is not durable persistence, a transactional outbox, a lease, or crash recovery.
- A test of a pure state machine is not an adversarial test of a distributed executor, operating system, device key, service identity or external side effect.
- Existing agent/admin records are not a trusted Local Agent registry, canonical Attempt store, or independent action verifier.

No implementation-readiness claim is made. WP-17.2A.8 and WP-17.2B remain blocked.

## 2. Evidence classification

Use these labels consistently in subsequent planning:

1. **Implemented + directly tested:** checked-in source behavior with a corresponding test in the inspected repository. This does not imply production deployment.
2. **Implemented primitive, incomplete control:** a useful local/domain primitive exists, but required trust, persistence, coordination or external verification is absent.
3. **Legacy / adjacent functionality:** source exists for another purpose and must not be promoted to CONNECTOR authority.
4. **Documented requirement / proposal:** present in architecture documents, but no corresponding implementation evidence was found in the inspected paths.
5. **Not found in inspected tree:** no matching implementation path was present in the complete recursive tree at the baseline commit. This is a bounded repository finding, not proof about an uninspected deployed system.

## 3. Checked-in evidence matrix

| Control area | Source / blob SHA at baseline | Test evidence | Classification and finding |
|---|---|---|---|
| Task aggregate, immutable scope, revision and terminal-state validation | `packages/ecosystem-runtime/src/task.ts` — `27c99635961e73496cca7340f9d08b49d9d26615`; `task-state-machine.ts` — `2c2321793fbb0e0b3eb640a841c642fca5e9ab37` | `runtime.test.ts` — `3f20d0753f3d6b2ea3d685fd462910a74402abd3` | **Implemented + directly tested** as pure domain logic. No persistence or cross-aggregate transaction. |
| Execution Plan DAG, dependency validation and immutable snapshots | `execution-plan.ts` — `cde7708393ed0913a36a08999a1434c98363cf6c` | `runtime.test.ts` — `3f20d0753f3d6b2ea3d685fd462910a74402abd3`; `canonical-task-event.test.ts` — `08b7bf50171ef09e8708a0d27e3db967fc74525a` | **Implemented + directly tested** as in-memory domain logic. Plan snapshots are not a durable plan history store. |
| Step state machine and dependency gating | `step-state-machine.ts` — `c8799ff7a921cd2061c7fece4bd9238478a69090` | `runtime.test.ts` — `3f20d0753f3d6b2ea3d685fd462910a74402abd3` | **Implemented primitive, incomplete control.** `approvalVerified` is a boolean argument; PlanStep has no authoritative approval binding. |
| Attempt identity, ordinal and state transitions | `attempt.ts` — `fe5c8ad8c436fd3e1a63082ad00e1a6916076759` | `runtime.test.ts` — `3f20d0753f3d6b2ea3d685fd462910a74402abd3`; `canonical-task-event.test.ts` — `08b7bf50171ef09e8708a0d27e3db967fc74525a` | **Implemented primitive, incomplete control.** Attempts are values passed to pure functions; no canonical durable Attempt repository, lease or fencing authority is demonstrated. |
| Idempotency request classification | `idempotency.ts` — `2f79425798569dc4aa889fda8a404ec69ed974e7` | `runtime.test.ts` — `3f20d0753f3d6b2ea3d685fd462910a74402abd3` | **Implemented primitive, incomplete control.** Source explicitly describes storage-free classification; no database uniqueness/atomic receipt is implemented here. |
| Canonical Task event envelope, vocabulary and payload validation | `canonical-task-event.ts` — `418a088836b38ab1e51f4e8b650ab245693e52fe` | `canonical-task-event.test.ts` — `08b7bf50171ef09e8708a0d27e3db967fc74525a` | **Implemented + directly tested** as event contract validation. Does not prove transactional event persistence, global audit reconstruction or outbox delivery. |
| Outcome and postcondition evaluation | `outcome.ts` — `189320fc4ae1fc2d7dc7599cc964743c3c992f3d` | `runtime.test.ts` — `3f20d0753f3d6b2ea3d685fd462910a74402abd3`; `canonical-task-event.test.ts` — `08b7bf50171ef09e8708a0d27e3db967fc74525a` | **Implemented primitive, incomplete control.** Evidence is boolean data supplied to the evaluator; no independent verifier identity/provenance is enforced by this package. |
| Orchestrator chain construction and in-memory state | `packages/orchestrator/src/orchestrator.ts` — `ee097562d4cf681b29a7e29dcc7c230b04dcad76`; `agents.ts` — `6096b0d492f26bfff5744683470bd7f084cfb1a6` | No evidence in the inspected orchestrator test inventory of a security-authorized Task Runtime dispatch contract | **Legacy / adjacent functionality.** Agent roles, model/provider configuration and production-chain state are not authorization, durable execution or device trust. |
| Provisioning boundary | `packages/orchestrator/src/provisioner.ts` — `142d9a511b8562fa8200c233fcea7d60e91ac80c`; `apps/portal/src/app/api/orchestrator/provision/route.ts` — `db71406ed693b23b9638f45244098d7c097cb100`; `apps/portal/src/app/api/projects/create/route.ts` — `94026b2c9470bfcc4098c0f7f5f9fdf514e9fbaa` | `provisioner.test.ts` — `e20d534eb56dc5e48a62954d1a89b0a1244e4c40`; project-create route test — `173dbf1405eb777571a81c2609be0ef5f0e38469` | **Implemented fail-closed boundary / adjacent simulation.** Live self-service provisioning is explicitly unavailable; simulation and helper tests are not provider execution proof. |
| Admin agent execution history | `apps/internal/src/app/api/admin/agents/route.ts` — `f2b4d6449d606b00f57672bf6828f30d97436296` | No evidence that this is tested as a device trust or executor authorization boundary | **Legacy / adjacent functionality.** Reads `agent_executions`; not a managed-device registry or canonical Task Runtime Attempt store. |
| Admin audit-log view | `apps/internal/src/app/api/admin/audit-logs/route.ts` — `2e60368581a2465ec609adf2de5618401af2dd5e` | No evidence in the inspected path of cross-domain cryptographic correlation/reconstruction tests | **Legacy / adjacent functionality.** Read path for existing audit rows; not proof of append-only security evidence across Policy, Task, device and domain records. |
| Shared Policy & Security authority and authoritative records | No matching implementation module/path in the inspected recursive tree | No matching Policy & Security runtime test suite in the inspected tree | **Not found in inspected tree.** WP-17.2A.12 accepts logical ownership only; D-13 decisions remain open. |
| Durable Task persistence, atomic coordinator, outbox and recovery worker | No matching Task Runtime persistence/worker/outbox module in the inspected tree | Existing tests exercise pure functions, not database crash/concurrency/recovery semantics | **Not found in inspected tree.** WP-17.2B remains blocked. |
| Trusted Local Agent, device pairing, command authentication and local enforcement | No matching Local Agent / device-management implementation path in the inspected tree | No OS/device adversarial test suite found in the inspected tree | **Not found in inspected tree.** EXD decisions remain open; no supported OS selected. |
| Independent action verifier and execution claim | No matching authoritative verifier/claim implementation path in the inspected tree | No independent-verifier or one-time-claim race test suite found in the inspected tree | **Not found in inspected tree.** D-13.4–D-13.8 and EXD owner decisions remain prerequisites. |

### Scope note

The complete recursive tree at the inspected commit contained 443 entries and was not truncated. The path inventory found the `packages/ecosystem-runtime` pure domain package and existing `packages/orchestrator` package, but no path matching a dedicated Policy & Security runtime, durable Task Runtime persistence/worker, Local Agent, Computer Use runtime or Device Management implementation. This conclusion is limited to checked-in source at the recorded commit. It is not a live deployment/catalog audit and does not replace WP-17.2A.8.

## 4. What the current CI proves — and does not prove

The prerequisite GitHub Actions run #980 (run ID `53279238281`, commit `d4050e5e2d7afccfa1069eb586bc791cfd0d5b4a`) completed successfully with two jobs:

- **Typecheck, lint and production build:** successful. Its steps include Ecosystem Runtime boundary verification, financial-engine and ledger validation/regression tests, Ecosystem Runtime type validation/unit tests, TypeScript validation, unit tests, lint and production build.
- **PostgreSQL migrations and refund integrity:** successful. Its steps include applying checked-in migrations to the CI PostgreSQL-compatible environment, privilege-boundary checks, account-closure checks, payment/refund/RLS invariants, ledger idempotency and concurrent financial/project-version integrity checks.

This CI is useful regression evidence for the code and migrations it runs. It does **not** demonstrate:
- a deployed database catalog snapshot or reconcile WP-17.2A.8;
- a Policy & Security implementation or authenticated approval chain;
- durable CONNECTOR Task/Plan/Step/Attempt storage;
- transactional Task event + outbox + state coordination;
- worker leases, fencing, crash recovery or exactly-once external effects;
- a paired Local Agent, device key lifecycle, OS-enforced command boundary or Emergency Stop SLO;
- adversarial tests AV-01—AV-40 executed against a real trusted execution boundary.

The PostgreSQL CI environment is not a live Supabase connection and is not evidence of the deployed catalog.

## 5. Security control readiness by domain

| Domain / control | Evidence status | Owner / prerequisite | Next acceptable work |
|---|---|---|---|
| Identity / Account / Workspace | Logical model and decisions accepted; physical catalog reconciliation outstanding | Identity and Account/Workspace owners; sanitized deployed catalog export for WP-17.2A.8 | Complete the approved read-only catalog reconciliation; no schema proposal before gate. |
| Policy & Security | Logical bounded-context owner accepted; record lifecycle and trust interface not accepted/implemented | Policy & Security owner; D-13.1—D-13.10 | Obtain explicit owner decisions in the approved register, then assess whether another design pass is needed. |
| Task Runtime | Pure domain package exists; durable coordination and recovery contracts remain open | Task Runtime owner; TR-01—TR-04 and accepted Policy evidence interface | Resolve retry/effect uncertainty, resume/replan, terminalization and evidence semantics before separate implementation proposal. |
| Finance | Existing Financial Core/Ledger and CI invariants exist; ownership must remain independent | Finance owner; D-13.9 | Preserve domain-authoritative commands and reconciliation; no changes in this work package. |
| Trusted Local Execution | Architecture proposal and threat matrix exist; no implementation found | Device Management / Local Agent / Security / Privacy / OS owner; EXD-01—EXD-14, TM-01—TM-12 | Assign owners, select a candidate OS through an approved spike, and settle local trust, consent, update, stop and verifier requirements. |
| Audit and monitoring | Existing admin audit view and canonical event contract exist; end-to-end reconstruction not demonstrated | Each domain audit owner + Policy & Security + Task Runtime; D-13.10 and AV-35 | Define correlation, integrity, retention and reconstruction evidence without inventing a competing global authority. |

## 6. Decision and implementation gates

The following remain open and must not be silently treated as accepted:

- D-13.1—D-13.10: Policy & Security authoritative records, lifecycle, digest, claim semantics, service identity, Task evidence interface, Finance boundary and audit/privacy.
- D-13.11: blocked pending the authorized sanitized deployed-catalog export.
- TR-01—TR-04: Task Runtime retry/effect, resume/replan, terminalization and recovery contracts.
- EXD-01—EXD-14: trusted local execution, device/session binding, command protocol, consent, Emergency Stop, update trust, verifier and initial action scope.
- TM-01—TM-12: threat acceptance, test/evidence policy, risk methodology and stop/retention requirements.
- AV-33—AV-40: proposed additional adversarial cases remain requirements, not executed tests.

**Gate order:**
1. Obtain named accountable owners and explicit responses for D-13.1—D-13.10 and TR-01—TR-04.
2. Resolve Finance and audit/privacy boundaries without moving money authority into Task Runtime or Policy & Security.
3. Resolve EXD and TM decisions, including a bounded OS selection process and independent verification.
4. Establish testable acceptance criteria and evidence for AV-01—AV-40; do not count a proposed test as passed.
5. Complete WP-17.2A.8 only from the authorized sanitized read-only deployed-catalog export supplied by the approved operator.
6. Reconcile all prerequisites and submit a **separate implementation proposal** for owner approval.
7. Only after that approval may WP-17.2B be reconsidered. This document does not authorize it.

## 7. Explicit non-authorizations

This work package does not authorize or perform:
- SQL, DDL, schema, RLS, migration or live database access;
- Supabase connector/credentials or any live Supabase connection;
- new provider, cloud, Firebase, Yandex or other infrastructure connections;
- Policy & Security package/API/runtime implementation;
- Task persistence, queue, worker, outbox, lease, fencing or recovery implementation;
- Local Agent, Computer Use, device pairing or OS-level enforcement implementation;
- Finance/Ledger changes, payment/refund actions or provider-side effects;
- production activation, deployment or autonomous publishing.

`ecosystem-v1` remains untouched.

## 8. Exit statement

**WP-17.2A.25 is complete as a targeted checked-in source/test evidence baseline only.** It establishes a clear boundary between existing pure-domain controls, adjacent legacy functionality, and requirements for which no implementation evidence was found in the inspected tree.

It does not close WP-17.2A.8, accept owner decisions, authorize implementation, or make CONNECTOR production-ready. The next useful progress is owner-decision closure and the authorized catalog evidence—not another broad architecture document and not premature persistence code.
