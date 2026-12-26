# WP-17.2A.10 — Policy & Security Implementation-Boundary Feasibility Audit

Status: **read-only source feasibility audit; owner decision remains open; no implementation authorization**
Branch: `connector/architecture-foundation`
Baseline HEAD before this document: `b3354595d4b72e54dc701a727692829330c67d94`
Related decision register: `docs/STARTTECHPRO_WP17_2A_9_POLICY_SECURITY_CROSS_DOMAIN_OWNER_DECISION_REGISTER.md`
Related source synthesis: §§21–23 of `docs/CONNECTOR_WP17_1_APPROVAL_ATTEMPT_PLAN_ACTIVATION_EVENT_CONTRACT_PROPOSAL.md`

## 1. Question

Can an existing checked-in application or package be identified as the canonical shared implementation owner for CONNECTOR Policy & Security, without creating a new bounded context or duplicating authority?

This audit inspects package boundaries, workspace composition and selected server-side source modules. It does not infer deployed services or external code not present in the checked-in branch.

## 2. Repository structure and dependency evidence

### 2.1 Workspace composition

Root `package.json`:
- declares npm workspaces `apps/*` and `packages/*`;
- defines Turbo tasks for build, lint, typecheck and test;
- establishes a monorepo package boundary, but does not itself define a shared application-service runtime or server composition root.

Relevant root manifest SHA: `0898fcff32e3d145a66dbd958d2401394a9e0618`.

Root `turbo.json` SHA: `e8c050c8d3d8ee3771014686614eb25d1b1f581b`. Its tasks coordinate builds and tests; they do not define runtime ownership or an authorization service.

### 2.2 Application manifests

| Source | SHA | Relevant dependencies and implications |
|---|---|---|
| `apps/portal/package.json` | `ae05e8a5479e5a738fc8e3590f4cdc68f6f7a3a9` | Depends on UI, Supabase client packages and Financial Ledger. No declared dependency on Orchestrator, Ecosystem Runtime or a shared Policy & Security package. |
| `apps/internal/package.json` | `7faa3b5e552a70af9ac00260ceb61150ea566cf1` | Depends on UI and Supabase client packages. No declared dependency on Portal server modules, Orchestrator, Ecosystem Runtime or a shared Policy & Security package. |

Both applications use local `@/*` TypeScript aliases scoped to their own `src/*` trees:
- Portal tsconfig SHA: `5052ed1704b55ae75da01c5aa6a9ee2fca04d497`;
- Internal tsconfig SHA: `5052ed1704b55ae75da01c5aa6a9ee2fca04d497`.

This does not establish a shared server module contract between the applications. A module under Portal's `src/lib` is not automatically a shared authority for Internal, and vice versa.

### 2.3 Existing package boundaries

| Package | SHA | Actual responsibility and limitation |
|---|---|---|
| `packages/orchestrator` manifest | `fab4de862f4eca7eccbd04baaf59efa42b3bed2f` | Legacy orchestration/provisioning/billing package; depends on Supabase client and Zod. It is not established as shared Policy & Security authority. |
| `packages/orchestrator/src/index.ts` | `f6ba2963010a4cab3ef4ed8160ee4ff034f91460` | Exports legacy agents, orchestrator, billing, provisioner, domain, hosting, maintainer and live-editor modules. It does not export an authoritative PermissionGrant/PolicyDecision/Approval service. |
| `packages/ecosystem-runtime` manifest | `6bf840065b045bba9f60a1fbf6c7fe9b2b261665` | Pure domain package with no runtime dependencies. Its existing boundary is Task/Plan/Step/Attempt/Event primitives, not policy ownership. |
| `packages/ecosystem-runtime/src/index.ts` | `f9c139c57ead441f5d4fd71e917770079fe5f242` | Exports pure runtime primitives and canonical TaskEvent contracts; no Approval aggregate, policy resolver or trusted application adapter. |
| `packages/financial-ledger` manifest | `bf57ba0ddcb32117ff3ee46bd62a9fe74db77b12` | Finance-owned trusted server-side ledger orchestration; must not become generic CONNECTOR authorization. |
| `packages/financial-ledger/src/index.ts` | `4d0cd3828dda6673a1c876e779f700dc6a514c12` | Exports financial contracts, policy evidence rows, service and registry only. |
| `packages/financial-engine` manifest | `eaffc436133043ffc520f2b7a9c2ee90f985cef1` | Deterministic side-effect-free financial calculation engine; not generic action policy. |
| `packages/financial-engine/src/index.ts` | `aafe752035c142df5ef961306881a10b40043e68` | Exports financial calculation contracts, canonical JSON, evidence and financial pricing policy. |

## 3. Existing application service candidates

### 3.1 Portal Principal lifecycle module

Source: `apps/portal/src/lib/principal-lifecycle.ts`, SHA `048f586af2d4425d77177fa17aaf1bf64604be8e`.

