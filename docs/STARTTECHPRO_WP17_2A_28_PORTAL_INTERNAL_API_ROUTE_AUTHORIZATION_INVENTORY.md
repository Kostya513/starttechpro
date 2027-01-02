# WP-17.2A.28 — Portal and Internal API Route Authorization Inventory

**Status:** READ-ONLY ROUTE INVENTORY COMPLETE — FINDINGS RECORDED; OWNER DECISIONS AND DEPLOYED-CATALOG GATE REMAIN OPEN  
**Branch:** `connector/architecture-foundation`  
**Audited HEAD:** `8ca31f1e4cec686736c0ec58adfef96a6765da65`  
**Scope:** all 25 checked-in API route handlers discovered under Portal and Internal at the audited tree; source inspection only.  
**Relationship:** extends WP-17.2A.27 and closes its explicit route-inventory coverage caveat for these two application API trees.

## 1. Purpose and method

WP-17.2A.27 sampled representative handlers and explicitly did not claim complete API coverage. This audit enumerates every `route.ts` / `route.tsx` under:
- `apps/portal/src/app/api/`
- `apps/internal/src/app/api/`

The audited recursive Git tree was complete (not truncated) and contained 446 entries. Exactly 25 API route files were found in those two trees: 6 Internal and 19 Portal. Every listed route file was fetched from the audited branch and inspected. Source blob SHAs are recorded below so the inventory is reproducible.

The audit distinguishes:
1. authenticated Principal identification;
2. route-level authorization;
3. resource ownership/scope checks;
4. privileged service-role data access;
5. domain-specific state transitions and external effects.

A route guard or user-ID predicate is not, by itself, a reusable CONNECTOR capability/approval system. This document records observed code paths, not runtime exploitability, deployed configuration, live database state, or a complete security certification.

## 2. Complete route inventory

### 2.1 Internal API — 6 routes

| Route | Methods | Blob SHA | Observed boundary |
|---|---|---|---|
| `apps/internal/src/app/api/admin/agents/route.ts` | GET | `f2b4d6449d606b00f57672bf6828f30d97436296` | `requireAdmin()`; service-role read of up to 500 agent execution rows; broad operational payload including input/output, user/project IDs, cost and error data. |
| `apps/internal/src/app/api/admin/analytics/route.ts` | GET | `7a7ed2e5513a3e3da6f2f7cc6e516414cd138580` | `requireAdmin()`; aggregate platform analytics helpers; no resource-specific caller scope in handler. |
| `apps/internal/src/app/api/admin/audit-logs/route.ts` | GET | `2e60368581a2465ec609adf2de5618401af2dd5e` | `requireAdmin()`; service-role read of up to 500 audit rows; returns details, IP address and user agent. |
| `apps/internal/src/app/api/admin/config/route.ts` | GET | `9b4770c943aad653d0e395315b5718d26a9882d5` | `requireAdmin()`; returns configuration-presence booleans and feature flags, not credential values. |
| `apps/internal/src/app/api/admin/tasks/route.ts` | GET, POST | `eff017ece73ed4e4f18b44fed75a72ced7f8e1fa` | `requireAdmin()`; service-role global task read (up to 500) and create. POST validates title/description/priority but does not visibly validate assignee/project relationship or due-date semantics. |
| `apps/internal/src/app/api/admin/users/route.ts` | GET | `2754232b8dc12eebeeeef116c2a114adeb7806b6` | `requireAdmin()`; service-role reads profiles, wallet summaries and project user IDs; joins in application code; profiles capped at 500 and auxiliary reads at 10,000. |

### 2.2 Portal API — 19 routes

