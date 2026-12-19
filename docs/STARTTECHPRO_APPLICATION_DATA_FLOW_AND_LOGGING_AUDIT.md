# StartTechPro — Application Data-Flow and Logging Audit

**Date:** 18 December 2026  
**Status:** read-only application source audit; findings recorded, no code changed  
**Branch:** `connector/architecture-foundation`  
**Source HEAD:** `f400a4bdb92bc334cbc852e62bfb56baba77ba27`  
**Scope:** application source paths that read/write classified SQL domains, transmit data to messaging/email providers, and emit operational logs

## 1. Executive summary

The SQL classification (WP-08) is now complemented by an application-level trace of selected write/read paths. The code confirms that sensitive data moves beyond database rows into admin APIs, customer APIs, external email/Telegram services and console/error logging.

The highest-priority findings are:

1. **External notification disclosure:** the welcome flow sends the new user's name and email to a configured Telegram chat. The email service sends the same identity data to SendPulse. These are processor/data-transfer paths that require an approved vendor, purpose, access and retention inventory.
2. **Provider response bodies are logged:** email and Telegram helpers log full response text on failure and return it to callers. Payment/refund handlers also log provider response details and identifiers in several failure paths. Provider responses may contain personal data, payment identifiers, or operational details.
3. **Admin APIs expose broad content:** the admin agent API returns execution `input`/`output`; audit API returns details, IP and user-agent; task API returns free-text descriptions. This is a privileged data surface that needs least-privilege roles, field-level minimization and access audit.
4. **Support and contact text are retained as free-form content:** ticket subject/message and public contact name/email/phone/message are stored without a visible application-level retention lifecycle in the inspected route.
5. **Analytics payload is open-ended:** the analytics service writes arbitrary caller-supplied metadata and session ID; page paths and traffic sources are later read from metadata. No central allowlist or redaction was found in the inspected service.
6. **Public contact consent is not canonical legal evidence:** the contact endpoint accepts a client boolean `acceptedPrivacy` and writes a server timestamp/version string to `contact_requests.metadata`. This may be an operational record of the form submission, but it is not the immutable, approved-document evidence model introduced in migration 018.

These are repository-source findings. They do not establish that a vendor is currently configured, that data has actually been transmitted in production, or that any external retention period applies.

## 2. Data-flow inventory

### 2.1 Contact intake

**Source:** `apps/web/src/app/api/contacts/route.ts`  
**Destination:** `contact_requests`, `contact_intake_limits`

- Reads name, email, optional phone, message, acceptedPrivacy and privacyVersion from the request body.
- Derives a keyed HMAC of the first `x-forwarded-for` value using `RATE_LIMIT_SECRET` or fallback `SUPABASE_SERVICE_ROLE_KEY`; only the hash is sent to the database rate-limit function.
- Stores name/email/phone/message plus metadata containing a server-generated timestamp, client-supplied privacy version (bounded string) and boolean consent marker.
- Logs database errors using full error objects.

**Classification:** D1, D2, C1, T1, O1.

**Findings / decisions:**
- Trust in `x-forwarded-for` depends on reverse-proxy header normalization; the code uses the first header item without an explicit trusted-proxy contract.
- The IP hash is keyed and preferable to storing raw IP, but is still a linkable identifier while the key/context exists.
- `acceptedPrivacy` is a client assertion. The server timestamp proves when the server recorded the submission, not that a specific approved notice was presented or accepted.
- Contact intake consent should be reconciled with an approved public-form notice and a separate evidence contract; do not treat this field as registration consent.
- Define a contact request retention and deletion lifecycle; none is visible in this route.

### 2.2 Support tickets

**Source:** `apps/portal/src/app/api/support/route.ts`  
**Destination:** `support_tickets`

- Authenticated customer POST writes user ID, subject, message and category.
- Authenticated GET reads the customer's ticket subject/message/status/priority/category/timestamps.
- The route returns ticket message content to the owner and logs request errors on catch paths.

**Classification:** D2, C1, O1.

**Findings / decisions:**
- Free-form message content may include personal details, payment information, credentials or third-party information.
- No attachment inventory or retention/closure workflow is visible in the route.
- Preserve open support cases and legal holds, but do not retain every closed message indefinitely by default.
- Add payload guidance/redaction and access controls before expanding internal support access.

### 2.3 Analytics ingestion and admin analytics

**Sources:** `apps/internal/src/lib/analytics.ts`, `apps/portal/src/app/api/analytics/[id]/route.ts`, `apps/internal/src/app/api/admin/analytics/route.ts`  
**Destination:** `analytics_events`, `analytics_snapshots`

- `trackEvent()` inserts arbitrary `metadata`, optional `projectId`, optional `userId`, event type/name and optional `sessionId`.
- The analytics SQL schema also has `ip_address` and `user_agent`; the inspected service does not populate these fields in its current insert path.
- Admin analytics reads platform aggregates; project analytics reads counts and snapshot fields including `top_pages` and `traffic_sources`.
- Top pages and traffic sources are derived from arbitrary metadata keys `path` and `source`.

