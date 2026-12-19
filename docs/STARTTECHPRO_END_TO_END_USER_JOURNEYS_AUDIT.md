# StartTechPro — end-to-end user journeys and business lifecycle audit

**Дата:** 18 декабря 2026 г.  
**Репозиторий:** `Kostya513/starttechpro`  
**Ветка:** `connector/architecture-foundation`  
**Baseline:** HEAD `57a4d4a6490c2689d658623bccf0f136b161c7eb` before this document.  
**Scope:** public Web, Portal, Internal UI, representative API routes, migrations and prior domain/security audits.  
**Status:** repository evidence and target-state recommendations. No application code, SQL, external infrastructure or user data changed.

---

## 1. Executive conclusion

StartTechPro currently presents and partially operates as a project-based digital studio with:
- a public marketing/product surface;
- a customer Portal with authentication, profile, project listing, wallet/transaction history and support;
- an Internal operations surface with users, operational tasks, audit history and agent-execution history;
- a meaningful Billing domain with payment/refund/subscription data structures and provider integration code, deliberately gated for self-service production use.

It does **not yet** demonstrate one complete, automated customer lifecycle from public interest through qualification, offer/contract, project delivery, acceptance, support and repeat business. Several front-end pages describe a capability but route the user to a contact/consultation step. Several backend capabilities exist but are gated. Some dashboard sections are placeholders or informational pages rather than functioning self-service products.

The architecture should therefore preserve the current **human-led, project-based service delivery model** as the first-class business lifecycle, while introducing CONNECTOR as a shared intelligence/execution capability inside StartTechPro. Do not assume a subscription SaaS model is the primary operating model simply because wallet/subscription/payment tables and pages exist.

### Evidence classification used here

- **Implemented in repository** — code/schema exists.
- **Operationally gated** — code exists but a feature flag or production guard prevents use.
- **Partial** — some stages work, but the full business lifecycle is not represented.
- **Presentation only** — UI/marketing copy exists without a corresponding end-to-end operational flow.
- **Designed** — documented target, not a working feature.
- **Unknown** — cannot be established from source inspection; needs runtime, business or legal evidence.

No source-only status is equivalent to production verification.

## 2. Current surfaces and their actual roles

| Surface | Current responsibility | Evidence | Status |
|---|---|---|---|
| Public Web | Brand, service direction, concept/project pages, pricing explanation, contact/partner entry points | `apps/web/src/app/*` | Implemented presentation; some intake gated |
| Customer Portal | Authentication, profile/settings, project list, wallet/transactions, support and informational service areas | `apps/portal/src/app/dashboard/*` | Partial |
| Internal | Operations overview, users, admin tasks/kanban, audit log and agent execution history | `apps/internal/src/app/*` | Partial internal tooling |
| Backend APIs | Project, wallet, payments, refunds, support, referrals, notifications and admin endpoints | `apps/*/src/app/api/**` | Mixed: implemented, partial and gated |
| Database | Principal-centric identity references, projects, billing, partner, support, analytics and operations | `supabase/migrations/001–016` | Substantial but uneven |
| CONNECTOR | Intended ecosystem intelligence and execution layer | Architecture documents; current orchestrator audit | Designed; runtime not established |

## 3. Journey map: current state versus target state

### J-01 — Visitor → inquiry → qualified customer → agreed engagement

**Current path**
1. Visitor lands on the public website.
2. Explores product/service descriptions, project concept pages, pricing explanation or partner information.
3. CTA leads to `/contacts`.
4. In production, the contact form page is hidden unless `NEXT_PUBLIC_ENABLE_CONTACT_FORM=true`; it presents an email fallback.
5. The API independently rejects production intake unless `ENABLE_CONTACT_INTAKE=true`.
6. If enabled, the API validates basic fields and privacy checkbox, applies an IP-hash rate limit and inserts `contact_requests` with status `new`.

**Evidence**
- `apps/web/src/app/products/page.tsx`: service descriptions and contact CTA.
- `apps/web/src/app/pricing/page.tsx`: result-oriented pricing narrative, not a checkout/catalog quote engine.
- `apps/web/src/app/contacts/page.tsx`: production form gate and email fallback.
- `apps/web/src/app/api/contacts/route.ts`: intake gate, validation, rate limit and `contact_requests` insert.
- `supabase/migrations/001_financial_architecture.sql`: contact intake storage.
- `supabase/migrations/011_contact_intake_rate_limit.sql`: rate-limit persistence/function.

