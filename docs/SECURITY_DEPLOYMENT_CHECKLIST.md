# Security deployment checklist — P0

This checklist is mandatory before deploying the P0 hardening branch.

## Required environment configuration

- `ADMIN_EMAILS`: comma-separated list of exact administrator email addresses. The internal app denies access to everyone if this variable is empty. Do not use a broad domain wildcard.
- `NEXT_PUBLIC_ENABLE_PUBLIC_REGISTRATION`: keep unset until legal documents and data-processing configuration are approved.
- `NEXT_PUBLIC_ENABLE_CONTACT_FORM` and `ENABLE_CONTACT_INTAKE`: keep unset until the public data-intake legal basis and storage location are verified.
- `ENABLE_SELF_SERVICE_BILLING`: keep unset. The current commercial model is project-based and self-service payments are not part of the initial pilot.
- `ENABLE_PARTNER_PROGRAM`: keep unset until partner agreements, commission calculation, payout and tax handling are approved.
- `ALLOW_MOCK_PROVISIONING`: never set in production. It is an explicit local-only opt-in for mock tests and is required before any development mock can deduct from a test wallet.
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`: server-only secret. Never prefix it with `NEXT_PUBLIC_`, never use it in a Client Component, and rotate it if it has ever been exposed in a browser bundle.
- `YOOKASSA_SHOP_ID`
- `YOOKASSA_SECRET_KEY`
- `NEXT_PUBLIC_SITE_URL`
- `YOOKASSA_VAT_CODE`: set only after the legal/accounting configuration has been confirmed for the merchant.

## Database migration

Apply migrations `008_security_payment_hardening.sql` through `014_yookassa_refund_receipt_status.sql` in order to the intended Supabase project using the normal migration/release process.

Migrations 008–014:
- remove the authenticated user's direct UPDATE policy on `user_wallets`;
- records initial consent facts from signup metadata in the database trigger;
- prevents authenticated users from editing consent evidence fields;
- add service-role-only atomic and idempotent wallet debit/credit and payment settlement functions;
- persist payment intents before YooKassa calls, enforce stable per-user/provider idempotency keys, and support webhook recovery when provider linkage persistence fails;
- reserve full/partial refunds idempotently, reverse wallet and partner ledger entries atomically, and record wallet debt when refunded funds have already been spent;
- preserve YooKassa fiscal receipt registration state separately from the refund money-transfer state;
- reserve full/partial refunds idempotently, verify canonical refund objects, reverse wallet and partner ledger entries, revoke only the refunded subscription period, and track wallet refund debt when funds have already been spent;
- add stable partner codes and server-side referral attribution on signup;
- persist YooKassa payment intents before provider calls, implement idempotent refund settlement and preserve fiscal receipt registration status separately from money movement;
- ensure welcome notifications can be triggered only once per account;
- rate-limit public contact intake using a keyed IP hash without storing raw IP addresses.

Do not deploy the application changes without applying all seven migrations first. Back up the database and test the migration against a staging copy before production.

## YooKassa configuration and validation

- Configure the notification URL to the deployed `/api/yookassa/webhook` endpoint.
- Monitor `payment_refunds.receipt_registration_status`; a `canceled` status requires manual fiscal follow-up even if the refund money movement succeeded.
- Use test-shop credentials in staging and complete successful, canceled, pending, repeated payment/refund notification, amount-mismatch, currency-mismatch, full/partial refund, partial refund receipt, external refund and wallet debt repayment tests.
- The webhook retrieves the canonical payment from YooKassa over authenticated TLS and only settles a matching pending payment already stored by the server.
- The return URL is informational only; it never marks a payment as successful.
- Confirm payment and partial-refund receipt payloads, VAT code, taxation regime, service description and fiscalization requirements with the merchant's accountant before live payments.
- Confirm the payment status enum and RPC permissions in the target database.

## Admin access

- Add at least one verified administrator email to `ADMIN_EMAILS` before deploying the internal app.
- Verify a normal authenticated account receives HTTP 403 on internal pages and every admin API.
- Verify a listed administrator can access the internal panel.
- Keep service-role operations server-side and behind explicit authorization checks.

## Release gates

- Run `npm ci`, lint, typecheck, tests and production builds for all apps and packages.
- Apply migrations in staging and run the payment test matrix.
- Inspect built browser assets to confirm no service-role key is present.
- Confirm backups and a tested restore procedure.
- Do not enable live payment collection until the checks above pass.


## Product-scope and legal launch gates

- Keep `NEXT_PUBLIC_ENABLE_PUBLIC_REGISTRATION`, `NEXT_PUBLIC_ENABLE_CONTACT_FORM`, `ENABLE_CONTACT_INTAKE`, and `ENABLE_SELF_SERVICE_BILLING` unset until the relevant checks are complete.
- In Supabase Auth settings, disable public signups until the operator identity, privacy policy, consent forms, retention, processor list and data-location review are complete. Hiding the registration page alone does not disable the Supabase Auth signup API.
- Replace every legal placeholder with the real legal entity, registration details, address, contact details, data-protection contact and bank/payment information. Have the documents reviewed by qualified counsel.
- Verify the actual Supabase region, backups, logs, email provider, analytics, monitoring, hosting and subprocessors. Do not claim Russian data-localization or 152-FZ compliance until the actual architecture and legal basis have been reviewed.
- Do not advertise investment returns, equity, White-label licensing, marketplace escrow, AI automation, uptime SLAs or referral commissions as available products. Those modules are paused pending separate product, legal, financial and technical readiness.
- Do not enable project creation or payments while hosting, DNS and LLM production adapters are mocks or unavailable.
- The initial pilot should use manual discovery, individually approved scope and estimates, documented acceptance, and manually supervised delivery.
