# WP-17.2A.26 — Existing Security Foundations Delta Audit

**Status: READ-ONLY SOURCE RECONCILIATION COMPLETE — NO NEW POLICY & SECURITY AUTHORITY IDENTIFIED**  
**Branch:** `connector/architecture-foundation`  
**Baseline HEAD:** `f6a2bee6dfbf29ba9b5d8b04454a392d4e14b6ea`  
**Scope:** reconcile existing audit-RPC hardening, legal-consent evidence, legacy RPC trust boundaries and CI coverage against the WP-17.2A.25 security-control baseline.  
**Change class:** documentation only. No source code, migration, schema, SQL execution, provider connection, database access or production operation.

## 1. Executive conclusion

The checked-in repository contains several meaningful, implemented and CI-tested security foundations that must be preserved and accurately classified:

1. The legacy audit writer RPC was hardened in migration 017 and has a dedicated privilege/search-path regression test.
2. Identity registration has a narrowly scoped, server-issued, single-use legal-consent intent and immutable legal evidence foundation in migration 018, with extensive regression tests.
3. Two legacy RPCs were hardened as server-only SECURITY INVOKER functions in migration 019 and have a dedicated trust-boundary regression test.

These controls are real and useful. They do **not** constitute the shared CONNECTOR Policy & Security authority proposed in WP-17.2A.12–.14. In particular, legal registration consent is not a generic Action Approval; the audit writer is not a cross-domain policy decision store; and no reusable Permission Grant / Policy Decision / Action Approval / Execution Claim implementation was found in this delta audit.

This is a classification correction and evidence supplement, not an acceptance of D-13 decisions and not an implementation-readiness claim.

## 2. Evidence inspected

The recursive tree at the baseline HEAD contained 444 entries and was not truncated. The branch ref resolved to the same HEAD before this audit.

| Artifact | Blob SHA | Verified role |
|---|---|---|
| `supabase/migrations/017_audit_log_rpc_hardening.sql` | `ec20d3f795ed514387a8111dcdb9b443c15a812c` | Server-only audit writer RPC hardening |
| `supabase/tests/audit_log_security.sql` | `00b8b578e04bb5a6bce1eb2260499e6ed5c188b7` | Audit RPC privilege and search_path regression test |
| `supabase/migrations/018_identity_trust_consent_foundation.sql` | `76f091b97a7435636b7f93979d1099026294bf57` | Legal document, consent policy, intent and event foundation |
| `supabase/tests/consent_evidence_security.sql` | `e5070877be5b423b074918ca9f2aa60b224f74e5` | Consent replay, binding, immutability and fail-closed registration tests |
| `supabase/migrations/019_rpc_trust_boundary_hardening.sql` | `fd57b5af1d349a87d5d387a59377fd96400f3989` | Analytics/version RPC trust-boundary hardening |
| `supabase/tests/rpc_trust_boundary_security.sql` | `6a95f64f3a985e57de6ae6b254fd59375419fb39` | RPC ACL, execution mode and search_path regression test |
| `.github/workflows/ci.yml` | `2d8970bf55a54430b97727920069eeb22df25ae4` | Confirms these security suites are invoked by database-migration CI |

## 3. Audit RPC finding — earlier warning superseded by checked-in hardening

The historical `docs/CONNECTOR_DOMAIN_API_SECURITY_AUDIT.md` (§4.4) identified the original audit writer as a hardening candidate because the then-reviewed migration did not show explicit PUBLIC/client revocation and safe search_path pinning.

That finding must now be read together with migration 017:

- `public.log_audit_event(...)` remains SECURITY DEFINER for trusted server-side compatibility.
- Its search_path is pinned to `pg_catalog, pg_temp`.
- EXECUTE is revoked from PUBLIC, anon and authenticated.
- EXECUTE is granted only to `service_role`.
- The function uses a schema-qualified `public.audit_logs` target.

The dedicated `audit_log_security.sql` test asserts that anon/authenticated cannot execute the function, service_role can execute it, the safe search_path is present, and the implementation targets the schema-qualified audit table. CI invokes this test after applying migrations.

**Disposition:** the narrow RPC privilege/search_path hardening gap documented in the older audit is addressed in checked-in migrations and has regression coverage. Do not repeat it as an unremediated current source finding.

**Remaining limitation:** the RPC accepts a `p_user_id` parameter and is callable by the trusted service role. This audit does not establish that every application caller derives actor attribution from a verified request context, nor does it establish end-to-end audit correlation, tamper-evident history, retention, cross-domain reconstruction or Policy & Security ownership. The function is a protected legacy audit writer, not a universal policy authority.

## 4. Legal consent evidence — real but narrowly scoped

Migration 018 defines:

- versioned legal-document records with immutable content identity after approval;
- configured purpose policies;
- short-lived consent intents bound to normalized email and flow;
- hashed one-time tokens rather than stored raw bearer tokens;
- immutable intent-item snapshots tied to exact policy/document revisions;
- append-only consent evidence events;
- fail-closed registration when a valid server-issued intent or approved legal policy is absent;
- locked intent consumption and checks for expiry, replay, email mismatch and document/policy mismatch.

