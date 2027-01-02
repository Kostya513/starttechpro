# WP-17.2A.29 — Cross-App Execution, Storage and Realtime Boundary Audit

**Status:** SOURCE-LEVEL INVENTORY RECORDED — EXECUTION REMAINS SIMULATION / FAIL-CLOSED; DEPLOYED PRIVILEGE RECONCILIATION OPEN  
**Branch:** `connector/architecture-foundation`  
**Audited HEAD:** `66c773bfaa81d03ce9e4369acd2aa9a8c321d13a`  
**Scope:** checked-in source tree, application API route inventory outside Portal/Internal, Orchestrator execution and maintainer modules, and migration-defined storage/realtime/privilege boundaries.  
**Relationship:** supplements WP-17.2A.27 and WP-17.2A.28. It does not claim a complete audit of deployed database grants, server-action semantics, gateway configuration or runtime infrastructure.

## 1. Purpose and method

The prior WP-17.2A.28 inventory covered all 25 route handlers under Portal and Internal. This audit widens the view to the public Web app and the existing Orchestrator package, then records what can and cannot be established about scheduled/background execution, object storage and realtime.

The recursive Git tree at the audited HEAD was complete (not truncated) and contained 447 entries. The source tree contains 23 checked-in SQL migrations (001–023) and the application/package source files enumerated in the repository tree. A path-level inventory found:
- one additional Web API handler: `apps/web/src/app/api/contacts/route.ts`;
- one auth callback handler: `apps/portal/src/app/auth/callback/route.ts`;
- no separately named worker, scheduler, cron, queue-consumer or storage/realtime implementation files in the tree;
- no migration file specifically dedicated to Storage buckets or realtime publication setup.

A filename/path inventory is not proof that a feature is absent from every source file or from deployed infrastructure. In particular, server-action directives can occur inside ordinary `.ts`/`.tsx` files, and database grants/publications may exist in deployed state outside checked-in migrations. These limits are explicit below.

## 2. Additional application HTTP boundaries

### 2.1 Public Web contact intake

File: `apps/web/src/app/api/contacts/route.ts`  
Blob SHA: `53ba6ba5f81076c050a55a334bf7d001e2283c1e`

Observed POST controls:
- production endpoint returns 503 unless `ENABLE_CONTACT_INTAKE=true`;
- a populated honeypot `website` field returns a success-shaped response without inserting;
- name, email, phone and message lengths are bounded; email format is checked;
- privacy acceptance must be explicitly true;
- a keyed HMAC of the forwarded IP value is passed to `consume_contact_intake_slot`;
- the rate-limit RPC is server-only in migration 011 and uses a database-backed bounded window;
- insertion uses a service-role client and stores contact details plus privacy-consent metadata.

The handler does not visibly validate an Origin header. This is a security-owner review item, not a proven CSRF finding; the endpoint is a public intake form and the effective deployment/browser controls are not established by source inspection.

Migration 007 creates an RLS policy named `Anyone can insert contact requests` with `WITH CHECK (true)`. An RLS policy alone does not grant table privileges. Migration 007 does not itself show an explicit revoke/grant statement for anonymous insertion on this table. Therefore, whether anonymous direct table insertion is actually possible depends on effective SQL grants/default privileges and deployed state. Do not infer either exposure or safety from the policy text alone. Reconcile this through the authorized sanitized deployed-catalog export required by WP-17.2A.8.

### 2.2 Portal auth callback

File: `apps/portal/src/app/auth/callback/route.ts`  
Blob SHA: `e7ca9d923386b5556ffaafb4280229fab5c6f9cc`

The callback exchanges the supplied authorization code for a session and redirects to a `next` query parameter defaulting to `/dashboard`. This audit records redirect construction for a dedicated redirect-target review; it does not claim an exploitable open redirect based only on string concatenation. The allowed destination policy and browser URL parsing behavior should be tested explicitly before any change.

### 2.3 Coverage correction

The count of 25 in WP-17.2A.28 remains correct for its declared Portal and Internal API scope. It must not be described as the entire repository API inventory. The additional Web contact handler makes at least 26 application API route handlers across Web, Portal and Internal; the Portal auth callback is an additional route handler but is not under the `/api/` path.

## 3. Orchestrator execution and maintainer boundary

### 3.1 In-memory AgentOrchestrator

File: `packages/orchestrator/src/orchestrator.ts`  
Blob SHA: `ee097562d4cf681b29a7e29dcc7c230b04dcad76`