**Status:** PARTIAL / GATED.

**Missing lifecycle**
- lead qualification and assignment;
- duplicate/person/company resolution;
- lifecycle timestamps and ownership;
- customer/account creation rules;
- discovery/consultation record;
- opportunity or engagement record;
- offer/estimate versioning and approval;
- contract/acceptance evidence;
- conversion into a delivery Project.

A contact request is not yet a canonical Customer, Account, Opportunity or Project. Do not create those entities implicitly from a form submission.

**Target**
`Visitor → Inquiry → Qualified Lead → Customer/Account relationship → Discovery → Offer/Scope → Acceptance → Project`.

The process can remain human-led initially. It still needs durable states, ownership, audit and explicit conversion boundaries.

### J-02 — Registration → identity → Personal Account → Portal

**Current path**
1. Registration UI is available only when `NEXT_PUBLIC_ENABLE_PUBLIC_REGISTRATION=true`.
2. Otherwise it displays a closed-registration notice and contact CTA.
3. When enabled, client calls Supabase Auth signup.
4. Name, consent flags, newsletter flag, consent version and optional referral code are passed in user metadata.
5. Database trigger creates/updates profile and records consent metadata.
6. Welcome notification API is called asynchronously; delivery uses a durable idempotency record.
7. User is redirected to dashboard.

**Evidence**
- `apps/portal/src/app/register/page.tsx`.
- `apps/portal/src/app/auth/callback/route.ts`.
- `supabase/migrations/008_security_payment_hardening.sql`: profile/consent trigger changes.
- `supabase/migrations/002_legal_compliance.sql`: consent columns.
- `apps/portal/src/app/api/notifications/welcome/route.ts`.
- `supabase/migrations/010_welcome_notification_idempotency.sql`.

**Status:** IMPLEMENTED IN REPOSITORY / GATED / PARTIAL.

**Important distinctions**
- Authentication is Principal identity, not the future Account model.
- Current profile is not a Personal Account.
- No physical Account/Membership/Workspace model was found in migrations 001–016.
- Client-supplied consent metadata is not authoritative evidence of legal acceptance; see SQL/RLS audit.
- Welcome notification has a durable delivery record, but this does not establish a complete customer onboarding workflow.

**Target**
`Principal (existing auth ID) → Personal Account mapping → profile/preferences → Workspace membership → customer/project context`.

Add Account mapping without replacing `auth.users.id` or rewriting legacy `user_id` foreign keys. Organization Accounts and shared Workspaces should be additive later.

### J-03 — Customer → request project → scope → delivery → acceptance

**Current path**
1. Public service pages and Portal CTAs direct the user to discuss a project.
2. Portal `/dashboard/new-project` is an informational page; it directs the user to `/contacts`, not to a working project request form.
3. `POST /api/projects/create` authenticates the user and validates a basic project name/type/description/domain.
4. In production, the endpoint returns 503 because self-service provisioning is disabled.
5. In non-production, if mock provisioning is explicitly enabled, it inserts a project row and calls the provisioner.
6. `GET /api/projects/list` and `GET /api/projects/[id]` expose the authenticated user's projects.
7. The Internal surface has operational task management, but no verified complete linkage between customer project milestones, delivery evidence and customer acceptance.

**Evidence**
- `apps/portal/src/app/dashboard/new-project/page.tsx`.
- `apps/portal/src/app/api/projects/create/route.ts`.
- `apps/portal/src/app/api/projects/list/route.ts`.
- `apps/portal/src/app/api/projects/[id]/route.ts`.
- `apps/portal/src/app/api/orchestrator/provision/route.ts`.
- `apps/internal/src/app/kanban/page.tsx`.
- `supabase/migrations/001_financial_architecture.sql`: projects.
- `supabase/migrations/004_project_versions.sql`: project versions.

**Status:** PARTIAL / GATED.

**Missing lifecycle**
- customer request linked to a qualified engagement;
- approved scope and versioned offer;
- project milestones/deliverables;
- assignment and delivery responsibility;
- review/QA evidence;
- customer acceptance or rejection;
- change request/change-order flow;
- warranty/support transition;
- archival and retention rules.