The regression suite checks, among other cases:

- forged legacy client metadata cannot create an account;
- registration fails when no legal policy is configured;
- successful consent uses the exact policy/document snapshot;
- the one-time token is scrubbed from Auth metadata and cannot be replayed;
- email mismatch, document mismatch and expired intent are rejected;
- immutable evidence cannot be rewritten.

The CI workflow explicitly runs `supabase/tests/consent_evidence_security.sql`.

**Correct domain classification:** this is an Identity / legal-compliance registration-consent mechanism. It records a person's legal choices for a defined registration flow and exact document revisions.

It is **not** a generic CONNECTOR Action Approval:
- it does not approve arbitrary bounded actions;
- it does not bind a decision to an Action Intent digest, Task/Step/Plan or executor;
- it does not implement approver eligibility or separation of duties for consequential operations;
- it does not create a Policy Decision;
- it does not issue a trusted one-time execution claim for a device or worker.

Do not reuse `consent_intents` or `consent_events` as the missing Action Approval or Execution Claim authority.

## 5. Legacy RPC trust boundary — implemented adjacent control

Migration 019 converts `track_event` and `get_next_version_number` to SECURITY INVOKER, pins search_path to `pg_catalog, pg_temp`, revokes EXECUTE from PUBLIC/anon/authenticated, and grants EXECUTE to service_role.

The corresponding test asserts those privileges and execution properties, verifies schema-qualified table references, and exercises the RPCs under service_role. The CI workflow explicitly runs `supabase/tests/rpc_trust_boundary_security.sql`.

This is good evidence of narrow legacy RPC hardening. It does not create a CONNECTOR command authorization boundary or establish the trusted executor/service identity protocol required by D-13.7 and EXD decisions.

## 6. Reconciled capability classification

| Capability / evidence | Current classification | What it does not prove |
|---|---|---|
| Audit writer RPC hardening | Implemented + directly tested legacy security control | Common Policy & Security ownership; actor provenance for every caller; cross-domain reconstruction |
| Legal registration consent | Implemented + directly tested, domain-specific immutable legal evidence | Generic Action Approval, Permission Grant, Policy Decision or Execution Claim |
| Analytics/version RPC hardening | Implemented + directly tested legacy RPC trust boundary | Authenticated CONNECTOR executor identity or action-scoped dispatch |
| Existing Admin audit-log read route | Legacy read surface | Append-only global audit authority or complete causality across policy, task and executor |
| WP-17.1 pure Task/Plan/Step/Attempt domain | Implemented + unit tested pure domain primitives | Durable persistence, approval verification, leases, outbox or crash recovery |
| Shared Policy & Security records | No reusable implementation identified in this audit | D-13.1–D-13.10 remain owner decisions and implementation prerequisites |
| Trusted Local Agent / Computer Use authorization | No implementation identified in this audit | EXD-01–EXD-14 remain open |

## 7. Effect on WP-17.2A.25 and prior findings

This delta **does not invalidate** WP-17.2A.25's central conclusion: the repository has useful pure-domain and legacy security primitives but no demonstrated durable, authenticated, policy-authorized, device-bound CONNECTOR execution control plane.

It sharpens two classifications:

1. The legacy audit RPC's narrow ACL/search_path hardening is implemented and tested; the earlier source-audit warning is historical and superseded by migration 017.
2. Legal consent evidence is a mature, tested, domain-specific pattern for immutable intent and one-time consumption, but it must not be promoted into generic action approval or execution authorization.

The next Policy & Security design must reuse sound principles (immutable facts, exact binding, single-use consumption, trusted server boundary, fail-closed behavior) without reusing the wrong domain records or creating duplicate authorities.

## 8. Decisions and gates remain unchanged

No owner decision is accepted by this audit. The following remain open or blocked:

- D-13.1—D-13.10: OPEN.
- D-13.11 / WP-17.2A.8: BLOCKED pending the authorized sanitized deployed-catalog export.
- TR-01—TR-04: OPEN.
- EXD-01—EXD-14: OPEN.
- TM-01—TM-12: OPEN.
- AV-33—AV-40: proposed test requirements, not executed tests.
- WP-17.2B: BLOCKED pending prerequisites and separate implementation authorization.

No SQL/DDL, schema, migration, application/runtime code, worker, queue, outbox, lease, device pairing, provider connection or production activation is authorized by this document. Financial Core/Ledger boundaries and `ecosystem-v1` remain untouched.

## 9. Next evidence-based sequence

1. Preserve the legacy audit, consent and RPC hardening controls; do not duplicate them.
2. Obtain explicit owner dispositions for D-13.1—D-13.10 and TR-01—TR-04.
3. Define how the future Policy & Security authority references Identity, Account/Workspace, Project, Task Runtime and Finance facts without owning those domains.
4. Keep WP-17.2A.8 blocked until the authorized operator supplies the sanitized deployed-catalog export.
5. Reconcile all accepted logical contracts and prerequisites before preparing a separate WP-17.2B implementation proposal.
