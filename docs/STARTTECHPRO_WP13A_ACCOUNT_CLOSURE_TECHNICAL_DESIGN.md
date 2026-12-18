# WP-13A — Technical Design: Non-Destructive Account Closure Foundation

**Status:** design prepared; implementation not yet started  
**Repository:** `Kostya513/starttechpro`  
**Branch:** `connector/architecture-foundation`  
**Design baseline:** `4898f9cec983fa1193ade44cc15877a7fd8ee673`  
**Related audit:** `docs/STARTTECHPRO_P0_ACCOUNT_CLOSURE_RUNTIME_AUDIT.md`

## 1. Objective and non-goals

Introduce one StartTechPro-wide, non-destructive account-closure request lifecycle. It must prevent accidental Auth Principal deletion and preserve financial, legal, project and operational evidence.

This is an Identity/Account capability shared by Portal, Internal and CONNECTOR. It is not a CONNECTOR-owned identity system.

In scope:
- canonical Principal lifecycle record;
- authenticated, idempotent closure request and withdrawal;
- explicit assessment state, without automatic data erasure;
- fail-closed prevention of new user-originated mutations after a request is accepted;
- service-role API enforcement (RLS alone is insufficient);
- durable audit trail and regression tests proving business evidence remains unchanged.

Out of scope:
- deleting an Auth Principal;
- deleting or anonymizing profiles, consent events, wallet, ledger, payments, refunds, subscriptions, projects, project versions, partner/investment/license records, support or audit evidence;
- automatic settlement, refund, transfer, project ownership migration or legal-hold decisions;
- external Auth provider, payment processor, storage, email, backup or production configuration changes;
- declaring any legal retention period or legal basis.

## 2. Existing integration facts

1. `auth.users` is the current authentication Principal. `profiles.id` is a one-to-one extension, not a separate Account identity.
2. Registration currently has independent Auth INSERT triggers: wallet creation from migration 001 and trusted profile/consent creation from migration 018. The closure foundation must add a separate lifecycle trigger and must not replace either trigger.
3. `profiles` has no canonical account lifecycle status column in the inspected migrations.
4. Portal middleware authenticates browser navigation but explicitly returns early for `/api/*`; API handlers implement their own authentication. Middleware-only closure enforcement would therefore be incomplete.
5. Some API routes use the session-scoped anon client and RLS; privileged server routes use a service-role client, which bypasses RLS. Both paths need enforcement.
6. Current Portal profile/settings pages support profile/password changes and sign-out, not account closure.
7. Existing Auth FK cascades remain dangerous. A closure workflow must not rely on those cascades as a deletion strategy.

## 3. Canonical data model proposal

### 3.1 `public.principal_lifecycle`

One row per existing Auth Principal.

Proposed columns:
- `principal_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT`;
- `state text NOT NULL CHECK (...)`, initial allowed values: `active`, `closure_requested`, `access_restricted`, `closed`;
- `state_changed_at timestamptz NOT NULL`;
- `created_at timestamptz NOT NULL`;
- `updated_at timestamptz NOT NULL`;
- optional `last_closure_request_id uuid` once the request table exists.

Rules:
- backfill every existing `auth.users.id` as `active` in the migration;
- create an independent AFTER INSERT trigger on `auth.users` for new Principals;
- fail the Auth INSERT transaction if lifecycle creation fails;
- deny client direct INSERT/UPDATE/DELETE;
- user may read only their own lifecycle projection;
- server-only transition function validates allowed transitions and writes audit evidence;
- `ON DELETE RESTRICT` is a deliberate deletion safety barrier: direct Auth deletion is blocked for every backfilled/new Principal until a separately approved retention/purge process explicitly removes the barrier. This is not an erasure implementation.

### 3.2 `public.account_closure_requests`

One row per closure attempt, retaining history.

Proposed columns:
- `id uuid PRIMARY KEY`;
- `principal_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT`;
- `idempotency_key uuid NOT NULL`;
- `status text NOT NULL CHECK (...)`, initial states: `requested`, `withdrawn`, `under_review`, `resolved`;
- `requested_at timestamptz NOT NULL`;
- `updated_at timestamptz NOT NULL`;
- `withdrawn_at timestamptz NULL`;
- `correlation_id uuid NOT NULL`;
- optional structured `reason_code` from a fixed allowlist; no free-text reason, attachments, IP or user-agent in this package.

