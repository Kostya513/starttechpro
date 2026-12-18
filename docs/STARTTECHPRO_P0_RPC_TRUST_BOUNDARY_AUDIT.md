# StartTechPro — P0 RPC trust-boundary audit

Version: 1.0  
Date: 18.12.2026  
Status: WP-11 implemented and accepted; CI run #50384573651 passed  
Branch: `connector/architecture-foundation`  
Audit baseline: source code at `bc7344101c6117860d736d2a4c47ad7626c2bf05` (WP-10 verified); documentation-only WP-10 acceptance commit follows.

## 1. Purpose and scope

Review the PostgreSQL RPC trust boundaries for:

- `public.track_event(...)`, originally created in `supabase/migrations/005_analytics.sql`;
- `public.get_next_version_number(uuid)`, originally created in `supabase/migrations/004_project_versions.sql`.

The audit covers the original definitions, later migrations 006–018, repository application call sites, service-client context, and existing SQL/CI test conventions.

No migration, runtime code, database, RLS policy, provider, or external environment was changed during this audit.

## 2. Findings — track_event

### Existing definition

Signature:

```sql
public.track_event(
  uuid,
  uuid,
  public.analytics_event_type,
  text,
  jsonb,
  text,
  text,
  text
) RETURNS uuid
```

The original function is declared `SECURITY DEFINER`, has no pinned `search_path`, and inserts into unqualified `analytics_events`.

### Trust-boundary defects

1. No explicit `REVOKE EXECUTE` exists in the original definition or in migrations 006–018.
2. PostgreSQL's default function privilege grants EXECUTE to `PUBLIC`; absent a later revoke, the function can be invoked by client-facing database roles.
3. The function accepts caller-supplied `project_id`, `user_id`, event type/name, arbitrary JSON metadata, IP address, user-agent and session ID.
4. As a definer function it bypasses ordinary caller RLS checks. A client-role caller could therefore attempt to write analytics events with forged attribution or arbitrary payloads.
5. The function body relies on name resolution through the ambient search path.

### Repository call-site findings

- No application RPC call to `track_event` was found in the inspected repository source.
- `apps/internal/src/lib/analytics.ts::trackEvent` is a different TypeScript helper. It writes directly to `analytics_events` through the server-side service client; it does not call the SQL RPC.
- The Portal analytics API inspected here reads analytics data; it does not invoke this RPC.
- Migrations 006–018 do not redefine the function or add an execution ACL.

The SQL RPC is therefore retained legacy surface, not a currently observed application write path. The proposed fix must not silently redirect the existing TypeScript helper through it or change analytics event semantics.

## 3. Findings — get_next_version_number

### Existing definition

Signature:

```sql
public.get_next_version_number(uuid) RETURNS integer
```

The original function is declared `SECURITY DEFINER`, has no pinned `search_path`, and reads the unqualified `project_versions` table. No explicit execution ACL was found in migrations 004–018.

### Trust-boundary and correctness findings

1. Default PUBLIC EXECUTE makes the function callable by client-facing roles unless access is explicitly revoked.
2. The function accepts an arbitrary project UUID and bypasses ordinary RLS in its current definer context.
3. The function reveals the next version number for the supplied project, even where the caller has no project access.
4. The observed application caller is `packages/orchestrator/src/live-editor.ts::getNextVersionNumber`, which uses `createServiceClient()` backed by the server-only service-role credential.
5. The helper is called by `createCommit` and `rollbackToCommit`; the inspected Portal versions route only reads version history.
6. The function computes `MAX(version_number) + 1`. The subsequent insert occurs in a separate database request, so the allocation is not atomic with insertion. The existing `UNIQUE(project_id, version_number)` constraint prevents duplicate persisted version numbers but does not prevent a concurrent insert from failing.
7. The TypeScript helper currently ignores the Supabase RPC `error` field and falls back to `Date.now()` when no data is returned. This can create an anomalous version number instead of failing closed.

The concurrency/allocation lifecycle is a separate correctness concern. It should not be falsely described as solved by changing function ACLs or execution security. An atomic create-version command requires its own design and compatibility tests.

## 4. Proposed architecture decision

### Decision A — remove unnecessary definer privilege

Redefine both functions as `SECURITY INVOKER` and pin:

```sql
SET search_path = pg_catalog, pg_temp
```

Use fully qualified object references:

- `public.analytics_events`
- `public.project_versions`
- `public.analytics_event_type`

This removes the unnecessary privilege elevation while retaining the existing function signatures.