**Classification:** A1, D2, possible D1/C1 in metadata.

**Findings / decisions:**
- No central schema/allowlist or redaction boundary was found for event metadata in the inspected helper.
- Page paths and source strings can contain query parameters, identifiers or user-provided values unless normalized upstream.
- Introduce a versioned event schema, allowlisted metadata fields, URL query stripping and session-ID minimization before collecting more events.
- Establish separate raw-event and aggregate retention decisions.

### 2.4 Admin operations and observability

**Sources:**
- `apps/internal/src/app/api/admin/agents/route.ts`
- `apps/internal/src/app/api/admin/audit-logs/route.ts`
- `apps/internal/src/app/api/admin/tasks/route.ts`
- `apps/internal/src/app/api/admin/users/route.ts`
- `apps/internal/src/lib/analytics.ts`
- `packages/orchestrator/src/logger.ts`

**Destinations:** admin HTTP responses, console logs, and the future (not yet integrated) external log sinks described in comments.

Observed behavior:
- Agent admin endpoint returns execution input, output and error message.
- Audit endpoint returns user ID, resource details, IP address and user-agent.
- Task endpoint returns titles and descriptions.
- User endpoint returns full name, email, profile ID and wallet/project summary.
- Analytics helper logs caught error objects and query/provider error messages.
- Orchestrator logger forwards arbitrary metadata to console in development; production Sentry/DataDog/ELK integration is only a TODO/comment, not an implemented sink.

**Classification:** D1, D2, C1, O1, A1 and possibly F1 depending on payload.

**Findings / decisions:**
- `requireAdmin()` is present on inspected admin routes, but a single admin gate does not establish field-level need-to-know, separate support/finance/security roles, export restrictions or read-access audit.
- Agent inputs/outputs can contain complete prompts, source code, user content and secrets; return only the minimum required fields and use a separately authorized diagnostic view.
- Audit IP/user-agent and details should be masked or withheld from ordinary admin screens; security access should be separately authorized.
- Avoid logging raw provider/database error bodies, request bodies, tokens, emails, payment identifiers or free-text content.
- Production log retention and vendor sinks remain unknown because no actual Sentry/DataDog/ELK adapter was found in the inspected logger.

### 2.5 Welcome notification delivery

**Source:** `apps/portal/src/app/api/notifications/welcome/route.ts`, `apps/portal/src/lib/email.ts`, `apps/portal/src/lib/telegram.ts`  
**Destinations:** `welcome_notification_deliveries`, SendPulse SMTP API, Telegram Bot API

- Delivery claim is idempotently recorded by user ID.
- Email helper posts recipient address and HTML content to `https://api.sendpulse.com/smtp/email`.
- The welcome route calls Telegram template `newUser(name, email)`, which includes both the new user's name and email in the message.
- Email helper logs full provider response text on failure and returns the raw response body as its error.
- Telegram helper logs full provider response text on failure and returns the raw response body as its error.
- The email helper comment describes SMTP/Yandex, but the implementation uses the SendPulse HTTP API. The vendor documentation/contract and actual configured sender must be reconciled.

**Classification:** D1, D2, O1.

**Findings / decisions:**
- Telegram disclosure should be an explicit, documented administrative notification purpose with an approved recipient list and access model; otherwise remove personal identifiers from the Telegram notification.
- Verify SendPulse and Telegram roles, processing locations, subprocessors, retention and contractual terms before production use.
- Replace raw response-body logging/return with a bounded safe error code and correlation ID.
- Do not send a full welcome email to a provider unless the provider and data processing are approved.

### 2.6 Payments and refunds

**Sources:** `apps/portal/src/app/api/wallet/topup/route.ts`, `apps/portal/src/app/api/yookassa/create-payment/route.ts`, `apps/portal/src/app/api/yookassa/refund/route.ts`, `apps/portal/src/app/api/yookassa/webhook/route.ts`.

**Destinations:** `payments`, `payment_refunds`, YooKassa API, wallet/refund SQL RPCs, console logs.

Observed behavior:
- Payment routes create durable local intents before provider calls and use client/provider idempotency keys.
- Refund route retrieves customer email for a partial-refund receipt and sends provider refund metadata including a local refund-intent reference.
- Payment/refund code logs provider IDs, local IDs and provider response detail in selected error paths.
- Provider confirmation URLs and failure reasons are persisted on payment records.

**Classification:** D1/D2, F1, O1; C1 risk in provider failure text/metadata.

**Findings / decisions:**
- Preserve provider reconciliation and idempotency; do not redact canonical identifiers from the financial ledger itself.
- Separate ledger data from application logs. Logs should use a correlation ID and safe provider status/error code, not raw provider payload.
- Confirmation URLs should be treated as sensitive operational data and excluded from broad admin exports/logging.
- Receipt delivery and provider processing must be included in the vendor/processor inventory.

### 2.7 Projects, live editor and agent runtime surfaces