Constraints:
- unique `(principal_id, idempotency_key)`;
- at most one open request per Principal, enforced by a partial unique index;
- state transitions enforced in the database;
- immutable request identity, Principal, idempotency key and requested timestamp;
- no direct client table writes; authenticated RPC is the only request/withdrawal path;
- user can read their own request; administrative review grants are not invented until a canonical staff authorization domain is verified.

### 3.3 Audit events

Use the existing protected audit boundary where a suitable action/resource representation exists. Otherwise add a narrowly scoped append-only closure event table in the same migration. Do not place request free text or personal details in logs. Every transition records actor Principal or trusted service actor, request ID, old/new state, timestamp and correlation ID.

## 4. Request and withdrawal transaction contract

### Request
1. Portal server route obtains a verified user with the session-scoped Supabase client.
2. Route requires an explicit confirmation action and UUID idempotency key; it does not accept a caller-supplied Principal ID.
3. Route calls a tightly scoped authenticated RPC using the same user session (not service role).
4. RPC derives Principal from `auth.uid()`, locks the lifecycle row, checks current state and idempotency.
5. Existing request with the same key is returned unchanged.
6. A different key while an open request exists returns a stable conflict.
7. RPC inserts the request and transitions `principal_lifecycle.state` from `active` to `closure_requested` atomically.
8. Any failure rolls back both records.

### Withdrawal
1. User must be authenticated as the same Principal.
2. RPC locks lifecycle/request rows and allows withdrawal only from `requested`; review or restricted states require an authorized review process not yet implemented.
3. RPC marks the request `withdrawn` and returns lifecycle to `active` atomically.
4. Withdrawal does not erase the request or its audit evidence.

No endpoint accepts `principal_id`, lifecycle state, reviewer identity, timestamps, or a decision supplied by the browser.

## 5. Access restriction model

The first accepted closure request should not delete data or immediately revoke identity. It should transition the Principal into a controlled, read-only closure state:
- preserve authenticated read access needed to inspect the request and retrieve eligible data;
- block new user-originated business mutations through authenticated RLS policies;
- permit only the narrow withdrawal/status operations through dedicated RPCs;
- block server-side service-role mutations through a shared server guard that checks the canonical lifecycle state before business work;
- do not rely on Portal middleware because API paths bypass its page-navigation gate;
- do not rely on RLS alone because service-role clients bypass RLS.

The implementation must inventory every authenticated mutation path and privileged API route. A route that cannot be proven to enforce lifecycle state remains unavailable for Principals in `closure_requested`; fail closed rather than silently bypassing the guard. This guard applies to user-originated operations performed with service-role credentials, not indiscriminately to all service-role activity.

The initial implementation must not disable all Auth sessions globally: this could prevent request review/withdrawal and is not equivalent to a controlled read-only state. Session revocation is a later, separately tested transition to `access_restricted`.

## 6. Transition model

| Current state | Event | Next state | Allowed in WP-13A |
|---|---|---|---|
| active | accepted closure request | closure_requested | Yes |
| closure_requested | same idempotency key replay | closure_requested | Yes; no duplicate |
| closure_requested | user withdrawal before review | active | Yes |
| closure_requested | authorized assessment begins | closure_requested / request under_review | Not until staff authority is verified |
| closure_requested | access restriction | access_restricted | Deferred |
| access_restricted | legal/financial resolution | access_restricted | Deferred |
| access_restricted | approved final closure | closed | Deferred |
| closed | erasure/purge | separate retention workflow | Explicitly out of scope |

The state `closed` is not a synonym for erased. A future retention workflow must separately establish data disposition and evidence.

## 7. Database security contract

- All new functions schema-qualify objects and pin `search_path = pg_catalog, pg_temp`.
- Prefer SECURITY INVOKER. Any SECURITY DEFINER function must be narrowly scoped, derive actor from `auth.uid()`, validate state and have explicit REVOKE/GRANT.
- No client direct writes to lifecycle/request/audit tables.
- Authenticated may execute only the request/withdrawal RPCs.
- `anon` and `PUBLIC` cannot execute them.
- Service-role-only transitions must not accept an arbitrary actor identity.
- Restrictive RLS policies block user-originated INSERT/UPDATE/DELETE when lifecycle is not `active`; SELECT remains subject to existing ownership policies.
- Policies are additive and must be reviewed against every existing permissive policy. Because restrictive policies combine with AND, they must not accidentally grant access.
- Service-role APIs use an explicit lifecycle guard and never trust a browser-supplied state.
- The Auth FK RESTRICT barrier is verified with a disposable SQL test proving a DELETE of Auth Principal fails before any cascade can remove business rows.

