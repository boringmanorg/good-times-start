# POS expansion

## Selected security fixes — 1 Jan 2027
- [x] Prevent repeat gift-card redemptions, cross-outlet campaign changes and forged invitation issuers; apply the safeguards to the scanned Cloud copy.
- [x] Hide removed record contents from non-admins and sync content-free deletion notices; preserve administrator recovery and unsent local edits.
- [x] All 1,147 application tests, isolated PostgreSQL security checks and the build pass; marked four selected grouped issues fixed and left the dish-cost issue open, with no other findings changed.
- [x] Keep recipe quantities and standard ingredient costs behind the admin/costing permission: staff receive cleaned menu/material records, shared-device caches are scrubbed, and admins can restore full records.
- [x] Cloud policy and cleaned staff-read function verified; isolated PostgreSQL checks, focused sync/cache tests and the production build pass.
- [ ] Verify 20270101120000_selected_security_fixes.sql, 20270101121000_deleted_record_privacy.sql and 20270101122000_costing_record_privacy.sql on the separate live outlet database after push; no live deployment connection is available here.

## Selected security fixes — 26 Dec 2026
- [x] Prevent finished QR orders reopening; restrict staff team reads; hide deleted guest records while syncing digest-only deletions; reject invitations whose issuer was removed, demoted or disabled.
- [x] Apply and verify the four safeguards on the scanned Cloud copy; isolated database checks and deletion/three-terminal regression tests pass.
- [x] Prevent owners from increasing loyalty points on their own mobile number on the device and in Cloud; reductions, other guests, second-owner adjustments and existing balances remain unchanged.
- [x] Applied the self-adjustment guard to the scanned Cloud copy; isolated SQL and unit checks cover formatted numbers, reductions, other guests and new guest records.
- [ ] Verify the separate live outlet database applies 20261226090000_selected_security_fixes.sql and 20261226120000_owner_self_points.sql after push; no live database deployment connection is available here.

## Selected security fixes — 24 Dec 2026
- [x] Counter-added guests need owner/manager approval before earning points on future bills; existing guests, balances and manual owner adjustments are unchanged. Cloud rules, local calculations and the guest-profile approval control are covered by isolated SQL and browser checks.
- [x] Legacy admin credentials are stripped from Cloud settings and device caches while operational billing rules remain available offline. The settings finding was closed as not applicable; the loyalty finding was marked fixed. No other findings were changed.
- [x] Cloud migrations 0063/0064 applied and verified; all 1,059 application tests and the isolated SQL suite pass. The matching live-outlet migration is ready in supabase/migrations/20261224090000_selected_security_fixes.sql.
- [ ] The two removed-staff offline-access findings remain open: closing them requires an online re-check deadline, contrary to the owner's indefinite offline-device rule.
- [ ] Confirm the live outlet database applies the 24 Dec migration after this change is pushed.


## Selected security fixes — 23 Dec 2026
- [x] Fixed 11 of 13 selected grouped issues: bounded menu-option parsing, gift-card plan checks, owner-only terminal self-approval, owner-only standing guest discounts, live-plan guest order/booking access, order-bound admin approval for screenshot payments, private accounts-cache removal before non-admin access, and retired void-code revocation. No other findings changed or ignored.
- [x] Migration 0062 applied to the Cloud copy and verified by policy/permission queries; isolated PostgreSQL checks passed without production writes. All 1,046 app tests pass; browser checks cover cashier approval, direct owner confirmation and off-plan guest-data denial; latest build is green.
- [ ] Removed staff viewing an offline device remains open pending the owner's choice between indefinite offline access and a 24-hour online re-check.
- [ ] Apply the same migration to the separate live outlet database; this environment's migration tool targets only the Cloud copy.
- [ ] Owner decision: terminal-waiting check-in remains every 8 seconds, or move it to the free-tier minimum of 20 seconds.

