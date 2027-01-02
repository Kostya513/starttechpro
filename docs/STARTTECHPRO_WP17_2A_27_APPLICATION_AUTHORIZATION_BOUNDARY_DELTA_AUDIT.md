# WP-17.2A.27 — Application Authorization Boundary Delta Audit

**Status:** READ-ONLY SOURCE AUDIT COMPLETE — OWNER DECISIONS AND DEPLOYED-CATALOG GATE REMAIN OPEN  
**Branch:** `connector/architecture-foundation`  
**Audited HEAD:** `6d7022520ed07a34b9f2b105c33cfd5876067c62`  
**Scope:** checked-in application authorization paths only; no live database, credentials, provider calls, or runtime mutation.

## 1. Purpose

This audit extends WP-17.2A.26 by checking how existing Portal and Internal application routes authenticate callers, scope resource access, and cross privileged service-role boundaries. It does not attempt to design or implement the common Policy & Security bounded context.

The key distinction is between:
- authentication: identifying a signed-in Principal;
- route-level authorization: deciding whether that Principal may invoke a particular handler;
- resource authorization: deciding whether the Principal may access a particular resource and operation;
- privileged execution: a server-side service-role operation that must be constrained by trusted application logic and, in the target CONNECTOR architecture, by accepted policy and approval evidence.

These are related controls, not interchangeable ones.

## 2. Source evidence reviewed

The following exact checked-in source blobs were inspected at the audited HEAD:

| Area | File | Blob SHA |
|---|---|---|
| Internal admin authentication | `apps/internal/src/lib/admin-auth.ts` | `27af0fb039ff83e9d859dca44aca0c426a94ebae` |
| Internal middleware | `apps/internal/src/middleware.ts` | `c235614b5f6b6ba1cafdc65c16666bc25348f98a` |
| Internal service client | `apps/internal/src/lib/supabase-admin.ts` | `19240e083147bf8adaf3c7b810359c2d9bf45923` |
| Admin agents API | `apps/internal/src/app/api/admin/agents/route.ts` | `f2b4d6449d606b00f57672bf6828f30d97436296` |
| Admin tasks API | `apps/internal/src/app/api/admin/tasks/route.ts` | `eff017ece73ed4e4f18b44fed75a72ced7f8e1fa` |
| Admin users API | `apps/internal/src/app/api/admin/users/route.ts` | `2754232b8dc12eebeeeef116c2a114adeb7806b6` |
| Admin audit API | `apps/internal/src/app/api/admin/audit-logs/route.ts` | `2e60368581a2465ec609adf2de5618401af2dd5e` |
| Portal middleware | `apps/portal/src/middleware.ts` | `ba856c442c2ca29fe3fb5e161d180d01c6f9ad0f` |
| Project detail API | `apps/portal/src/app/api/projects/[id]/route.ts` | `9ce04629b63db162c06eb08814544a2824b14982` |
| Project list API | `apps/portal/src/app/api/projects/list/route.ts` | `c5f77fae118071bb94e384f136801e6c540ce27d` |
| Wallet balance API | `apps/portal/src/app/api/wallet/balance/route.ts` | `5e8b749092fae1b7e72a9f79197dea1c46b79f1f` |
| Principal closure API | `apps/portal/src/app/api/account/closure/route.ts` | `ddfe70aa140c98084be3aca9bd55c4fb4d517382` |
| Partner claim API | `apps/portal/src/app/api/partner/claim/route.ts` | `2f37ca09129ef58dd6ab07f4246c85d015e50853` |
| Project creation API | `apps/portal/src/app/api/projects/create/route.ts` | `94026b2c9470bfcc4098c0f7f5f9fdf514e9fbaa` |
| Provision API | `apps/portal/src/app/api/orchestrator/provision/route.ts` | `db71406ed693b23b9638f45244098d7c097cb100` |
| Portal server client | `apps/portal/src/lib/supabase-server.ts` | `b600f6d8ce96f8346c17c8b3db892205a8bfb3d1` |
| YooKassa refund API | `apps/portal/src/app/api/yookassa/refund/route.ts` | `5c0e3ec2513e31c18d5706c20f46241f58e1c5a5` |
| YooKassa webhook API | `apps/portal/src/app/api/yookassa/webhook/route.ts` | `21e56fbf60af67d6a31fb9506ecd147d18dcb5ba` |