## 8. Migration and compatibility approach

Candidate migration: `021_account_closure_foundation.sql`.

Order:
1. create lifecycle and request/audit structures;
2. backfill all current Auth Principals;
3. add Auth INSERT trigger without replacing existing wallet/profile/consent triggers;
4. add immutable/transition guards and narrow RPCs;
5. add RLS/grants and authenticated mutation gates;
6. add API route and server-side guard;
7. add tests and CI invocation.

No changes to existing FK cascade actions are needed for this package. The new `ON DELETE RESTRICT` lifecycle reference blocks deletion of all existing/new Principals, thereby preventing the existing cascade graph from executing. This is intentionally fail-closed and must be documented as a temporary safety barrier, not a final retention design.

## 9. Required tests

Database:
- backfill creates exactly one active lifecycle row per Auth Principal;
- new Auth signup creates lifecycle row and preserves existing wallet/profile/consent trigger behavior;
- lifecycle row creation failure aborts Auth signup;
- Auth Principal deletion is rejected by RESTRICT and leaves all wallet/ledger/payment/refund/project/version/consent evidence unchanged;
- authenticated user can request closure only for self;
- caller cannot forge Principal ID, state, timestamps or actor;
- same idempotency key returns same request; concurrent duplicate requests do not create duplicates;
- a different key while an open request exists conflicts;
- withdrawal is atomic, idempotent and allowed only in the requested state;
- direct client writes to lifecycle/request/audit are denied;
- authenticated INSERT/UPDATE/DELETE are blocked while closure_requested; own SELECT remains available;
- service-role business mutations are rejected by the shared lifecycle guard;
- finance ledger balances, refund debt, payment/refund rows, projects, versions and consent events are byte-for-byte/logically unchanged by request/withdrawal.

Application:
- unauthenticated request returns 401;
- no caller-supplied Principal can target another user;
- invalid/missing confirmation or idempotency key is rejected;
- same-key retry returns stable response;
- request/withdrawal RPC failures fail closed;
- each service-role mutation route has guard coverage;
- user can view request state and withdraw while pending.

CI:
- migration smoke applies 001–021;
- closure SQL security/integrity test runs after existing consent fixtures;
- route/guard unit tests run in validate job;
- full typecheck, tests, lint, build and existing financial concurrency tests pass.

## 10. Acceptance gates and known dependencies

Before implementation:
- verify full route inventory and all privileged service-role mutation paths, explicitly classifying user-originated, provider-webhook/reconciliation and administrative operations;
- verify the full RLS table/policy inventory in migrations 001–020;
- verify the existing audit action enum and resource constraints can represent closure transitions;
- verify whether a trusted admin/reviewer authorization domain exists; if not, do not implement admin review actions;
- settle exact product behavior for pending payment/refund/active project states. In the absence of a decision, keep the account read-only and request under review; do not auto-cancel or settle.

No live Supabase, Auth provider, production database or external service is needed for CI. Production deployment remains separately gated.

## 11. Design disposition

This design preserves the existing Principal and business domains, adds one shared lifecycle boundary, and makes accidental Auth deletion fail closed. It deliberately separates:
- closure request;
- access restriction;
- business-obligation resolution;
- final closure;
- legal retention and erasure.

**Implementation is not yet started.** Next engineering action is the bounded mutation-route/RLS inventory and then WP-13A implementation only if the complete guard coverage can be proven. If any service-role path cannot be guarded safely in this package, split the work and do not claim access restriction is complete.


## 12. Route inventory findings added during design