**Sources:** `apps/portal/src/app/api/projects/[id]/route.ts`, `apps/portal/src/app/api/projects/list/route.ts`, `apps/portal/src/app/api/live-editor/versions/route.ts`, `apps/portal/src/app/api/orchestrator/provision/route.ts`, `packages/orchestrator/src/*`.

Observed behavior:
- Project APIs read project records scoped to the authenticated user.
- Live-editor API reads project versions and returns stored `files` payload.
- Provision endpoint now fails closed with 503; it does not provision infrastructure.
- Orchestrator logger accepts arbitrary metadata; deprovisioning now fails closed.

**Classification:** D2, C1, O1.

**Findings / decisions:**
- `files`, RAG context, prompt and agent payloads require a content/secret scanning policy and per-project access controls.
- Before future local Computer Use or cloud execution, define data boundary, tool permission scope, credential isolation, command/action audit and artifact retention. This is a CONNECTOR control-plane requirement, not a new identity/project subsystem.
- No production agent runtime or local device data transfer was established by this source audit.

## 3. Cross-vendor/processor inventory — observed code references only

| Vendor/service | Code evidence | Data categories | Verification still required |
|---|---|---|---|
| YooKassa | Payment/create/refund/webhook routes | Payment/refund identifiers, amounts, customer email for receipts, metadata | Contracting entity, processing locations, subprocessors, retention, receipt obligations |
| SendPulse | `apps/portal/src/lib/email.ts` | Recipient email, name, message HTML, transactional content | Actual account/configuration, contract, location, retention, sender identity |
| Telegram Bot API | `apps/portal/src/lib/telegram.ts`, welcome route | New user's name and email in admin notification; configured chat ID | Recipient list, chat membership, purpose, bot ownership, processing location, message retention |
| Supabase | Supabase server/service clients and Auth/database access | Identity, profile, finance, project, support, analytics and consent records | Project region, Auth settings, backups, logs, processors, retention and live configuration |
| Hosting/deployment provider | Project schema contains Vercel identifiers/URLs; adapter code exists | Project configuration and deployment artifacts | Whether a provider is active, actual data sent, account/region, retention and delete receipts |
| Sentry/DataDog/ELK | Comments/TODO only in orchestrator logger | No implemented sink verified in inspected code | Do not list as active processor until a real adapter/configuration is found |

This is not a complete vendor register. No external account, contract, production credential or provider dashboard was inspected.

## 4. Priority remediation candidates

| Priority | Finding | Safe engineering direction | Approval/dependency |
|---|---|---|---|
| P0/P1 | Raw provider response bodies logged and returned by email/Telegram helpers | Replace with bounded error categories and correlation IDs; never log response bodies | Engineering-only change; preserve caller response contract carefully |
| P1 | Telegram welcome notification sends name/email | Remove identifiers from admin Telegram message or gate behind explicit approved purpose/recipient configuration | Product/operator approval of notification purpose |
| P1 | Admin agent/audit endpoints return full sensitive payloads | Field-level projection, separate privileged diagnostic route, access audit | Admin role model decision |
| P1 | Analytics arbitrary metadata | Event allowlist, URL normalization/query stripping, metadata size and key limits | Analytics product purpose and schema agreement |
| P1 | Contact form consent marker is client asserted | Define approved public-contact notice/evidence semantics; do not reuse registration consent schema blindly | Legal/operator approval |
| P1 | Payment/provider errors include raw detail in logs | Safe provider error code/status + correlation ID; retain canonical evidence only in protected financial tables | Financial regression tests |
| P2 | Support free-text has no visible lifecycle | Support case retention, legal hold, redaction and export workflow | Support/legal policy |
| P2 | Project/version files and AI payloads may contain secrets | Secret scanning, artifact access boundaries and lifecycle policy | CONNECTOR/Projects architecture contract |
| P2 | Vendor and backup lifecycle incomplete | Build actual processor/backup inventory | Infrastructure/operator access |

## 5. Recommended implementation sequence

1. **WP-10 — logging and outbound notification minimization:** sanitize provider errors in email/Telegram and payment/refund logging; remove personal identifiers from default Telegram welcome notification unless a reviewed opt-in purpose is explicitly configured. Add unit tests proving raw response text and recipient identifiers are not emitted.
2. **WP-11 — admin data minimization:** separate summary views from privileged diagnostics; restrict agent payload and audit network identifiers; verify access policy.
3. **WP-12 — analytics event contract:** define versioned allowlisted event schema and URL/session minimization; add tests.
4. **WP-13 — contact/support lifecycle contract:** only after legal/operator approval of notices, purposes and retention.
5. **WP-14 — provider and storage inventory:** verify real configured services, locations, backups and deletion propagation.

## 6. Disposition

**WP-09 application data-flow audit: complete for the inspected repository source paths.** It identifies the concrete application routes and services that read/write classified data and the external notification/provider paths visible in code.

No source code, database schema, provider configuration or external service was changed. The existence of code references is not proof of production use or provider approval.

**Next action:** implement the low-risk WP-10 logging and outbound notification minimization with regression tests, keeping the financial ledger and provider reconciliation data unchanged.
