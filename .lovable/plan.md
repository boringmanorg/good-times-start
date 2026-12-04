# Security report — 4 Dec 2026 (report only, nothing changed)

Scans run today: basic security scan (no issues), database linter (96 items), and saved deep-scan results (8 open findings). No finding is marked ignored. The linter reported no auth-setting warnings (leaked-password protection, OTP expiry) and no Postgres upgrade notice.

## Deep-scan findings (agent_security_v2), all open

| Level | Finding ID | Where | Risk for a live POS | Recommended fix |
|---|---|---|---|---|
| Error | lov_finding_18dd6c51965c55f0 | AdminCodeGate / cloud-sync / reports Overview | Cashiers can see recent sales totals without the admin code, because sync downloads the bills anyway | Accept as offline-first design (bills under 36 h must sync), or hide report totals from non-admins and keep only operational views |
| Error | lov_finding_2eef9a4234d56fc4 | PinGate (discount) | A cashier can give discounts without the admin code by writing the bill directly | Cloud check: a non-admin may change discount on a bill only with an online approval token (like approve_settlement) |
| Error | lov_finding_c4ce5e597295bc61 | Bill screen (discount) | Same discount bypass, reported from the bill screen | Same fix as above (one cloud guard closes both) |
| Error | lov_finding_8dad355e8ca2f9aa | Waiter app (remove sent items) | A captain can remove items already sent to the kitchen without the code, lowering the bill | Cloud guard: removing sent lines needs owner/manager or an online approval |
| Warn | lov_finding_4431e5eef6bd924b | restaurant_records write policy | Staff of a paused/expired outlet can still upload records | Add account_is_live to the insert/update policy (owner/manager exempt for recovery) |
| Warn | lov_finding_55502647e7d5dcab | sendOrderReadyMessage | Staff could send the "order ready" WhatsApp to any number | Send only to the phone saved on the guest order, never a passed-in number |
| Warn | lov_finding_8cc9fdfd3d7b9a75 | confirm_guest_order_payment | Kitchen or other members can ask a guest to pay | Restrict to owner/manager/cashier/captain |
| Warn | lov_finding_dc8cabb9400e7123 | Delivery map link | A guest can paste a fake "map" link staff may open | Accept only Google Maps hosts when saving/showing the pin |

## Database linter — security

| Level | Lint | Affected | Risk | Recommendation |
|---|---|---|---|---|
| Info | RLS enabled, no policy (9) | admin_code_uses, kot_submission_tickets, password_reset_codes, platform_admin_emails, restaurant_admin_keys, restaurant_number_allocations, restaurant_void_approvals, restaurant_void_totp, settle_approvals | None — these are deny-all on purpose, used only by server functions | Leave as is |
| Warn | Anon can run SECURITY DEFINER (12) | guest_order_marketing, guest_order_status, guest_order_update, guest_reservation_status, log_qr_scan, manage_guest_reservation, place_guest_order, place_guest_order_v2, public_booking_availability, public_storefront, request_guest_booking, request_guest_reservation | Expected: these power the guest QR/booking pages and check tokens/limits themselves | Keep; one to review: manage_guest_reservation (staff action) should not be anon-callable if it does no member check |
| Warn | Signed-in can run SECURITY DEFINER (75) | Staff/console RPCs (approve_*, platform_*, allocate_restaurant_number, issue_gift_card, …) | Expected: each checks role inside | Keep; spot-check the older admin_* functions (admin_accounts, admin_save_plan, admin_update_account, admin_record_payment) still check super admin, or drop them if unused |

## Database linter — performance (not security)
- 5 unindexed foreign keys, 32 policies re-evaluating auth per row, 7 tables with duplicate permissive policies. Low impact at current size.

## 4 Dec migration — confirmed resolved
- No trigger-only function (guard_*, protect_*, bump_*, etc.) appears in either "can execute" list.
- No search_path warning for slugify (no mutable-search-path lint at all).
- public_storefront is still listed only because guests must call it; there is no data-exposure finding about it, so the dining-table issue is gone.

## Prioritised fix list
1. Cloud guard for discounts and removing sent items (closes 3 errors).
2. Block record writes for non-admins of lapsed outlets.
3. Order-ready WhatsApp only to the order's saved phone.
4. Limit confirm_guest_order_payment to order-handling roles; check manage_guest_reservation's anon access.
5. Validate delivery map links to Google Maps.
6. Decide on the cashier sales-visibility finding (accept or hide totals).
7. Review/remove legacy admin_* RPCs; later, performance tidy-up.