Inspected Portal, Internal and Web API route files in the design baseline. Important examples:
- User-originated service-role writes: partner claim, partner stats (GET can create a partner code), welcome notification delivery, wallet balance (GET can create a wallet), wallet top-up, payment creation and user-requested refund.
- Read-only service-role access: investor stats, wallet transaction history, white-label stats.
- Provider/system-originated financial mutations: YooKassa payment/refund webhook. These must continue processing already-existing obligations during closure; a blanket service-role block is prohibited.
- Authenticated session/RLS paths: project analytics, project listing/detail, live-editor version reads, support ticket creation/read, and selected project routes.
- Internal admin APIs use a separate `requireAdmin()` allowlist and service-role access; they require an explicit staff-authorization classification, not the end-user lifecycle guard.
- Public contact intake is not a Principal operation and must not be blocked by account closure.

The route inventory is a source snapshot, not proof of runtime deployment. Before code, every route must be assigned an explicit operation class and tested. Any service-role route with mixed user/system semantics must be split or guarded at the operation boundary.


## 13. Authenticated mutation and API classification snapshot

This section is based on source inspection of migrations 001–020 and all 25 API route files discovered in the repository tree at the design baseline.

### 13.1 Direct authenticated RLS/DML paths

The migrations establish user-facing policies/privileges on these important paths:
- `profiles`: own-row update remains allowed, but column privileges are restricted to `full_name` and `phone`;
- `projects`: own-row read and insert policy; migration 008 removed general update and grants only selected insert columns;
- `project_versions`: own-project read/insert/update policies exist;
- `analytics_events`: own-project read/insert policies exist;
- `support_tickets`: own-ticket read/insert policies exist;
- `user_wallets`: original update policy is dropped in migration 008;
- `payments`: user insert policy is dropped and INSERT/UPDATE revoked in migration 008;
- `support_tickets`: broad INSERT/UPDATE revoked, then limited INSERT columns granted;
- `partner_codes`, consent evidence/intent tables, payment_refunds, contact intake limiter and project-version receipts are not client-writable under their explicit grants/revokes.

Restrictive lifecycle policies must be added only after checking the final effective privilege and policy set, not merely the first migration that created a policy. Restrictive policies should cover actual authenticated mutating commands and must not broaden any existing access.

### 13.2 API operation classification

| API route | Observed behavior | Lifecycle treatment |
|---|---|---|
| `/api/partner/claim` | Authenticated service-role insert into referral relation | Block when Principal is closure_requested |
| `/api/partner/stats` | GET may create partner code | Treat as mutation; block or refactor to read-only |
| `/api/wallet/balance` | GET may create wallet if missing | Remove GET side effect; missing wallet is integrity error |
| `/api/wallet/transactions` | Service-role read | Read allowed |
| `/api/wallet/topup` | User-originated payment intent and provider create | Block before any DB/provider side effect |
| `/api/yookassa/create-payment` | User-originated payment creation | Block before any DB/provider side effect |
| `/api/yookassa/refund` | User-originated refund request and provider call | Block for closure_requested; obligation resolution must use trusted reviewed path |
| `/api/yookassa/webhook` | Provider-originated payment/refund settlement | Explicitly allowlisted; must continue settlement for existing obligations |
| `/api/notifications/welcome` | Authenticated notification delivery record and provider sends | Block after closure request |
| `/api/support` POST | User-originated support ticket creation | Block general ticket mutation; closure request itself remains available through dedicated RPC |
| `/api/support` GET | User-owned support reads | Read allowed |
| `/api/projects/list`, `/api/projects/[id]`, analytics and Live Editor versions | Authenticated reads | Read allowed under existing ownership rules |
| `/api/projects/create`, `/api/orchestrator/provision` | Currently return 503; provisioning unavailable | Remain unavailable; guard still required if later enabled |
| `/api/investor/stats`, `/api/white-label/stats` | Authenticated service-role reads | Read allowed; no write path observed in current handlers |
| Internal `/api/admin/*` | `requireAdmin()`; service-role admin operations, including task creation | Separate staff authorization; not governed as the requesting end-user's operation |
| Web `/api/contacts` | Public contact intake, no Principal requirement | Unaffected by account closure |

### 13.3 Financial webhook exception contract

A global "deny service_role when Principal is closure_requested" rule would be incorrect. The YooKassa webhook must continue to:
- reconcile an already-created payment;
- settle an already-created refund;
- update canonical payment/refund state and ledger through the existing trusted RPCs.