## 3. Findings

### APP-AUTH-01 — Internal admin access is an email allowlist, not a reusable capability model

`requireAdmin()` calls Supabase `auth.getUser()`, then checks the normalized email against `ADMIN_EMAILS`. Internal middleware repeats the same allowlist check for page routes. API routes deliberately bypass middleware authorization and are expected to call `requireAdmin()` themselves.

The inspected admin Agents, Tasks, Users, and Audit Logs handlers do call `requireAdmin()` before using the service-role client. This is a real route guard and must be preserved.

Boundary: this mechanism expresses a coarse application administrator allowlist. It does not express resource-scoped capabilities, separation of duties, exact-action approvals, policy freshness, revocation races, one-time execution claims, or a verifiable authorization envelope for a CONNECTOR executor. It must not be relabelled as the common Policy & Security authority.

### APP-AUTH-02 — Portal middleware intentionally does not authorize API routes

Portal middleware authenticates the request for page navigation but returns early for every `/api/*` path. Consequently, each API handler owns its authentication and authorization checks.

The sampled user-facing handlers independently call `auth.getUser()`. The project detail and list handlers additionally constrain queries by both resource ID (where applicable) and `user_id = user.id`. The wallet balance handler uses a service-role client but constrains the lookup to the authenticated user's ID.

This is positive evidence of explicit principal-scoped access in these sampled paths. It is not evidence that all Portal API routes follow the same rule; a complete route-by-route inventory is still required before asserting universal coverage.

### APP-AUTH-03 — Principal lifecycle is an existing domain-specific guard

The partner claim handler checks the authenticated Principal's lifecycle before using the service-role client, and also checks the partner Principal's lifecycle before creating the referral relationship.

The account closure handler reads and mutates only records selected by the authenticated Principal ID and delegates request/withdraw transitions to dedicated RPCs.

These are useful domain-specific controls. They do not constitute Account/Workspace membership authorization, generic permission grants, or Action Approval. The lifecycle guard must remain owned by the Principal lifecycle domain rather than being duplicated inside a generic CONNECTOR layer.

### APP-AUTH-04 — Privileged admin task creation trusts caller-supplied relationship identifiers

The Internal Tasks POST handler is guarded by `requireAdmin()` and writes through a service-role client. It validates the title and bounds the description, and constrains priority to an allowlist. However, `assigneeId`, `projectId`, and `dueDate` are accepted from the request and passed to the insert without visible validation that the referenced assignee and project exist, belong to the intended scope, or have a permitted relationship.

Because the route is admin-only, this observation is not by itself proof of an external privilege-escalation vulnerability. It is a data-integrity and authorization-boundary gap: privileged service-role writes need explicit relationship validation and auditable actor attribution. Any remediation must first establish the authoritative owner of the existing admin `tasks` domain and must not conflate it with CONNECTOR Execution Tasks.

### APP-AUTH-05 — Admin service-role reads are broad and centralized only at the route level

The sampled admin Agents, Tasks, Users, and Audit Logs routes use the service-role client after the email allowlist check. They expose broad operational datasets, with route-specific row limits. The admin users route joins profiles, wallet summaries, and project counts in application code; the audit route returns audit details including IP address and user agent.

This is an intentional privileged administrative surface in the current code. The source reviewed does not demonstrate a shared policy decision record, purpose-bound data access, field-level classification contract, or common audit-causality envelope across these handlers. Privacy minimization, administrator purpose, and field access remain relevant owner decisions; do not infer that service-role access is equivalent to unrestricted product-wide authorization.

### APP-AUTH-06 — Financial and external-effect handlers have stronger domain-specific controls, not generic CONNECTOR approval

The YooKassa refund handler requires an authenticated user, a confirmed email on the configured admin allowlist, an allowed request origin, validated payment/amount/reason/idempotency inputs, and canonical payment/refund matching before provider interaction. The webhook treats notifications as hints, retrieves canonical provider objects over authenticated TLS, checks payment/refund metadata and amounts, and delegates settlement to atomic Financial Core RPCs.