| Route | Methods | Blob SHA | Observed boundary |
|---|---|---|---|
| `apps/portal/src/app/api/account/closure/route.ts` | GET, POST | `ddfe70aa140c98084be3aca9bd55c4fb4d517382` | `auth.getUser()`; reads lifecycle and closure requests filtered by authenticated Principal; request/withdraw delegated to dedicated RPCs; explicit confirmation and UUID idempotency key required for request. |
| `apps/portal/src/app/api/analytics/[id]/route.ts` | GET | `020281b6d376271a7ae8ccdb61b0aeca445aedc3` | Authenticated Principal; verifies project by both project ID and `user_id`; analytics queries then scoped by project ID; period allowlist 7/30/90 days. |
| `apps/portal/src/app/api/investor/stats/route.ts` | GET | `66beda20c568b005ab551904b713b5ed31701f5d` | Returns 503 in production; otherwise authenticates and scopes investor, investments and wallet queries by authenticated user ID using service role. |
| `apps/portal/src/app/api/live-editor/versions/route.ts` | GET | `89d2de6936e45ec4af576b7d2d76ad97cd6aba7b` | Authenticated Principal; verifies project ownership by `project_id + user_id`; versions limited to 100 and scoped to verified project. |
| `apps/portal/src/app/api/notifications/welcome/route.ts` | POST | `5b051e07651fa1a12b6e2d33a04e8794f1e77470` | Authenticated Principal, email required, Principal lifecycle checked; unique delivery claim prevents repeat trigger; sends email and Telegram, then records partial/success state. No explicit Origin validation is visible in this handler. |
| `apps/portal/src/app/api/orchestrator/provision/route.ts` | POST | `db71406ed693b23b9638f45244098d7c097cb100` | Authenticated Principal; deliberately returns 503 `PROVISIONING_UNAVAILABLE`; no provisioning effect. |
| `apps/portal/src/app/api/partner/claim/route.ts` | POST | `2f37ca09129ef58dd6ab07f4246c85d015e50853` | Authenticated Principal; validates referral code; checks both referred and partner Principal lifecycle; rejects self-referral; service-role insert. No explicit Origin validation is visible in this handler. |
| `apps/portal/src/app/api/partner/stats/route.ts` | GET | `4ea9f22b5732cc5a31d80d5d86eba76771d85d1f` | Feature-flag gated; authenticated Principal; service-role reads filtered by partner/user ID. GET may create a partner code when absent. Lifecycle is checked on the create path, but not before reading an already-existing partner code/referrals/wallet. |
| `apps/portal/src/app/api/projects/[id]/route.ts` | GET | `9ce04629b63db162c06eb08814544a2824b14982` | Authenticated Principal; project query constrained by both project ID and `user_id`. |
| `apps/portal/src/app/api/projects/create/route.ts` | POST | `94026b2c9470bfcc4098c0f7f5f9fdf514e9fbaa` | Authenticated Principal; deliberately returns 503 `PROVISIONING_UNAVAILABLE`; creates no project row. |
| `apps/portal/src/app/api/projects/list/route.ts` | GET | `c5f77fae118071bb94e384f136801e6c540ce27d` | Authenticated Principal; count and result queries both filtered by `user_id`; paginated. |
| `apps/portal/src/app/api/support/route.ts` | GET, POST | `5e8e773f751bfad50413cfaf1a03e846f48bfc68` | Authenticated Principal; creates ticket with server-derived `user_id`; list/count filtered by same Principal; paginated. Category is length-bounded but not visibly enum-constrained. |
| `apps/portal/src/app/api/wallet/balance/route.ts` | GET | `5e8b749092fae1b7e72a9f79197dea1c46b79f1f` | Authenticated Principal; service-role wallet lookup filtered by `user_id`; read does not create missing financial state. |
| `apps/portal/src/app/api/wallet/topup/route.ts` | POST | `aa5fdf090ede19b87443ca2dcc14d8517abb4e3d` | Authenticated Principal + lifecycle check; billing feature flag; amount bounds, stable idempotency, durable payment intent, canonical YooKassa retrieval/metadata checks and conservative recovery. External payment creation occurs only if configured/enabled. |
| `apps/portal/src/app/api/wallet/transactions/route.ts` | GET | `911660cc51766022da21aeef51dc7d471cb1ec97` | Authenticated Principal; service-role ledger-history query filtered by `user_id`; bounded pagination and transaction-type allowlist. |
| `apps/portal/src/app/api/white-label/stats/route.ts` | GET | `f09ffa9090d88ef027d8a1c9cb32f76c3d2c6ce9` | Returns 503 in production; otherwise authenticates and filters license by `licensee_id = user.id`. |
| `apps/portal/src/app/api/yookassa/create-payment/route.ts` | POST | `3fc6d74c8fd9c0035487d73c257316e34806bd23` | Authenticated Principal + lifecycle check; billing feature flag; plan allowlist, confirmed email, stable idempotency, durable intent, canonical provider matching and conservative recovery. |
| `apps/portal/src/app/api/yookassa/refund/route.ts` | POST | `5c0e3ec2513e31c18d5706c20f46241f58e1c5a5` | Authenticated, confirmed-email admin allowlist; Origin checked against configured site; validates payment/amount/reason/idempotency; verifies canonical provider payment/refund; reserves intent and delegates settlement to Financial Core RPC. |
| `apps/portal/src/app/api/yookassa/webhook/route.ts` | POST | `21e56fbf60af67d6a31fb9506ecd147d18dcb5ba` | Provider notification treated as hint; canonical payment/refund retrieved using server credentials; exact IDs, amounts, currency, user/type/plan/refund metadata checked; settlement delegated to atomic Financial Core RPCs. |