It must not be used as a general bypass for new user-originated transactions. Webhook identity is provider/system identity, verified by the existing provider verification path. The route must remain restricted to its current payment/refund settlement functions and validated provider payloads.

### 13.4 Implementation consequence

The implementation requires two independent gates:
1. **Database gate** for authenticated direct writes, implemented as additive restrictive RLS policies on the actual mutating user tables after final grants/policies are verified.
2. **Server gate** for service-role-backed user routes, requiring a verified session Principal and a database lookup of canonical lifecycle state before side effects.

The server gate must accept an explicit operation class (user mutation vs trusted provider webhook vs separately authorized admin). It must not expose a generic "skip closure check" boolean to untrusted callers. Prefer separate guard functions or route-level wrappers with narrow call sites.

The inventory above is a repository source snapshot. It does not establish production route deployment, provider webhook configuration, live RLS catalog or external authorization settings.


## 14. WP-13A implementation snapshot

Implementation is now present on the working branch; acceptance remains gated on the complete CI run.

### Database migration 021

`supabase/migrations/021_account_closure_foundation.sql` adds:
- `principal_lifecycle`, backfilled for existing Auth Principals and initialized by a separate Auth INSERT trigger;
- `account_closure_requests`, one open request per Principal, immutable identity and controlled requested→withdrawn transition;
- append-only `account_closure_events`;
- authenticated self-read policies, server-role lifecycle SELECT, and narrowly granted self-service request/withdraw RPCs;
- `ON DELETE RESTRICT` from lifecycle to Auth Principal;
- restrictive authenticated write policies on profiles, projects, project_versions, analytics_events and support_tickets while preserving SELECT policies.

The database functions derive the actor from `auth.uid()`. No caller-supplied Principal, state, actor or timestamp is accepted. Request creation locks the lifecycle row, making same-key replay idempotent and concurrent open requests mutually exclusive.

### Application integration

- `GET/POST /api/account/closure`: authenticated status/read, request and withdrawal endpoint; calls the authenticated session RPC, never a service-role write.
- `apps/portal/src/app/dashboard/settings/page.tsx`: user-facing request and withdrawal controls with explicit confirmation and state display.
- `apps/portal/src/lib/principal-lifecycle.ts`: server-only, fail-closed lifecycle lookup for service-role-backed user operations.
- Guarded user-originated service-role mutations: partner claim, partner-code creation, welcome notification, wallet top-up and subscription payment creation.
- Wallet balance GET no longer creates a wallet as a read side effect; missing wallet returns 503.
- Direct authenticated project/version/analytics/support/profile writes are gated by restrictive RLS.
- YooKassa webhook settlement remains unguarded by the end-user lifecycle check so existing obligations continue to settle. The admin refund route remains under its separate admin authorization path.

### Regression tests

- `supabase/tests/account_closure_foundation.sql`: registration trigger compatibility, lifecycle row creation, explicit confirmation, same-key idempotency, duplicate-open conflict, self-only withdrawal, read preservation, blocked direct writes, restoration after withdrawal, Auth deletion RESTRICT and unchanged wallet/ledger/project/consent evidence.
- `apps/portal/src/lib/principal-lifecycle.test.ts`: active allow, closure pending deny and missing-state fail-closed.
- CI invokes the SQL test after trusted registration fixtures.

### Boundaries still not implemented

- No Auth session revocation, no final `closed` transition, no deletion/anonymization/purge, no legal retention schedule, no project transfer, no settlement automation and no admin-review UI.
- No live Supabase deployment or external provider configuration change.
- The FK barrier is only present in the repository migration until separately deployed and verified.

## 15. WP-13A acceptance

**Status: implementation and CI acceptance complete.**

- Tested code HEAD: `5db93a0a8fbfff39aba6bacade64e64da60bb953`.
- CI run: [50395730167](https://github.com/Kostya513/starttechpro/actions/runs/50395730167) — success.
- Database job: migrations 001–021, audit/RPC/consent checks, account-closure security and integrity suite, payment/refund lifecycle, wallet/refund concurrency, project-version atomicity and concurrency — all passed.
- Application job: TypeScript, unit tests, lint and production build — all passed.

The accepted scope is repository implementation plus disposable PostgreSQL/CI verification. It does not include deployment of migration 021 to a live Supabase project, external Auth configuration, session revocation, legal retention decisions, final closure, erasure or purge.