## Limited receipt access — 20 Dec 2026
- [x] Add own closed receipts for 36 hours using immutable first-cloud-closure evidence, not mutable editor/time fields; other receipts use an exact, online admin-code lookup. Migration applied and policies verified on the project's Cloud copy only.
- [x] Keep running bills and offline settlement unchanged; status-only closure checks retire only synced mirrors with no pending bill/KOT writes, conflicts or drafts. Offline settlement records its local owner; approved receipts remain in panel memory only.
- [x] Isolated SQL tests verify own/other/admin/anonymous/nonmember access, immutable expiry, exact approved lookup and status-only closure reads. Browser verifies own offline receipt access, hidden other receipts, exact approved lookup and offline lookup refusal; warning explains data already observed and totals of own receipts. Full suite passed 983 tests before the final kitchen-queue safety test.
- [ ] Confirm deployment to the separate live database before publishing; Lovable's database tools target the frozen copy, not the live outlet.

## Three selected security findings — 20 Dec 2026
- [x] Move report reads and exports inside the approval boundary; code-required reports use approved server records and expire after 14 minutes. Preserve operational Bills and offline billing.
- [x] All 972 regression tests pass; isolated PostgreSQL verifies staff-limit activation, existing-member edits, permitted activation, live/expired guest updates, and report approval expiry. Browser verifies no approved report request before code and populated figures afterward; latest build is green. No production test writes.
- [ ] Apply docs/migrations/2026-12-20-selected-security-fixes.sql to the live external database (17 Dec migration prerequisite); no direct live schema deployment connection is available here.
- [x] Owner revised receipt access (20 Dec): own receipts for 36 hours; other receipts need exact online admin-code approval. New safeguards are implemented and applied to the Cloud copy; live external deployment remains open. Summary still warns that own receipts and information already observed can reveal sales; no finding marked fixed or ignored.

## Remaining LCP startup work — 20 Dec 2026
- [x] Fresh visitor baseline: Tables LCP p75 5.045 s (38 readings), FCP 2.843 s (38), TTFB 249 ms (45); home LCP 2.716 s (5, too little data to rate).
- [x] Make deferred installation tools truly lazy in both staff entry points; wait until first content before marketing outbox downloads. Do not preload the body font: the active theme uses a fallback family, so a preload would waste bandwidth; typography is unchanged.
- [x] Homepage and populated offline Tables browser checks pass without page errors or horizontal overflow; printing stays immediate in startup tests. All 969 tests pass; latest app build is green. Development timing is noisy and does not establish a production LCP gain.
- [ ] Publish and gather new visitor readings before claiming a real-world LCP improvement.

## Real-visitor LCP improvement — 19 Dec 2026
- [x] Baseline: overall LCP p75 4.58 s (82 readings); Tables 5.27 s (39), Manager 4.56 s (19), public home 2.76 s (7, too little data to rate). Home TTFB p75 1.15 s (22). A slow-connection/slower-CPU Tables check requested 113 resources before its main content.
- [x] Let the floor paint from tables, running bills and drafts while full closed-bill history reconciles stale display state separately; reuse the running-bill read for counter cards.
- [x] Hold sync, install, alerts and update checks until two seconds after signed-in content; preload other screens four seconds later still. Keep explicit printing and incoming print watchers immediate.
- [x] Keep public website HTML CDN-cacheable for one hour; staff, guest and sign-in responses remain uncached. Preload the self-hosted heading font used by the public headline.
- [x] All 968 tests pass and production build succeeds. Browser verifies offline floor, delayed Bookings, opening a table bill, public headline and font preload with no page errors. Cold local measurement: 33 resources versus 47 earlier, but LCP 2.09 s versus 2.00 s, so no speed gain is claimed from this noisy development comparison.
- [ ] Publish and collect fresh real-visitor p75 to verify improvement. A production before/after timing is not verified: the temporary Vite preview cannot serve this worker build (expects an absent server.js).

## Six selected access-control findings — 17 Dec 2026
- [x] Offline number claims require the caller's own active designated terminal; current owner membership replaces the account creator's lingering authority for outlets, billing details and payment history.
- [x] Code-required Dashboard and Dish costing read only through a cloud RPC that checks approval id, caller, purpose and 14-minute age; Brand now uses the same gate as Menu.
- [x] All 962 app tests pass; isolated SQL checks cover all six rules, and browser checks confirm Dashboard and Dish costing request no figures before approval and send the exact approval afterwards. No production test writes.
- [ ] Apply docs/migrations/2026-12-17-selected-access-fixes.sql to the owner's live database before publishing the new approved-read screens; this sandbox has no direct connection to that database.