**Target**
`Inquiry/Engagement → Approved Scope → Project → Milestones/Tasks → Deliverables → QA → Customer Review → Acceptance → Support/Closure`.

Project remains the delivery domain's source of truth. CONNECTOR may plan and execute work inside a Project but must not replace its business lifecycle.

### J-04 — Wallet/payment/subscription → entitlement

**Current path**
1. Portal dashboard loads wallet balance and project list.
2. Billing page loads wallet balance and transaction history.
3. UI explicitly states self-service top-up/subscriptions are disabled and that the operating model is moving to individually agreed project work.
4. Payment API contains plan allowlists, user authentication, idempotency, payment-intent persistence, provider calls and reconciliation.
5. Payment/refund settlement is handled through dedicated financial functions and webhook logic.
6. Feature flags and production configuration gate self-service payment flows.

**Evidence**
- `apps/portal/src/app/dashboard/billing/page.tsx`.
- `apps/portal/src/app/api/wallet/balance/route.ts`.
- `apps/portal/src/app/api/wallet/transactions/route.ts`.
- `apps/portal/src/app/api/yookassa/create-payment/route.ts`.
- `apps/portal/src/app/api/yookassa/refund/route.ts`.
- `apps/portal/src/app/api/yookassa/webhook/route.ts`.
- migrations 001, 003, 008, 012–016.
- `apps/portal/src/app/api/wallet/topup/route.ts`.

**Status:** FINANCIAL CORE IMPLEMENTED IN REPOSITORY; SELF-SERVICE GATED; EXTERNAL PROVIDER READINESS UNKNOWN.

**Architectural conclusion**
The current commercial website communicates project-based pricing, while the database contains wallet/subscription mechanics. This is not necessarily a contradiction: the financial core may be retained for historical transactions, internal use or future commercial modes. But the product must explicitly define which model is currently sold:
- custom project/statement-of-work;
- subscription;
- wallet/usage;
- or a deliberate combination.

Until that decision is made, do not make subscription entitlements the universal source of feature access. Keep financial ledger ownership inside Billing and map project contract/entitlement rules explicitly.

**Target**
`Commercial Offer/Contract → Invoice/Payment Intent → Provider Confirmation → Billing Ledger → Entitlement/Project Funding → Reconciliation/Refund`.

The source of truth for money is Billing; the source of truth for delivery is Project; entitlement is a separate policy derived from approved commercial terms and financial state.

### J-05 — Partner referral → attribution → commission → settlement

**Current path**
1. Public partner page describes collaboration and sends the visitor to contact.
2. Authenticated user can claim a referral code through `/api/partner/claim`.
3. The route validates the active code, rejects self-referral and inserts a referral record; unique conflict is translated to 409.
4. Partner statistics endpoint is gated by both self-service billing and partner-program feature flags.
5. Partner commissions/adjustments have financial relationships and refund reversal handling in migrations and Billing code.

**Evidence**
- `apps/web/src/app/partners/page.tsx`.
- `apps/portal/src/app/dashboard/partner/page.tsx` (currently informational).
- `apps/portal/src/app/api/partner/claim/route.ts`.
- `apps/portal/src/app/api/partner/stats/route.ts`.
- `supabase/migrations/009_partner_referral_attribution.sql`.
- refund lifecycle code/migrations.

**Status:** PARTIAL / GATED.

**Missing lifecycle**
- partner onboarding and terms acceptance;
- partner identity and eligibility;
- attribution window and dispute rules;
- conversion event definition;
- commission approval/hold/reversal;
- payout schedule, tax and reconciliation evidence;
- partner-facing operational dashboard.

**Target**
`Partner Application → Terms/Approval → Referral Attribution → Qualified Conversion → Commission Accrual → Hold/Review → Settlement → Reversal/Dispute`.

Attribution belongs to Partner domain; money movement belongs to Billing. A referral row alone does not mean a payable commission.

### J-06 — Support request → case handling → resolution

**Current path**
1. Authenticated customer opens Portal support.
2. UI submits subject, category and message to `POST /api/support`.
3. API creates a user-scoped support ticket.
4. `GET /api/support` returns the user's tickets with pagination.
5. Internal support operations, assignment, SLA and escalation were not confirmed in the inspected UI/API set.

**Evidence**
- `apps/portal/src/app/dashboard/support/page.tsx`.
- `apps/portal/src/app/api/support/route.ts`.
- `supabase/migrations/007_support_tickets.sql`.