Observed:
- orchestrator state is held in a process-local class instance and exported singleton;
- chain, current step, agent states and Maps for short/long-term memory are in memory;
- `startProduction` creates an in-memory chain and marks state running;
- `executeNextStep` invokes `callAgent`, then updates in-memory step and agent states;
- the agent call is explicitly simulation-only; production throws because the LLM provider is not configured;
- human review pauses only for selected agent roles (Architect and Designer) in this legacy demonstration flow;
- there is no visible durable Task/Plan/Step/Attempt store, lease/fencing, cross-process recovery, approval evidence verification, one-time execution claim, independent effect verifier or append-only execution event stream in this module.

This is a legacy in-memory demonstration orchestrator, not the CONNECTOR Durable Task Runtime. It must not be used as evidence that WP-17.2B/C or trusted local execution already exists.

### 3.2 Agent Maintainer is not a production worker

File: `packages/orchestrator/src/maintainer.ts`  
Blob SHA: `4f351821655926c0ad9c641d4aa6739f690e9f98`

Observed:
- production health check reports degraded because a monitoring provider is not configured;
- production balance monitor returns zero counts and does not query or mutate wallets;
- production auto-recovery returns `no_action` and requires manual intervention;
- production weekly report returns zero/empty metrics;
- production improvement suggestions return an empty list;
- production backup returns unsuccessful/unavailable;
- non-production branches use static sample metrics and log-only simulated recovery/backup behavior.

No actual scheduler, recurring trigger, queue consumer, retry worker or durable incident processor was found by the path inventory. The module exports functions, but no production background execution mechanism is demonstrated by these files.

### 3.3 Provisioning remains fail-closed

File: `packages/orchestrator/src/provisioner.ts`  
Blob SHA: `142d9a511b8562fa8200c233fcea7d60e91ac80c`

Observed:
- `simulateProvisionProject` is descriptive only and declares no infrastructure or financial operation;
- `provisionProject` returns failure and explicitly does not perform external actions;
- `deprovisionProject` returns false because provider deletion and reconciliation are not implemented;
- `checkProvisionStatus` can read project metadata through a service-role client but does not establish a provisioning worker or execution authority.

The existence of provider interface types in `packages/orchestrator/src/interfaces.ts` is not evidence of connected provider adapters. The current production boundary remains fail-closed.

## 4. Storage and realtime findings

### 4.1 Checked-in migration and path inventory

The checked-in tree contains migrations 001–023, but no dedicated migration file for Storage bucket creation, `storage.objects` RLS policies, realtime publication membership or replica identity configuration was identified by the migration/path inventory.

No standalone storage or realtime source module was found by the path inventory. This does not establish that no deployed bucket, policy, publication or externally managed configuration exists.

### 4.2 Implications

- No generic CONNECTOR artifact/file access contract can be inferred from existing application upload/storage code in this audited tree.
- No realtime channel authorization contract or tenant-scope model can be claimed from the checked-in files inspected here.
- The future Artifact and Device evidence domains need explicit classification, scope, retention, access purpose, download/export and audit contracts before trusted execution depends on them.
- Any future Storage or realtime implementation must be additive and must not be assumed to inherit Account/Workspace access automatically.
- The deployed catalog gate must include relevant object-storage schema/table grants, RLS policies, buckets and realtime publication metadata if those capabilities are present in the deployed environment.

## 5. Migration-level privilege and RLS observations

The following are source-grounded observations, not a substitute for the complete deployed-catalog reconciliation.

1. **Legacy Principal ownership:** migration 001 establishes Principal-keyed wallets, transactions and projects with user-scoped RLS policies. It initially contains a user wallet UPDATE policy; migration 008 drops that policy and revokes direct authenticated wallet update access. This illustrates why historical migration text must be interpreted cumulatively, not in isolation.
2. **Project mutation narrowing:** migration 008 drops the broad user project UPDATE policy, revokes direct INSERT/UPDATE table privileges from authenticated, and grants INSERT only on selected project columns. Lifecycle/deployment/billing fields are server-managed.
3. **Payment and support boundaries:** migration 008 removes browser payment INSERT/UPDATE privileges and narrows support-ticket INSERT columns. Payment processing RPCs are server-only and execute through service_role.
4. **Admin tables:** migration 006 enables RLS on tasks, agent executions and audit logs and defines service-role policies. The API-level admin guard and service-role client still require purpose and field minimization; RLS does not replace application authorization for service-role operations.
5. **Public contact intake:** migration 007 has a permissive INSERT policy for contact requests. Effective role grants remain unverified; migration 011 separately restricts the rate-limit table and RPC to service_role.
6. **Partner code and notification receipts:** migration 009 revokes all table privileges from PUBLIC/anon/authenticated for partner_codes. Migration 010 revokes all from those roles on welcome_notification_deliveries and grants service_role access.
7. **Private idempotency/receipt data:** migrations 012–016 introduce payment/refund lifecycle and receipt structures with server-side operation boundaries; exact deployed privileges still require the live catalog export.
8. **Audit and RPC hardening:** migrations 017 and 019 narrowly restrict audit logging and legacy analytics/version RPC execution; migration 019 makes `track_event` and `get_next_version_number` SECURITY INVOKER with server-only execute grants.
9. **Atomic project versions:** migration 020 makes the receipt table inaccessible to browser roles and grants server-only execution to the atomic version-creation RPC. The trigger definer is not executable directly by browser/service roles.
10. **Principal lifecycle:** migration 021 enables RLS and revokes broad table access on lifecycle/closure records, then grants scoped read access and authenticated execute on Principal-bound request/withdraw RPCs.
11. **Financial Obligation Ledger:** migration 023 enables RLS, revokes all table privileges including service_role by default, grants read to service_role and exposes narrowly scoped SECURITY DEFINER commands with explicit service_role execute grants. It remains separate from wallet money movement and is not a replacement for Financial Core.