## Staff startup: faster Tables without weakening offline billing — 17 Dec 2026
- [x] Baseline: published Tables cold load LCP 1.48 s, FCP 0.69 s; main JavaScript ~249 KB and app shell ~82 KB transferred. Local comparison load: LCP 1.96 s.
- [x] Kept auth, IndexedDB billing, durable drafts/outbox, numbering and printing behavior unchanged; guest/admin tools now load outside the eager shell, public auth outside the shared entry, and the cloud sync engine just after the frame with reconnect retry.
- [x] All 951 tests pass. A real local UI flow sent KOT/0101 for a ₹60 running bill with the device offline; reopening still offline retained the bill, KOT and five queued changes. Deliberate offline sign-out returned to /restaurantpos and cleared the remembered login. Guest QR menu still loads with no page errors.
- [x] One matching local cold-load comparison: Tables LCP 1.96 s → 1.20 s (39% faster); shared development entry 407.5 KB → 345.1 KB (15% smaller); measured long-task time 427 ms → 219 ms. Production bundle sizes and visitor LCP need a later publish and fresh readings.

## Two selected security findings — 11 Dec 2026
- [x] Move TAB Bistro recipes and ingredient costs to server-only data; both import paths require confirmed TAB Bistro owner/manager membership.

## Seven selected security findings — 10 Dec 2026
- [x] Protect WhatsApp audience spreadsheet phone cells from formula evaluation; regression test added.
- [x] Existing saved baseline already restricts points adjustments to the owner; disposable database regression verifies managers cannot insert, change or remove credit and preserves owner adjustments. No new live rule required.
- [x] Recipes: the cloud refuses a new or changed recipe from an outlet whose plan has no recipe costing (existing recipes stay and can be removed). 11 cases pass on a throwaway database. Finding closed as not applicable for reads: recipes are the outlet's own data.
- [x] QR scan counting: public counting switched off (nobody outside the server can call log_qr_scan); Marketing → Results shows guest orders per QR code from real orders. Old counts are kept, no longer shown.
- [x] Screenshot payments, gift-card activation, campaign recipients: left as the owner designed them (no payment gateway; staff check the screenshot, a second person confirms a gift card, owner/manager send to opted-in guests only). Findings closed as accepted design.
- [ ] The two rules above reach the owner's database when this save is pushed to GitHub (supabase/migrations/20261210110000_recipe_plan_guard_and_scan_counting.sql). Check once after the push.

## Loss watch, billing brain, month filters — 9 Dec 2026
- [x] Loss watch (Summary → Loss watch, owner/manager): paid or printed bills cancelled later, orders cancelled after the kitchen had them, bill numbers with no bill, kitchen made more than billed, items removed after KOT, payment corrections, discounts above the staff limit, NC bills, hand round-offs, pay-later bills, old table bills, and logins that stand out; Excel export. 16 rule tests; tried on the restaurant's past bills in a test browser (read only).
- [x] This month / Last month: Summary (all tabs), Purchase → Purchases and History, Guests (came this month / last month), Audit log, Brand.
- [x] Billing brain: notes before settling (discount above the limit, NC, items taken off after the kitchen had them, ₹0 dishes, very large quantities), "Goes with" dish suggestions on the bill (last 60 days of bills), and "What to try next" advice on Summary → Insights. 12 rule tests; suggestions and advice seen in a test browser.
- [ ] Not tried: the settle notes on a real counter bill, and Audit log / Brand month filters against the live database (they need a real sign-in).

## Roles reliability, guest order lookup, password links — 9 Dec 2026
- [x] Roles: every switch is checked where its action happens (audited); a saved change is now sent at once and reports sent / waiting / refused; sign-out sends unsent changes first and warns. The saved Dashboard setting for Reception is "On" (admin, 8 Dec 11:22 pm); owner will set it himself.
- [x] Console opens from the page picker's address (/console/{-$sub}).
- [x] One-time password links in the console (typed passwords removed). Not tried with a real super admin sign-in.
- [x] Guest "Find my order" by mobile number and date, 7 days, helpdesk admin@xtsy.one for older bills. Rule tested on a throwaway database; screen tested with sample answers.
- [ ] The lookup rule reaches the owner's database when this save is pushed to GitHub (supabase/migrations/20261209010000_guest_orders_lookup.sql); until then the screen says lookup isn't switched on. Check it once after the push.
- [ ] Not tried on the new database: placing a real QR order end to end (no test orders are written to the live restaurant).
- [ ] Open question for the owner: the counter asks the cloud for print jobs every 2.5 s (claim_counter_print); at 8-10 outlets that alone could use most of the free plan's monthly transfer.