## 3. Cross-cutting observations

### API middleware is not the authorization boundary

Portal middleware authenticates page navigation but explicitly returns early for `/api/*`; Internal middleware follows the same architectural pattern for API handling. Therefore, each route must enforce its own authentication and authorization. The inspected 25 routes were reviewed individually rather than treating middleware presence as proof of API protection.

The route inventory found explicit `auth.getUser()` checks on the user-facing Portal handlers and `requireAdmin()` checks on all six Internal admin handlers. The refund route has its own confirmed-email admin allowlist. This is positive evidence for the enumerated files, not proof about API routes outside the two enumerated trees, server actions, background jobs, storage policies, or deployed configuration.

### Internal admin uses coarse allowlist plus privileged service role

The six Internal routes are guarded by `requireAdmin()`, which checks authenticated user email against `ADMIN_EMAILS`. The admin service client uses the service-role key. This is a coarse administrative gate, not capability authorization or resource-level policy. Broad admin datasets include agent input/output, audit metadata, user contact fields and wallet summaries. Access purpose, field minimization, actor attribution and reconstructable audit causality are not unified in a common contract.

The Tasks POST route additionally accepts caller-provided `assigneeId`, `projectId` and `dueDate` and passes them to a service-role insert. The handler does not visibly prove the referenced assignee/project relationship or due-date validity. Since the route is admin-only, this is recorded as a privileged data-integrity and scope-validation gap, not as demonstrated external privilege escalation. This legacy Internal `tasks` domain must not be conflated with CONNECTOR Execution Tasks.

### Existing Principal-scoped ownership checks are present in many Portal paths

Project detail/list, project analytics, live-editor versions and support tickets constrain data to the authenticated Principal. Wallet balance and transaction history also use authenticated user ID predicates despite service-role reads. Investor, partner and white-label routes apply user/partner/licensee predicates, with the caveats described in the route inventory.

These patterns represent current Principal-centric ownership. They do not implement the accepted Account/Workspace membership model and must not be silently treated as such. In particular, a future Account/Workspace integration must preserve existing domain ownership and use additive, explicitly authorized scope bindings.

### GET-side effect and lifecycle inconsistency in Partner Stats

The Partner Stats GET handler may create a partner code if one does not exist. This makes a read request state-changing and complicates retries, caching, prefetching and audit semantics. Also, lifecycle is checked only when creating a new code; an existing code path proceeds to return partner/referral/wallet information without the same visible lifecycle check.

This is not declared an exploitable vulnerability. It is a clear consistency issue for the Partner domain owner to resolve: decide whether code creation belongs on an explicit command, and define which read operations remain allowed for a Principal whose lifecycle is restricted.

### External effects have different controls and must remain domain-owned

Welcome notification sends email and Telegram after a unique delivery claim and lifecycle check. Partner claim creates a referral relation. YooKassa payment/top-up routes use durable local intents and idempotency/reconciliation patterns. Refund and webhook paths verify canonical provider state and delegate money movement to Financial Core RPCs.

These are domain-specific controls. They do not create a shared CONNECTOR authorization chain, and they must not be moved into a generic Task Runtime. The audit does not change Financial Core, provider settings, payment behavior, or feature flags.

The welcome-notification and partner-claim handlers do not show explicit Origin validation, unlike the refund route. This is a review item for the owning application/security team; this source-only inspection does not establish exploitability or account for upstream cookie, proxy, deployment, or CSRF controls.

### High-impact project provisioning remains fail-closed

Both project creation and Orchestrator provisioning authenticate the Principal and return 503 `PROVISIONING_UNAVAILABLE` without creating a project row or claiming success. Investor and White-Label stats are also disabled in production by explicit 503 responses. These guards are important current boundaries and must not be removed as part of architecture-only work.

## 4. Consolidated route-level classification