This history shows meaningful security hardening and multiple narrowly scoped server-side boundaries. It also shows why a source-only policy list cannot establish effective access: SQL grants, default privileges, object ownership, role membership and deployed-only objects must be reconciled.

## 6. Consolidated gaps and owner-facing follow-ups

1. **EXEC-01 — Durable background execution:** identify the intended owner and eventual scheduler/queue/worker topology for CONNECTOR. No production worker is demonstrated by the audited files.
2. **EXEC-02 — Legacy Orchestrator disposition:** decide whether the in-memory AgentOrchestrator remains a demonstration/legacy surface, is wrapped by a trusted adapter, or is retired later. Do not conflate it with the durable runtime.
3. **EXEC-03 — Maintainer semantics:** separate monitoring, reporting, backup and recovery commands; define explicit permissions and human approval for any future restart, rollback, backup export or destructive recovery.
4. **API-07 — Public contact route:** verify effective anonymous table grants and Origin/CSRF posture. Preserve the current server-side validation and rate limiting.
5. **API-08 — Auth callback destination:** add a tested same-origin/allowlisted redirect-target contract before modifying redirect behavior.
6. **STORAGE-01 — Artifact and object access:** define owner, scope, classification, retention, immutable evidence rules and download/export audit before storage integration.
7. **REALTIME-01 — Subscription authorization:** define channel membership and per-resource authorization before enabling realtime for multi-tenant Account/Workspace data.
8. **CATALOG-01 — Deployed privilege reconciliation:** authorized operator export must include schema/table/sequence/function grants, default ACLs, role memberships, RLS policies, Storage objects/buckets, realtime publications and relevant extensions/configuration where present. The export must be sanitized and read-only.

These are review items, not accepted owner decisions. D-13.1–D-13.10, TR-01–TR-04, EXD-01–EXD-14 and TM-01–TM-12 remain open unless separately accepted. WP-17.2A.8 remains blocked pending the authorized sanitized deployed-catalog export.

## 7. CONNECTOR architecture implications

The audit reinforces the intended product direction:
- CORE / Policy & Security remains the common logical authority for exact-action permissions, decisions, approvals and one-time execution claims.
- Task Runtime must become durable before any autonomous production worker can be trusted.
- Orchestrator plans work; it must not itself bypass domain authorities or financial controls.
- Local Agent / Computer Use must receive typed, scoped, expiring commands and return independently verifiable evidence.
- Artifacts and device evidence require their own classification and access policies.
- Monitoring and Autonomous Evolution may propose improvements, but user approval remains required before high-impact changes, publication or deployment.
- Finance continues to authorize and settle money movement independently.

The six product directions (IT Factory, CONNECTOR Runtime, Infrastructure & Integrations, Autonomous Evolution, Digital Operations and Digital Vault) remain consistent with this architecture. This audit does not reduce the intended product to an MVP; it records why a full product needs stronger foundations than the existing demonstration modules provide.

## 8. Explicit non-actions and conclusion

No application code, SQL, DDL, migration, RLS policy, table grant, Storage bucket, realtime publication, worker, queue, scheduler, provider adapter, device integration, credential, live database or production environment was changed or accessed. No live database was queried. No owner decision was accepted on the owner's behalf. No new Supabase, Yandex, Firebase or other infrastructure connection was made. Financial Core was not modified. `ecosystem-v1` remains untouched.

**Conclusion:** the checked-in repository shows a strong set of domain-specific and historical security hardenings, but no demonstrated durable CONNECTOR worker, production maintainer, generic artifact/storage authorization or realtime tenant boundary. Existing Orchestrator behavior is in-memory/simulated and provisioning remains fail-closed. The public Web contact handler adds one route outside the previous Portal/Internal inventory; its direct anonymous table-grant posture requires deployed-catalog evidence. WP-17.2A.29 records these boundaries and follow-ups without authorizing physical runtime or infrastructure work.