## Move the database to the owner's own Supabase project — 9 Dec 2026
- [x] Structure file written from the live catalogue (36 tables, 136 functions, 39 triggers, 50 policies, privileges); rebuilt on a throwaway PostgreSQL 17 it matches the live database line for line.
- [x] Data copy rehearsed on the throwaway database: every table, every row identical (1,782 records, 5,225 audit lines, numbering). Bookings check slowed from 3 s to 20 s.
- [x] Structure applied to the new project (36 tables seen there); four sign-in accounts copied with their ids and passwords; all data copied and compared row by row: ALL TABLES MATCH (9 Dec, 02:45 IST, counters closed, last sale 23:22).
- [x] App and server code read one switch (OWN_PROJECT_LIVE in src/lib/cloud-config.ts). With it on, the guest menu loaded from the new project and sign-in reached it; 768 tests pass. It is OFF again: the new project answers sign-in with "Email logins are disabled".
- [x] Owner enabled the Email provider in the new project (checked: a wrong password now answers "Invalid login credentials").
- [x] 9 Dec 03:00 IST, counters closed: source unchanged since the copy, `--verify` ALL TABLES MATCH, the four running room bills (10B, 10A, 8A, 6) and POS 225 / KOT 609 read back from the new project, OWN_PROJECT_LIVE = true, `--finish` run, guest menu and sign-in page load from the new project, 768 tests pass.
- [ ] Owner: publish before opening, then sign in once on each device; a real staff sign-in, live sync, bookings and the admin code on the new project are not yet tried.
- [ ] After the switch: set Site URL to https://www.posbyxtsy.club in the new project's Authentication → URL Configuration (console "Forgot password?" emails); watch the usage page for a few days.

## Selected security fixes — 8 Dec 2026
- [x] Loyalty value: Cloud stamps manager-settled bills as ineligible for earning, preserves that stamp, and checks every points tender against the guest's eligible unspent balance with guest-level redemption locking. Existing 230 settled bills were not rewritten. Disposable SQL checks, 26 focused tests, typecheck and automatic build pass; no production test writes.
- [x] Enforce live booking entitlement on staff status/table changes, covering management and allotment RPCs. Applied guard verified in Cloud; saved-migration tests pass in disposable PostgreSQL with no production guest writes. Sales access unchanged.
- [x] Below-menu cashier bills: the cloud refuses a cashier/captain settlement with an item below the menu price (prices from the last 7 days still pass; owners/managers unchecked). 16 cases pass on a throwaway database; no bill from the last 10 days and no running bill would be refused. Not tried from a counter.
- [x] Gift-card funding: a new card stays unusable until another owner/manager already on the team, or XTSY in the console, confirms the payment. 9 cases pass on a throwaway database; screens not tried in the browser; needs publishing.

## Monitoring fixes — 7 Dec 2026
- [x] Restore operational Bills access without exposing gated aggregate sales; 20 regression tests and isolated cashier receipt/readback checks pass with sales Off and On with admin code. No production writes; not published.
- [x] Restore plan-gated gift-card, audit and marketing reads through a member-only feature helper. Deployed policies/function privileges verified; isolated database checks cover eligible, off-plan, other-account and anonymous callers.
- [x] Carry waiter print approvals to the designated counter and persist the official number before printing. Deployed queue guards verified; isolated database handoff, refusal, retry/no-replay checks and simulated waiter→counter browser print pass. Physical printer unverified; not published.

## Selected security fixes — 6 Dec 2026
- [ ] Harden discount and kitchen-item guards against direct bill-payload changes; preserve legitimate splits and approved actions.
- [ ] Verify paused-outlet writes, guest-payment roles, delivery-map links and order-alert recipients against deployed safeguards.
- [x] Owner revised receipt access (20 Dec) to own receipts for 36 hours plus approved exact lookup for others. Preserve offline billing and warn about residual exposure; external live deployment remains open above.
- [ ] Run isolated regression checks, verify deployed safeguards and update only the eight selected findings.

