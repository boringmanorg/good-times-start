# Selected security master plan

Scope: only the eight findings raised on 6 December 2026. Preserve existing restaurant records, bills, payments, kitchen tickets and numbering. No live test transactions or messages.

## Priority 1 — Bill-changing authority
- Verify the deployed discount guard, then close any remaining ways to change a running bill without the role's required approval.
- Check actual kitchen-item quantities, not only caller-supplied kitchen counters. Keep legitimate split settlement and manager-approved cancellations working.
- Test off/on/code-required policies and direct-write bypass attempts in an isolated database.

## Priority 2 — Sales privacy
- A screen prompt cannot hide bill totals already downloaded for offline receipts. Restricting the screen alone is not a complete fix.
- Hold changes to shared settled-receipt access until the owner answers the outstanding question. Keep running service and this terminal's offline records intact.
- Do not mark the sales finding fixed while ungated downloads remain.

## Priority 3 — Four warnings
- Verify cloud write policies stop non-admins after pause/expiry.
- Verify only order-handling roles can ask guests to pay.
- Verify delivery links reject fake Google domains at the staff display boundary.
- Verify order-ready alerts use immutable guest-provided phone/consent, permitted staff roles and one-time delivery claims.
- Reuse current safeguards where correct; strengthen only demonstrated gaps.

## Verification and completion
- Use isolated records for writes and never send real WhatsApp messages during tests.
- Read back deployed policies, functions and trigger bindings after any managed migration.
- Run related permission, billing, split, synchronization and map-link tests.
- Update only the selected findings with verified fixes; leave blocked or incomplete work open.