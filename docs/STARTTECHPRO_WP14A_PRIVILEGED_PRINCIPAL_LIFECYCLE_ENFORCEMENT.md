# WP-14A — Privileged Principal Lifecycle Enforcement

**Project:** StartTechPro / CONNECTOR  
**Stage:** P0 — Identity / Principal Lifecycle  
**Status:** ACCEPTED — implementation and CI verification complete  
**Implementation branch:** `connector/architecture-foundation`  
**Migration:** `022_principal_lifecycle_privileged_guards.sql`

## 1. Purpose

WP-13A established a non-destructive account-closure request lifecycle and restricted authenticated writes. WP-14 found that server-side `service_role` clients bypass RLS, so API checks alone do not close the privileged mutation boundary.

WP-14A adds enforcement at both application entry points and database transaction boundaries. It uses the existing `principal_lifecycle` record; it does not create a second Identity, Principal, Account or Workspace model.

## 2. Project and Live Editor boundary

The orchestrator package resolves the canonical owner from `projects.user_id`; it does not accept a caller-supplied user ID as proof of project ownership.

Before Live Editor operations, server-side guards require:
- the project exists;
- the authenticated Principal matches the canonical project owner when an expected Principal is supplied;
- the Principal lifecycle record exists;
- the lifecycle state is `active`.

The application checks cover version creation, rollback, preview, merge and A/B test entry points. Read-only history retrieval remains available.

The database repeats enforcement under locks:
- `create_project_version` locks the project row, validates the idempotency receipt, then invokes a narrowly granted definer helper that locks the Principal lifecycle row `FOR SHARE` before a new version is inserted. The RPC remains `SECURITY INVOKER`;
- the existing version-number trigger checks the owner lifecycle under a row lock, covering direct/legacy inserts;
- a database trigger rejects project-version UPDATE and DELETE while the owner is not active;
- an idempotent replay of an already-created version may return the original row without creating new state;
- new payment-intent INSERTs, partner-code INSERTs and partner-referral INSERTs are checked in database triggers, covering the service-role routes that create these records;
- payment UPDATEs remain available for provider settlement, while payment Principal ownership is immutable;
- signup referral attribution is optional: if the referrer is closing or changes state concurrently, the referral edge is skipped rather than failing creation of the new Auth Principal.

The lifecycle row lock serializes a new project-version mutation against the closure request's `FOR UPDATE` lock. If version creation acquires the lock first, closure waits until it commits; if closure commits first, the version mutation sees the non-active state and fails.

## 3. Wallet debit boundary

The public server-side `deduct_wallet_atomic` signature remains unchanged for compatibility. Its implementation now:
1. locks the wallet row;
2. checks an existing idempotency receipt, so a retry of an already-completed debit does not debit again;
3. locks the matching `principal_lifecycle` row `FOR SHARE`;
4. rejects missing lifecycle evidence or any state other than `active`;
5. only then validates wallet restrictions and balance and writes the ledger transaction.

The internal debit implementation is not executable by `service_role`, `authenticated`, `anon` or `PUBLIC`; only the public wrapper is granted to `service_role`. The lifecycle row lock prevents a new debit from racing a closure request.

The orchestrator's exported `deductFromWallet` performs an early fail-closed application check as well. Subscription renewal and Split Payment entry points explicitly check lifecycle. The database RPC remains the authoritative race-safe boundary.

The Portal partner claim, partner-code creation and YooKassa payment-intent paths retain their application checks; the new INSERT triggers are the race-safe database boundary. Authenticated support-ticket creation remains protected by the existing RLS restriction, and read-only account/history access is not removed.

## 4. Financial operations and deliberate exclusions

WP-14A does not apply a blanket service-role ban and does not stop settlement of existing external obligations.

Unchanged system paths:
- YooKassa payment and refund settlement RPCs continue to process already-registered provider events;
- provider webhook settlement remains separate from new user-initiated debits;
- partner commission and investor dividend credit paths remain available as system credits;
- administrative service restrictions remain separate from user-initiated spending.

All new wallet debits are blocked for a non-active Principal, regardless of transaction type. No special debit bypass was added for White Label royalty or AI usage: the inspected code does not provide an immutable, trusted source record proving that a caller-supplied revenue/usage amount was accrued before closure. Such obligations need a canonical source ledger and stable source reference before they can be safely settled after closure. A caller-supplied idempotency key alone is not proof of an obligation.

The existing finance ledger, pricing, YooKassa provider integration, refund semantics and subscription schema are not redesigned.

## 5. Regression coverage

The WP-14A regression suite verifies:
- project ownership is resolved from the canonical project row;
- missing or non-active lifecycle state fails closed in the orchestrator;
- Live Editor refuses version creation for a closing Principal before calling the privileged RPC;
- direct privileged project-version INSERT, UPDATE and DELETE are rejected during closure;
- the atomic project-version RPC rejects a new version while closure is pending;
- ordinary privileged wallet debits, including royalty-type debits without trusted source evidence, are rejected during closure;
- new privileged payment intents, partner codes and partner referrals are rejected during closure, while provider updates to an existing payment remain possible;
- the internal wallet debit function is not executable by service roles;
- the public debit RPC remains service-role-only;
- existing wallet, ledger, project and consent evidence is preserved;
- existing payment/refund and concurrency suites remain part of CI.

## 6. Scope limits

This is repository implementation and disposable PostgreSQL CI verification only. It does not deploy migration 022 to live Supabase, change external Auth configuration, revoke sessions, erase data, close an account, or activate external providers.

It does not claim to audit or control workers, cron jobs or services outside the inspected repository. A future usage/royalty obligation ledger, staff authorization model, or external worker inventory requires separate design and approval.

## 7. Acceptance record

<badge>WP-14A ACCEPTED</badge>

**Tested code HEAD:** `d224eaa449139336438f34b9b97e8c50b2c48a60`  
**CI:** [Run #50399250185 — successful](https://github.com/Kostya513/starttechpro/actions/runs/50399250185)

Acceptance evidence:
- Migrations 001–022 applied successfully to disposable PostgreSQL.
- WP-13A and WP-14A account-closure SQL regression tests passed, including privileged project-version INSERT/UPDATE/DELETE, atomic RPC, wallet debit, new payment intent, partner code and partner referral checks.
- Existing provider updates to a payment during closure remain permitted.
- Existing audit RPC, RPC trust boundary, consent evidence, payment/refund lifecycle and wallet/refund concurrency tests passed.
- Atomic project-version idempotency and concurrency tests passed under `service_role` with the narrow lifecycle row-lock helper.
- TypeScript validation, unit tests, lint and production build passed.

**Scope accepted:** repository implementation and disposable PostgreSQL CI verification only. Migration 022 is not deployed to live Supabase. No external Auth configuration, payment provider settings, production user, wallet, ledger, payment, refund, project or consent record was changed.