## TAB Bistro public website
- [ ] Build public restaurant home, live menu, visit/opening-hours and gift-card enquiry pages; link from XTSY website.
- [ ] Verify public navigation, real menu/logo and mobile/desktop layouts without business-record writes.
- [ ] Confirm opening hours with the owner; do not publish invented hours.

## Gift-card checkout
- [ ] Link gift-card tenders and split payments to bills atomically in Cloud, with safe retries and brand isolation.
- [ ] Add checkout balance lookup, receipt/report labels and isolated workflow/regression checks; no production test money.

## Purchase form and approval-based returns
- [ ] Add labelled New item rows and purchase date; save new catalogue items and purchase together, with Billdesk requests pending admin approval.
- [ ] Start local/cloud 48-hour returns from approval; test purchase submission and return boundaries without production test writes.

## Finish QR payment migration
- [x] Verified existing private screenshot storage/payment schema; applied and read back room-only deferred-payment enforcement in Cloud, updated checkout and payment wording, passed 26 tests and public/room checkout browser checks with no errors or live orders. Automatic build OK. Checkout changes await publishing; actual guest payment submission was not exercised.

## Purchase ledger
- [ ] Replace Stock with Purchase and Items catalogue; show standard prices, latest quantity/price, frequency and full purchase history.
- [ ] Disable recipe deductions, lock purchase items/bills, and implement linked supplier returns within 48 hours with local/cloud validation.
- [ ] Run purchase/settlement regression tests and isolated signed-in desktop/mobile purchase-to-return workflow.

## Guests and nearby printing
- [ ] Fix guest-detail horizontal clipping and steady scrollable sizing; add authorized nearby print controls on saved bill/KOT surfaces while keeping Business Manager thermal printing blocked.

## Steady Orders browsing
- [x] Keep Orders at a stable viewport-constrained height with stationary filters, internally scrolling lists and uniform selection rows. Bill/KOT previews expand immediately below the selected row, with only one preview open. Signed-in checks at 1280×1800, 803×695 and 390×844 verify identical window bounds across selections, 64px rows, inline previews and no overflow/runtime errors; 12 history/print tests and automatic build pass. No production writes or print jobs. Not published.

## Financial sync and NC bills
- [x] Repair queued legacy zero-payment settlements durably without losing bill identities or real payments; retain mismatched bills for retry and acknowledge unrelated successful atomic uploads. Explicit Close NC bill records an empty payment array. Isolated signed-in browser verifies original-bill retry, real Cash ₹60 retention, failed-bill queue preservation, itemised Orders history and NC closure after saved KOT; 39 targeted tests and automatic build pass. No production writes. Counter-local backlog repair runs on its next sync after publishing; actual device history readback remains unverified until then.

## Booking cancellation audit
- [x] Show latest restaurant cancellation instead of an earlier settlement, distinguish zero-total closures without payment, and enforce a token-scoped 60-second guest cancellation deadline through an applied migration. Accepted kitchen orders remain staff-managed.
- [x] Audit public QR guest requests and POS/admin controls without production record writes: token-scoped status, safe public occupancy, separate QR bills and admin ordering switches verified in source; restrict staff QR mutations to floor roles and add stale-status checks. Physical scans, all role sign-ins and real guest cancellation remain unverified.
- [x] Carry exact reservation identity into drafts/bills; queue cancellation cleanup offline and remove only the linked booking after authoritative readback. Isolated signed-in floor cleanup/label checks pass without reload; 43 focused tests and automatic build pass. Existing malformed zero-value payment records are not rewritten; future zero-total settlements record no payments. Frontend changes not published.

## Orders KOT printing
- [x] Add per-submission and per-station print controls using existing authorized device routing. 29 print/history tests pass; signed-in Orders shows saved KOT controls and dispatches item names/quantities to the browser print host with printing intercepted. No production record writes or physical printing; not published.