These controls support the previously recorded Finance boundary: Financial Core remains authoritative for money movement. They are not a substitute for the common CONNECTOR Action Approval/Execution Claim chain. No Finance implementation change is proposed by this audit.

### APP-AUTH-07 — High-impact provisioning remains fail-closed

The sampled project-create and Orchestrator provision handlers authenticate the Principal and return `503 PROVISIONING_UNAVAILABLE`; they do not create a project row or claim successful provisioning.

This is the correct current fail-closed posture while trusted execution and provider contracts are not approved. The audit does not authorize enabling provisioning, provider adapters, deployment, or domain registration.

## 4. Cross-domain interpretation

The current code contains multiple valid but distinct authorization patterns:

| Existing mechanism | Authority it currently supports | What it does not establish |
|---|---|---|
| Supabase `auth.getUser()` | Authenticated Principal | Resource permission by itself |
| `ADMIN_EMAILS` + `requireAdmin()` | Coarse Internal admin route access | Capability- or action-scoped authorization |
| `user_id = user.id` query predicates | Principal-scoped ownership in sampled Portal handlers | Account/Workspace membership |
| Principal lifecycle checks | Domain-specific operation eligibility | Generic policy/approval |
| Dedicated closure RPCs | Account closure state transitions | CONNECTOR execution authorization |
| Finance RPCs and ledger | Financial state and money movement | General agent authority |
| Fail-closed provisioning routes | No provisioning while unavailable | A functioning execution runtime |

No common authorization authority is demonstrated by these patterns. They should be treated as existing domain controls and integrated through explicit trusted interfaces only after the open owner decisions are resolved.

## 5. Requirements for future integration (not implementation approval)

1. Preserve authentication and every existing domain owner. Do not replace Financial Core, Principal lifecycle, project ownership, or Internal admin task ownership with a generic CONNECTOR policy table.
2. A trusted adapter must derive the authenticated Principal and authoritative resource scope from server-side state, not from caller-supplied IDs or model output.
3. Service-role operations must be narrow, purpose-bound, validated against authoritative relationships, and attributable to a verified actor/service identity.
4. A CONNECTOR command must bind actor, tenant/account/workspace scope, device/session, exact action, exact target, policy version/freshness, approval evidence (when required), expiry, nonce/idempotency, and one-time execution claim.
5. Domain adapters must retain final authority for their state transitions. Finance independently authorizes financial commands; project and lifecycle domains validate their own resource rules.
6. Audit evidence must permit reconstruction of the authorization decision and actual effect without indiscriminately copying secrets or sensitive payloads.

These are integration requirements to feed into the open D-13/TR/EXD decision process. They are not accepted owner decisions and do not authorize code changes.

## 6. Open gaps and next evidence

- Complete route-by-route inventory of all Portal and Internal API handlers; this audit sampled representative handlers and cannot claim exhaustive coverage.
- Verify the authoritative relationship rules for Internal admin task `project_id` and `assignee_id`, including whether cross-project assignment is intended.
- Decide the common Policy & Security owner decisions D-13.1–D-13.10 and Task Runtime decisions TR-01–TR-04; none are accepted by this document.
- Continue EXD-01–EXD-14 and the threat-model acceptance process before any Local Agent/Computer Use implementation.
- Obtain the authorized, sanitized deployed-catalog export required by WP-17.2A.8 through the approved operator process. This audit did not access a live database.

## 7. Explicit non-actions

No application code, SQL, DDL, migration, RLS policy, database state, provider configuration, credentials, runtime, worker, queue, device integration, or production deployment was changed or accessed. No decision was accepted on behalf of the owner. No new Supabase, Yandex, Firebase, or other infrastructure connection was made. `ecosystem-v1` remains untouched.

**Conclusion:** the repository has meaningful route-level and domain-specific authorization controls, but they are fragmented by application/domain and do not yet form the common, auditable, exact-action authorization chain required for CONNECTOR's trusted execution model.
