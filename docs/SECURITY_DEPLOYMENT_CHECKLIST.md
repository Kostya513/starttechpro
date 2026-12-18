# Security deployment checklist — P0

This checklist is mandatory before deploying the P0 hardening branch.

## Required environment configuration

- `ADMIN_EMAILS`: comma-separated list of exact administrator email addresses. The internal app denies access to everyone if this variable is empty. Do not use a broad domain wildcard.
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`: server-only secret. Never prefix it with `NEXT_PUBLIC_`, never use it in a Client Component, and rotate it if it has ever been exposed in a browser bundle.
- `YOOKASSA_SHOP_ID`
- `YOOKASSA_SECRET_KEY`
- `NEXT_PUBLIC_SITE_URL`
- `YOOKASSA_VAT_CODE`: set only after the legal/accounting configuration has been confirmed for the merchant.

## Database migration

Apply `supabase/migrations/008_security_payment_hardening.sql` to the intended Supabase project using the normal migration/release process.

The migration:
- removes the authenticated user's direct UPDATE policy on `user_wallets`;
- records initial consent facts from signup metadata in the database trigger;
- prevents authenticated users from editing consent evidence fields;
- adds a service-role-only atomic payment settlement function.

Do not deploy the application changes without applying this migration first. Back up the database and test the migration against a staging copy before production.

## YooKassa configuration and validation

- Configure the notification URL to the deployed `/api/yookassa/webhook` endpoint.
- Use test-shop credentials in staging and complete successful, canceled, pending, repeated-notification, amount-mismatch and currency-mismatch tests.
- The webhook retrieves the canonical payment from YooKassa over authenticated TLS and only settles a matching pending payment already stored by the server.
- The return URL is informational only; it never marks a payment as successful.
- Confirm receipt payload, VAT code, taxation regime, service description and fiscalization requirements with the merchant's accountant before live payments.
- Confirm the payment status enum and RPC permissions in the target database.

## Admin access

- Add at least one verified administrator email to `ADMIN_EMAILS` before deploying the internal app.
- Verify a normal authenticated account receives HTTP 403 on internal pages and every admin API.
- Verify a listed administrator can access the internal panel.
- Keep service-role operations server-side and behind explicit authorization checks.

## Release gates

- Run install, lint, typecheck, tests and production builds for all apps and packages.
- Apply migrations in staging and run the payment test matrix.
- Inspect built browser assets to confirm no service-role key is present.
- Confirm backups and a tested restore procedure.
- Do not enable live payment collection until the checks above pass.