## Live table status board
- [x] Simplify Tables to prominent inline counts; include all Room/Dine-in running bills under Counter orders and nonfinancial allotted-guest entries, remove Active KOTs and standalone booking sections, and move acceptance/decline into a top-bar notification panel before Orders. Pending requests never annotate the floor, even after arrival; accepted guests appear on tables without implicit financial records. Thirty tests and isolated desktop/tablet/phone checks pass, no overflow/runtime errors or production writes. Public guest status stays pending until allotment. Not published.
- [x] Add booked, settled-today, occupied and free floor filters plus read-only active KOTs from indexed local records; preserve holds, reservations and existing offline sync. Eight board-rule tests plus existing floor/reservation/submission suites pass.
- [x] Hide the separate Kitchen entry and redirect its old URL to Tables until confirmed. Isolated signed-in counter checks verify payment-day settlements and active KOT removal on settlement without refresh; desktop/tablet/phone show no overflow or runtime errors. Automatic build OK. No production writes; real cross-device sync and publication not performed this turn.

## Public guest reservations
- [x] Accepted upcoming bookings now annotate Tables immediately, appear in Orders → Bookings and carry guest details through explicit Start order into a local draft. Guard existing running bills/other guests' drafts. One root notifier chimes and shows a new-request toast after browser sound activation; Enable sound provides a device test. 30 tests pass, automatic build OK, isolated signed-in flow verified table reservation, Orders entry, three sound tones and guest-filled cart with no page errors or production writes. Publishing not requested; physical speaker and waiter-role checks remain unverified.
- [x] Add public QR arrival bookings, occupancy-only public data, token-scoped guest status, staff confirmation and serialized overlapping-slot protection; additive migration applied without creating bookings.
- [x] Show dated arrivals beside floor occupancy and kitchen/settled-room history; active slots mark free tables reserved for display only. Add waiter reservation controls and admin QR download.
- [x] Cache staff arrivals in IndexedDB and refresh on reconnect; preserve guest draft/request identity across refresh. 25 targeted tests and automatic build pass; public mobile availability/validation has no page errors or overflow. Isolated staff confirmation reads back and appears in kitchen/settled view, with saved arrivals retained offline.
- [x] Publish and verify the live public QR: HTTP 200, real authorized TEST BOOKING for Bonfire 1, two guests, November 7 at 14:21 IST; reservation e65874fa-7daf-4dad-8dc1-4d768938e77a confirmed at counter and visible on Kitchen after 3.23 seconds and alongside Settled rooms. Guest confirmation survives reload, with no page errors. Test reservation remains confirmed; no bill or KOT created. Basic security checks and 25 tests pass.
- [ ] Waiter-specific sign-in and physical QR scanning remain unverified: injected Reception cannot access waiter mode; no physical camera/device available.

## Offline official numbering
- [x] Cache 20 cloud-reserved POS and 20 KOT numbers on operational devices; consume atomically offline and retain original cloud reservation IDs without renumbering printed tickets.
- [x] Verify retry, exhaustion and concurrent consumption in tests; signed-in preview counter created a Milk Chai KOT offline and a second Kitchen received its unchanged number through an isolated cloud mirror after reconnect. 331 tests and automatic build passed; no production records or sequences changed.
- [ ] Publish and verify real counter-to-kitchen reconnect: awaits an explicit publish request; physical printing remains unverified. Multi-device chronological gaplessness is not promised because reserved blocks prevent collisions.

## Kitchen view and settlement dates
- [x] Add a separate live kitchen screen with grouped station KOTs, cancellation slips and rooms settled on the selected day.
- [x] Align POS settled history, hourly sales and report date displays/exports with settlement timestamps; retain invoice creation dates.
- [x] Verify signed-in Reception kitchen/history views on desktop and tablet with production writes blocked; 37 targeted tests and automatic build passed. Kitchen-role device sign-in remains unverified; publishing not requested.