**Status:** PARTIAL.

**Missing lifecycle**
- assignment/queue and owner;
- priority and SLA clock;
- internal notes vs customer-visible messages;
- response history and attachments;
- escalation and breach handling;
- resolution code, customer confirmation and reopen;
- relation to Project/Payment/Account with access control.

**Target**
`Ticket Opened → Classified → Assigned → In Progress → Waiting on Customer/Team → Resolved → Confirmed/Closed`.

Support Ticket is not a Project, Lead or Operations Task. It may link to them with explicit relations.

### J-07 — Internal operations → tasks → audit → oversight

**Current path**
1. Internal dashboard loads admin tasks, agent execution history and audit logs.
2. Kanban reads `/api/admin/tasks`.
3. Admin task API lists up to 500 rows and permits creation.
4. Agent page reads up to 500 `agent_executions` records and aggregates statistics in the browser.
5. Audit page reads audit logs.
6. Admin API uses `requireAdmin`; current model relies on an email allowlist rather than a general permission/role system.

**Evidence**
- `apps/internal/src/app/page.tsx`.
- `apps/internal/src/app/kanban/page.tsx`.
- `apps/internal/src/app/orchestrator/page.tsx`.
- `apps/internal/src/app/users/page.tsx`.
- `apps/internal/src/app/api/admin/tasks/route.ts`.
- `apps/internal/src/app/api/admin/agents/route.ts`.
- `apps/internal/src/app/api/admin/audit-logs/route.ts`.
- `apps/internal/src/lib/admin-auth.ts` (verify current path if refactored).

**Status:** PARTIAL INTERNAL TOOLING.

**Critical distinction**
- `tasks` is human/admin operational work.
- `agent_executions` is historical agent execution telemetry.
- Neither is a canonical CONNECTOR Task/Plan/Step/Attempt runtime.
- An agent history page is not proof that an agent can be assigned, scheduled, authorized and run as a durable service.

**Target**
Internal operations retain their own task and case lifecycle. CONNECTOR gets a separate durable execution runtime, with explicit links to Project/Workspace/Operations records where needed.

### J-08 — CONNECTOR task → cloud/local execution → verified outcome

**Current evidence**
- Orchestrator code has simulated behavior in non-production and blocks production execution without a real provider path.
- Current agent history is stored separately from a future runtime.
- No canonical durable Task/Plan/Step/Attempt/Approval/Artifact/Device schema was found in migrations 001–016.
- Local Agent and Computer Use are documented but not confirmed as executable capabilities.
- Hybrid vertical-slice design and contracts are documented in prior architecture records.

**Status:** DESIGNED; runtime/device execution not implemented and verified.

**Target**
`User Intent → Task → Plan Version → Policy/Permissions → Approval (if needed) → Cloud/Local Command → Receipt → Verification → Artifact/Outcome → Audit`.

This must be an ecosystem capability shared by Web/Portal/Internal and domain services, not a separate CONNECTOR product. First practical slice remains hybrid cloud + paired Local Agent/Computer Use, limited to a narrow reversible workflow with visible consent and independent verification.

## 4. Cross-journey breaks and systemic findings