### Decision B — explicit server-only execution

For each exact function signature:

- `REVOKE ALL ... FROM PUBLIC, anon, authenticated`;
- `GRANT EXECUTE ... TO service_role`.

The service-role credential remains server-only. No browser route or client-side code may receive it.

### Decision C — preserve application contracts

- Keep the `track_event` signature and current analytics write path unchanged. Do not add a new caller.
- Keep the `get_next_version_number(uuid)` signature and return type unchanged.
- Change the Live Editor helper to fail closed when the RPC returns an error, null or invalid version number; do not substitute a timestamp.
- Do not redesign the financial domain or project ownership model.

## 5. Proposed implementation work package WP-11

1. Add forward-only migration `019_rpc_trust_boundary_hardening.sql`.
2. Recreate both RPCs as invoker functions with pinned search path and schema-qualified references.
3. Explicitly revoke client/public execution and grant only to `service_role`.
4. Add `supabase/tests/rpc_trust_boundary_security.sql` to verify:
   - `anon` and `authenticated` cannot execute either function;
   - `service_role` can execute both;
   - both functions are invoker-security functions;
   - both have the expected pinned search path;
   - function definitions reference schema-qualified tables;
   - a trusted service-role analytics event write succeeds inside a rolled-back test transaction;
   - a trusted service-role version-number call succeeds.
5. Add the SQL test to CI after migration application.
6. Update `packages/orchestrator/src/live-editor.ts` so version allocation errors cannot fall back to `Date.now()`; preserve the existing success path.
7. Add focused regression tests for fail-closed version allocation, without enabling provisioning or production deployment.

## 6. Explicit non-goals and residual risks

- No switch from the current direct analytics insert to `track_event`.
- No client-side execution grant.
- No new analytics metadata schema or event allowlist in this package; those require a separate application contract and compatibility audit.
- No change to project/account/workspace ownership or tenant model.
- No atomic version-create redesign in WP-11. The separate allocation/insert race remains documented and should be addressed in a subsequent work package by an atomic database command with idempotency and concurrency tests.
- No live Supabase catalog inspection or deployment. CI validates repository migrations in a disposable PostgreSQL environment only.
- No production data, provider, billing, or external service access.

## 7. Acceptance gates

WP-11 may be accepted only when:

1. The additive migration applies after migrations 001–018 in CI.
2. SQL security tests pass for both functions and all relevant roles.
3. TypeScript validation, unit tests, lint and production build pass.
4. Existing Live Editor tests and project/version behavior remain compatible.
5. The exact final implementation commit is green in both CI jobs.

**Audit disposition:** both RPC trust boundaries had concrete repository-level exposure. The additive WP-11 remediation is now implemented on `connector/architecture-foundation` in migration `019_rpc_trust_boundary_hardening.sql`, with matching SQL and Live Editor regression tests and a CI step. The implementation preserves the existing StartTechPro domains and contracts. Both CI jobs passed on the exact implementation HEAD `a7fe05195090ea6a76c63e2671556928f0498b0c` in run [#50384573651](https://github.com/Kostya513/starttechpro/actions/runs/50384573651), including TypeScript validation, unit tests, lint, production build, migrations 001–019 and the RPC trust-boundary SQL test. WP-11 is accepted and CI-verified; migration 019 has not been deployed to live Supabase. The `MAX + 1` allocation/insert race remains an explicit follow-up.


## 8. WP-11 implementation and acceptance record

- Migration: `supabase/migrations/019_rpc_trust_boundary_hardening.sql`.
- Live Editor fail-closed handling and focused regression tests were added.
- SQL trust-boundary test was integrated into CI.
- Exact implementation HEAD: `a7fe05195090ea6a76c63e2671556928f0498b0c`.
- GitHub Actions run [#50384573651](https://github.com/Kostya513/starttechpro/actions/runs/50384573651): both validation and PostgreSQL jobs completed successfully.
- The subsequent branch HEAD `5247cef238e54d0eff6c2cfdc580b55f52808180` only updated documentation.
- **Disposition:** WP-11 accepted and CI-verified. No live Supabase deployment or external service operation occurred.

## 9. Follow-up

The separate `MAX(version_number) + 1` request followed by an independent insert remains a concurrency race. The accepted WP-11 changes intentionally did not claim to solve it. The proposed follow-up is documented as WP-12 in `docs/STARTTECHPRO_P0_REMEDIATION_ENGINEERING_PLAN.md`; implementation requires separate architectural approval.