## November 7 startup and deep release audit
- [x] Repair the reproducible blank homepage without changing restaurant data; verified signed-out and signed-in entry.
- [x] Run existing unit/sync/printing checks: 317 tests across 58 files, typecheck and automatic build passed; release gaps recorded in docs/DEEP_RELEASE_AUDIT_2026-11-07.md.
- [x] Implement the audit's Windows browser print-dialog fallback without enabling peer printing; both readiness states dispatch once in tests.
- [x] Publish the loading repair; live root returns 307 to Tables, existing Room 10A bill and Orders load with no page errors and all restaurant writes blocked.
- [ ] Harden unresolved sync contract fallback, crash-atomic conflict decisions and uncertain printer claims; requires reviewed changes and disposable database/browser regression, not production experiments.
- [ ] Complete Lighthouse/React profiles, real IndexedDB quota/upgrade/cross-tab tests, installed-worker deployment recovery and full authorized Manager/Waiter E2E; current evidence is limited to automated browser entry checks and mocked sync tests.
- [ ] Native Android packages and physical printing validation: blocked by signing credentials, device/printer access, and native packaging outside the supported web stack.

## Wireless waiter printing
- [x] Queue explicit waiter KOT/bill requests for a designated connected POS device; preserve offline requests and avoid peer printing.
- [x] Remove Business Manager tables and thermal-printer access while preserving report printing.
- [x] Test routing and access rules: 260 regression tests pass; signed-in manager gates and retained waiter Room 7A bill-print request verified without runtime errors.
- [ ] Publishing requested; fresh live counter opened Room 7A and reports without errors, but still served previous printer/manager controls. New deployed routing needs verification after rollout. Real counter must save silent printer setup and select Receive waiter printing here; physical output remains unverified. No bill settled or test sale added.

## Hotel counter corrections
- [x] Count KOT submissions rather than station tickets; add independent daily device-safe KOT numbering and table/section print context.
- [x] Add guest-only QR requests entry under Counter orders; preserve POS/waiter acceptance and admin-only controls.
- [x] Remove builder cleanup diagnostics from staff Sync screens.
- [x] Add Hotel declaration, stable device-bound Cash Counter, settled-day close accounting and dated close history.
- [ ] Complete published end-to-end verification after deployment: publishing scheduled, but fresh live check still serves the previous controls. Preview Reception Orders/QR/Cash Counter verified with zero runtime errors; 252 tests pass. No test sale or cash-close record created.
- [x] Review completed security findings and verify existing staff access without broadening privileged roles; Reception and Waiter already active. Basic checks clear; deep scan retains the owner/manager campaign-recipient warning.

## Counter rollout and floor creation
- [x] Add direct Add section / Add table forms; verified create, refresh, second table and test-table cleanup under owner session.
- [ ] Connect real Swiggy/Zomato orders; blocked pending approved partner API access and documentation.
- [ ] Publishing requested; current preview opens Room 666 and safely gates unconfigured KOT printing (24 tests passed). Published end-to-end check awaits deployment: live check still showed older controls.
- [ ] Check actual 2-inch thermal paper; requires access to the user's counter printer.
- [ ] Complete security clearance; remaining campaign-recipient warning needs a decision on restricting owner/manager sends to saved opted-in guests.

## Orders window
- [x] Hide unconnected aggregator entry buttons; keep historical bills.
- [x] Default to running bills; add dated bill/KOT/settled/cancelled history and preserve guest acceptance.
- [x] Verify history filters and running-bill opening (3 tests and signed-in preview).

## Device-local thermal printing
- [x] Block incoming-order printing and unconfigured browser print dialogs; preserve local direct transports.
- [x] Standardize thermal typography and preserve per-device 58/80 mm choices.
- [x] Verify local print dispatch and no print jobs on a second signed-in device at both paper widths (16 tests passed).
- [ ] Verify physical silent output; requires the printer device launched with the silent Chrome shortcut or configured RawBT.

## Restore merged GitHub fixes (#24–33)
- [x] Restore missing merged code and CI changes; exclude unmerged #34 and preserve numbering.
- [x] Apply membership and paid-bill approval safeguards to Lovable Cloud.
- [x] Run regression tests and signed-in preview checks (238 tests; Sync close/Escape/outside and sign-in links).

## Counter bill numbering
- [ ] Add owner-authorized reset with collision protection and durable counter series metadata.
- [ ] Rename the retained bill and linked references to TBX/26-27/0001; next number 0002.
- [ ] Run numbering, permission and sync tests; verify the owner reset through the screen.