| ID | Break | Why it matters | Required architectural response |
|---|---|---|---|
| JG-01 | Public product/pricing pages are descriptive, while contact intake is gated in production | User may see a commercial CTA but lack a working structured conversion path | Align published CTA, intake availability and operational response ownership |
| JG-02 | Contact request has no proven conversion lifecycle to Customer/Account/Offer/Project | Sales and delivery handoff may be manual/out-of-band | Define CRM-lite lifecycle and explicit conversion transaction |
| JG-03 | Registration is gated and current Principal has no Account mapping | Future workspace and organization features lack a stable ownership boundary | Additive Principal→Personal Account mapping |
| JG-04 | Consent evidence relies on client metadata | Legal evidence can be forged outside the UI | Trusted consent capture and immutable versioned evidence |
| JG-05 | New-project page is an information/consultation redirect, not an actual project request workflow | Customer cannot self-serve scope submission or track qualification | Build a request/engagement lifecycle before exposing self-service project creation |
| JG-06 | Public project pricing and wallet/subscription schema communicate different commercial modes | Entitlement, revenue recognition and UX can diverge | Product decision on commercial model and explicit contract/entitlement mapping |
| JG-07 | Billing is technically present but self-service is disabled | Do not confuse code readiness with currently sold functionality | Keep gates; prove sandbox, tax, legal and operational readiness before enabling |
| JG-08 | Partner claim API exists while partner dashboard is a placeholder and stats are gated | Partial flow may create data without a complete partner operating model | Define partner onboarding, conversion and payout lifecycle before enabling |
| JG-09 | Support ticket intake exists without proven complete internal case handling | Requests can be stored without a reliable SLA/resolution loop | Establish queue, ownership, response and closure evidence |
| JG-10 | Admin task board and agent history may look like an orchestrator product | UI can overstate actual automation capability | Label operations tasks and historical executions accurately; do not imply live runtime |
| JG-11 | Project provisioning creates a project before the full delivery contract is represented | Failed provisioning may leave project records with unclear customer-facing status | Define request/draft/approved/active/failed/archived states and recovery |
| JG-12 | User deletion cascades across business/financial data | Cross-journey retention and account closure become unsafe | Domain-specific closure/anonymization and retention model |
| JG-13 | Multiple feature gates are independently configured across UI and API | UI may show or hide a feature inconsistently with backend availability | Central feature capability registry or shared server-side capability policy |
| JG-14 | No shared correlation model across inquiry, customer, project, support and CONNECTOR task is confirmed | Cannot reliably reconstruct a customer's full journey | Correlation IDs and explicit domain relations, not one giant aggregate |
| JG-15 | CONNECTOR has no authoritative runtime lifecycle yet | Cannot prove planning, execution, approval, retries or completion | Build durable runtime and verification contracts separately from legacy tasks |

## 5. Canonical ecosystem business domains and ownership

| Domain | Owns | Must not own |
|---|---|---|
| Identity & Access | Principal, authentication mapping, sessions, authorization decisions | Project commercial terms or wallet balance |
| Account & Workspace | Personal/Organization Account, memberships, workspace access | Replacing legacy Principal IDs or owning every business record |
| Customer Engagement | Inquiries, lead qualification, customer relationship, discovery | Financial ledger or project execution |
| Product & Commercial Catalog | Service definitions, offers, scope versions, commercial terms | Payment settlement |
| Project Delivery | Project lifecycle, milestones, deliverables, acceptance, change requests | User authentication or wallet ledger |
| Billing & Finance | Payment intents, provider reconciliation, wallet/ledger, refunds, subscriptions, settlements | Project acceptance or AI planning |
| Partner | Partner lifecycle, referral attribution, commission eligibility | Money ledger and payout settlement |
| Support | Tickets, communications, SLA, resolution | Replacing project/task lifecycle |
| Operations | Human work queues, assignments, internal procedures | CONNECTOR agent runtime |
| CONNECTOR Intelligence & Execution | Intent, plans, model/agent routing, policy evaluation requests, tool/device orchestration, verification | Source of truth for every domain's data |
| Integration & Device | External connection references, provider capabilities, paired devices, command delivery | User passwords or unrestricted service-role DB access |
| Analytics & Observability | Product metrics, traces, telemetry and operational signals | Authoritative audit evidence or financial truth |
| Governance & Compliance | Consent evidence, retention policy, data classification, legal holds and audit policy | Duplicating domain transaction records |

## 6. Target lifecycle catalogue

The following lifecycles are recommended canonical business flows. They are not a mandate to implement each as a separate microservice.

### Customer engagement
`inquiry_new → triage → qualified | rejected | duplicate → discovery → offer_draft → offer_sent → accepted | declined | expired`

### Project delivery
`requested → scoped → awaiting_customer_approval → approved → planned → in_progress → review → accepted → support | closed`

Exception states: `blocked`, `change_requested`, `cancelled`, `failed`, with explicit reason and actor. A failed technical deployment is not automatically a cancelled commercial project.

### Billing
`intent_created → provider_pending → provider_confirmed → ledger_settled`; refund is its own lifecycle and must reconcile with the provider before financial settlement. Subscription state remains separate from payment state.

### Support
`open → triaged → assigned → in_progress → waiting → resolved → closed`, with `reopened` and SLA breach events.

### Partner
`applied → approved → active → suspended | terminated`; referral and commission states are separate: `attributed → qualified → accrued → held → payable → settled`, with reversal/dispute states.