Observed behavior:
- marked `server-only`;
- accepts a service client and Principal ID;
- reads `principal_lifecycle` by `principal_id`;
- returns an active/inactive/unavailable gate.

This is a narrow Principal lifecycle check. It does not resolve Account/Workspace membership, capabilities, resource classification, PolicyDecision, Action Approval, execution claims, or cross-application authorization. It is not a suitable Policy & Security owner as currently implemented.

### 3.2 Internal Admin authentication module

Source: `apps/internal/src/lib/admin-auth.ts`, SHA `27af0fb039ff83e9d859dca44aca0c426a94ebae`.

Observed behavior:
- authenticates the current user through the Internal app's server client;
- checks the configured `ADMIN_EMAILS` allowlist;
- returns an admission result.

This is a legacy Internal administrative admission guard. It is not a shared action-policy service and has no Approval lifecycle, exact action binding, current policy revision or one-time execution claim.

### 3.3 Supabase server-client factories

Portal source SHA: `b600f6d8ce96f8346c17c8b3db892205a8bfb3d1`.

The Portal module provides an authenticated server client factory and a privileged service-role client factory. The latter is a sensitive credential boundary. It is not an authorization abstraction and cannot be exposed as a general capability to agents, Tasks or Local Agents.

The source was inspected as code only. No Supabase endpoint, credential, client connection or database was used.

## 4. Feasibility findings

1. **Option A — extend an existing Portal or Internal application service:** not supported by current evidence as a canonical shared owner. Each application has its own source alias and app-local server modules; neither manifest declares a common Policy & Security dependency. Selecting one app as owner would create a cross-app dependency or force policy duplication unless a deliberate extraction and dependency design were separately approved.
2. **Option A — repurpose Orchestrator:** not supported by current evidence. It is a legacy coordination/provisioning package, has a Supabase dependency, and its public exports do not establish authoritative policy/approval ownership. Adding that responsibility without explicit redesign would conflate coordination with security authority.
3. **Option A — extend Ecosystem Runtime:** rejected as an ownership fit. It is deliberately pure domain Task Runtime and must consume authorization evidence rather than own Approval or PolicyDecision.
4. **Option A — extend Financial Engine/Ledger:** rejected as an ownership fit. Their policy and evidence are Finance-specific; Finance must remain the owner of money movement, not generic CONNECTOR authorization.
5. **Option B — separately governed shared Policy & Security boundary:** architecturally plausible, but not yet approved. A shared package could define framework-neutral contracts and pure policy-domain logic; trusted persistence/application adapters would need a separately governed server-side boundary. The precise physical shape, ownership, dependency direction, persistence authority and service identity model remain undecided.
6. **Option C — another existing canonical owner:** remains possible only if further evidence identifies an actual checked-in or explicitly governed owner not covered by this audit. No such owner was identified in the inspected repository tree and sources.

## 5. Recommended disposition for D-09.1

**Recommendation for owner review:** do not designate Portal, Internal, Orchestrator, Ecosystem Runtime or Finance as the canonical Policy & Security authority in their current form.

Retain one logical Policy & Security bounded context. If no external/governed existing owner is identified, the owner should explicitly consider authorizing a separately governed shared boundary (Option B). This is a recommendation, not approval to create a package or service.

Before choosing Option B, the owner must decide:
- logical owner and accountable maintainer;
- whether the first deliverable is only framework-neutral contracts/pure domain logic or includes trusted server adapters;
- how Portal and Internal consume the same authority without importing one another's app-local code;
- how Orchestrator and Task Runtime receive only minimal trusted decisions/evidence;
- where authoritative records and concurrency-safe approval consumption live;
- how service identities, privileged credentials, audit and revocation are enforced;
- how the boundary avoids duplicate Identity, Account, Workspace, Project, Finance and Task domains.

## 6. Next decision sequence

1. Architecture owner reviews the evidence and recommendation in this audit.
2. Owner explicitly selects Option B, identifies an existing external/governed Option C owner, or rejects both and provides another boundary.
3. Only after that decision, write a narrow Policy & Security boundary contract and dependency rules.
4. Separately approve Action Intent canonicalization, Approval lifecycle, execution-authorization evidence and event semantics.
5. Keep WP-17.2A.8 blocked until the authorized sanitized deployed-catalog export is provided and reconciled.
6. Do not begin WP-17.2B persistence/schema work until prerequisite closure and separate implementation authorization.

## 7. Scope and safety

This document records a static read-only source audit. It does not authorize:
- creation of a Policy & Security package/service or Approval implementation;
- SQL/DDL, migrations, RLS, persistence, repositories or API routes;
- changes to Task Runtime, Orchestrator or Financial Core/Ledger;
- Supabase/live database connections, credentials or queries by ChatGPT;
- Yandex or other provider connections/resources;
- workers, queues, deployment or production activation.

`ecosystem-v1` remains untouched. The active branch remains `connector/architecture-foundation`.