## Live app completion
- [ ] Finish guest table selection and verify checkout reaches the signed-in POS and another device.
- [ ] Add GSTR-1 and sales exports to the standalone live reports app.
- [ ] Correct reports install identity while preserving counter and waiter install identities.
- [ ] Run mobile/tablet/desktop checks and sales, guest-order, and sync regression tests.

## QR ordering refresh
- [ ] Modernize the guest menu with category browsing, search, dietary filters, and clear table context.
- [ ] Repair cart restoration and submission recovery without changing offline POS storage.
- [ ] Add QR readiness checks, live-site links, individual table QR downloads, and admin access to branding.
- [ ] Verify guest ordering, saved admin settings, regression tests, and preview build.

## Owner sales and menu advisor
- [ ] Add editable sales/menu input and a current-period POS summary in Insights.
- [ ] Add owner-authorized AI Gateway analysis with safe failure handling.
- [ ] Test data filtering, validation, permissions, and signed-in analysis.

- [ ] Add secure staff sign-in and session-aware account controls.
- [ ] Add offline held bills and quantity-based bill splitting.
- [ ] Add tracked menu stock, low-stock alerts, and settle-time deduction.
- [ ] Sync signed-in orders and inventory with Lovable Cloud.
- [ ] Build table-first live ordering with editable item selection and cart beside it.
- [ ] Send and print station-routed KOTs before bill printing and settlement.
- [ ] Add manager sync status, actionable errors, and AI-assisted diagnosis.
- [ ] Verify sign-in, table ordering, KOT-before-bill, sync recovery, and current build.
## Room 666 KOT recovery and guests
- [x] KOT button now sends exactly the items shown as "not sent" (bill counter could be ahead of saved tickets, so KOT sent nothing).
- [x] Tickets synced before their bill now link to it on every device, so sent items never show as unsent.
- [x] Recorded Room 666 waters in history: KOT/0012 (4) and KOT/0013 (2, printed earlier).
- [x] Guests list fills from names on running and settled bills; WhatsApp allows guests whose consent staff recorded.
- [x] Exported live menu (131 items, 23 sections) for corrections.
- [ ] Apply the owner's menu corrections once returned.

- [x] Menu: only Export/Import + admin-only Add dish; remove TAB Bistro menu and printed-prices buttons

## Nov 17 — three features at once
- [x] In-app recipe editor in the dish editor (Pro Lite+, syncs with menu)
- [x] WhatsApp review prompt → Google profile + Instagram (Pro+, feedback)
- [x] Gift cards across outlets, managed on /brand (gift_cards)

## Security findings, 11 Dec 2026
- [x] Blocked or waiting terminals can no longer change records (push must name its terminal; rule saved, applies on push to GitHub).
- [x] Payment screenshots open only for owner, manager, cashier and captain.
- [x] Remembered sign-in lasts 3 days without the cloud (was 7); an open app re-checks it every minute until the cloud answers, then every 30 min; a removed login clears the device.
- [x] POS Manager and Waiter Pro no longer open on a remembered sign-in until the cloud confirms it; only POS Billdesk opens offline (owner's rule: only Billdesk bills offline). Accepted remainder: a removed login at a Billdesk counter kept offline, up to 3 days.
- [x] Roles on the device come only from a cloud-signed grant; an edited role is rejected.
- [x] 15 Dec 2026 (owner: "Never log out devices automatically"): supersedes the 13 Dec online-opening rule and all earlier grant-expiry rules. Every approved app reopens offline indefinitely; only explicit sign-out or cloud-confirmed admin termination forgets it. Deliberate sign-out is local to the device and works offline.
- [ ] Not yet checked with a real sign-in on a counter (needs a staff password); verify offline reopening and manual sign-out after publishing.

## Website consent and GTM — 17 Dec 2026
- [x] Add region-only consent choices and permanent Cookie settings on public pages.
- [x] Verify accept, reject, separate choices, privacy reading, mobile layout, privacy signals, and staff exclusions.
- [x] Inspect published GTM-W6CXLC4T: real runtime initializes GA4 G-LM9XMYZ4LH and sends measurement requests (intercepted in testing). No Google Ads destination found in the published resource.
- [ ] Google account owner: disable automatic user-provided data collection unless intentionally approved; verify property receipt in Tag Assistant / GA4 after the website is published. Account settings and live receipt cannot be changed or confirmed from this project.