### CONNECTOR
Use the already specified Task/Plan/Step/Attempt/Event/Approval/Artifact lifecycle. Do not reuse the above business statuses as a generic runtime state enum.

## 7. Target end-to-end journeys to accept

1. **New project journey:** visitor submits inquiry; team qualifies; customer and Personal Account relation is established; offer/scope is versioned and accepted; Project is created; tasks/deliverables are planned; QA and customer acceptance are recorded; Billing reconciles commercial milestones; Support inherits the accepted project context.
2. **Returning customer journey:** Principal authenticates; Account and Workspace context is resolved; user sees only authorized projects, artifacts, financial records and tickets; can request changes/support; CONNECTOR can act only within the active scope and granted permissions.
3. **Partner journey:** partner is approved and accepts terms; referral is attributed; qualified engagement is linked; commission is calculated only from defined eligible financial events; Billing settles; refund reversals reconcile.
4. **CONNECTOR Computer Use journey:** user asks for a bounded task; CONNECTOR creates a durable plan; cloud researches/prepares; local paired agent receives a signed scoped command; user sees and approves the requested action; local agent performs it; verifier confirms file/result; artifact is stored with provenance; audit/event stream records completion.
5. **Account closure journey:** principal access is revoked; devices and tokens are disconnected; PII is deleted or anonymized where permitted; financial/audit records are retained or legally disposed according to domain policy; projects/workspaces are transferred, closed or retained through explicit policy, not accidental cascade deletion.

## 8. Prioritized roadmap from journey audit

### P0 — define and protect the actual business
1. Approve project-based commercial model versus subscription/wallet usage and their coexistence.
2. Define inquiry→customer→offer→project conversion and responsible internal roles.
3. Close consent evidence and retention/deletion design issues.
4. Resolve mock provisioning financial side effect and fake rollback/deprovision semantics.
5. Align production feature gates with what public and Portal surfaces claim.
6. Define identity/account and project ownership transition without changing legacy IDs.

### P1 — make customer delivery and operations complete
1. Customer/engagement lifecycle and internal pipeline.
2. Project scope, milestones, deliverables, review, acceptance and change requests.
3. Support assignment/SLA/communications/resolution.
4. Partner onboarding, attribution, commission and settlement.
5. Unified authorization and feature capability policy.
6. Correlation and observability across journeys.

### P2 — extend the ecosystem
1. Workspace collaboration and artifact management.
2. CONNECTOR durable runtime and model/provider adapters.
3. Hybrid Local Agent/Computer Use vertical slice.
4. Workflow automation, device management and memory.
5. Organization Accounts and expanded partner/business capabilities.

## 9. Acceptance criteria for this audit stage

This journey audit is accepted as a repository-level baseline when:
- each public, Portal and Internal surface is mapped to a domain and real backend path;
- gated, partial, presentation-only and unknown features are explicitly distinguished;
- customer/project/billing/support/partner/operations lifecycles have separate ownership;
- no UI is treated as evidence of a production capability;
- feature gates are mapped across UI and API;
- every cross-domain transition has a responsible owner, correlation key, authorization and failure semantics;
- CONNECTOR is embedded as an ecosystem capability and does not replace existing domain sources of truth;
- the first hybrid Computer Use scenario is represented in the target architecture and not deferred beyond the first practical slice.

## 10. Limitations and next step

This is a source-level audit of repository journeys and representative routes. It does not prove:
- production environment variables or deployed flags;
- actual email/Telegram deliverability;
- live Supabase grants or production data;
- real YooKassa sandbox/merchant operation;
- legal adequacy of consent/contract wording;
- real internal team procedures or service-level commitments;
- customer-facing behavior under the deployed build.

Before master architecture approval, validate deployed feature flags, business rules and operational ownership with authorized environment evidence. Then synthesize this document with the current inventory, domain map, compatibility matrix, SQL/RLS audit and CONNECTOR ADRs into the single StartTechPro Master Ecosystem Architecture.

**Conclusion:** The current product is best understood as a partially operational, human-led project-delivery ecosystem with customer and internal tooling plus a substantial but gated financial subsystem. The correct evolution is not to force it into a generic SaaS or replace it with CONNECTOR. It is to formalize the real customer-to-delivery lifecycle, preserve domain ownership, and add CONNECTOR as the shared intelligence and execution layer that can coordinate those domains and safely act across cloud and local environments.