| Control family | Observed state in enumerated routes | Limitation |
|---|---|---|
| Principal authentication | Present in user-facing Portal routes | Middleware deliberately does not authorize API handlers; coverage outside these 25 routes not assessed. |
| Internal admin gate | Present on all six Internal routes | Email allowlist is coarse; no capability, resource scope, separation-of-duties or exact-action approval. |
| Principal-owned resource filtering | Present in multiple Portal routes | Does not equal Account/Workspace membership; not universal across every domain. |
| Service-role access | Used in admin, partner, wallet, investor, white-label and Finance paths | Depends on handler-level checks; no common purpose/field-classification envelope. |
| Principal lifecycle | Present in closure, welcome, partner claim and payment/top-up paths | Not consistently visible in Partner Stats existing-code read path; not a universal policy system. |
| External provider effects | Payment/refund/notification handlers have domain-specific checks | No common CONNECTOR action authorization, executor claim or independent effect-verification chain. |
| Fail-closed provisioning | Project-create and provision return 503 | No trusted provisioning runtime is established. |
| Audit reconstruction | Audit read endpoint exists; some flows persist intent/metadata | No common actor→policy→approval→claim→effect causality envelope across routes. |

## 5. Owner-facing follow-up items (not accepted decisions)

1. **API-01 — Internal admin task relationships:** establish the authoritative rules for `assignee_id`, `project_id`, cross-project assignment and due-date validation. Keep this within the existing Internal admin Tasks owner.
2. **API-02 — Partner Stats command semantics:** decide whether partner-code creation must move out of GET into an explicit command; define lifecycle-restricted read behavior.
3. **API-03 — CSRF/Origin posture:** security-owner review of cookie-authenticated POST handlers that do not visibly validate Origin (`notifications/welcome`, `partner/claim`) and confirmation of the effective upstream/browser controls.
4. **API-04 — Admin data minimization:** define purpose, field-level visibility, retention and actor attribution for broad admin reads of agent payloads, audit details, user records and wallet summaries.
5. **API-05 — Route authorization regression tests:** add/maintain negative tests for unauthenticated calls, cross-Principal resource IDs, restricted lifecycle states, non-admin Internal calls, invalid relationship IDs and duplicate external-effect commands. Test design must follow the owner-approved contracts; this audit does not authorize code changes.
6. **API-06 — Scope beyond route files:** separate future audit for Server Actions, route handlers outside these two trees (if any), scheduled jobs, background workers, storage policies, realtime channels and deployed gateway rules.

These are findings and recommended follow-ups, not owner approvals. D-13.1–D-13.10, TR-01–TR-04, EXD-01–EXD-14 and TM-01–TM-12 remain open unless separately accepted by the owner. WP-17.2A.8 remains blocked pending the authorized sanitized deployed-catalog export.

## 6. Architecture implications for CONNECTOR

The audit supports the existing architecture direction but does not authorize implementation:

- Authentication remains owned by the identity/authentication foundation.
- Account/Workspace membership must be established from authoritative shared-domain records; legacy `user_id` filters cannot be assumed to prove membership.
- Internal admin Tasks, Portal Projects, Partner, Notifications and Finance remain distinct domain authorities.
- Service-role operations require trusted server-side adapters, narrowly scoped data access and attributable actors.
- CONNECTOR commands must eventually bind authenticated actor, account/workspace/resource scope, exact action and target, policy freshness, approval evidence when required, expiry/nonce/idempotency, device/session and one-time execution claim.
- Domain adapters retain final authority for their own state transitions. Financial Core remains the sole authority for money movement.
- No generic CONNECTOR policy table may replace domain-specific ownership or infer authorization from model output, caller-supplied IDs or a broad admin role.

## 7. Explicit non-actions and gate status

No application code, SQL, DDL, migration, RLS policy, database state, provider configuration, credentials, runtime, worker, queue, device integration, feature flag or production deployment was changed or accessed. No live database was queried. No owner decision was accepted on the owner's behalf. No new Supabase, Yandex, Firebase or other infrastructure connection was made. Financial Core was not modified. `ecosystem-v1` remains untouched.

**Conclusion:** the route-level inventory for the 25 Portal and Internal API handlers is complete at the audited commit. Meaningful Principal-scoped, admin-gated and domain-specific controls exist, but they remain fragmented and do not form the common, auditable, exact-action authorization chain required for CONNECTOR trusted execution. The route inventory closes the sampling caveat in WP-17.2A.27; it does not close the open owner-decision process, deployed-catalog gate, or implementation authorization gates.
