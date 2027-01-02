<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

> **Publishing is OFF (owner, 1 Jan 2027, 6:30 pm: "stop auto publish for now until i turn on").** Push finished, tested work to `main` so it shows in Lovable, but do not publish / deploy until the owner says to turn publishing on again. This replaces the standing publish approval of 25 Dec 2026. Database changes that the published app depends on still need the owner's yes.

- Use the app-only BillPrintButton for saved-bill controls to share authorization and designated-counter routing; keep it out of the consumer-safe library barrel because it depends on staff sessions and POS records.

- Keep Orders in a fixed-height dialog with stationary filters and an internally scrolling list; render history previews within their selected row so opening receipts does not resize or recenter the window.

- Before retrying queued settlements, durably remove only valid zero tenders when retained payments still equal the total; preserve all bill identities, amounts and atomic units, acknowledge unrelated successful units even when another fails, and close NC bills with an empty payment array rather than a fictitious cash receipt.

- Keep guest reservations in a separate RLS-protected arrival ledger with public availability-only RPCs, token-scoped guest status and member-authorized transitions; upcoming accepted bookings annotate floor/Orders, explicit Start order prepares only a guarded local guest draft, and one root notifier sounds on newly observed requests after browser audio unlock. Never create bills, settlements or KOTs implicitly.

- Keep IndexedDB as the offline source of truth and mirror signed-in users' orders and stock to Lovable Cloud, so sales continue during network outages.
- Keep durable active-order drafts and sync health metadata in IndexedDB; only use cloud sync as a signed-in mirror so checkout and kitchen service remain available offline.
- Reserve official POS/KOT numbers through the existing member-authorized allocator while connected; consume reservations atomically in IndexedDB, retain their cloud request identity on records, and never renumber them on reconnect or invent a number after reserve exhaustion.
- Strict POS/KOT series: online devices take the next cloud number; NUMBER_RESERVE_TARGET stays 0. Offline, only the designated counter (counter_print_routes) continues from its last synced sequence; claim_offline_number confirms those in order before push, and a taken number uses the fresh-number fallback.
- Running bills stay unnumbered; bill-numbering.ts allocates the POS number at settlement or first print (bill uid as request key), and the server guard refuses settled bills without one.
- Orders → History has KOTs, Settled (with All/Cash/UPI/Card & other filter), NC (settled with no payment) and Cancelled, each listed on the day it closed; running bills stay in the Running tab. Table reservations and QR order history live in the header Bookings dialog, not in Orders.
- Guest QR orders get a server QR series (guest_orders.qr_no → QR/0001) until settlement assigns a POS number.
- Room QR ordering is configured in restaurants.ordering.rooms (room-logic.ts); priority rooms stay on and the server refuses closed rooms.
- Guest QR requests live in header Bookings → QR orders; Orders has only Running and History.
- Printed QR material defaults to the Noir theme in qr-print.ts (black card, gold border, white QR tile, gold table pill; 26 Nov 2026); XTSY and Classic stay available.
- Spare-number caches use `reservedNumbers:v3:`; cloud-refused records get a fresh number and keep the old one as printedBillNo/printedKotNo.
- Offline-number claims run before each push but never block it (a failed claim is retried next sync; unaccepted numbers are renumbered). Live sync polls (60 s; see "Static website and free-tier budget") even while realtime reports connected, so a silently dead socket heals quickly. Realtime notices are applied at once from their row (applyLiveChange) before the confirming sync; applyRemote never replaces a newer stored version with an older one. Bill and KOT edits push immediately.
- A running bill pushed with no common base (a terminal's first upload of a bill the cloud has) adopts the cloud copy when the local copy adds nothing (record-versions adoptWithoutBase; local-only guest details kept); real clashes still go to staff. Each sync re-checks stored bill conflicts (healConflicts) so a terminal never stays frozen on an old copy. Counter-order cards for table bills open via ?table=, not ?bill=; useCart follows ?table changes on a mounted bill screen (a ?bill→?table redirect must switch the table, not leave "Choose a table").
- Sync pushes data first, then app-update.ts checks for a newer published build and reloads; IndexedDB data survives the reload.
- Signed-in shells mount AppUpdateWatcher: every 30 s (and on focus/online) it checks for a newer published build and reloads onto it when the screen is hidden or idle 10 s with no dialog open (at most once per 2 min unattended), else shows a persistent "Update now" toast. Counters stay open all day; a stale counter kept using pre-reset spare numbers (POS/0169…) and its bills were refused.
- iOS standalone apps use viewport-fit=cover with a translucent status bar: top bars must pad by env(safe-area-inset-top).
- Counter numbering resets require an owner-validated cloud RPC with collision checks; sync maps the original counter series into IndexedDB before pushing, while checkout allocates locally above existing invoice numbers to preserve offline service.
- Put authenticated AI Gateway calls in client-importable `*.functions.ts` RPC wrappers with server-side authorization and server-only helpers, keeping gateway secrets and prompts out of browser code.
- Sales/menu AI analysis requires owner membership in the submitted restaurant and sends only reviewed aggregates; recommendations never mutate menu or order records.
- Generate guest QR links from the canonical public origin in qr-ordering.ts, never the current editor origin, so printed cards remain usable outside preview.
- Restore guest carts before enabling persistence and treat order placement success independently of optional marketing recording, so refresh and secondary failures cannot lose carts or invite duplicate orders.
- Resolve app installation identity with app-install-logic and exclude app workers from development and editor hosts; this prevents stale preview assets.
- Keep library component extraction pointed at src/index.ts and export documented public controls there, so the published catalog matches the consumer entry point.
- Dialog and Popover wrappers in src/components/ui render nothing while closed and force-mount while open, so no Radix Presence runs for closed overlays; Presence open/close tracking caused React 19 "Maximum update depth exceeded" blank screens.
- Restore merged GitHub changes selectively without replacing generated Cloud configuration or local numbering protections; apply database safeguards through managed migrations so the preview and Cloud stay consistent.
- Keep KOT end-feed in the shared slip model and use it for browser and ESC/POS output; printer-driver paper length and cutter offsets remain device-controlled.
- Treat cloud order mirrors as data only, never print commands; explicit browser jobs always call window.print(), with kiosk/dialog behavior controlled by Chrome rather than a readiness checkbox.
- Route explicit waiter print commands through a durable local outbox and authenticated, designated-counter claim queue; do not replay ambiguous claimed dispatches, because physical printing cannot be acknowledged by browsers.
- Separate Business Manager from tables and thermal printing while keeping report exports, because administration does not own the counter printer.
- Keep Orders history in indexed local bill/KOT reads and preserve guest acceptance separately; hide aggregator entry until an actual order-sync integration exists, retaining historical order types.
- Create floor sections together with their first table through the existing table save/sync path, so section creation works offline without a parallel registry.
- Persist KOT submission identity and device/day sequence atomically with station tickets; history groups submissions while keeping every station record for printing and sync.
- Snapshot table sections on orders and KOTs so printed history survives floor edits.
- Record settlement time and receiving device on bills; cash closes bind to durable device identity and never settle hotel room bills implicitly.

- Record writes use the versioned `push_restaurant_records` RPC (stale-write conflicts, atomic settlement units), falling back to legacy upsert when absent.
- Keep the generated Cloud `.env` (publishable keys only) tracked, never gitignored: published builds read it, and removing it blanks the live site.
- Redirect empty billing entry in route beforeLoad before mounting cart hooks; preload only core operational screens after sign-in so startup never waits on unused billing or report resources.
- Reconcile stale occupied floor tiles against closed bills for display only, preserving open bills, device holds and new unsent drafts; never rewrite financial records to repair occupancy.
- Kitchen screen is read-only over local KOTs; settlement summaries use payment time, invoice dates unchanged.
- Floor counts come from local floor, accepted bookings and payment-day reads; pending reservations stay in header notifications.
- Orders KOT reprints use the shared PrintHost dispatch and existing reprint authorization; never create new tickets or numbers when printing saved history.
- Reservation identity travels from guest drafts into bills; cancelling queues exact-booking cleanup locally until Cloud confirms.
- Enforce guest self-cancellation deadlines in the token-scoped database RPC and mirror the deadline in guest controls; kitchen-accepted orders remain staff-managed to avoid orphaning financial/KOT records.
- Sync now is restaurant-wide: after its own push/pull it broadcasts "sync-all" on the `terminals-<restaurantId>` realtime channel (terminal-signal.ts); every open terminal then syncs, refreshes Bookings and checks for a new app version. The first terminal whose AppUpdateWatcher finds a new build broadcasts the same signal; remote-triggered checks never re-broadcast. AppUpdateWatcher is mounted in AppShell and the Waiter app.
- src/test/e2e-workflow.test.ts runs a full service on three terminals (counter, waiter, Business Manager) through real sync/numbering/history code with the fake cloud allocator (fakeServer.allocator); keep it passing when changing sync, numbering or settlement.
- The terminals broadcast channel is public: receivers act on at most one sync-all signal per 3 s (SIGNAL_MIN_GAP_MS). Server functions that accept client lists check list length (input-limits.ts) before zod parsing (zod advisory GHSA-mrhx-c7xc-m3w5; project is on zod 3).
- A conflict whose cloud copy is deleted (bill removed for every terminal) offers only "Remove from this device"; the cloud refuses to revive tombstones, so "Keep my changes" would loop.
- QR orders close from the always-mounted Bookings button (useFinishedGuestBills + guestOrderClosing), not only while the dialog is open: a settled bill marks its guest order completed with the POS number in guest_orders.bill_no (shown on the guest page); a cancelled/removed bill marks it cancelled. Auto-closing never closes the dialog. QR numbers are max(qr_no)+1, so deleting test rows resets the series.
- QR order limits live in place_guest_order (docs/migrations/2026-11-09-qr-order-limits-scale-with-floor.sql, applied): per table 8 waiting ('new') orders in 10 min, pickup phone 3 in 3 min, restaurant-wide max(60, 3 × tables) per minute. In PL/pgSQL IF conditions wrap CASE in brackets (IF ends at the first THEN). Guests see a 'kitchen is busy' note after 1 minute unconfirmed (guestWaitMessage).
- Guest ordering pages wear the XTSY look by default (branding.theme "xtsy"; "classic" keeps the brand-colour accent): the .theme-xtsy class in styles.css is put on <html> only while /order is open (so portal dialogs share it), Staatliches for h1/h2/.xt-eyebrow, Manrope body, crimson pill buttons via Button data-slot="button". XTSY prints end with the XT_STRAP ink strap, crimson table pills and XTSY®.
- Two guest QRs: in-house (`/order/<slug>?for=stay`, room picker only) and public (`/order/<slug>`, Book a table / Dine in / Takeaway / Delivery; no tables or their status shown). Public orders go through place_guest_order_v2 (order_type, delivery_address/landmark on guest_orders; min order only for takeaway/delivery); staff seat public dine-in guests by choosing a table on Accept (needsTableOnAccept/seatingChoices). Bookings are party-only (request_guest_booking, 1–15 guests) and staff allot the table (allot_guest_reservation); public_booking_availability no longer exposes per-table occupancy. Migration: docs/migrations/2026-11-09-public-and-inhouse-qr.sql. Delivery bills carry deliveryAddress (printed "Deliver to").
- Both guest QRs open straight on the menu (no landing page). In-house (`?for=stay`): room chosen at checkout (RoomSelect, open rooms only) plus name and mobile; it goes on the room bill, paid before check-out or when the front desk asks. Public: starts as dine-in (publicTypeFrom), switch chips for Takeaway/Delivery plus a "Book a table" link. Required fields come from guestRequired: dine-in needs guests/name/mobile, takeaway an arrival time (no "as soon as possible"), delivery an address and a Google Maps pin (current location or pasted Maps link). The pin is stored as the last line of delivery_address ("\nMap: <url>", withMapPin/splitMapPin) — staff card links it; bills and kitchen notes print the address only.
- Purchase items (materials): owners/managers edit name and standard price only, or delete the item (deleteMaterial); the unit is fixed at creation. No stock levels are shown. Purchase and return lines snapshot the item name and unit (recordStockEntry) so history reads correctly after renames/deletes; bills and returns stay immutable. Items tab rows expand to the item's purchase/return lines; Vendors tab shows net amount per vendor, expandable by day, then bills (supplierHistories). Cloud rules: docs/migrations/2026-11-09-editable-purchase-items.sql then 2026-11-10-purchase-items-delete-fixed-unit.sql.
- public_storefront must send each dish's record_id as its id (docs/migrations/2026-11-09-storefront-menu-ids.sql); the guest page drops id-less dishes (guestMenuItems) because id-less dishes shared one cart counter.
- Audit log (admin only: owner/manager): the database writes restaurant_audit_log itself from an AFTER trigger on restaurant_records (created/changed/deleted/restored, changed fields with from/to, user, device). Terminals push via push_restaurant_records_from(_device) so the cloud knows the device (falls back to push_restaurant_records only when the _from function is missing). Settings → Audit log filters by day, terminal and type (AuditLogSettings, audit-log.ts). Migration: docs/migrations/2026-11-10-audit-log.sql.
- Marketing is admin-only (owner/manager) AND per terminal: it opens only on devices listed in settings.marketingDevices, switched in Settings → Terminals → Marketing (setMarketingTerminal; settings are admin-write in the cloud and sync offline). AppShell hides the nav item and shows a "not enabled on this terminal" screen otherwise; Restro POS lists Marketing only once its terminal is enabled. Marketing works offline: loadBrandingAndMarketing keeps a per-restaurant snapshot (brand, WhatsApp settings, outlet slug/ordering) in meta; brand/settings saves, manual campaigns and sends queue in meta "marketing:outbox" and upload in order (flushMarketingOutbox on online/every minute, from AppShell); refused changes are dropped. Auto campaigns need the internet. Results show the last loaded numbers offline.
- Blocked terminals are refused by the cloud on sync (push_restaurant_records_from → terminal_is_blocked, SECURITY DEFINER because staff can't read terminals).
- "On with admin code" (was On with PIN): a 6-digit time-based code changing every 60 s (HMAC-SHA256, admin-code.ts). The secret is settings.adminCode, made in Settings → Roles (admin only) and shared with the settings; codes are generated and checked on each device with no cloud call, ±1 step for clock drift, and each step is accepted once per terminal (localStorage). Owners/managers see the live code via the header key button (AdminCodeButton) or Settings → Roles. "Make a new key" invalidates all older codes. The old fixed adminPin is retired.
- KOT slips print the quantity first ("4 x Tawa Roti"), Date and Time on separate lines when they don't fit, and "Total Qty: N" left-aligned: some kitchen printers clip the right edge, which hid right-aligned quantities (KOT/0049, 10 Nov). Keep KOT essentials left-aligned.
- Slips fit the paper by themselves (no printer layout settings for staff): slipLayoutOf(config) = paper + SAFE_MARGIN_MM (1.5 mm); SlipView sizes its font so cols × 0.6 em (Courier New, the widest common monospace) fits between the margins — a fixed font with margins cut bill amounts on Macs/PCs without Consolas (10 Nov). Our counters use XP-C230H (58 mm paper, 48 mm printable, ESC/POS, USB + Bluetooth). fitLines wraps any line still too wide; ESC/POS sends GS L for the margin.
- Orders lists read newest first: KOTs by time sent, Settled/NC/Cancelled by settle or cancel time (historyBills), each row showing that time. Running bills show how long they've been open ("Open 2 h 15 min", openFor; amber after 3 h), longest-open first.
- Sales Summary is sales only: settled (including NC) and cancelled bills (salesBills); running bills show only in the "Today · live" card. Summary page: header with Excel, "Today · live" card (settled, Cash/UPI/Card split bar, running bills), then report tabs with the date chips beside them and a "Showing … · dates" line.
- After a KOT is sent, the shared-bill merge (linesAfterSharedChange) counts what this device just sent (ownSentRef, set before the save) as sent; otherwise its own save arrived before screen state caught up and the sent items reappeared under "New items" (D2, KOT/0069, 12 Nov).
- Purchase approval: the bill desk (cashier, "stock.request") records purchases (invoice no. required) and supplier returns as approval.status "pending"; owners/managers approve after ticking "Supplier bill checked", or reject with a reason (decidePurchase). Only approved entries count in totals, item history and vendor amounts (counts()). The bill desk returns only purchases it recorded (canRequestReturn; cloud checks restaurant_audit_log "created" by auth.uid()). PurchaseAlerts (mounted in LiveSync) chimes both ways: admins on new requests, the sender and the other admins on decisions. Cloud rule: docs/migrations/2026-11-12-purchase-approval.sql (applied 13 Nov).

## Allotting a table to a booking (13 Nov 2026)
- Admin-only (owner/manager). Cloud: `allot_guest_reservation` checks owner/manager and is not executable by anon/PUBLIC (docs/migrations/2026-11-13-allot-table-admin-only.sql, applied). UI: ReservationsPanel shows "Allot & confirm" only to `isAdmin(user)`; others see "Waiting for the admin to allot a table". Confirm/arrived/cancel stay with `guestOrders.handle`.

## Lint layout (react-refresh)
- Component files export components only. Hooks/helpers live in lib: `@/lib/staff` (useStaff, isAdmin, ROLE_LABELS, AuthContext, staff types; auth-context.tsx keeps only AuthProvider), `@/lib/print-jobs` (printBill, printKots, markKotsSeen, printDocuments), `@/lib/printer-setup`, `@/lib/install-prompt`, `@/lib/use-policy`, `@/lib/framed-paths`, `@/lib/guest-place`, `@/lib/press-shortcut`, `@/lib/order-type-label`, `@/lib/qr-requests`, `@/components/ui/button-variants`, `@/components/ui/toggle-variants`. Import `useRestaurantSettings` from `@/lib/use-settings`, not AppShell.

## Classic black brand theme (13 Nov 2026)
- Staff screens (Business Manager, Restro POS, POS Waiter, kitchen) use one black palette in styles.css (`:root, .dark`): black background, white text, bright secondary text (#c4c4ca), XTSY champagne-gold accent (`--primary` #e9b949, black text), orange `--gold` (#ff8a00) for "waiting", `--raised` for the selected segment. Keep the UI token-driven: no hard-coded light colours.
- On tinted gold surfaces (`bg-gold/NN`) and plain cards use `text-warning`; `text-gold-foreground` (dark) only on solid `bg-gold`.
- Guest pages keep the light XTSY look: RootShell puts `theme-xtsy` on <html> for /order and /book during SSR (no black flash), and `.theme-xtsy` restates the full light palette. Printed slips and on-screen receipts stay white paper.
- Brand type is self-hosted (@fontsource Manrope body, Staatliches for `main h1`, header names and `.font-brand`) so counters keep it offline.
- Layout audit harness (local only, no cloud): render each terminal at 360/412/768/1024/1280 with a fake offline session and sample data; no screen may scroll sideways. Amounts must never truncate (dashboard KPIs wrap; icons hide on phones). GuestDetailsFields is a container query: the name takes its own row in narrow bill panels.

## XTSY POS as software: plans, super admin, website (13 Nov 2026)
- Names: the software is XTSY POS ("POS by XTSY"); apps are POS Manager (owner/manager), POS Billdesk (counter) and Waiter Pro (waiters).
- Plans (src/lib/plans.ts, cloud `plans`), prices per outlet per month — seats are devices per app (Billdesk / Admin-Manager / Waiter):
  - Basic ₹199 (1 / 1 / 0): billing, menu, GST bills & sales reports, POS Manager mobile app, sales dashboard.
  - Pro Lite ₹399 (3 / 1 / 0): + purchases, vendors, recipe costing, guest loyalty, table reservations, admin/manager approval codes (admin_approval).
  - Pro ₹599 (6 / 2 / 2): + Waiter Pro, guest QR ordering (+ QR takeaway/delivery), gift cards, guest feedback, marketing & branding tools.
  - Enterprise / Brand ₹999 (unlimited / 4 / unlimited): + accounting & bookkeeping, audit logs & full reports, multi-outlet.
  Prices and seats above are a snapshot: the catalogue in the cloud is the truth and the site
  reads it live (see "The website reads the price catalogue"). Waiter Pro and QR ordering are
  Pro and above; Basic and Pro Lite carry no waiter seat.
  A device beyond the plan becomes `over_plan` (can't sync, owner devices exempt) and retries on each check-in. Payments are recorded by hand by the super admin; no payment gateway.
- Plan gating in the apps (hide, never block billing): AppShell SCREEN_FEATURE (/dashboard insights, /stock purchases, /marketing marketing, /waiter waiter_app; POS Manager starts on the first screen its plan has), Purchase → Vendors tab (vendors), Bookings button/tabs (qr_ordering, bookings; anything already waiting still shows), Roles "On with admin code" (admin_approval), loyalty via useLoyaltyPct (0 without loyalty), Settings cards (audit_log, QR & guest ordering, Brand/WhatsApp). Cloud: QR/online orders check account_feature; guest table bookings check account_feature(…, 'bookings').
- Website models: live — restaurants, fine dine, cafés, cloud kitchens; coming soon — POS by XTSY for Hotels & Resorts, POS by XTSY for Tourism (separate apps, one XTSY brand).
- Features fail open on the device (featureOn: unknown plan = on) and billing is never switched off: a lapsed plan (7 days past paid-until) turns off extras and shows the admin a renewal notice. Guest QR/online ordering check account_feature in the cloud.
- TAB Bistro by XTSY: Enterprise / Brand, complimentary, paid until 13 Dec 2026 (was Pro; changed in the console).
- Super admin console at /console (noindex, never linked): only confirmed accounts listed in platform_admin_emails (admin@xtsy.one, a real address; sign in with the full email) or platform_admins. The console has its own session (console-client.ts, storageKey xtsy-console-auth), never the staff apps' session; server actions get the console token in their input and check it (superAdminFromToken). Forgot password? emails a reset link back to /console (recovery → set new password). Tabs: Overview, Restaurants (plan, status, paid-until, seat/feature overrides, devices), Plans, Infra & backend, SEO insights (audits the live website).
- Website (src/routes/xtsy-pos.tsx) is the bare home page "/" via the router rewrite (homeToWebsite); "/?table=…" etc. stay the bill screen. No sign-in links or forms on it (SEO audit checks). Staff sign-in is /login (/auth redirects there). robots.txt allows only "/$" and assets.
- Super admin controls every restaurant's logins (Restaurants → Logins; ConsoleLogins, platform-logins.functions.ts → platform/logins.server.ts, service role after is_platform_admin): create logins on any made-up domain (confirmed, no email sent), rename the email, change role/name, reset password, sign-in off/on (auth ban), remove. Guards: a restaurant always keeps an owner who can sign in; super admin accounts can't be edited from the console. Identity is by user id (staff_logins.user_id), so renamed built-in logins keep their role; only the short names "admin"/"billdesk"/"waiter" on /login stop working for a renamed login. Changes are logged in account_events (login_changed).
- Cloud: docs/migrations/2026-11-13-plans-super-admin.sql (includes platform_staff) — applied 13 Nov 2026 (TAB on Pro without audit log, by the user's choice).

## Terminal approval, admin alerts, app devices, website demo (13 Nov 2026)
- New terminals wait for the admin (docs/migrations/2026-11-13-terminal-approval.sql): touch_terminal registers a device seen for the first time as 'pending' unless an owner/manager signed in on it (then 'active' at once). Pending devices can't push (terminal_is_blocked) and show TerminalWaiting: name + the 60-second admin code, checked in the cloud by admin_code_step (same HMAC-SHA256 TOTP as admin-code.ts, ±1 step, once per restaurant via admin_code_uses; verified identical codes), or the admin approves/turns away in Settings → Terminals (PendingTerminals cards, decide_terminal). Approval goes through the seat trigger (may become over_plan). Admin devices get a one-time "Name this terminal" prompt (NameThisTerminal, unnamedTerminal). Existing terminals were left as they were.
- Apps per device (APP_DEVICES in staff-login-logic): POS Manager on Android/iOS/Windows/Mac, POS Billdesk on Windows/Mac only, Waiter Pro on Android/iOS phones and tablets — for every login, admin included; the device check runs before the approval screen and offers only an app that fits the device.
- Admin alerts: AdminAlerts bell in the header for owners/managers in every app (adminAlerts in lib/admin-alerts.ts, tested): new terminals, purchases to approve, QR orders, booking requests, devices waiting for a seat, plan renewal/lapse/pause. New urgent items chime and, once allowed, show a phone/desktop Notification while the app is open (no web push yet). In POS Manager, bookings open a ReservationsPanel dialog; QR orders are accepted on POS Billdesk. Settings follows #terminals / #plan even when already open.
- Website Demo: replaced on 26 Nov 2026 by recorded videos (see "Website revamp" below). DemoTour is gone.

## Preview, terminal naming, expiry block, super admin control (13 Nov 2026)
- Lovable's editor preview and localhost are XTSY's workbench, never a restaurant terminal: `isLovablePreview()` (lib/preview-host.ts, tested) makes touchTerminal skip registering, and AppShell skip both the first-login approval screen and the subscription block there. The live site and custom domains are real terminals.
- Apply order matters: 2026-11-13-terminal-approval.sql FIRST, then 2026-11-13-expiry-block-restaurant-control.sql — both redefine terminal_is_blocked and the expiry one is the superset (statuses + account not live).
- Every new terminal is pending and named at first login. Owner self-approval needs only the name; a manager's own terminal needs the owner, and other staff use the 30-second code. Remote approval stays Settings → Terminals; the name is also saved on the device.
- Subscription expiry stops the whole outlet (docs/migrations/2026-11-13-expiry-block-restaurant-control.sql): terminal_is_blocked also refuses every terminal of an account that is not live (account_is_live keeps the 7-day grace), and SubscriptionExpired replaces the staff app for everyone, admin included. Data stays on the devices and syncs when the plan is live again. Fails open when the plan can't be loaded (offline).
- Renewal and payment status are the super admin's alone: no self-serve path anywhere in the apps. Console → Restaurants → Renewal and payment records a payment by hand (platform_record_payment: amount, 1-36 months, method, reference), which moves paid_until forward from the later of today / current paid_until and sets status active; platform_payments lists the history (account_events kind 'payment_recorded').
- Restaurant info (name, QR slug, city, billing phone and email) is edited only in the console (platform_update_restaurant); the slug is validated and unique, and the console warns that changing it breaks printed QR cards.
- Staff passwords are set and reset only by XTSY: the restaurant-side reset UI is gone from /login and Settings → Logins, and resetLoginPassword / requestResetCode / confirmResetCode now refuse on the server. The console's ConsoleLogins is the only path.

## Plan features after 13 Nov 2026 (docs/roadmap.md)

Five features were added: `recipes` (Pro Lite up), `gift_cards` and `feedback` (Pro up),
`accounting` (Enterprise / Brand only) and `kds` (no plan carries it — XTSY switches the
kitchen screen on per restaurant with the console's feature override). `insights` is
confirmed as part of Basic.

`kds` and `accounting` are in `DEFAULT_OFF` in `src/lib/plans.ts`: unknown means OFF for
them, unlike every other feature, which fails open so billing is never lost. Add a feature
to `DEFAULT_OFF` whenever it must not appear by itself on a cloud that hasn't been updated.

`/kitchen` no longer redirects to `/tables`. It is gated by `SCREEN_FEATURE["/kitchen"] =
"kds"` in `AppShell`, and the off-plan screen has its own wording for it ("isn't switched on
for this restaurant", not "isn't part of the plan").

`restaurant_entitlements()` names each feature key in an array, so **any new feature must be
added there too** or the devices never see it. The migration that does this, together with
the plans-table update, is `docs/migrations/2026-11-13-new-plan-features.sql` — **applied
14 Nov 2026**.

## Super admin onboarding (14 Nov 2026)

Console → Restaurants → **Onboard a new outlet** creates the account, the restaurant and
the owner's login in one pass (`ConsoleOnboard` → `platform-restaurants.functions.ts` →
`platform/restaurants.server.ts`, service role after `superAdminFromToken`). Restaurants
cannot create themselves; this is the only path.

- Business model (Restaurant / Fine Dine / Café / Cloud Kitchen / Hotel & Resort) is stored
  in `restaurants.branding.model` — no migration needed, `branding` is already jsonb. It is
  shown on each restaurant card via `platformRestaurantModels`, because `platform_restaurants`
  predates the field. Tourism is deliberately not offered yet.
- The outlet starts `trialing` on the chosen plan (14 days); the first payment recorded under
  Renewal and payment makes it active. Only the four public plans are offered
  (`ONBOARDING_PLANS`) — never `owner` or the legacy catalogue entries.
- The QR slug and the owner's login email derive from the outlet name until either is typed
  ("Cloud Nine Kitchen" → `cloud-nine-kitchen`, `admin@cloudninekitchen.pos`).
- Onboarding is all-or-nothing: if the owner login fails, the restaurant and account rows are
  deleted again, so no half-made outlet is left behind.
- Rules live in `src/lib/platform-restaurant-logic.ts` (pure, tested).

## Basic / Pro Lite workflow audit (14 Nov 2026)

Every screen was driven as a Basic and a Pro Lite restaurant on desktop and phone. Keep these:
- Anything a plan does not include must not be *offered* — not just empty. Tables hid
  "QR Scan & Order" without `qr_ordering`; the menu's food-cost chip needs `recipes`; the
  dashboard's Purchases tile becomes "GST on sales" without `purchases`; Invoice & GST
  disables the loyalty % field and hides the Loyalty-points payment mode without `loyalty`.
- Never force a `min-w-[…]` table on phones: mobile Chrome zooms the whole app out to fit it
  (the Purchase items table now drops two reference columns below `sm:` instead).
- Cloud errors must read as English: a failed number allocation says "no connection to the
  cloud right now", never "TypeError: Failed to fetch".

## Prepaid QR orders: pay by screenshot (14 Nov 2026)

There is still no payment gateway. A guest who chooses "Pay now by UPI" pays into the
restaurant's own UPI and sends a screenshot; staff check it and accept.

Payment runs on a **separate column** from the order's `status`, so a pay-at-counter order
behaves exactly as it always has:

| step | `status` | `pay_state` | who acts |
|---|---|---|---|
| order placed | `new` | `awaiting_confirm` | guest waits, told not to pay yet |
| restaurant confirms it can make it | `new` | `awaiting_payment` | staff: "Confirm — ask for payment" |
| guest pays, uploads the screenshot | `new` | `paid` | guest: "I've paid — send it" |
| staff accept → bill + KOT | `accepted` | `paid` | staff: "Accept & send KOT" |

- **Accept is disabled while money is owed** (`acceptBlockedReason` in
  `src/lib/guest-payment-logic.ts`, pure and tested). Pay-at-counter orders (`pay_state`
  `none`) are accepted straight away, as before.
- Screenshots live in the **private** `guest-payments` bucket, one folder per order, with
  **no anon policy**. The guest uploads through `sendGuestPaymentProof` (server function,
  service role, proves itself with the order token); staff open it through
  `guestPaymentProofLink`, which checks membership and returns a 10-minute signed URL. So a
  screenshot is never reachable by guessing a URL — these images show people's bank apps.
- A `BEFORE INSERT` trigger sets new `payment = 'upi'` rows to `awaiting_confirm`. Rows that
  existed before keep `none`, so nothing already in flight waits for a step that didn't
  exist when it was placed.
- Migration: `docs/migrations/2026-11-14-qr-pay-by-screenshot.sql`.

## The website reads the price catalogue (14 Nov 2026) — SUPERSEDED 11 Dec 2026: the website is static

The home page used to carry its own copy of the prices in `PUBLIC_PLANS`, so every change
made in the console drifted away from what customers saw. By 14 Nov the live site showed
₹149/₹299/₹499 while the catalogue said ₹199/₹399/₹599, with different seat counts too.

`src/lib/public-plans.ts` now reads the `plans` table (anon may read active plans) and maps
rows to `PublicPlan`. The website route loads it in its `loader`, so prices are server-rendered
for search engines, and `PlanSettings` reads the same list through React Query.

- **Change a price in the console and the site follows — no redeploy.**
- A row marked `quote` shows "Call for quote" and never leaks its stored number.
- Any failure (offline, refused read) falls back to the compiled `PUBLIC_PLANS`: a slightly
  stale price beats an empty pricing section. Keep `PUBLIC_PLANS` roughly current for that
  reason, but it is no longer what customers normally see.
- `priceRange()` drives the JSON-LD `AggregateOffer` and the hero's "from ₹X/month", so those
  track the catalogue too. Quote-only plans are left out of the range.
- `PUBLIC_PLAN_IDS` decides which rows are public: `owner`, `trial` and the legacy catalogue
  entries never reach the page.

## Re-audit of the plan ladder (14 Nov 2026)

The catalogue had drifted from the plan structure: Basic carried `admin_approval`, and
`vendors` had fallen out of both Pro Lite and Pro while Enterprise kept it — so a Pro
restaurant was missing a feature a cheaper plan was sold with. Corrected in the cloud:

- `admin_approval` off for Basic (it starts at Pro Lite).
- `vendors`, `loyalty`, `bookings` on for Pro Lite.
- `vendors` on for Pro.

The ladder is now exactly the BASIC / PRO_LITE / PRO constants in `plans.ts`:

- **Basic** billing, menu, gst_reports, manager_app, insights
- **Pro Lite** + purchases, vendors, recipes, loyalty, bookings, admin_approval
- **Pro** + waiter_app, qr_ordering, online_ordering, marketing, gift_cards, feedback
- **Enterprise / Brand** + accounting, audit_log, multi_outlet

`plans.test.ts` now asserts the ladder never takes a feature away as you move up, which is
what would have caught the missing `vendors`. That test guards the standby list; the cloud
catalogue is data, so re-check it with the feature matrix query whenever plans are edited in
the console.

## Brand / Enterprise: real multi-outlet (14 Nov 2026)

The multi-outlet backend already existed and **nothing used it** — `create_outlet`, `push_menu`
and `outlet_sales` were in the cloud, `src/lib/outlet-actions.ts` wrapped all three, and no
screen called any of them. Brand was a label, not a feature.

`/brand` (POS Manager, gated by `SCREEN_FEATURE["/brand"] = "multi_outlet"`) now uses them:

- **Sales together** over 7 / 30 / 90 days: brand totals plus a per-outlet table ranked by
  sales with each outlet's share. An outlet with no sales reads as zero, never missing.
- **Add an outlet**, optionally copying an existing outlet's menu, settings, materials and
  suppliers (`create_outlet` already does the copy). The cloud enforces `plans.max_outlets`
  (Enterprise 50, every other plan 1) and account ownership.
- **Push the menu across the brand**: copy one outlet's dishes and prices over the outlets you
  tick. Never runs with nothing ticked — an empty selection reads as "push to all" and isn't.

Rules are pure and tested in `src/lib/brand-logic.ts`.

`multi_outlet` is now on the public comparison table: it does something real, so it is the
headline reason to take Enterprise / Brand. `accounting` came OFF that table in the same pass,
because it is advertised but not built — put it back the day it ships.

Still missing for a full brand offering: central kitchen and inter-outlet stock transfers, a
consolidated P&L, and an outlet switcher in the header (`prepareOutletSwitch` in
outlet-actions.ts has the safe-switch guards already written, but no UI calls it).

## Brand: outlet switcher, P&L and stock transfers (14 Nov 2026)

The three gaps left by the first Brand pass are closed.

**Outlet switcher** (`OutletSwitcher`, header, every app). A device holds one outlet's data,
so switching clears the device and reloads onto the other outlet. `prepareOutletSwitch` already
had the guards: it refuses while anything is unsynced or a bill is running, and says which, so
nothing is ever wiped. The choice is kept in localStorage (`xtsy-outlet`) and `pickActive` in
`active-outlet.ts` applies it at sign-in — a remembered outlet the person no longer belongs to
is ignored, or they would be stuck on a screen that cannot load. The chip only appears for
someone with two or more memberships on a `multi_outlet` plan.

**Sales less purchases** on `/brand`. `outlet_purchases` (new RPC) sums approved purchase
entries less linked supplier returns, per outlet per day, using the same "approved" rule as
`purchase-logic.ts` `counts`. It is STABLE, not SECURITY DEFINER, so RLS keeps a caller to
their own outlets — same as `outlet_sales`. The screen calls it a **trading margin, never
profit**: rent and wages are not in the POS. A cloud without the RPC shows "no approved
purchases" rather than taking the sales table down.

**Stock transfers** between outlets (`transfer_stock`). One call writes BOTH sides together —
`transfer_out` (negative quantities) at the sender and `transfer_in` (positive) at the
receiver, sharing a `transferId` — so a transfer can never exist on one end only. They are
ordinary `stock_entry` records, so they sync and affect stock levels through the existing path
with no new table. Lines carry the sender's `unitCost`, so the receiving outlet is valued at
what the brand paid, and `outlet_purchases` ignores both transfer types: moving stock between
outlets is not a new purchase and must not inflate brand spend. Only an owner/manager of
**both** ends may do it, and both must be the same account.

Migrations **applied 14 Nov 2026**: `docs/migrations/2026-11-14-outlet-purchases.sql` and
`2026-11-14-outlet-transfers.sql`. Verified on apply: the spend arithmetic (purchases less
linked returns, entries with no approval block counted as approved, pending entries excluded,
a line with no unitCost worth zero) and that `transfer_stock` refuses and writes nothing when
its guards fail.

## The public address is the custom domain (14 Nov 2026)

`GUEST_ORDER_ORIGIN` (qr-ordering.ts) and `APP_ORIGIN` (site-config.ts) are both
**https://www.posbyxtsy.club**. They drive every QR code, printed card, booking link, shared
link and install link, so printed material carries the brand's own domain rather than the
lovable.app deployment address. `siteUrl()` follows from `APP_ORIGIN`.

Cards printed before this change carry `good-times-start.lovable.app`, which still redirects
here — **leave that redirect in place** or those cards stop working.

**Do not add posbyxtsy.club to `MARKETING_HOSTS`.** It looks like the obvious home for the
domain and it would break everything: a marketing host serves ONLY the website, because
`marketingPath()` rewrites every other path to the website's home page — so `/order/…` and
`/book/…` would stop resolving and every printed QR would fail. That domain serves the whole
app (staff apps, console, guest pages) plus the website at `/`. `MARKETING_HOSTS` is only for a
host that should show the website and nothing else.

`src/lib/public-origin.test.ts` guards all of this: it pins both constants, asserts the domain
is not treated as a website-only host, and fails if any source file reintroduces the old
address (preview-host, previewAuthStorage and app-install-logic are exempt — they name lovable
hosts on purpose, to detect the editor).

## Round-off never blocks a settled bill (19 Nov 2026)

`guard_settled_bill_points_value` (drizzle 0033, 11 Nov) refused a settled bill whose
`taxable` was more than 1 paisa above `total`. On a no-GST bill `taxable` is the amount before
rounding, so every bill rounded DOWN (₹1163.40 → ₹1163) was refused and held on the device;
rounded-up bills passed, which hid it. On 19 Nov all 50 settled bills in the cloud were
rounded up or exact — none down.

- The bill's own `roundOff` is now allowed in that rule; a round-off of more than
  ₹100 (`MAX_ROUND_OFF`) either way is refused. Payments must still equal the rounded
  `total` — that rule is unchanged and correct.
- `settledValueProblem` in billing.ts mirrors the cloud rule and runs in `settle` and
  `settlePart` **before** the bill takes its number, so a bill the cloud would refuse never
  leaves the counter with a number.
- `round-off.test.ts` runs every discount 0–100% × service charge × tax setup through
  `computeTotals` and the rule. Run it whenever the bill maths or the guard changes.
- Migration: `docs/migrations/2026-11-19-round-off-allowance.sql` — **applied 19 Nov 2026**.
- **Cashier's round-off**: the payment dialog offers "Round off −₹1 · settle at ₹1,162" when the
  guest paid a little less, or paid more by UPI/card with no cash to give change from (cash over
  is change, never round-off). One tap settles at what was received; the difference joins the
  bill's `roundOff`, so tax figures never change. `roundOffOffer` / `withManualRoundOff` in
  payment-logic.ts keep the whole round-off within ±₹100, and settlement passes the total the
  screen showed (`roundTo.seen`): if another device changed the bill meanwhile it is refused,
  so new items are never rounded away. Editing a payment drops the round-off. No admin code.
- Dialogs: DialogContent is `grid-cols-[minmax(0,1fr)]`. Without it the single grid column grew
  to its widest child (the payment dialog's Whole bill / Split switch) and the dialog's right
  edge, amounts included, was cut off on 360px phones.

## Correcting a settled bill (19 Nov 2026)

Owners/managers can correct a settled or NC bill's **payments, discount and round-off** with a
required reason, **within 48 hours of the first settlement** — for a payment found in the wrong
mode or amount. Orders → History → open the bill → **Correct payment** (`AmendBill.tsx`).
Rules are pure and tested in `bill-amend-logic.ts`; `bill-amend.ts` saves (needs the internet).

- Items, bill number, opening time and **settlement time never change**. The first settlement
  time is kept as `originalSettledAt`, so a second correction can't restart the 48 hours.
- Every correction appends one entry to `order.amendments` (`at`, `by`, `reason`, `from`, `to`
  snapshots of payments and totals). Earlier entries can't be edited. They show under the
  receipt in Orders.
- Payments must add up to the new total exactly; a guest's small short/over payment is taken as
  round-off (±₹100 total, same as the counter). Totals are recomputed from the bill's own lines
  and tax rules (`amendTotals`), never typed in.
- Gift-card and loyalty-point bills can't be corrected here, and neither mode can be added:
  both are tied to balances elsewhere.
- Cloud: `guard_settled_bill_amendment` enforces all of the above by the cloud's clock (a money
  change on a settled bill without a new amendment entry is refused — so "Keep my changes" on a
  stale settled copy can't silently rewrite payments). `resync_bill_payments_after_amendment`
  drops ledger rows that no longer match, and the push re-inserts the new ones. Maintenance
  edits with no signed-in user pass. Migration:
  `docs/migrations/2026-11-19-settled-bill-correction.sql` — **applied 19 Nov 2026**; tested on a local Postgres 16 with
  stand-in auth (15 cases: admin within/after 48 h, blank reason, edited history, items/bill
  no./time changes, gift card, cashier, maintenance, feedback-only).

## Cash counter removed (19 Nov 2026)

The day-end Cash counter (Summary → Cash counter, `DayCloseTab`, `counter-logic.ts`) is gone at
the owner's request: settlement and the dashboard already show cash. The Roles switch "Daily
summary" (`dailySummary`) is no longer offered, and Excel exports no "Day closes" sheet. Kept on
purpose: the `DayClose` type, the `dayCloses` table and `day_close` sync, so closes recorded
before still sync and stay in the audit log. Don't build anything new on them.

## Purchase: how it was paid, Spend dashboard, item list (19 Nov 2026)

- **Payment on every purchase** (`purchase-pay-logic.ts`, tested): `payments` (Cash, UPI, Card,
  Bank transfer, Pay later = vendor credit) — split allowed — plus `roundOff` held to ±₹100.
  No bank accounts, only the method. Payments must equal items total + round-off;
  `recordStockEntry` and `updatePurchase` refuse anything else, including an edit that changes
  items under old payments. The form (`PurchasePayments`) keeps one line following the total
  until an amount is typed or the payment is split, and offers the round-off when what was
  paid differs by ≤ ₹100. Older purchases read "Payment not recorded".
- `entryAmount` includes a purchase's round-off, so spend, vendor totals and the Brand P&L
  count what was actually paid. The cloud (`protect_purchase_ledger`) only checks lines, so no
  migration was needed; payments are client-checked.
- **Spend dashboard** (`PurchaseSpendDashboard`, admin): period Daily/Weekly/Monthly drives
  everything — spend with change vs the previous equal window, bills and average bill, pay
  later, returns; "How it was paid" split bar; spend per vendor chart; top vendors with share;
  top items with the latest price change. Figures from `spendSummary`, `topItems`,
  `itemInsight`, `entriesBetween` in purchase-logic.ts (tested in purchase-insights.test.ts).
- **Items tab** (`PurchaseItemsList`): search, sort (Most spent / Recent / A–Z), one card per
  item with latest price and its change from the previous purchase (red up, green down),
  average price, quantity, bills, amount; opens to its purchase lines. Phones show a short date
  with the vendor under it and the unit price under the quantity, so the amount never scrolls
  off.
- Purchase header: four KPI cards (spent this month, pay later this month, waiting for
  approval, items). Admins land on Spend. Bill cards and the Excel History sheet show "Paid by".
- Not yet: settling "Pay later" (marking vendor credit paid) — the dashboard shows it as owed.

## Windows 7 counters: Chrome 109 colours and dropdowns (19 Nov 2026)

The counter PCs run Windows 7, so Chrome 109 at most. Tailwind 4 writes every translucent
colour (`bg-gold/15`, `border-border/50`…) as a FULL-colour fallback plus the real tint inside
`@supports (color: color-mix())`, which Chrome 109 lacks — so tinted tiles, banners and badges
turned solid (orange text on solid orange, solid red alerts). Fixed at build time:

- `src/build/legacy-colors.ts` (tested) adds `--x-rgb` channel tokens beside every hex token
  (per theme) and rewrites each paired fallback to `rgb(var(--x-rgb) / N%)`, splitting the
  fallbacks Tailwind shares between `.bg-x` and `.bg-x/40`. The `xtsy-legacy-colors` plugin in
  vite.config.ts runs it on the emitted CSS (build only; dev is unchanged). New browsers still
  use the color-mix rules. ~109 fallbacks rewritten.
- `select option` gets explicit popover colours (Windows drew the native list pale on white).
- `@supports not (color: color-mix(...))` (old browsers only) brightens `--muted-foreground`,
  `--border`, `--input` and sets body weight 500 on staff screens, for the dim screens.
- Checked by simulating Chrome 109 (stripping the color-mix @supports blocks) on the real
  Tables screen: old CSS showed the solid orange banner and table; new CSS matches modern.
- **Don't use colours that only exist inside color-mix/oklch without a hex token** — anything
  added to the theme must be a hex `--token` so the build can make its `-rgb` twin.

## Guests: priority, guest discount, bill messages, suggestions (19 Nov 2026)

- Customer fields: `priority` (star in the list, suggestions and on the bill), `discountPct`
  (standing discount, auto-applied once per bill when the guest is picked and the bill has none;
  staff may still change it), `billMessages` (WhatsApp bill message offered after settling; on
  unless false). Offers stay `whatsapp.optIn` (consent) — never merged with bill messages.
- Priority is owner/manager; standing discount is owner-only (23 Dec). The cloud guard strips unauthorized `pointsAdjustment`, `discountPct` and `priority` changes.
- After settlement, a guest with a mobile and bill messages on gets a 20 s toast "Send POS/… on
  WhatsApp?" opening `waLink` with `billMessage` (customer-logic.ts). One-tap (wa.me), not the
  Business API: automatic sending still needs WHATSAPP_ACCESS_TOKEN / PHONE_NUMBER_ID and an
  approved template.
- Profile: stats, Guest settings, a WhatsApp block (test message = their last bill, review
  request, offers consent), details, points, visits. List: KPI cards, sort, Priority filter,
  initials avatars, discount chip.
- Bill name box (`GuestDetailsFields`): `guestMatches` ranks starts-with, then word-start, then
  anywhere/phone digits; priority and frequent guests first. Gold-bordered "Returning guest"
  list with ↑↓/Enter; the picked guest's priority, discount and note show under the fields.
  The discount menu always includes the bill's current % (a 12% guest discount isn't a preset).
- Live status: loyalty card removed (points live in the guest profile); KOT times read
  "Today, 9:42 am" / "Yesterday, …" / "15 Nov, …" (`kotWhen`), and running bills say
  "Running bill · open 2 h 15 min".

## Purchase → Purchases and History as itemized bill cards (19 Nov 2026)

- **List view (owner's request, 19 Nov):** each bill is a compact row in one list per day
  (`divide-y` container): chevron, icon, vendor + status, "#invoice · time · by · N items",
  how it was paid (md+), total. Click opens the itemized receipt below the row. Bills waiting
  for approval start open (approve panel). Under a day heading rows show the time only
  (`showDate={false}`). The Vendors tab's day lists use the same rows.
- `PurchaseBillCard`: receipt-style card per bill — icon tile, vendor, invoice `#`, date/time,
  who recorded it, approval chip, total and item count; payment chips (Pay later in red,
  "Payment not recorded" dashed) and round-off; dashed item rows "qty × price" with the line
  amount (first 5, "Show all N items"); approve panel and actions (Return items, Edit, Delete)
  in the foot. Returns have a red edge, "−₹" total and "Against purchase #…".
- Both tabs: search (vendor, invoice no. or item — `billMatches`), filter chips (Purchases:
  All / Pay later / Waiting for approval / Payment not recorded; History: All / Purchases /
  Returns), grouped by day with sticky headings "Today", "Yesterday", "Sun, 15 Nov 2026" and the
  day's net total (`billsByDay`: approved only, returns subtract, round-off in). Two columns
  from `lg`. Tested in purchase-bills.test.ts.

## Super admin console: products, Sign in as, Swiggy/Zomato sandbox (19 Nov 2026)

- **Products** replaces the Restaurants tab: Products (Restaurant POS live; Hotel, Resort,
  Hostel and Tourism POS "coming soon") → a product's outlets (search, Live/Stopped/Trial/
  Payment due filters, onboarding) → one outlet with sections Overview, Plan & billing, Users,
  Devices, Swiggy & Zomato. Address is the hash (`products.ts`: `#products/restaurant_pos/<id>/users`);
  `#restaurants` still opens Restaurant POS. An outlet's product is `restaurants.branding.product`
  (none = restaurant_pos; onboarding now writes it). The old RestaurantCard is split into
  `RestaurantInfo`, `SubscriptionSection`, `DevicesSection`, `SeatsSummary` in ConsoleRestaurants.tsx.
- **Sign in as** (Users → per login, `support-logic.ts`, tested): required reason (8–200 chars);
  `platformSupportSignIn` checks the super admin, membership, sign-in on, not a super admin
  account; makes a magic link and verifies it on the server with a THROWAWAY client (never the
  shared admin client) and logs `account_events` kind `support_sign_in` (who, whom, why). The
  session goes to a new tab through localStorage `xtsy-support-handoff` (read once, 2 min) —
  never in the URL. `/support` refuses when this browser holds another outlet's unsynced work or
  running bill (`prepareOutletSwitch`), else clears it, sets the session and opens the user's
  own app (`supportAppFor`). During support: `SupportBanner` (fixed, End support signs out and
  clears local data only once the outbox is empty), no terminal registration (`touchTerminal`),
  no app/device rule or first-login approval in AppShell, and writes carry device id
  `xtsy-support-…` (meta `supportDeviceId`) so the restaurant's audit log shows them as support.
  The console lists recent support sign-ins under Users. No password is read, set or entered.
- **Swiggy / Zomato** (`aggregator-logic.ts`, tested): plan feature `aggregators` on Pro Lite, Pro,
  Enterprise / Brand, never Basic; kept OFF the price cards until partner keys exist.
  `restaurant_integrations` (restaurant × platform: off | sandbox | live, store id), set only by
  `platform_set_integration` (refuses Basic and refuses `live` until partner API keys exist).
  `platform_send_test_order` drops a test order (code SW-/ZO-, channel online, delivery,
  `payment='platform'`, `pay_state='paid'`, `is_test`, `source='sandbox'`, no QR number) into ONE
  restaurant's inbox; the console composes it from the outlet's own dishes
  (`platform_menu_dishes`, platform price → portion → price). On the POS it rings like any QR
  order (Bookings shows for platforms even without QR ordering — `useIntegrations`), shows a
  Swiggy/Zomato · sandbox test badge and "Paid on Swiggy · settle by Wallet", and accepting bills
  it as order type swiggy/zomato (`platformOrderType`, `cartLinesFromGuest(..., billAs)`), so the
  platform's prices and the section 9(5) GST rule apply. `guard_guest_order_origin` stops staff
  changing platform / external id / is_test / payment. Migration:
  `docs/migrations/2026-11-19-aggregators-sandbox.sql` (tested on local Postgres 16: 11 cases) —
  **applied 19 Nov 2026**.
- Plan catalogue drifted again by 19 Nov (Basic had purchases; Pro Lite lacked vendors and
  bookings; Pro lacked gift_cards; Pro and Enterprise had kds). Restored to the ladder at the
  owner's choice; TAB Bistro keeps its kitchen screen as a per-outlet override (`kds: true`).
  Console plan edits are not logged — re-check the feature matrix after any plan edit.
- Durability: Dexie v9 indexes `kots.orderUid` and `kots.submissionId`; `kotsForBill` replaces
  full KOT scans at settlement/print numbering, sync renumbering and table moves.

## Activity logs, Pay later payments, Accounts (20 Nov 2026)

- **Console Activity** (`activity-logic.ts`, `ConsoleActivity.tsx`, tested): one plain-language
  line per confirmed action from `account_events` via `platform_activity` (whole platform or one
  outlet; Activity tab, outlet → Activity section, latest 8 on Overview). Saves that changed
  nothing are dropped. Plan catalogue edits are logged by a trigger on `plans`
  (`catalogue_changed`, only the fields that changed, who did it — even direct SQL, shown as
  "System"); console device activate/block/release logs `device_changed`.
  `CatalogueDriftBanner` (Overview, Activity, Plans) compares the active plans to the ladder in
  `plans.ts` (`catalogueDrift`) and offers "Put it back to the ladder". Migration:
  `docs/migrations/2026-11-20-console-activity.sql` (account_events.account_id now nullable).
- **Restaurant audit log** (`audit-story.ts`, tested; Settings → Audit log): each entry becomes one
  readable line ("Bill POS/0055 settled · ₹340", "KOT/0164 sent · Room 666 · Beverages",
  "Payment corrected on POS/0002 · Reason: …"). Routine book-keeping (tables busy/free, KOT bill
  numbers, numbering ids — over half the rows) is hidden unless "Show routine updates" is ticked.
  Secrets (adminCode, any *code/pin/token/key field) are never shown. Support writes show as
  "XTSY support".
- **Ledger** record kind (`ledger-logic.ts` / `ledger-actions.ts`, tested): `vendor_payment`,
  `expense`, `income`; modes cash/upi/card/bank; append-only — a mistake is voided once with a
  reason. Dexie v10 table `ledger`. Cloud guard `guard_ledger_entry`: owner/manager only, valid
  type/mode/amount/date, vendor required for payments, no edits except one void, no deletes.
  Migration: `docs/migrations/2026-11-20-ledger.sql` (adds 'ledger' to the kind check).
- **Pay later → paid** (`PayablesPanel`, Purchase → Pay later tab for admins, and Accounts):
  owed per bill = Pay later part − approved returns (capped) − payments set against it; payments
  go to the oldest bills first (`allocateOldestFirst`), any rest is an advance. Purchase KPI now
  reads "Owed to vendors".
- **Accounts** (`/accounts`, POS Manager, `SCREEN_FEATURE` = `accounting`, owner/manager): period
  Today/This week/This month/Last month; tiles; Profit & loss (sales before GST, purchases less
  returns at what was paid, expenses by category, other income — owner's capital is not income);
  money in/out by mode (Pay later, points, gift cards move no money); Expenses (add, void);
  Pay later; Day book; Excel with all three sheets.
- Both 20 Nov migrations **applied 20 Nov 2026**.
- **Plan test drive (20 Nov, no browser):** cloud rules checked on production inside a DO block
  that ends with RAISE EXCEPTION (everything rolled back; verified nothing kept): per plan the
  features from account_feature, seats from plan_seats, the seat trigger (Basic: 2nd Billdesk and
  any waiter → over_plan and blocked; Pro Lite: 4th Billdesk; Pro/Enterprise fine), grace
  (3 days past paid-until live), lapse (8 days → not live, every terminal blocked), renewal,
  trial running/over, paused, complimentary with no end; plan edit logging; sandbox order row;
  ledger guard. Screens per plan driven locally (shots-tool/plans.mjs) in POS Manager (desktop +
  phone) and POS Billdesk: every nav screen opens, no sideways scroll, and screens outside the plan
  show "isn't part of the … plan" when opened directly (Accounts and Brand only on Enterprise).

## Live test on ZZ Test Kitchen (20 Nov 2026)
- Swiggy sandbox order SW-1380 → accepted → settled with "Paid on Swiggy" (POS/0001, ₹560).
- Vendor + ₹1,200 Pay later purchase → ₹700 UPI payment → ₹500 owed; Accounts on Enterprise shows P&L, money by mode, Pay later.
- Fixed from it: /accounts and /brand were outside the persistent frame (no support banner, PIN lock or plan/device gates) — framed-paths.test.ts now checks every nav screen; receipts say "Paid on Swiggy/Zomato"; audit log purchases read "Purchase from vendor · ₹total" (no ids); renewal amount follows plan; new item standard price defaults to unit price; no "₹-0".
- Test outlet left on Enterprise (trial) with Swiggy + Zomato sandbox on. TAB Bistro still has Zomato sandbox on.

## Website revamp: recorded demo videos, status board, policy pages (26 Nov 2026)
- The home page (src/routes/xtsy-pos.tsx) leads with a real recording of POS Billdesk, then "Watch it work": six videos in public/videos/<id>.mp4 + <id>.jpg poster (replaced on 28 Dec 2026 by one film per outlet type, see the last section; list in DEMOS, site-content.ts). DemoVideo plays muted/looping only while on screen, loads nothing before, and never autoplays under prefers-reduced-motion. The service worker bypasses /videos/ and range requests (a cached 206 breaks playback; sw VERSION v15).
- Recording harness (local only): shots-tool/rec (lib.mjs + v-*.mjs). It seeds TAB Bistro's real public menu and tables into the local app, answers the cloud's numbering/print calls locally, replays the public storefront for the guest video, draws a cursor/finger, blurs payment QR codes, labels owner screens "Demo data" (sample figures, not TAB's takings), captures Chrome screencast frames and encodes H.264 (ffmpeg, veryfast, crf 25). Re-record after UI changes so the videos match the app.
- "Where XTSY POS stands today" (STATUS in site-content.ts) separates Live / Being tested (Swiggy & Zomato sandbox, kitchen screen on request) / Coming next (Hotels & Resorts, Tourism). Never list something under Live before it ships.
- FAQ is faqFor(plans): prices come from the live catalogue (the old FAQ said ₹149/₹299/₹499 while the catalogue said ₹199/₹399/₹599). accounting is back on the price cards (it shipped); aggregators stays off until live.
- Pricing shows each plan as a printed bill (Courier New, as the real slip) listing only what it adds over the plan before, then the full comparison table.
- Policy pages /privacy, /terms, /refunds (LegalPage), linked from the footer, in the sitemap and robots, and passed through on website-only hosts. They are drafts written from how the product works; a lawyer should review them, and the grievance officer's name still has to be added.
- Dashboard KPI tiles: no icon and 22px amounts where four tiles share a laptop row (lg–2xl), so amounts never split ("₹12,3 / 60").

## Business day, launch splash, opening word, Noir QR cards (26 Nov 2026)
- **Business day runs 6 am to 6 am** (`src/lib/business-day.ts`, `DAY_OPENS_HOUR = 6`, tested). Late closes (usually 12:30–1 am, up to 3 am) count in the previous day's sales: POS/0112 and POS/0131, settled 12:02 am on 26 Nov, belong to 25 Nov. Only the grouping changes: settlement times, invoice dates and logs stay as recorded. Used by Sales Summary (`presetRange`, `dailySales`, date inputs), dashboard, forecast, Accounts, GSTR-1 ranges, Orders/Live totals, kitchen and tables. Purchases and expenses stored at midnight count by their calendar date (`entryDayAt`), and reservations stay on calendar dates. Brand's cloud `outlet_sales` still groups by calendar date (needs a DB change).
- **Launch splash** (`LaunchSplash.tsx`, `launch-logic.ts`): XTSY logo with a gold ring drawing, "XTSY POS", "POS by XTSY", about 3.4 s, once per window (sessionStorage `xtsy-launch-shown`), any tap/key skips, reduced motion 1.2 s. The loading screen and the app each mount a copy; a module-level start time plus the `--xl-t` CSS offset make the second copy carry on instead of restarting. `XtsyLoader` is the loading screen.
- **Opening word removed** (owner, 3 Dec 2026): the daily popup on POS Billdesk is gone; don't bring it back.
- **Guest page** (`order.$slug.tsx`, xtsy theme) follows xtsy.one: ink announcement bar, large Staatliches title, "Stay with XTSY" / "XTSY Voyage" links from `brand.links`.
- Recording harness: `open({ intro: true })` to show the splash and opening word; demo videos skip them by default.
- **Stuck cloud connection** (`cloud-health.ts`, `CloudStuckNotice.tsx`, tested): when a number request times out (15 s) with the internet up and the device can't number offline, a plain request to `/auth/v1/health` decides: if the cloud answers, the app's own connection is stuck, so the error says so and a persistent "Reconnect" toast reloads POS (items stay in IndexedDB). Seen on Reception, 26 Nov: no check-in 4:48–7 pm with working Wi-Fi; a reload fixed it.

## PMS by XTSY: front desk, first release (27 Nov 2026)
- Hostel first (owner's choice), piloted at XTSY Travellers Hostel; Hotel and Resort POS reuse the same core. Screen `/front-desk` (Front desk in the nav for POS Manager, POS Billdesk and the cashier role), gated by plan feature `pms`, which is in `DEFAULT_OFF` and on no plan: XTSY switches it on per property with the console's feature override. Off the price cards until it ships.
- Core is pure and tested in `src/lib/pms` (`pms.test.ts`): `types` (UnitType sold as bed or room, Unit with housekeeping, Stay with lines/charges/payments), `inventory` (free per night counts bookings without beds too; `pickUnits` puts a group in the lowest-numbered room that fits all of them and splits only when none does — the owner's sheet rule), `folio` (stay GST per unit per night: nil ≤ ₹1,000, 5% ≤ ₹7,500, 18% above; `advanceFor` 25%), `stay-flow` (booking problems, check-in needs beds given, clean rooms and the ID seen; check-out needs ₹0 due and no open POS room bills; cancel needs a reason; no-show from the day after arrival; Form-III due 24 h after a foreign guest checks in), `reports` (arrivals/departures/in-house, occupancy, ADR, RevPAR), `room-bills` (open POS bills on the stay's beds/rooms — settled at POS Billdesk, never by the desk).
- Storage: record kinds `unit_type`, `unit`, `stay` in restaurant_records (Dexie v11 tables unitTypes/units/stays), synced like every record. Writes in `pms/actions.ts`. Stay reference `STY-YYMMDD-XXXX` (no cloud call); no GST invoice series yet.
- Cloud guard `docs/migrations/2026-11-27-pms-front-desk.sql` (adds the kinds, `guard_pms_record`, `pms` in `restaurant_entitlements`): feature must be on; owner/manager for types and rates; owner/manager/cashier for units and stays; stays never deleted, start as booked, move only booked → checked_in/cancelled/no_show and checked_in → checked_out; closed stays only take a Form-III note; payments and charges are append-only. Tested on a local Postgres 16 with stand-in auth (20 cases). NOT applied yet: needs the owner's approval.
- **Channel manager (owner's decision, 26 Nov 2026, replaces the earlier split):** the PMS is the ONE system that sends room counts and prices to ZimmerStack for every property it runs, XTSY's own hostel and camp included; the xtsy.one booking engine (jibo-libo) moves to reading availability from the PMS and sending its website bookings to it. ZimmerStack still takes one sender per hotel, so each property switches over in one step (load and match → run side by side with the engine still sending → switch on a quiet day, the engine's sending off, with a one-setting rollback). Key: secret `ZIMMERSTACK_CONNECT_KEY` on this app's server (the package reads that name), separate from the website's key. `src/lib/pms/channel/zimmerstack.server.ts` (server only; reads so far: key check, test/live, hotels reached) behind `platformChannelStatus` (super admin) → Console → stay property → Channel manager. Plan detail: `docs/pms-channel-plan.md`.
- Applied 26 Nov 2026 (owner approved): `2026-11-27-pms-front-desk.sql`; checked on production in a rolled-back DO block (book, payment removal refused, skipping check-in refused, check-in, delete refused).
- Console: Hostel POS is a **pilot** product (`status: "pilot"`): open for onboarding, labelled Pilot. Onboarding a Hotel/Resort/Hostel POS outlet (`STAY_PRODUCTS`) writes `branding.product` and sets `feature_overrides.pms = true` on the account. Business model `hostel` added.
- Stay products never use the restaurant price list: they are onboarded only on plan `stay_pilot` ("Hostel POS · Pilot", ₹0, complimentary, status active; Pro features + `pms` + `audit_log`; 4 Billdesk / 2 admin / 2 waiter seats), `onboardingPlansFor(product)` in platform-restaurant-logic.ts. Plan row inserted 27 Nov 2026 at the owner's choice; not in `PUBLIC_PLAN_IDS`, so it never reaches the website. Real stay prices come after the pilot.
- Harness: `shots-tool/rec/pms-drive.mjs` sets up the hostel layout through the real actions and drives booking → beds → check-in → payment → check-out.

## Hostel / Hotel / Resort POS: its own app, YCS-style, in the xtsy.one look (27 Nov 2026)
- Owner's direction: stay products are NOT the restaurant app with a desk tab; they are a property platform like Agoda YCS. The outlet's product reaches the client as `SignedInStaff.product` / `Membership.product` (from `restaurants.branding`, auth-context.tsx). `isStayProduct(user.product)` in AppShell switches to `STAY_SCREENS` (manager: Home `/stays`, Rates `/stays/rates`, Bookings `/stays/bookings`, Desk `/front-desk`, Reports `/stays/reports`, Property `/stays/property`, Guests, Settings; pos adds the café's Tables/Menu), redirects any other screen to the first stay screen, names the app "<Product> · Manager/Front desk", and puts `theme-xtsy` on <html> (RootShell does it for /stays during SSR). Restaurant outlets are untouched and stay black until the owner reviews the restaurant restyle (agreed order: Hostel POS first, then all apps after screenshots, published outside service hours).
- `NAV` matching picks the LONGEST matching path (`/stays/rates` before `/stays`); the active nav item is `current`.
- Rates & availability (`pms/rates.ts`, tested): `UnitType.calendar` holds only real per-night changes (`rate` ≠ base, `closed` = stop-sell online; the desk can still book). `applyRange` with optional weekdays, ≤ 366 nights; `pruneCalendar` drops past nights on save; `quoteRate` (average over the stay) prices new bookings; `rateGrid` feeds the 14-night grid (left to sell, rate, open/closed). Saved by `saveRates` (owner/manager; the cloud guard already limits unit_type writes to them).
- Bookings list (`pms/bookings-logic.ts`, tested): search by name, reference, OTA id or phone digits; status, channel and stay-dates filters; `bySource` revenue/nights per channel for Reports.
- Harness: `shots-tool/rec/stays-drive.mjs` (open with `product: "hostel_pos", outlet: "XTSY Travellers Hostel"`) sets up the hostel, bookings and rate changes and screenshots every stay screen at 1440 and 412 (no sideways scroll).

## One sign-in per product, product-specific console, two-product website, smart rates (27 Nov 2026)
- **Sign-in doors** (`src/lib/login-doors.ts`, tested): Restaurant POS at `/login`, Hostel & Hotel POS (hostel/hotel/resort products) at `/hostel/login`, both rendered by `SignInScreen` (`door` prop). The stay door offers Property Manager (→ `/stays`) and Front Desk (→ `/front-desk`), no Waiter Pro, and wears `theme-xtsy` (RootShell adds it for `/hostel` and `/console`). After the password check the door reads the person's outlets' products; a login for the other product is signed out with "This login is for … Sign in at … instead." Signed-in people at the wrong door are sent to the right one. The device remembers its door (`xtsy-door`), and every sign-out goes to `signInPath()`. A future model = a door in `DOORS` + a route file.
- Hostel POS is shown as **Hostel & Hotel POS** (PMS + channel manager as one software); `hotel_pos` is now "Hotel POS · multi-property" (soon).
- **Console per product**: `sectionsFor(product)` — stays get Channel manager, never Swiggy & Zomato; restaurants the reverse (also enforced in `parseConsoleHash`). Features per product: `featuresFor(stay)` / `STAY_FEATURES` / `featureName` in plans.ts (stays never see aggregators, waiter_app, kds, recipes, bookings, gift_cards, online_ordering; restaurants never see pms). Stay plans are `stay_*` rows (`isStayPlan`): the plan picker offers only the product's own plans, and Plans lists Restaurant POS and Hostel & Hotel POS separately. The console wears the xtsy.one look (cream, ink, crimson).
- **Smart layer** (`pms/smart.ts`, tested): `rateSuggestions` per type and night (busy +10%/+20%, weekend +10% from 50%, close-in empty −10%, clamp 70–160% of base, rounded; only in the reason's direction; closed/sold-out skipped) shown on Rates (`SmartRates`, Apply / Apply all, owner/manager); `stayInsights` on Home (`StayInsights`: slow nights, sell-outs, pickup, booking-site share, money to collect). Nothing changes without a tap.
- **Website**: two products (`SITE_PRODUCTS`, `STAY_FEATURE_BLOCKS`, `#products`, `#stays` with screens in `public/site/`, robots allows `/site/`). Hostel & Hotel POS is "Pilot" with no price; the channel manager is "Rolling out" (not sending yet) — keep it so until ZimmerStack is connected. Enquiries carry the product.
- **No property names on the public website (owner, 27 Nov 2026):** never name XTSY Travellers Hostel, its rooms (Experience by XTSY) or its location on the website, status board or FAQ; stay screenshots use the made-up "Pinewood Backpackers" (`shots-tool/rec/demo-stays-drive.mjs`). XTSY Ventures Private Limited is headquartered in Coimbatore, Tamil Nadu: policy pages and terms (courts at Coimbatore) say so. TAB Bistro's own pages keep its New Shillong address.

## Website: one page per POS model, subscription-first, xtsy.one look (27 Nov 2026)
- Five model pages (`/restaurant-pos`, `/hostel-pos`, `/hotel-pos`, `/resort-pos`, `/tourism-pos`), all from `SITE_MODELS` in `src/lib/site-models.ts` (tested) and rendered by `components/site/ModelPage.tsx`; each loads the plan catalogue in its loader and sets its own head (`site-head.ts`). Home (`xtsy-pos.tsx`) leads with the plan builder (`PlanBuilder`, a tab per model, outlet count, monthly total), then the five models, a demo, how subscribing works, status, FAQ and the enquiry (`EnquiryForm`, model + plan). Shared chrome in `SiteChrome.tsx`. The whole site wears `theme-xtsy` (RootShell lists the paths); model pages pass through on website-only hosts and are in robots and the sitemap.
- Names: Hostel POS (pilot) and Hotel POS (coming soon) are separate models again; the stay sign-in door says "Hostel POS".
- Pricing per model lives in the one catalogue, told apart by plan-id prefix (`PLAN_PREFIX`, `planProduct`, `newPlanId` in products.ts): restaurant plans unprefixed, `hostel_*` (+ the internal `stay_pilot`), `hotel_*`, `resort_*`, `tourism_*`. Console → Plans has a tab per model and "Add a … plan" (`platform_save_plan` upserts; new plans start with `STARTER_FEATURES`). A model with no public plans shows "Prices on request" / pilot / waitlist on its page. `planFitsProduct` lets onboarding use a stay product's own plans.
- The Swiggy/Zomato "own your brand" story is gone from the website (owner, 27 Nov): don't position QR ordering against aggregators ("no commission") in public copy.

## Every app in the xtsy.one look (27 Nov 2026, owner: "make it live")
- Supersedes "Classic black brand theme": RootShell puts `theme-xtsy` on <html> for EVERY page (staff apps, console, guest pages, website); nothing adds or removes it any more (the AppShell, /order and /book toggles are gone). Waiter Pro no longer forces `.dark`.
- Night bars: the top bar and phone tab bar keep `className="dark glass-dark"`; inside the light look `.theme-xtsy .dark` is an ink palette (ink #1f2230 / #2b2f40 surfaces, cream text, rose #e8b4c0 accent, amber #f0b45a waiting). `glass-dark` is ink with a solid fallback first (Chrome 109 lacks color-mix).
- `--gold` in the light palette is amber #a65a00 with white foreground ("waiting" / "needs attention", 4.6:1 on cream); on a light gold tint use `text-warning`, never `text-gold-foreground`.
- Veg / non-veg marks use fixed colours (#12893c / #b3261e), not theme tokens, on VegMark and the counter's dish tiles.
- Launch splash and the opening word are ink with rose accents. Install manifests use ink #1f2230. Share image `public/og-xtsy-pos.png` redrawn (cream, five models).
- Demo videos re-recorded in the new look; DemoVideo appends `?v=${VIDEO_VERSION}` — bump it whenever the recordings change.

## Production audit (27 Nov 2026)
- **Staff layer is lazy** (`src/components/StaffLayer.tsx`, `src/lib/public-paths.ts`, tested): AuthProvider, LiveSync, PrintHost, the KOT/counter-print watchers, AppInstall, PreloadScreens and PersistentFrame load only off public pages (website, model pages, policies, /order, /book, /tab-bistro), which get `<AuthProvider><Outlet/>` instead. The website no longer downloads ~1 MB of staff code. **Keep AuthProvider inside StaffLayer**: started above the lazy boundary, the sign-in state finished loading before the chunk arrived and every staff screen failed hydration. A new public page must be added to `isPublicPath`; a new staff page needs nothing.
- `--input` (field outlines) is #958a78 (3:1, WCAG 1.4.11); `--border` stays soft for cards. Old counters (no color-mix) get body weight 500 and darker muted text in the light look; the dead `html:not(.theme-xtsy)` rules are gone.
- Website heads: titles ≤ 65 and descriptions ≤ 160 characters; policy pages carry canonicals. `shots-tool/rec/site-audit.mjs` checks titles, descriptions, canonicals, one h1, JSON-LD, alt text, control names, field labels, internal links, sitemap and robots.
- Production checked: POS/0001–0136 and KOT/0001–0400 continuous with no duplicates; plan catalogue matches the ladder; RLS-without-policy tables are deny-all; anon-callable SECURITY DEFINER functions are triggers or self-checking. Open: `stay_pilot` still carries restaurant-only features (aggregators, waiter_app, bookings, gift_cards, recipes, online_ordering) — needs the owner's yes to change. The custom domain redirects www → bare while canonicals, QR codes and APP_ORIGIN say www: set www as primary in Lovable's domain settings.

## Security findings fixed (27 Nov 2026, Lovable security scan)
- **Guest-order field guard** (`docs/migrations/2026-11-27-guest-order-field-guard.sql`, applied 27 Nov; 19 local cases): for a signed-in non-super-admin, `guard_guest_order_origin` locks everything the guest/platform set (phone, name, WhatsApp consent, lines, totals, address, UPI ref, proof, token, restaurant, channel…). `pay_state` uses those two RPCs; cashier/captain verification needs an order-bound `guest_payment` approval (23 Dec). Staff updates that stay allowed: status, handled_by, reason, bill_no, order_uid, table_id/table_label. Anonymous guests and the server (no auth.uid) are unaffected. **Any new staff-editable guest_orders column must be allowed here explicitly.**
- **One "order ready" WhatsApp per order:** `guest_orders.ready_notified_at` is set once and never cleared; `sendOrderReadyMessage` claims it before sending.
- **Server logs carry no personal data:** the console.error wrapper in `error-capture.ts` runs `redactPersonal` (emails → [email], Indian mobiles → [phone]) on errors, strings and objects.
- **Records after expiry** (`docs/migrations/2026-11-27-records-read-after-expiry.sql`, applied; 5 local cases): restaurant_records SELECT is `restaurant_id IN (SELECT readable_restaurant_ids())` — members while the account is live, only owner/manager after expiry (so the outlet can still recover and export its data). Replaces both old SELECT policies.
- Admin WhatsApp campaigns stay as designed (owner/manager, approved templates, opted-in guests only).

## Hostel POS is PMS + channel manager + booking engine only (owner, 27 Nov 2026)
- No restaurant platform in Hostel POS: `STAY_FEATURES` has no billing, menu, qr_ordering, aggregators, waiter_app, kds, recipes, bookings, gift_cards or online_ordering; the Front Desk app has no café Tables/Menu. `stay_pilot` in the cloud now carries exactly the 12 PMS features with 0 waiter seats. A café on a property runs on Restaurant POS (its own product and sign-in).
- Website: Hostel POS is "PMS, channel manager and booking engine in one"; booking engine (website booking page, e.g. xtsy.one/book reading the PMS) is "Rolling out" until jibo-libo is switched over, like the channel manager.

## One sign-in route per POS model, model-specific seats (27 Nov 2026)
- Doors are per product (`login-doors.ts`, tested): `/restaurant/login` (and `/login`, kept for installed counter apps and old links), `/hostel/login`, `/hotel/login`, `/resort/login`, `/tourism/login`. Only open products (Restaurant, Hostel) show a form; coming-soon doors show the waitlist. A login is refused at another product's door ("This login is for … Sign in at …"). Signed in to another product on this device, a door shows "This device is signed in to … on …" with "Sign out and use …" instead of silently redirecting. Remembered door is the product id (old "stay"/"restaurant" values still map).
- **Device switch on sign-in** (`device-switch.ts`, tested rule `deviceSwitchDecision`): a device bound to another outlet is cleared (`resetDevice`) at sign-in when its outbox and drafts are empty; otherwise the sign-in is refused with what to sync first. This is what lets the Lovable preview move from TAB Bistro to the hostel.
- Seats per model (`seatAppsFor`, `SEAT_APPS_BY_MODEL` in plans.ts): Restaurant POS → POS Billdesk / Waiter Pro / POS Manager; stays → Front Desk / Property Manager (no waiter; plan editor saves waiter 0); Tourism → Booking desk / Tour Manager. Used by the console plan editor, outlet seats and devices, the in-app "no free seat" message and the website price cards.

## Each POS model has its own features and prices (owner approved, 27 Nov 2026)
- Stay-only feature keys (`STAY_ONLY` in plans.ts): `booking_engine`, `channel_manager`, `rate_suggestions`, `multi_property`, `restaurant_link`. Restaurant POS never shows them; Hostel plans never carry billing/menu/waiter/QR/kitchen/aggregators. `restaurant_entitlements()` names them (migration `docs/migrations/2026-11-27-model-plans-and-prices.sql`, **applied 27 Nov 2026**). `rate_suggestions` gates Suggested rates on /stays/rates.
- **Restaurant POS** per outlet per month: Basic ₹449, Pro Lite ₹899, Pro ₹1,299, Enterprise / Brand ₹1,999 (seats unchanged).
- **Hostel POS** (superseded the same day, see "Hostel POS priced by rooms" below) — originally per property per month (`HOSTEL_PLANS`, cloud `hostel_essential` / `hostel_connect` / `hostel_group`, waiter seats 0): Essential ₹1,299 (PMS, GST folios, Property Manager app, dashboard, booking engine; 2 Front Desk / 1 Property Manager), Connect ₹2,299 (+ channel manager, smart rates, loyalty, approval codes, audit log; 4 / 2), Group ₹3,999 (+ several properties, accounts, purchases, vendors; unlimited / 4, max 10 properties). Onboarding offers them plus `stay_pilot`. The console drift check covers these too.
- **Restaurant POS link** (`restaurant_link`) is an add-on on no plan, DEFAULT_OFF, switched on per property by XTSY's feature override; it will sync a hostel with a café on Restaurant POS (room bills, guests). Not built yet: listed "Add-on · coming".
- `STAY_FEATURE_STATE` labels unshipped stay features on price cards and the plan builder: booking engine and channel manager "Rolling out", several properties/accounts/purchases/vendors/marketing "Coming" (no Hostel POS screen yet). Change a label only when the feature ships.

## Hostel POS priced by rooms (owner, 27 Nov 2026)
- Essential ₹2,299 a month for one property up to 8 rooms; Connect ₹2,899 for one property up to 15 rooms; each room above that ₹300 a month. Group ₹7,999 a month for up to 5 properties (no room limit), Front Desk unlimited, 2 Property Manager devices per property (seats are counted per property by `plan_seats`, so `admin_seats = 2`).
- Cloud: `plans.included_rooms` and `plans.extra_room_price` (`docs/migrations/2026-11-27-hostel-room-pricing.sql`, **applied 27 Nov 2026**); `max_outlets` is the property limit (1, 1, 5). `stayPlanTotal(plan, rooms)` and `roomPriceText` in plans.ts (tested). The website's price cards print the room line, the plan builder asks for rooms on Essential/Connect, and Console → Renewal and payment asks for the property's room count and fills the amount.
- Console → Plans edits the room fields and the properties covered for stay plans (`platform_save_plan` `_set_rooms`, `_included_rooms`, `_extra_room_price`, `_max_outlets`); restaurant saves and the drift restore never touch them.
- **Website shows prices only after `docs/migrations/2026-11-27-plans-public-read.sql`**: the old plans policy called `is_platform_admin()`, which anon can't execute, so visitors' catalogue reads fail and the site falls back to compiled prices. **Applied 27 Nov 2026** (owner approved).

## Client prices: current clients keep their price, offers per client (owner, 27 Nov 2026)
- Payments stay manual. The website price is the plan's list price (`plans`); each client may have its own: `accounts.custom_price`, `custom_included_rooms`, `custom_extra_room_price`, `price_note` (the offer, required), `price_set_at` (`docs/migrations/2026-11-27-client-prices.sql`, **applied 27 Nov 2026**, checked in a rolled-back DO block).
- **Changing a plan's price or room terms never changes what current clients pay**: trigger `plans_keep_customer_prices` copies the OLD terms onto every active/trialing/past-due, non-complimentary account on that plan that has no own price yet, and logs `price_kept`. A second change keeps the first kept price. So Claude (or the console) may change website prices freely.
- Moving a client to another plan drops its own price (`accounts_clear_custom_price`), unless the same update sets a new one.
- Super admin sets/clears a client's price with `platform_set_account_price` (logs `price_changed`): Console → outlet → Plan & billing → **Client price** ("Set an offer price", "Use list price"). Renewal and payment, the outlet's plan screen (`restaurant_entitlements.price` = own price, `listPrice`, `priceNote`) and the console's monthly revenue (`clientTerms` in plans.ts, tested; once per account) all use what the client pays. Restaurant owners/managers cannot change prices (super admin only, as with renewals).

## Silent routes: Lovable's page list shows only the POS model pages (owner, 27 Nov 2026)
- Lovable's preview page list shows static routes and skips routes with a `$` param. So every in-app screen, sign-in door, policy page and TAB Bistro page is a **silent route**: file `x.{-$sub}.tsx`, id `/x/{-$sub}`. The optional segment keeps the address exactly `/x`; only `/`, `/restaurant-pos`, `/hostel-pos`, `/hotel-pos`, `/resort-pos` and `/tourism-pos` stay listed.
- `src/lib/silent-route.ts`: `silent("/dashboard")` gives the typed route id for `to` (URL stays `/dashboard`); literal links use `to="/dashboard/{-$sub}"`. Every silent route sets `params: SILENT_PARAMS`, so `/dashboard/anything` is a 404 instead of the dashboard.
- TAB Bistro pages sit under the pathless layout `_bistro.tsx` (`_bistro.tab-bistro.{-$sub}.tsx`, `…menu.{-$sub}.tsx`, …) so `/tab-bistro` isn't listed as a layout path.
- **A new in-app screen must be a silent route** (`name.{-$sub}.tsx` + `params: SILENT_PARAMS`); a new public model page is a plain file route. Paths in code (NAV, SCREEN_FEATURE, isPublicPath, pathname checks) stay plain `/x`.

## Addresses per POS model (owner, 27 Nov 2026; supersedes the sign-in paths above)
- **Listed in Lovable** (plain file routes): `/` (website; `/homepage` is the same page and shows as `/`), the model pages `/restaurant-pos` … `/tourism-pos`, and the sign-in pages `/restaurantpos`, `/hostelpos`, `/hotelpos`, `/resortpos`, `/tourismpos` (`DOORS[...].path`). Old sign-ins (`/login`, `/restaurant/login`, `/hostel/login` …) redirect there with their query; `/xtsy-pos` redirects to `/`. `SITE_PATH` is `/homepage`.
- **App screens live under their model's folder** (`src/lib/public-urls.ts`, tested; wired into `router.tsx` rewrite input/output): Restaurant POS `/restaurant/bill?table=…` (the bill screen, internally `/` + `?table`/`?bill`; with neither it opens Tables), `/restaurant/tables`, `/dashboard`, `/menu`, `/purchase` (= internal `/stock`), `/guests` (= `/customers`), `/reports`, `/accounts`, `/brand`, `/kitchen`, `/marketing`, `/settings`, `/waiter`, `/setup`, `/manager`, `/front-desk`; Hostel POS `/hostel/dashboard` (= `/stays`), `/hostel/rates`, `/bookings`, `/reports`, `/property`, `/front-desk`, `/guests`, `/settings` (Hotel/Resort the same under `/hotel/…`, `/resort/…`).
- **Code keeps the internal paths** (`/tables`, `/stays/rates`, NAV, SCREEN_FEATURE, permissions, pathname checks): only the address bar changes. The internal routes are still the silent `x.{-$sub}.tsx` files. Old addresses (`/tables`, `/dashboard` …) still work and canonicalise to the new ones, so installed counter apps (manifests still start at `/tables?app=pos` etc.) and bookmarks keep working.
- Shared screens (guests, settings, front desk) show under the signed-in product's folder: `setUrlModel(urlModelOf(user.product))` in AppShell, and the router's input sets it from the address (server too — the canonical-address check builds the output straight after the input).
- A new restaurant or stay screen needs its public name added to `RESTAURANT` / `STAY` in public-urls.ts.

## Restaurant POS and Hostel POS are separate apps in one browser (owner, 27 Nov 2026)
- `src/lib/app-space.ts` (tested): each tab belongs to one app, decided once from the address it opened on (`/hostel…`, `/hotel…`, `/resort…`, `/stays…` → stay; `?space=stay` forces it; everything else → restaurant). A client-side move to the other app's screens reloads the tab (RootComponent), so it picks up that app's session and data.
- **Separate sign-ins**: app code imports `supabase` from `@/lib/supabase-app`, never `@/integrations/supabase/client` (generated, left untouched). Restaurant tabs use the generated client and its default saved session (counters stayed signed in); stay tabs get their own client with storageKey `xtsy-stay-auth`.
- **Separate offline data and device settings**: `spaced(name)` keeps the restaurant's names and adds `:stay` for the stay app — Dexie `restro-pos` / `restro-pos:stay`, `xtsy-pos-staff`, `xtsy-outlet`, `xtsy-terminal-status`, `xtsy-terminal-name`, `xtsy-door`, `xtsy-support`, `xtsy-admin-code-used`, `xtsy-admin-alerts-seen`. So a running restaurant bill never blocks a hostel sign-in, and each app registers as its own terminal. `signInPath()` never sends a stay tab to the restaurant door.
- Console "Sign in as" for a stay property opens `/support?space=stay` and lands on the stay app's home.
- Harness (`shots-tool/rec/lib.mjs`) seeds both apps' sessions; `two-apps.mjs` checks both signed in at once in one browser.

## Hostel POS front desk pro + its own apps (27 Nov 2026)
- **Hostel POS never links to Restaurant POS apps** (bug: the Hostel sidebar's "Billdesk" opened `/restaurant/tables?app=pos`, and Settings → Logins offered POS Billdesk and Waiter Pro). `staff-login-logic.ts`: `appInfo(app, stay)` (Property Manager → `/stays`, Front Desk → `/front-desk`), `appsOfProduct(stay)` (stay: manager + pos, no waiter), `appLink(app, urlModelOf(product))` (`/hostel/front-desk?app=pos`, `/hostel/dashboard?app=manager`), `accessProblem({... stay})`. AppShell switcher, sidebar name, blocked screen, Logins (no Waiter login card for stays), Terminals and TerminalWaiting use them. Install manifests for stays: `public/manifest-stay-{manager,pos}.webmanifest` (start on `/hostel/...`), picked in AppInstall after mount (server renders the restaurant tags).
- Settings for stays (`STAY_CARDS`): Plan, Terminals, Audit log, Invoice & GST, Property details, Logins, Roles, This device — no tables, printing, QR ordering or marketing. Property details hide FSSAI and business model; Invoice & GST explains room GST slabs (SAC 996311) and shows payment modes only (no service charge, cashier discount, loyalty, KOT). Stay invoices print SAC 996311 when a GSTIN is set, and the invoice footer.
- Front desk pro (code in `src/lib/pms`: `plans.ts`, `tape.ts`, `day.ts`, `invoice.ts`; UI `TapeChart`, `DayTools`, `PlansAndExtras`): tape chart (drag to move, drag the edge to change check-out), rate plans with meal plans, min stay / CTA / CTD on the rates calendar, housekeeping board, night audit (`night_audit` record kind, Dexie v12 `nightAudits`), extras, split payments, change history, and strict GST invoices `STAY/0001` allocated at check-out (online only).
- Migration `docs/migrations/2026-11-27-pms-day-invoice-sandbox.sql` **applied 27 Nov 2026** (owner approved): `night_audit` kind + `guard_night_audit` (record id = date, immutable, never deleted), `STAY` series in the allocator, `sandbox_partner_keys` and `sandbox_events` (RLS on, no client access). Checked in a rolled-back DO block on production: audit insert ok, change/delete/wrong id refused, STAY/0001 idempotent per request then STAY/0002; nothing kept.
- Reference model studied: QloApps (open-source hotel PMS + booking engine + channel connector, PHP). Ideas worth taking: an ARI change queue per room type × night pushed in batches and retried (not a push per edit), length-of-stay restrictions and booking-window offsets in the ARI payload, booking de-duplication by the channel's booking id (new / modify / cancel resolve to one stay), OTA source codes, overbooking flags with a resolve step, connected rooms, a guest registration card, refund rules by days before arrival.

## Booking engine sync and the integration sandbox (27 Nov 2026)
- **Hostel POS pulls from the booking engine** (owner: room types and availability come in automatically on sync). Property → Booking engine connects `xtsy.one` once (`settings.pmsEngine`); `EngineAutoSync` (AppShell, stay products, owner/manager devices only) pulls on open, every 10 min and on focus; "Sync now" too. Feed: `GET https://xtsy.one/api/public/pms-feed` (jibo-libo `src/booking/pmsFeed.ts`; public data only, CORS open). Only `ENGINE_HOSTS` are fetched. Pure plan `pms/engine-sync.ts` (tested): fixed ids `eng-<engineId>` / `eng-<engineId>-<label>` so devices never duplicate; the engine sets name, sold as, guests, women-only, base rate, order; Hostel POS keeps its plans, per-night rates and restrictions; `NightPlan.held` = sold on the engine (website, OTAs, sheet) and `freeByNight` takes it off, so desk bookings come on top (under-sell, never overbook, while both run); engine units no longer listed are archived only when no current stay uses them; hand-made types/units untouched; only changed records are written. `UnitType.channelRef` defaults to the engine id (= the ZimmerStack room-type ref), so one id runs website → PMS → channel manager.
- The two hand-made test types on XTSY Travellers Hostel (8-bed / 6-bed dorms, 14 beds, no stays) were removed on the owner's request (tombstoned, 27 Nov).
- **Integration sandbox** (Console → stay property → Sandbox; `src/lib/sandbox`): only on a TEST property = account `feature_overrides.sandbox = true` (+ `pms`), set only at onboarding ("Sandbox test property" tick). A real property is refused by every path. Channel simulator (Booking.com, Agoda, Airbnb, MakeMyTrip, Goibibo, Expedia, Hostelworld, xtsy.one), ARI preview, bookings with +1 night / move / cancel, sample rooms, partner test keys (`xsb_test_…`, SHA-256 hash kept, shown once; ≤ 10 active) with optional https webhook (public hosts only) and secret (`X-XTSY-Signature: t=…,v1=HMAC-SHA256("<t>.<body>")`, sent once, no retries), event log (`sandbox_events`). Rules in `sandbox/core.ts` (tested): PMS prices (plan-adjusted), restrictions apply, one stay per channel + booking id (repeat returns the first), changes/cancels only while booked, beds by the hostel rule. API `src/routes/api.sandbox.v1.$.ts` at `https://www.posbyxtsy.club/api/sandbox/v1/…` (property, ari, bookings CRUD). Stays carry `sandbox: true`. Server writes use the service role (`guard_pms_record` still applies).


## Two subscription plans only (owner, 3 Dec 2026)
- Only Restaurant POS is sold: Basic ₹199/outlet/month (one outlet; Waiter Pro, purchases, vendors, recipes, loyalty, bookings, admin codes; 2 Billdesk / 2 Waiter / 1 Manager) and Pro ₹499/outlet/month (every feature, up to 50 outlets, unlimited Billdesk and Waiter, 4 Manager). Pro Lite, Enterprise and hostel_* rows are inactive; existing clients keep their price (plans_keep_customer_prices). Why: one simple price list.
- Hostel POS is pilot (stay_pilot only, onboarding offers nothing else); Hotel, Resort and Tourism POS are coming soon with no plans. plansForModel returns [] for every model but Restaurant POS. Supersedes the per-model price sections above.
- The website takes no enquiries: no enquiry form, waitlist or "Start a plan" submit anywhere; CTAs point to #plans or the model pages.

- Cloud refuses settling a bill (and recording bill payments) unless the user is owner/manager/cashier; NC bills need owner/manager; ledger records are readable only by owner/manager. Why: waiters/kitchen must not settle via direct writes (security fix 3 Dec 2026).
- Security (3 Dec 2026): non-admins read only running bills, bills closed <36 h and purchases <3 days; "Settle On with admin code" is verified online (approve_settlement → settleApproval/splitOf on the bill); restaurants.marketing only via restaurant_marketing RPC; points only from cash/UPI/card/wallet.

## Restaurant POS only: Hostel POS app, Swiggy/Zomato and the sandbox removed (owner, 3 Dec 2026)
- Supersedes every PMS, stay-app, channel-manager, booking-engine-sync, sandbox and Swiggy/Zomato section above: that code is gone (`src/lib/pms`, `src/components/pms`, `src/lib/sandbox`, `app-space.ts`, `aggregator-logic.ts`, `use-integrations.ts`, the `/stays…`, `/front-desk`, stay sign-in and sandbox API routes, stay manifests). Hostel POS stays on the website only, as a pilot (`/hostel-pos`, no plans, no sign-in).
- One app space: `supabase-app.ts` just re-exports the generated client; Dexie is `restro-pos` again; no `spaced()` names. Dexie v13 drops `unitTypes`, `units`, `stays`, `nightAudits`. Sync kinds `unit_type`, `unit`, `stay`, `night_audit` are gone from the client.
- One sign-in door (`/restaurantpos`, `/login` kept); `login-doors.ts` refuses a login whose outlets are all hostel/hotel/resort/tourism. `public-urls.ts` is restaurant-only.
- Console is Overview · Outlets · Plans · Activity · System (`ConsoleOutlets`, hash `#outlets/<id>/<section>`; old `#restaurants`, `#products/…`, `#infra` links still open). Outlet sections: Overview, Plan & billing, Users, Devices, Activity. SEO tab removed. Plans shows Restaurant POS plans only. Onboarding offers Restaurant POS on Basic or Pro only; no sandbox tick, no hostel business model.
- QR orders: no platform badges or "Paid on Swiggy"; the Bookings button shows for `qr_ordering` or anything waiting. Old platform orders keep their `platform`/`is_test` fields as data.
- Cloud cleanup `docs/migrations/2026-12-03-restaurant-only-cleanup.sql` **applied 3 Dec 2026** through Lovable (owner approved): hostel outlet, account and login, PMS records/kinds/guards, sandbox tables, `restaurant_integrations` and the platform_* aggregator RPCs, `stay_pilot`/`hostel_*` plans and the `aggregators` key are gone. The STAY series stays in the allocator (harmless).

## Yearly subscription: 2 months free (owner, 3 Dec 2026)
- Paying for 12 months costs 10 months (`YEARLY_MONTHS_CHARGED`, `yearlyPrice`, `renewalAmount`, `yearlyText` in plans.ts, tested): Basic ₹1,990 and Pro ₹4,990 a year per outlet at today's prices. Derived from the monthly list price, so no cloud column. Website price cards, plan builder and FAQ show it; Console → Renewal and payment fills the amount from the months chosen ("12 months (2 free)"). Payments are still recorded by hand.
- Same evening (owner): Basic ₹299 and Pro ₹699 a month per outlet (yearly ₹2,990 / ₹6,990); recipe costing (`recipes`) moved from Basic to Pro. Cloud catalogue updated to match; no client was on Basic or Pro, so nobody's price or features changed.
- TAB Bistro by XTSY: Pro, complimentary for life (owner, 3 Dec 2026): status active, `paid_until` NULL (account_is_live treats that as never lapsing), kitchen screen kept as an override. ZZ Test Kitchen was deleted the same evening; TAB is the only outlet.

- Admin code is cloud-only (3 Dec 2026, owner): the secret lives in restaurant_admin_keys (no client policies), owner/manager read it via admin_code_key and change it via set_admin_code_key; settings rows are stripped of adminCode by trigger. Every "On with admin code" check goes online (verify_admin_code / approve_settlement / approve_bill_print). Why: staff could read the secret from synced settings.
- Printing a running bill On with admin code: approve_bill_print returns an approval stored on the bill as printApproval; guard_bill_print_number refuses a cashier/captain held bill's first billNo without it. Why: client-only gate let cashiers number bills.

## Security warnings fixed (4 Dec 2026)
- **Guests never get the dining-table list**: `public_storefront(_slug, _table DEFAULT NULL)` sends only room tables (section Room/Rooms) plus the one table `_table` names (old printed `?table=` cards). The guest page passes `_table` only when the link has `?table=` and falls back to the one-argument call on PGRST202. Don't add dining tables back to the storefront.
- Trigger-only SECURITY DEFINER functions are not executable by PUBLIC/anon/authenticated (EXECUTE is checked when a trigger is created, not when it fires). Revoke the same on any new trigger function.
- `slugify` has `search_path = public`.
- Migration: `docs/migrations/2026-12-04-security-warnings.sql` (tested on local Postgres 16). **Applied 4 Dec 2026** directly through the database connection (owner approved; not in drizzle/migrations, so Lovable will not re-run it). Checked on production: 51 rooms and 0 dine-in tables sent, 143 dishes, a scanned table still resolves, no trigger function executable by anon.
- Left on purpose: legacy `place_guest_order` (v1) stays public because the guest page falls back to it; it has the same server-side pricing and limits as v2.

## Staff action guards (4 Dec 2026, Lovable security findings)
- **Discounts are checked in the cloud** (`guard_staff_bill_changes`, trigger on order records): for cashiers and captains a CHANGE of `discountPct` follows Settings → Roles (`discount`, or `nc` at 100%): Off refused; above `staffDiscountLimit` (default 10) refused; On with admin code needs `discountApproval`. A guest's standing discount (customer record `discountPct` = bill) is always allowed; split parts keeping the parent's discount, voids and unchanged discounts pass.
- **Cancelling items the kitchen already has**: for cashiers/captains with KOT edit Off or On with admin code, a running bill whose `kotSubmittedQty + kotSettledQty` goes down for any item is refused unless it carries `kotEditApproval` (splits move counts into `kotSettledQty`, so they pass).
- Approvals come from `approve_admin_action(_restaurant, _code, _purpose 'discount'|'kot_edit')` (pin-gate `allow` for bill.discount / bill.nc / kot.edit), are kept 14 min on the device and stamped on saved bills by `approvalStamp()` (cart-store send KOT, settle, settlePart; bill-numbering print). The cloud binds each approval to one bill (`settle_approvals.bill_key`, 15 min). Any new place that saves a cart bill must spread `approvalStamp()` too.
- Record writes (INSERT/UPDATE policies on restaurant_records) need `restaurant_id IN readable_restaurant_ids()`: staff of a lapsed outlet can't write; owner/manager still can.
- `confirm_guest_order_payment`: owner/manager/cashier/captain only. `sendOrderReadyMessage`: order handlers only, order must be `ready`, only to the guest's own phone.
- Delivery map pins: `isGoogleMapsUrl` (guest-order-logic.ts, tested in map-link.test.ts) — only real Google Maps hosts become links for staff (`splitMapPin`); look-alikes stay plain text.
- Migration: `docs/migrations/2026-12-04-staff-action-guards.sql` (local Postgres 16: 21 cases). **Applied 4 Dec 2026, 1 pm** directly through the database connection (owner approved; quiet period), published straight after; checked on production in a rolled-back block as the cashier (25% refused, 10% allowed, kitchen cancel without code refused).

## Admin code every 30 seconds; cashier screens locked (owner, 4 Dec 2026)
- The admin code now changes every **30 s** (`ADMIN_CODE_STEP_MS = 30_000` in admin-code.ts; cloud `admin_code_step` divides by 30000). Supersedes every "60-second" mention above. Still ±1 step and each step once per restaurant. App and cloud must always use the same step: change both together and publish right after the database change. Migration `docs/migrations/2026-12-04-admin-code-30s.sql`.
- TAB Bistro: cashier Dashboard and Sales Summary set to On with admin code (settings rolePolicy, set directly in the cloud 4 Dec 2026 at the owner's request).
- Lovable security report 4 Dec, item 7: legacy console RPCs `admin_accounts`, `admin_save_plan`, `admin_update_account`, `admin_record_payment` are no longer executable by anyone but the server (the console uses `platform_*`); indexes added on the five unindexed foreign keys. Migration `docs/migrations/2026-12-04-legacy-admin-rpcs-and-fk-indexes.sql`, **applied 4 Dec 2026**. Policy performance rewrites deliberately left for later.

## Dependency security update (10 Dec 2026)
- @tanstack/react-router 1.171.0, @tanstack/react-start 1.170.1, @tanstack/router-plugin 1.170.1, vite 8.4.2 (fixes 5 vite/launch-editor advisories), rolldown override 1.4.0 (vite 8.4.2 needs ~1.4; 1.2.1 fails the build with "Missing field optimizeModulePreloadRelativePaths"), zod 4.6.7 (GHSA-mrhx-c7xc-m3w5; the project is on zod 4 now — input-limits.ts length checks stay as defence in depth).
- TanStack Start 1.170 renamed the server-function method `.inputValidator(` to `.validator(`. Use `.validator(` in every `createServerFn` chain.
- Checked in a clean install: tsc 0 errors, all tests pass, `vite build` succeeds. bun.lock was left for Lovable's sandbox to refresh (its tarball URLs point at Lovable's npm mirror).
- jspdf stays on 4.2.1, the newest release (it fixed the March 2026 advisories); used only for the owner's GSTR-1 PDF export (gstr1-pdf.ts) from the outlet's own data.
- public-origin.test.ts exempts site-boundary.test.ts, which names lovable hosts on purpose.

## Website, phone and separation fixes (10 Dec 2026)
- The public website is Restaurant POS only. SUPERSEDED 11 Dec 2026: the other models are not named anywhere, not even in a coming-soon note (see "POS model menu, switch pages").
- Separation rule (src/lib/site-boundary.ts) is wired in src/server.ts: a cross-site navigation straight into a software-zone page gets a 303 to /restaurantpos; software and door zones get noindex + no-referrer headers.
- "Go home" links in NotFound/error screens show only on the website zone; elsewhere a "Go back" button.
- Dashboard hides the Swiggy & Zomato channel tile when it has 0 bills. Bottom-nav labels never truncate.

## Pricing, features, separation and passwords (10 Dec 2026, evening)
- Price cards (SitePlans.tsx): one column per plan, centred, equal height, TOTAL aligned, "before GST". "Choose" opens WhatsApp to the XTSY team (it used to do nothing).
- Website features must match what the plan switches on, no more and no less: PUBLIC_FEATURES now includes online_ordering (QR takeaway and delivery, Pro); only kds stays off. PlanBuilder lists every added feature (no slice).
- Feature names corrected: POS Manager is part of the same software (not a separate mobile app); audit_log is "Audit log of every change" (reports come with Basic too).
- No links or redirects between website and software: cross-site arrivals at a staff screen get outsideEntryPage() (403, no link), not a redirect; the "Coming up" note is plain text; the closed-door "See what's coming" link and the server error page's "Go home" are gone.
- Sign-in: a password the browser filled in cannot be revealed with Show; Show appears only for a password typed by hand.

## Monthly / Yearly plans, Dish costing, Purchase without History (10 Dec 2026)
- Website plans have a Monthly / Yearly switch (`BillingToggle`): home PlanBuilder, model-page price cards and the comparison table share it. Monthly shows the monthly price only; ONLY yearly shows "2 months free" (12 for 10, `periodPrice`, `yearlySaving`). "Choose" opens WhatsApp with plan, cycle and outlets (`choosePlanMessage`).
- Purchase → History tab removed (owner). Supplier returns are a "Returns" filter on Purchases; the Excel export still has its History sheet.
- Brand → **Dish costing** (`components/brand/DishCosting.tsx`, rules in `lib/costing-logic.ts`, tested), gated by `recipes`: cost per dish and portion from recipes at the latest approved purchase price or a 90-day average (fallback: the item's standard price), food cost % on the price without GST when menu prices include GST, margin, sales and margin earned from local settled bills (7/30/90 days, after discounts), target food cost (saved per device), price for target, cost change from the last price move, a "Try a price" what-if, menu engineering (Star / Workhorse / Puzzle / Rethink, Kasavana-Smith), ingredient impact and Excel. A dish with an unpriced ingredient gets no food cost or class. Read-only: it never changes the menu.
- Dish costing is admin-only (`costing.view`, owner/manager). Settings → Roles → Dish costing (cashier only; Off by default, On, or On with admin code) gives the bill desk a "Dish costing" button on Menu; the Menu list's food-cost % follows the same rule. Waiters can never get it. A bill desk sees costs from the purchases it can read (recent bills) and standard prices.
- Website links lifted to 44px on touch screens centre their words (`align-content: center` in styles.css); the header "Plans" pill is inline-flex, 40px (44 on touch).

## Purchase spend ranges (10 Dec 2026)
- Purchases → spend analysis has range chips: This week, Last week, This month (default), Last month, Custom (From/To days), Last 14 days, 12 weeks, 12 months. Weeks run Monday to Sunday.
- `periods.ts` `weekPeriod` / `dayRange` / `previousPeriod`; `purchase-logic.ts` `spendInRange` buckets by day up to 62 days, by month beyond. Each range compares against the same-length period before it.

## Website analytics — REMOVED 11 Dec 2026 (site_visits dropped; the website is static)
- Owner rule: only website pages count (home, Restaurant POS, guides, tools, about, policies, TAB Bistro pages). App screens, sign-in, guest QR pages, the console and the installed app are never counted.
- Table `public.site_visits` (service role only, no RLS policies); rows older than 13 months are pruned. Server: `site-analytics.server.ts` checks host (posbyxtsy.club only), website zone, bots and Do-Not-Track/GPC. Visitor = daily salted hash, no cookies.
- Client: `usePageviews()` sits ONLY in SiteShell and the `_bistro` layout; `trackSiteEvent()` for choose_plan / whatsapp / tool_used. Never call these from app screens.
- Report: Console → Website tab (super admin).
- Lovable's built-in Visitor analytics counts every path and cannot exclude app screens; only on/off in Project settings → General → Publishing.

## SEO / AEO pages (10 Dec 2026)
- New pages: /about, /guides/gst-on-restaurant-bills, /tools/food-cost-calculator, plus /llms.txt. Use `pageHead()` (site-head.ts) and `GuidePage` for new guides: answer box first, author line, last-checked date, sources.
- Free makers (1 Jan 2027): `/tools/restaurant-bill-maker` and `/tools/kot-format`. Sums and the printable slip live in `src/lib/slip-maker.ts` (pure, tested), the preview and print button in `SlipPreview`. Nothing typed is sent or stored. Excel formats are in `public/downloads/`. "What is a KOT" stays the guide's search phrase; the tool's is "KOT format".
- Keyword gaps, batch 1 (owner, 2 Jan 2027): many Indians call a restaurant a "hotel", and "hotel bill format" is searched far more than "restaurant bill format". `/tools/hotel-bill-format` (sums in `hotel-bill.ts`, tested), `/tools/restaurant-inventory-sheet` and `/guides/restaurant-billing-machine`; "generator" on the bill maker; "hotel" wording on the billing software and app pages, always saying XTSY POS does not book rooms or bill the stay. Word/Excel/PDF formats are in `public/downloads/`. Machine prices are dated sellers' prices: read them again before changing one. Batches 2 and 3 are in the owner's keyword doc.
- A new public path must be added to ALL of: site-boundary WEBSITE, cache-policy PUBLIC_PAGES, site-config PASS_THROUGH, public-paths isPublicPath, robots ALLOW, sitemap SITEMAP (with its real last-changed date), and llms.txt.
- Coming-soon model pages are `noindex, follow` until their status is "live"; the sitemap lists only live pages, always on www.
- GST facts must cite the notification/circular; re-check dates before changing rates.

## Keyword pages, comparisons and ad headlines (owner, 11 Dec 2026)
- One page per search phrase, each with its own H1 (data in `src/lib/landing-pages.ts`, tested): /restaurant-billing-software, /restaurant-billing-app, /cafe-pos (`LandingPage`), the buyer's guide /guides/best-restaurant-pos-india, and /compare/xtsy-pos-vs-petpooja, /compare/xtsy-pos-vs-zoho-pos (`ComparePage`). Prices come from the live catalogue.
- "Best" appears only on the buyer's guide, which compares named products on published facts, says we make XTSY POS, and says where a competitor is the better pick. Never put an unqualified "best" / "No. 1" claim about XTSY POS in an H1, title or answer (test enforces it).
- Competitor facts live in `COMPETITORS` with source and date read (Zoho POS for Restaurants pricing page; Petpooja publishes no rupee prices). Re-read the sources before changing them; update `checked`.
- Home page H1 is keyword-led by default; ads may land on `/?kw=billing-software|billing-app|cafe-pos|restaurant-pos` (allow-listed `HOME_HEADLINES`), canonical stays "/". Never render free text from the URL.
- Not built: Swiggy/Zomato integration. Pages say "not integrated yet"; keep that true.
- Own brand without food apps (owner, 11 Dec 2026; supersedes the 27 Nov "no own-your-brand story" rule): the home page has a "Skip Swiggy and Zomato · Start your own restaurant brand" section (OWN_BRAND, Pro features: own QR ordering for dine-in/takeaway/delivery, paid at the counter or to the outlet's own UPI, no commission to XTSY, guest book, WhatsApp offers to opted-in guests, feedback). State only what the product does: no figures for food-app commission rates.
- Positioning: Restaurant POS is "restaurant management software, not just a POS" (home hero, /restaurant-management-software, SITE_TITLE, llms.txt).
- Price lock message: "outlets already subscribed keep the price they joined at for as long as they stay on that plan" — true because of `plans_keep_customer_prices`; a plan change is charged at the new plan's current price. Never promise list prices will never change.
- Integration-free positioning (owner, 11 Dec 2026): Restaurant POS is "integration-free restaurant management software" for own-brand outlets. `SEGMENTS` (landing-pages.ts) drives the home page "Who it's for" cards: cafés/coffee shops, small restaurants, cake shops/bakeries, street food and cake shops (bill on a phone; WhatsApp bill picture with no printer), pubs and bars (liquor under state VAT, built 11 Dec 2026), hotels with a restaurant (room QR, room bill), hostels with a café, multi-outlet brands. Page /integration-free-restaurant-pos quotes sourced industry figures (`facts`); re-check them when the next NRAI/Redseer report is out.

## Outlet models, liquor VAT, phone billing, WhatsApp bills (owner, 11 Dec 2026)
- Eight business models (`src/lib/outlet-model.ts`, tested): Restaurant, Café, Cloud kitchen, Bar / Pub, Hotel + Restaurant, Hotel + Café, Hostel + Restaurant, Hostel + Café. Stored in `restaurants.branding.model`; old `fine_dine` reads as Restaurant, `hotel` as Hotel + Restaurant. Chosen at onboarding and changed only by the super admin (Console → outlet → Overview → Business model, `platformSetOutletModel`, logs `model_changed`). Cloud trigger `guard_outlet_model` (supabase/migrations/20261211120000) keeps owners' branding saves from changing `model` or `product`. TAB Bistro is Hostel + Restaurant.
- The model reaches the apps as `SignedInStaff.model` (auth-context, from branding); `useModelProfile()` in staff.ts. It shapes screens only, never permissions: Tables is titled Counter with a big "New takeaway bill" for counter-first models (café, hotel/hostel café), Orders with no floor for cloud kitchens (no dine-in); room service settings show for hotel/hostel models (or where rooms already exist); the menu editor offers "State VAT (liquor)" for Bar / Pub (and any dish that already has a VAT rate).
- Liquor VAT: `MenuItem.vatRate` → `CartLine.vatRate` (buildLine; gstRate 0) → `computeTotals` returns `vatTaxable` / `vat` (undefined with no VAT lines; bills without liquor compute exactly as before) and keeps liquor out of `taxable`, so the cloud's taxable ≤ total rule and loyalty still hold. Service charge is on food + liquor; GST on it only for the food's share. Every place that copies totals onto a bill must copy `vatTaxable` and `vat` too. GST reports (`orderRateBuckets`, GSTR-1 HSN values, untaxed sales) leave liquor out; GSTR-1 summary has "8 — Non-GST supply: liquor under state VAT"; Reports → GST shows the liquor VAT totals; bills print "Liquor value (VAT bill)" and "VAT x%". Tested in liquor-vat.test.ts.
- POS Billdesk runs on phones and tablets too (`APP_DEVICES.pos` = android, ios, desktop); the admin can still limit a login's devices in Settings → Logins.
- No-printer mode: printer method `"none"` (Settings → Printing). Print buttons become "Share on WhatsApp": the saved bill is drawn as a branded picture (`bill-image.ts`, tested; brand logo/colour/tagline cached in meta `billBrand:<restaurant>`) and handed to the phone's share sheet (`share-bill.ts`); where pictures can't be shared, the picture downloads and wa.me opens with the bill text. Nothing extra is saved. KOTs aren't printed in this mode. The settled-bill dialog always offers "Send bill on WhatsApp".

## Static website and free-tier budget (owner, 11 Dec 2026)
Goal: up to 10 restaurants on the Supabase free tier (500 MB database, 5 GB egress a month). Only the apps use the cloud.
- **The website makes no cloud call.** Website pages (home, model pages, keyword/compare pages, guides, tools, policies, TAB Bistro pages) never import supabase, server functions, `loadCatalogue` or rpc (`static-website.test.ts` enforces it). Website routes load `STATIC_CATALOGUE` (public-plans.ts, empty → compiled `PUBLIC_PLANS`), so **a price change on the website needs `PUBLIC_PLANS` edited and a publish**; the console catalogue still drives the apps and billing. `__root.tsx` renders website pages with a bare `<Outlet/>` (no AuthProvider).
- TAB Bistro's menu pages read `virtual:tab-website` (src/build/tab-snapshot.ts): `public_storefront('tab-bistro-qr')` fetched once at build. **Menu changes show on those pages after the next publish.** Guest QR pages (/order, /book) stay live.
- Website analytics are gone (site_visits and prune_site_visits dropped, migration 20261211150000). Use Search Console / Lovable's own analytics.
- Sync pull (cloud-sync.ts): the 10 s overlap is checked by keys only; full rows are fetched only for keys not yet applied (meta `pullSeen`, ≤ 2000). An idle re-sync downloads no payload rows (sync-simulation test).
- Polling: sync 60 s live / 20 s when realtime is down / 5 min after 20 min with no activity (sync-scheduler.ts). Counter print queue: 15 s only while visible, woken at once by the "print-waiting" broadcast (terminal-signal.ts) from counter-print.ts. Guest QR orders 60 s backup poll (realtime is primary); admin bell terminals 2 min.
- Bookings (use-reservations.ts): named columns (never the guest token), arrivals of the last 90 days, a full read every 6 h, otherwise only rows changed since the newest seen (minus 60 s), merged by id (`bookingRead`, `mergeBookings`, tested).
- Audit log keeps 90 days: trigger `prune_audit_log` (migration 20261211160000) deletes up to 1,000 expired rows for the outlet on about 1 insert in 200 (no pg_cron on the free tier). On 9 Dec TAB had 4.3 MB of audit rows for one month (~850 B a row) vs 1.9 MB of records.
- New polling or reads in the apps: select named columns, filter by restaurant and time, and prefer realtime + a slow backup poll.

## POS model menu, switch pages, renewal checklist (owner, 11 Dec 2026)
- **No other model on the website at all**: Hostel/Hotel/Resort/Tourism POS pages and the "Coming up" note are gone. `/hostel-pos`, `/hotel-pos`, `/resort-pos`, `/tourism-pos` get a 301 to `/` (`retiredPage` in site-boundary.ts, run first in src/server.ts). `SITE_MODELS` holds Restaurant POS only.
- Header "POS model" dropdown (SiteChrome `ModelMenu`, hover or click, Escape/outside closes; mobile accordion): Restaurant POS by outlet type, grouped by plan (`OUTLET_TYPES`, outlet-pages.ts). **Basic** suits cafés and coffee shops (/cafe-pos), small restaurants, cake shops and bakeries, street food and stalls; **Pro** suits pubs and bars, hotels with a restaurant, hostels with a café, brands with several outlets. Pages at `/pos/<slug>` (`OUTLET_PAGES`, rendered by LandingPage with "Suggested plan" and PlanBuilder pre-selected). Plan cards and the plan builder print "Best for" from the same list (`bestFor`).
- Hotel and hostel pages offer the restaurant only (room QR ordering, room bills) and say plainly XTSY POS is not a room/front-desk system; never mention PMS, channel manager or booking engine (test enforces it).
- **Switch at renewal**: `/compare/<petpooja|vyapar|restroworks|gofrugal|zoho-pos>-alternative` (`SWITCH_PAGES`, `SwitchPage`) and the hub `/guides/before-you-renew-your-pos`. Offer (owner): current POS plan ends within 3 months → yearly XTSY POS gives **15 months for the price of 10** (3 extra + the yearly 2). Record it by hand in the console as 15 months at the yearly amount. `SWITCH_OFFER`, `SWITCH_TERMS` in switch-pages.ts (tested); change the offer only there.
- Competitor facts (`COMPETITORS`, landing-pages.ts) now include Vyapar, Restroworks and GoFrugal, read 11 Dec 2026 from their own pricing pages. Vyapar's page shows prices in the visitor's currency (we read USD from outside India), so no rupee figure is quoted. Re-read before changing; unknowns say "Not stated on its pricing page".
- Priority keyword "best restaurant billing software in India" is the buyer's guide's title and H1 (URL /guides/best-restaurant-pos-india kept); it compares XTSY POS, Zoho POS, Petpooja plus Vyapar, Restroworks and GoFrugal. "Best" stays only there.
- The menu import (Excel) carries dishes, sections, veg, price, portions, add-ons, station and GST; guests and past bills are not imported — pages tell outlets to export them (GST records: 72 months, CBIC flier cited).
- Semrush API units ran out on 11 Dec 2026 and Google blocks the cloud browser; the competitor list came from web search results for the keyword.

## QR: prepaid takeaway/delivery, room orders matched by mobile (owner, 11 Dec 2026)
- **Takeaway and delivery are always prepaid** (UPI + screenshot + staff "Payment received"): the guest page sends payment 'upi'; the cloud refuses any other (`require_prepaid_pickup_delivery` BEFORE INSERT trigger, migration 20261211170000); `acceptBlockedReason(pay, prepaidRequired(...))` blocks Accept on an unverified one.
- **Room QR orders** (`roomBillMatch`, guest-order-logic.ts, tested): the order's mobile (last 10 digits) matching a running bill on that room → accepted onto that bill automatically. Another mobile, or a running bill with no mobile (owner: desk decides) → the card asks the bill desk: "Add to <room>'s bill", "Seat at another table or room" (rooms listed too), or "Ask the guest to pay first". Never rejected. No running bill → a new room bill. `acceptGuestOrder(guest, staff, seatAt, roomChoice)` re-checks on the device and refuses without a choice.
- "Ask the guest to pay first": `request_guest_order_payment` (owner/manager/cashier/captain; status new, channel table, pay_state none) sets payment 'upi' + awaiting_payment through a one-step marker in `guard_guest_order_origin`; the guest then pays on the QR page and staff verify as for any prepaid order. Tested on local Postgres 16 (8 cases).

## Waiter Pro is online-only (owner, 11 Dec 2026)
- Only POS Billdesk bills offline. Waiter Pro (`waiter.{-$sub}.tsx`) shows a red "needs the internet" bar when offline (`useOnline`, `WAITER_OFFLINE` in use-online.ts) and refuses Send to kitchen, Print bill and Move/Merge until the connection is back; the waiter can still add dishes to the draft.
- Waiter Pro also has Move / Merge table (same `moveTable` / `mergeTables` as the counter, `tables.move` permission) and a "sent to the kitchen" list of the bill's KOTs with times.

## Designer QR cards, free QR card maker, share and referral (owner, 11 Dec 2026)
- A downloaded QR is never a bare code: `QrCardDownload` (size picker) draws a card in the website/app look (owner, 11 Dec: "match the website, show XTSY POS"): ink header with rose eyebrow, Staatliches name, address, crimson rule; Staatliches headline; white tile with a branded QR (rounded dots, crimson corner eyes, XTSY mark in the centre, error correction H); crimson table/room pill; scan line; ink "XTSY POS · posbyxtsy.club" strap; body centred so no size has dead space. Colours are fixed (`CARD_COLORS`), not the outlet's brand colour. Checked with ZXing: the styled code decodes as reliably as a plain one at every size (`qr-card.ts` layout, tested; `qr-card-image.ts` canvas). Sizes: sticker 3×3 in, A6 table card, A5, A4 at 300 dpi, and 1080×1350 for WhatsApp/Instagram. Used in Settings → QR ordering (table, pickup and booking QRs) and Marketing → QR kit. Printed sheets (`buildPrintSheet`, table cards) also print `address` under the name (not on stickers).
- No public QR card maker (owner, 11 Dec 2026): designer QR cards are a Pro feature, made only inside the apps (QR ordering and Marketing are Pro). `/tools/qr-code-menu-card-maker` 301s to "/" (`retiredPage`); don't bring the tool back.
- Website spread levers (`site-share.ts`, tested; `SpreadBlocks.tsx`): `ShareBar` (WhatsApp, LinkedIn, Facebook, X, native share) on guides and the food cost tool, keyword and outlet pages, home and the model page; `ReferralOffer` — refer an outlet, both get 1 month free once the referred outlet's first payment is recorded; honoured by hand (add the month to paid-until in the console). `ScreenGlimpses` shows recorded-demo stills chosen per outlet page (`glimpsesFor`).

## A bill starts at its first KOT (owner, 11 Dec 2026)
- Tapping dishes on an empty table is not a bill. Leaving the bill screen (Tables, another table, any screen) with nothing sent to the kitchen clears that table's draft and frees it (`discardUnsentTable` in cart-store.ts, run from useCart's cleanup; tested in src/test/unsent-table.test.ts). A reload or crash runs no cleanup, so the order being taken survives a power cut. Tables with a running bill, another device's live hold, or an amount from another counter still syncing are never touched. Waiter Pro uses the same cart, so the same rule.
- Orders → Running lists only bills with items, timed and sorted from their first KOT (`runningBills`, `billStartedAt` in orders-history.ts), never from when the table was first opened. Occupied tables with no bill ("Taking order · ₹0", "Billdesk · ₹280") are no longer listed.
- The floor (`withOpenBills`) shows a table as free when it has no bill and either its hold has lapsed (20 min) or it shows ₹0 with no hold; display only, no record rewritten.

## Cancelling sent items: one admin code per Send cancel (owner, 11 Dec 2026)
- The bill desk (and Waiter Pro) picks any number of items the kitchen already has with "−" and no code. The admin code (Roles → KOT edit "On with admin code") is asked once, on "Send cancel" / "Send cancellation", for the whole cancel; the approval rides on the bill as before (kotEditApproval, checked by guard_staff_bill_changes). A cancel-only send asks only kot.edit, not kot.send as well. KOT edit Off still hides/disables "−" on sent items.
- Until the cancel is sent with the approval, the picked items stay on the bill: `totals` (shown, printed, the table amount) are worked out from `withCancelsRestored(lines, pendingCancelLines)`. Not sent within 15 minutes (`CANCEL_WAIT_MS`, timed from `cancelSince`, kept in the draft so a reload or leaving doesn't reset it), the items go back on the bill by themselves with a toast. Settling (whole or split, auto-KOT included) is refused while a cancel waits. A wrong or expired code keeps the dialog open (5 tries); pressing Send cancel again starts over with a fresh code.

## QR orders: payment first or Pay later, confirmed room merges, QR number on top (owner, 11 Dec 2026; supersedes the room auto-merge above)
- Every QR order is placed as UPI (the guest page has no "Add to room bill" choice; an outlet with no UPI set up still takes room orders as counter). The card's step 1 is payment: "Confirm — ask for payment" → guest pays → "Payment received". The outlet may instead press **Pay later** (a choice only staff see) for guests on the property: room/table QRs and public dine-in (`payLaterAllowed`); takeaway and delivery are always paid first. `paymentStepDone(pay, payLater)`; Pay later is a local choice on the card (no cloud field), and the guest page then shows "Order confirmed · pay when you settle your bill".
- Step 2 is placement. A room with a running bill is ALWAYS a two-step merge, even when the mobile matches: pick "Add to <room>'s bill" (or seat elsewhere), see Running bill + this QR order = After merge (`roomMergePreview`), then "Confirm merge & send KOT". `roomPlacement` refuses a room with a running bill without the desk's choice.
- The QR number (QR/0023, or the order code before the series) is `Kot.qrNo`, printed as "QR ORDER: …" at the top of the KOT, shown in the bill screen's KOT group title, the kitchen screen and Waiter Pro. The order's own note (guest message, pickup time, delivery address) is `Kot.orderNote` ("ORDER NOTE: …", `qrOrderNote`). Item notes carry only the guest's per-item notes.

## SEO / AEO structured data (12 Dec 2026)
- All website structured data comes from `src/lib/site-schema.ts` (tested): one Organization (`ORG_ID`, contact point, sameAs), one WebSite (`SITE_ID`) and one SoftwareApplication (`SOFTWARE_ID`) with an Offer per plan, monthly and yearly, per outlet, before GST (`planOffers`, from the plan data), a featureList and the demo stills as screenshots. Each page adds a WebPage with `dateModified` from the sitemap (`lastModified` in `src/lib/sitemap-data.ts`, the single list of pages and dates; the sitemap route re-exports it), plus Article (author links to /about), BreadcrumbList and FAQPage where they apply. Never hand-write JSON-LD in a route: use `modelHead`, `pageHead`, `landingHead`, `legalHead` or `tabHead`.
- Product and outlet pages show a visible "Updated <date> · By the XTSY POS team" line from the same sitemap date: bump the page's date in `sitemap-data.ts` whenever its content changes.
- llms.txt opens with "Key facts" (exact prices from `PUBLIC_PLANS`, offline, devices, GST, Swiggy/Zomato not integrated, price lock, switching and referral offers, support) and ends with the home FAQ as Q&A. Keep every line true: it is what answer engines quote.
- robots.txt names the AI crawlers and the fetchers that open pages while answering (ChatGPT-User, Perplexity-User, Claude-User, DuckAssistBot…).
- TAB Bistro pages: canonical on www (was the bare domain), Restaurant schema from the build snapshot, with the full menu (sections, items, prices) on /tab-bistro/menu. No opening hours in the schema until the pages show them.

## QR ordering hours (owner, 12 Dec 2026)
- Guest QR codes (tables, rooms, takeaway, delivery) take orders only in the outlet's ordering windows, set by the outlet's owner or manager in Settings → Guest ordering → QR ordering hours (`restaurants.ordering.hours` = { on, windows: [{ label, from, to }] }, India time, up to 4 windows, a window may cross midnight). No XTSY step. Off / not set = always open.
- Rules in `src/lib/ordering-hours.ts` (tested); the cloud enforces the same on every new guest order (`guard_qr_ordering_hours` BEFORE INSERT trigger with `qr_ordering_open`, supabase/migrations/20261212090000; 7 local Postgres cases). The guest page reads only `guest_ordering_hours(slug)` → { hours, open } (`useOrderingHours`), shows "QR ordering is closed right now. Ordering opens at 4 pm (Dinner)" with the hours line, and disables ordering like "paused". The menu stays visible.
- TAB Bistro set by the migration (only if unset): Breakfast 08:45–12:00, Dinner 16:00–23:00. Hours are not shown on the public website (owner: not for the website showcase).
- Table bookings are not affected by ordering hours.

## Running bills that never reach the cloud (21 Dec 2026)
- A refused bill stays only on its counter (cloud-sync holdRecords). The cloud's reason is saved per record in meta `heldReasons`; `BillCloudNotice` (bill-cloud-state.ts) shows a red line on the bill when it was refused, is stuck in a conflict, or has waited in the outbox over 3 minutes.
- A ₹0 table with a `since` is a running NC bill, not "nothing sent": table-logic never frees it, `discardUnsentTable` never frees another counter's ₹0 table, and the floor flags it awaitingBill on devices without the bill.
- withOpenBills matches a held bill to a table by name when its table id is no longer on the floor.
- No bill is left behind: refused bills/KOTs are re-offered every 5 minutes (meta heldRetryAt) besides reconnect and Sync now; their reason stays in heldReasons until the cloud accepts them.
- syncOnce refuses to run without a cloud session (requireCloudSession): an expired session made the cloud return nothing with no error, so a terminal reported "Last synced" while frozen.
- Held bills (migration 20261221160000_held_bills.sql, held-bills.ts): when the cloud refuses a bill/KOT for a counter's login, the counter also upserts a copy into `held_bills` (counter sees its own, admins see all). Admin terminals adopt them automatically (AdminAlerts, every 2 min); the bell keeps a manual Accept as fallback. adoptHeldRecords writes it on the admin device and uploads it under the admin's login. The counter clears its copy once the cloud takes the record.
- Missing bills (missing-bills.ts): admin terminals list kitchen tickets of the last 60 days whose bill is not on the device ("N bills missing from the cloud" in the bell): a bill stuck on a counter is found even before that counter updates.
- Rebuild (missing-bills-actions.ts): an admin terminal rebuilds a missing bill from its kitchen tickets (same uid and bill number, menu prices, no guest/discount) once its last ticket is 15 min old and no counter has handed it over, then uploads it. A later counter copy meets it by uid.
- Closed elsewhere, still running here (continueClosedBills, after every pull): a counter whose running bill the cloud has closed moves the items it sent beyond the closed bill onto a continuing bill (`continuationOf` = old uid; one per closed bill, shared; counters subtract what it already holds) and takes the cloud's closed copy. Refused/held bills are never overwritten by pulls (applyRemote skips heldRecords). Origin: D2 POS/0237 and Hut 1 POS/0238, closed by Admin 10 Dec 23:49 IST while the Billdesk kept adding for 11 days; D2's continuation was created in the database on 21 Dec (uid 604745f5-…).
- Waiter Pro parity (audit 22 Dec 2026): floor via floor-data.ts deviceFloor (same as Tables: closed bills + unsent drafts), sent list via kotsForOrder (continued bills), cancel KOTs marked Cancelled, BillCloudNotice on the bill. Waiter shares cloud-sync, AppUpdateWatcher and useCart with the Billdesk.

## SEO/AEO audit (22 Dec 2026)
- Competitor facts re-checked 22 Dec 2026 (landing-pages.ts COMPETITORS `checked`); all matched their published pages.
- Switch pages: each SwitchPage has its own `answer` and `differences`; shared offer terms and switching steps live only in the renewal checklist (/guides/before-you-renew-your-pos). Keep it that way: the five pages were ~60% identical, now ~30%.
- India-wide: XTSY sets up outlets anywhere in India remotely (owner, 22 Dec 2026): home step, FAQ, llms.txt, Organization areaServed India.
- TAB menu shows no "GST added" note (TAB bills without GST). Ticker text is data-nosnippet.
- Support language (site-content SUPPORT_LANGUAGES, owner 22 Dec 2026): English only (Hindi removed from the schema too); the list feeds llms.txt and ContactPoint availableLanguage.

## Google Search Console (22 Dec 2026)
- robots.txt must allow `/sitemap.xml$` and `/robots.txt$` (robots-sitemap.test.ts): the allow-list ends with `Disallow: /`, so Google showed the sitemap as "Couldn't fetch". Sitemap submitted in Search Console (domain property posbyxtsy.club) on 22 Dec 2026; at that point Google had indexed 1 page.
- Bills closed elsewhere that a counter can't read (22 Dec 2026): staff logins can't read bills an admin closed over 2 h ago, so the Billdesk took D2/Hut 1 (all closed) for missing and kept sending its stale copies to the admin as held. `closed_bill_facts(_restaurant, _ids)` (migration 20261222060000; members; status, number, times and kotSubmittedQty only, never payments or guests) tells a counter what the cloud has; `restoreRefused` and `continueClosedBills` take the cloud's closed state for closed copies and continuing bills (`adoptClosedCopy`), and only a running original still gets a continuing bill. Trigger `skip_stale_held_bill` drops held copies of closed bills or of tickets the cloud has, and `loadHeldBills` clears any left. Correction-guard refusals ("A correction can change only…") count as refusals, so a stale copy of a settled bill is replaced by the cloud copy instead of sitting in the outbox. Bills deleted for every terminal keep the conflict path.

## Bill-safety audit, Loss watch, Pay later, Purchase insights (22 Dec 2026)
- **Unsent means more than the outbox**: refused bills/KOTs (meta `heldRecords`) and staff conflicts (`syncConflicts`) leave the outbox. `unsentKeys()` / `unsentCount()` / `unsentBillCount()` in db.ts count all three; device switch, outlet switch, access withdrawal, support end and sign-out use them, so a device holding a refused bill is never cleared. Never check `outbox.count()` alone before clearing a device.
- **Refused bills are held before they leave the outbox** (`holdRefusedFirst` in both push paths); `restoreRefused` releases the ones the cloud's copy takes over (`releaseHeld`). Before: a dropped connection between the outbox delete and the hold left a bill on the device with nothing to resend it.
- Settings → This device → Clear: with unsent bills it says how many and first sends a copy of each to `held_bills` (`handOverUnsentBills`, must succeed or nothing is cleared).
- **Terminal sync health** (migration 20261222090000): after each sync a terminal reports its unsent bill count and since when (`report_terminal_sync`, own device only; sent on change or every 5 min). The admin bell names a terminal holding bills 10+ min, and says when it was last online if it has gone quiet (15 min) (`unsentTerminals` in admin-alerts.ts).
- **Pay later**: a purchase's tag, the Purchases filter ("Owed to vendor") and the Spend figure ("Still owed (Pay later)") follow vendor payments (`creditState`, `creditInWindow` in ledger-logic.ts). Before, a paid bill said "Pay later" in red for ever. Only admins see vendor payments, so the bill desk keeps the plain tag.
- **Loss watch**: every finding has a "What to do" (`RULE_TODO`), a one-line headline (`lossHeadline`), level sections, and a per-bill "Checked" button kept per outlet on the device (`xtsy-loss-checked:<rid>`, `withoutChecked`); the level follows what is left. Excel lists everything with a Checked column.
- **Purchase insights** (`purchase-insights-logic.ts`, tested; "What stands out" on Spend): price rises in rupees against the 90 days before, a cheaper vendor already supplying the item, bills ≥ 2.5× the vendor's usual, same-amount bills from one vendor within 2 days, purchases as a share of sales vs the period before (38%+ is high), what moved spend, one vendor ≥ 50% of spend. Read-only.
- Recipes are the outlet's own (owner, 22 Dec 2026: "recipe is not set yet"): the sample recipes from the built-in TAB menu were cleared from all 153 TAB dishes in the cloud (backup table `menu_recipe_backup_20261222`, RLS on, no client access; dish/portion/add-on recipes by record_id). `getTabMenuImport` now sends the TAB menu without recipes (`withoutRecipes`), and reloading it keeps the recipes the outlet has set (`keepRecipes`, menu-logic.ts). Recipe management (recipe editor, Dish costing) stays.

## Security headers, Trust page (22 Dec 2026)
- `securityHeaders(hostname)` (site-boundary.ts, applied in src/server.ts to every response): `X-Frame-Options: SAMEORIGIN`, CSP `frame-ancestors 'self'; base-uri 'self'; object-src 'none'`, `Permissions-Policy: camera=(), microphone=(), payment=(), geolocation=(self)`. Lovable's preview gets none (its editor frames every screen). If a feature ever needs the camera (QR scanning), change the Permissions-Policy first.
- `rls_auto_enable()` (event trigger `ensure_rls`) is no longer executable by PUBLIC/anon/authenticated (migration 20261222110000); the event trigger still fires.
- `/trust` lists only what was checked on the live service, with unfinished work under "In progress" (DPDP readiness by May 2027, 180-day logs, backups: the database is on the free plan). Never add ISO 27001, SOC 2, "GDPR compliant" or "DPDP certified" unless XTSY is audited. Re-check each line when the setup changes and bump its sitemap date.
- Privacy policy names Supabase (Singapore, ap-southeast-1) as the database provider. static-website.test.ts now flags supabase imports/calls only, not the word in page text.

## Nightly database backup (owner, 22 Dec 2026)
- The database is on Supabase's free plan (no restorable backups), so pg_cron job `nightly-backup` (23:00 UTC = 4:30 am IST) calls the edge function `nightly-backup` (supabase/functions/nightly-backup, deployed with verify_jwt off to wxwqandzadyzpnfqrimv through the Supabase MCP, not by Lovable). It saves every public table plus `auth_users` (no password hashes) as gzipped JSON to the private bucket `db-backups/<IST day>/<table>.json.gz` with `manifest.json` (row counts, errors), and prunes days older than 14 only after a clean run. Migration 20261222140000.
- The only way in is the vault secret `backup_cron_key` (sent as `x-backup-key`, checked by `backup_key_ok`); the export functions (`backup_tables`, `backup_table_json`, `backup_auth_users`) are service_role only. New public tables are included automatically.
- First run 22 Dec 2026: 38 tables + 4 logins, 0.9 MB, 15 s, counts matched live. Check a night: `select status_code, content from net._http_response order by id desc limit 1` or read `db-backups/<day>/manifest.json`.
- Restore: download the day's files (service role), gunzip, and insert with `json_populate_recordset(null::public.<table>, <json>)` into the table (or a scratch copy first). Logins come back without passwords: reset them from the console. Payment screenshots (guest-payments bucket) are not in the backup.
- Same project = protects against mistakes, not against losing the project. An off-site copy is still to do (Trust page lists it as in progress).

## Lovable security scan, 22 Dec 2026 evening (migration 20261222160000)
- Column grants already limit direct API updates: terminals (description, status), staff_logins (active, devices, display_name, whatsapp). New triggers add the rules grants can't: a terminal's status may only be set to active/blocked directly (`guard_terminal_direct_update`, stamps approved_*); only an owner may change the owner's login; a login is switched back on only while the account is live and the plan has a seat for its app (`guard_staff_login_direct_update`). Both bind only `current_user = 'authenticated'`, so the app's SECURITY DEFINER RPCs and the console's service role pass.
- Guest orders and bookings (23 Dec): every staff read and guest-order update requires the live account and its plan feature; off-plan cached booking details are removed.
- Loyalty: `zz_loyalty_unlisted_guest` (runs after guard_loyalty_points) marks a cashier/captain's settled bill loyaltyEligible=false when the guest's mobile isn't in the guest book.
- Terminal self-approval (23 Dec): owner only; managers need the owner, including direct status updates.
- Tested on production as the owner and the cashier in rolled-back blocks (11 cases).

## QR address is XTSY-only; TAB QR hours (owner, 22 Dec 2026)
- `restaurants.slug` (the /order/<slug> QR address) changes only from the super admin console (platform_update_restaurant) or the server: trigger `guard_restaurant_slug` (migration 20261222190000) refuses it for anyone else, and Settings → Guest ordering shows the address read-only ("only the XTSY team can change it"). `saveOrderingConfig` no longer sends a slug.
- TAB Bistro QR ordering hours set in the cloud: Breakfast 08:45–12:00, Dinner 17:00–23:00; guest message "Breakfast: 8:45 am to 12 pm; Dinner: 5 to 11 pm".

## Lovable's security scan reads the OLD database (22 Dec 2026, night)
- The live app runs on the own project wxwqandzadyzpnfqrimv (`OWN_PROJECT_LIVE` in cloud-config.ts, since 9 Dec). `.env` / supabase/config.toml still name the retired Lovable Cloud project rwnbxsaapeiybrphggpr, and Lovable's security scan checks that one, so findings fixed on the live database stay listed there. Judge each finding against wxwq before acting.
- Migration 20261222200000 (live database): the unused void-code RPCs (`verify_void_approval_code`, `get_void_approval_code`, `setup_void_approval_code`) are callable by no one; `admin_code_step` serialises checks per outlet (advisory lock) and a wrong code costs 2 s (a failure count can't be stored: the caller's error rolls it back); a manager can't set discountPct/priority on a staff member's own number; `redeem_gift_card` needs a live plan with `gift_cards`.
- Offline access remains for removed staff. A fresh non-admin role clears synced accounts caches; unsent ones block the role change.

## Live database catch-up (audit, 23 Dec 2026, migration 20261223150000)
- Lovable's security SQL of 17, 20 and 23 Dec (docs/migrations, drizzle/) had only reached the retired database, while the app already called it. **Any SQL that must reach live goes in `supabase/migrations/`**; when Lovable adds a drizzle migration, port it, and compare with live first: Lovable's version can be weaker (its guest_orders/guest_reservations policies drop the `readable_restaurant_ids` check, so they were not ported).
- Ported: `approve_admin_action` purposes dashboard/costing/reports/guest_payment, `approved_staff_records`, `verify_guest_order_payment(_id, _approval)`, owner-only approval of a manager's own terminal, staff activation limit, `claim_offline_number` (own active counter only), `is_account_owner` (current membership only), `guard_customer_points_adjustment` (standing discount owner-only, merged with the 22 Dec own-number rule).
- Not ported: 0061's receipt rules. The owner decided the opposite (below).
- **Every login sees all its restaurant's bills** (owner, 23 Dec 2026; replaces the 2 h / 36 h limits of 3 Dec): migration 20261223160000; receipt-access.ts, receipt-cache.ts and ReceiptLookup are removed. `fetchBillHistory` (cloud-sync.ts) brings the older bills to a staff device once. Role policy (Reports on/off, old bill reprint with code) still applies on screen; ledger and day close stay admin only.
- **Login domains**: each restaurant's logins live on its own domain, set in the super admin console; xtsy.pos is TAB Bistro only. Never default another restaurant to it. The sign-in page suggests the domain last used on the device.
- **Counters** (owner, 23 Dec 2026, migration 20261223170000): one main counter (`counter_print_routes`: prints for waiters, continues POS/KOT offline) and any number of extra counters (`offline_counters`), each numbering offline in its own series `POS-C2/0001` / `KOT-C2/0001`, so two offline counters never print the same number; online everyone uses POS/KOT. A counter_no belongs to its device for good. `set_counter` / `counter_state` RPCs; `CounterSetupPrompt` (a bar, not a dialog) asks each POS Billdesk device to accept; "Not now" 12 h, "Not a counter" for good. Read a bill's series with split_part(billNo,'/',1), never assume POS/.
- **Old Lovable Cloud database** (project rwnb…; readable with Lovable query_database): compared row by row with live on 23 Dec 2026: every record id, payment, number allocation, audit entry, login and guest order is already in live. Only `receipt_owners` (dropped feature) isn't.

## Page speed (owner, 23 Dec 2026)
- Lovable's report (LCP 2.9 s, CLS 0.142, slowest /restaurant/tables) came from: the side menu opening slim then widening (now read before first paint in `Frame`), a false "No tables yet" while Dexie loaded (now placeholders until `savedFloor` is defined; "No tables yet" only after the first sync), and the first open after each publish re-downloading every hashed file.
- `warmAppUpdate` (app-update.ts): AppUpdateWatcher downloads the new build's files into the service worker's cache before it reloads, capped at 15 s.
- The entry every page downloads must not import the cloud client statically (`src/test/entry-weight.test.ts`): public-plans.ts and cloud-auth-attacher.ts import it on demand. Screens use `logo-mark.png` (5 KB); logo.png (60 KB) is for print and QR cards.
- Old Lovable Cloud database emptied on 23 Dec 2026 at the owner's request, after every row was matched in live (0 rows, 0 logins). Its tables remain; never treat it as data.

- **No DPIIT claim on posbyxtsy.club** (owner, 25 Dec 2026): never say "DPIIT-recognised" or "recognised startup" on the website, in structured data, llms.txt or the share image (`no-dpiit-claim.test.ts`). Write "XTSY Ventures Private Limited, Coimbatore, Tamil Nadu". The share image names Restaurant POS only; bump its `?v=` when it is redrawn.

## Blogs replaces "What's live" (owner, 25 Dec 2026)
- The "What's live" menu link, the home page status board and `STATUS` are gone; don't bring them back. The website still describes only what works today.
- `/blogs` is "Sell direct. Rely less on Swiggy and Zomato" (`blog-links.ts`, tested: 25 or more, https, no rival POS maker). Owner, 25 Dec 2026: it must never give XTSY POS a bad name with buyers, many of whom use the apps. Lead with selling direct; no accusing or unverified headlines, no politicians; always keep the apps' side and the "A fair word on the food apps" note. Link, headline, source, date and one line of our own; never copy an article.
- Home page own-brand section label is "Sell your own Brand" (owner, 25 Dec 2026), replacing "Skip Swiggy and Zomato".
- Website footer shows only the company name and admin@xtsy.one (owner, 25 Dec 2026): no registered address, CIN, phone or contact person.
- Bing and other IndexNow engines: `public/9c74440ef634a1ebdf80793e309ad83e.txt` proves the site is ours (a public file, not a secret; keep it). To submit a changed page, open `https://www.bing.com/indexnow?url=<page>&key=9c74440ef634a1ebdf80793e309ad83e`.

## Ranking work (owner, 25 Dec 2026)
- The owner wants top rankings without a Google Business Profile or reviews: don't suggest either.
- Each search phrase has one page. The home page H1 leads with the brand ("XTSY POS: …") so it doesn't compete with /restaurant-billing-software. Don't put another page's phrase back in it.
- `landing-examples.ts` (worked example with checked sums + how a day runs) makes each keyword page its own; `related-pages.ts` is the one list of body links. A new keyword page needs an entry in both.

## Website speed (audit, 25 Dec 2026)
- Demo stills are WebP (`demoStillUrl`, `-sm` for cards); the JPEGs stay only for structured data. A new demo needs `<id>.webp` (1200 wide) and `<id>-sm.webp` (640) beside the JPEG. The TAB cover is `bistro-menu-828/1536.webp` with srcset.
- `Toaster` lives in StaffLayer and PublicAuthLayer, not the root: website pages show no toasts and don't download it. Google's tag loads after the page (`afterPageLoad`). Both fonts are preloaded.
- Small text on cream or white needs `text-[#1F2230]/70` or darker (/60 fails contrast). When testing locally, answer `/cdn-cgi/trace` with `loc=IN`, or the cookie notice covers the page and hides faults.

## Citations (owner, 26 Dec 2026)
- Competitor prices: read them in a browser in India. Petpooja, GoFrugal and Vyapar show rupee prices there that a plain fetch does not see ("not published" was wrong until 26 Dec). Facts live in COMPETITORS and `price-survey.ts`; switch-pages.ts and ComparePage repeat them in words, so change all together.
- Never write that "many outlets" use XTSY POS: TAB Bistro is the only one.
- Promotion is the site plus Quora and Reddit only: no software directories, Google Business Profile, reviews or YouTube.
- No popularity labels ("Most chosen", "Most popular") on plans until several outlets really subscribe; the Pro ticket says "EVERY FEATURE" (owner, 26 Dec 2026).

## Links between pages (site-wide audit, 28 Dec 2026)
- `context-links.ts` holds one paragraph per page with links inside its sentences ("Where to go next"). A new page needs its own paragraph, and at least 3 others should link to it from theirs; the test checks sales pages.
- TAB Bistro titles and text never mention opening hours (owner's rule).

- The POS website and xtsy.one are not linked (owner, 28 Dec 2026): no link, sameAs or @id pointing to xtsy.one on website pages (the admin@xtsy.one email stays). The website's social profile is Instagram @posbyxtsy (`INSTAGRAM_URL` in site-schema.ts).

- **The website names no restaurant, property or place (owner, 28 Dec 2026; replaces every earlier note about TAB Bistro website pages):** no TAB Bistro by XTSY, XTSY Travellers Hostel, New Shillong, Coimbatore or "built inside a restaurant" text on posbyxtsy.club pages, structured data or llms.txt (`static-website.test.ts`). Exceptions: the TAB Bistro name inside demo recordings, and the Coimbatore courts clause in the terms. The /tab-bistro pages, their build snapshot and share image are deleted; old addresses redirect home (`retiredPage`). The outlet's own guest pages (/order, /book) and the staff apps still show its name.

## Demo films, one for each kind of outlet (28 Dec 2026)
- The owner has no working outlet of each kind, so the demos are filmed on made-up ones: `scripts/demos/outlets.mjs` (Corner Cup Coffee, The Saffron Table, Sugar Lane Bakery, Chatpata Corner, The Copper Tap, Palm Court Restaurant, Pinewood Café, Biryani House). Screens are the real built app; the cloud is a pretend one in memory (`cloud.mjs`), so filming never touches live data. Guests are invented on 9000000xxx numbers, the UPI address is the unusable `sample@example`, the GSTIN is the usual placeholder. Every beat carries "Sample outlet and figures".
- To film again: `npx vite build`, serve `.output` on `DEMO_PORT` (4555), bundle `src/lib/billing.ts` to `DEMO_BILLING`, then `node scripts/demos/record.mjs <film…>` (screens and steps to `/tmp/demos`), `python3 scripts/demos/compose.py <film…> outlets --stills --out DIR` to look at frames, and without `--stills` to encode. Scripts for the films are in `films.mjs`, opening drawings in `scenes.py`. Needs puppeteer-core, cairocffi, OpenCV, ffmpeg, and the Inter and Staatliches fonts.
- Films show only what the product does today. If a screen in a film changes noticeably, film it again.
- Each film needs `<id>.mp4`, `<id>.webp` (opening card, the poster), `<id>-sm.webp` and `<id>.jpg` (a real app screen, for cards and structured data) in `src/assets/media/videos/`. `DEMOS` ties a film to its outlet page (`path`); a test keeps every outlet type covered.
- Guest pages show XTSY's strapline and place only for XTSY's own outlets (`isXtsyOutlet`); other restaurants get their own name, and popular dishes read "House favourite".
- The bill's Tax tile includes state VAT on liquor.
- `scripts/demos/tall.py` makes 1080 x 1920 versions for Reels and Shorts from the same recorded steps, with a music bed synthesised in the script (nothing to license). They are for social posts only, not in the website bundle. POS films go on @posbyxtsy, never on the hostel account.

## Purchase date can be corrected (29 Dec 2026)
- Owners and managers can change the date of a saved purchase (Purchase → open the bill → Edit → Date of purchase), today or earlier. `correctedPurchaseAt` (purchase-logic.ts, tested) picks the stored time; `updatePurchase` takes `at`. `recordedAt`, `approval` and `approvedAt` never change, so the 48-hour return window doesn't move. The cloud guard already lets only administrators edit bills, and the audit log says "Purchase date: 20 Dec 2026 → 24 Dec 2026".
- Bills with supplier returns, rejected bills and returns stay locked. The bill desk still cannot edit purchases.

## Money is accounted as one overall amount (owner, 29 Dec 2026)
- No total, chart, tile, sheet or website claim splits money into cash, UPI, card or bank: it was too hard to reconcile. `moneyTotals` (ledger-logic.ts) gives Money in, Money out and Left over; Today live, Dashboard, Summary, Purchase Spend, Loss watch and the Excel/PDF downloads show overall amounts only. Don't bring back drawer counting (`expectedCash`) or per-mode tables.
- How a single bill, purchase, expense or vendor payment was paid is still recorded and shown on that entry (Sales Summary "Payment mode", with the parts of a split bill; Orders filter; Day book "Paid by"). Cashiers still pick Cash, UPI and so on when settling.
- Pay later is not a payment mode total: what is owed (customers and vendors) stays separate everywhere.

## Menu sections and combos (owner, 29 Dec 2026)
- The counter and Waiter Pro list only sections that have a dish switched on; the Menu page still lists all, so a switched-off dish can be brought back.
- Combos have their own menu and take no other discount: see "Combos are a menu of their own" below.

## Dishes only on the POS (owner, 29 Dec 2026)
- "Show on menu and QR" (Menu page tick on each dish, the dish form, and a column in the Excel file) is ticked by default. Unticked saves `posOnly: true`: only Billdesk and admin can pick the dish. It is off the QR menu, online ordering and Waiter Pro. `public_storefront` leaves it out and both `place_guest_order` functions refuse it. Any new list outside Billdesk and admin must use `guestVisible`.
- TAB Bistro's thalis (Veg, Paneer, Chicken) are POS only; never name them on a public page or menu.

## Combos are a menu of their own and take no other discount (owner, 29 Dec 2026; replaces "combos carry the dine-in discount")
- `combo` on a menu item (Menu → dish → "Combo", and a column in the Excel file) puts it in the separate Combos menu on Billdesk, Waiter Pro, the Menu page and the guest QR page (`inBook`). A search looks through both menus.
- A combo is a discount already: its bill line carries `noDiscount`, and every sum uses `discountFactor` (billing.ts), so no bill, guest or ID discount touches it. NC (100%) still covers it. `guard_staff_bill_changes` checks the discount the same way in the cloud: change both together.
- TAB Bistro's combo price = the items' menu prices added up, less 6.5%, to the nearest rupee. If a dish's price changes, change its combos.

## Stock count; Pay later and Vendors tabs removed from Purchase (owner, 31 Dec 2026)
- Purchase tabs: Spend, Items, Purchases, **Stock count** (`StockCountPanel.tsx`, `stock-count-logic.ts`, tested). A count is a `stock_entry` of type `count` whose `qty` is the quantity FOUND (0 = none left; blank items aren't in it), so `applyEntryToLevels` skips it. Used = last count + approved purchases − returns ± transfers − counted now; no recipes. Prices: latest bill at the count's time, else standard price. More on the shelf than possible is flagged ("over"), never shown as negative use.
- Bill desk and admins record counts (`stock.count`); the bill desk sees quantities only. Only admins correct (quantities only) or delete. Cloud: `check_stock_count` + two blocks in `protect_purchase_ledger` (migration 20261231160000).
- Vendors: a "Vendors" button in the Purchase header (add/edit). Bills per vendor = search on Purchases; amounts per vendor = Spend.
- **One place to pay a Pay later bill**: "Mark as paid" on the bill (`BillPayments`). It saves one vendor payment; the bill's tag, Owed to vendors and Accounts read it. `updatePurchase` refuses to switch such a bill from Pay later to Cash/UPI, and `deletePurchase` refuses while a payment is recorded. Old double entries (Fiamis ₹1,140, 20 Dec) are counted once by `countedPayments` in `moneyTotals`/`dayBook`; the records themselves are untouched.

## New TAB Bistro menu is live (owner, 2 Jan 2027, 5:31 pm)
- 73 dishes, section hours, bill footer, QR hours and the Google review link were applied after a full backup; the `tab-menu-1-jan` job is gone. The menu and settings as they were: `books_archive.menu_before_2_jan_2027`.

## Bill letters and fresh books (owner, 31 Dec 2026)
- `restaurants.bill_prefix` (default POS) is the start of a restaurant's bill numbers (TAB/0001). The allocator, allocations and offline claims still use the `POS` series; `apply_bill_prefix` (trigger `a_bill_prefix`) writes the letters on stored bills and puts `billPrefix`/`booksFrom` into the settings record; the app uses `withBillPrefix`. An app without the update keeps billing.
- `books_archive.start_fresh_books(restaurant, prefix, label)` (database owner only): copies every record to `books_archive.rows`, then clears bills, KOTs, purchases, items, vendors, ledger, guests and the activity log, restarts POS/KOT at 1 and carries running bills over without a number. Devices clear themselves through deleted markers; guests go through `cleared_guests` (hash only) so a returning guest can be saved again. `booksFrom` is part of the number cache key, so a carried bill never gets its old number back.
- Applied 31 Dec 2026 (migrations `bill_prefix_and_fresh_books`, `fresh_books_pause_fix`). This database refuses `set_config('session_replication_role', …)` but allows `SET LOCAL`; always rehearse start_fresh_books in a rolled-back block first.
- One-time cloud jobs for TAB Bistro, each removes itself; moved by the owner on 31 Dec from that night to the night of 2 January 2027 (IST): `backup-before-fresh-books` (3 Jan 12:15 am), `fresh-books-1-jan` (3 Jan 12:30 am, archive label `books-to-2-jan-2027`), `tab-menu-1-jan` (3 Jan 6:15 am: new menu and its section timings).

## Editing a settled bill's items (owner, 31 Dec 2026)
- For 45 minutes after the first settlement an owner or manager can change a settled bill's items (quantity, remove, add from the menu) and order type, with a reason: Orders → History → open the bill → "Edit bill" (`AmendBill.tsx`, `EditItems`; rules `canEditItems`, `ITEM_EDIT_WINDOW_MS`, `amendedBill` in bill-amend-logic.ts, tested). Payments and discount keep 48 hours. Supersedes "Items never change" under "Correcting a settled bill". Bill number and times never change.
- The amendment entry carries `lines`, `subtotal` and `orderType` before and after (only when edited); it shows under the receipt, in the audit log and in Loss watch ("Bills changed after settling"), and the bill prints "REVISED BILL". Prices of dishes already on the bill never change; added dishes take today's price. Nothing is sent to the kitchen; tracked stock moves by the difference (bill-amend.ts).
- Cloud: `guard_settled_bill_amendment` (migration 20261231200000). Its refusals must keep the words "A correction can change only" / "Each correction must add one entry": cloud-sync.ts recognises a refused stale copy by them.

## Pluxee payments (owner, 31 Dec 2026)
- Mode `pluxee`, off until an outlet ticks it (`PAYMENT_MODE_CHOICES`; `ALL_PAYMENT_MODES` leaves it out). The POS only records it. No discount on a bill paid wholly or partly by Pluxee (`pluxeeProblem`, checked in the payment panel, settle and settlePart); an admin correction may record one. A new payment mode must be added in the cloud first (migration 20261231190000: settled-bill check, loyalty_balance, bill_payments), or its bills are refused.

## Website: Art Deco look (owner, 31 Dec 2026)
- Website pages (SiteShell) carry `.site-deco`: black, gold, cream, crimson buttons, Federo + Jost, square corners; drawings in `DecoArt.tsx`. Since 2 Jan 2027 the whole POS wears it too (next section). Demo films still show the old look: film them again once the owner has published it.

## The whole POS in the Art Deco look (owner, 2 Jan 2027, 5:01 pm: "I need a new look for my entire XTSY POS")
- Replaces "Every app in the xtsy.one look" and every older note on staff colours and type. `.theme-xtsy` in styles.css is the one look for staff apps, guest pages, sign-in and console: cream page, ink `#14151f`, white cards, crimson for what you press, gold `#d8ae55` for the brand and what is in use, amber for what waits. Federo for names and headings (h1, h2, `.font-brand`), Jost for everything else, 4px corners, no pills, no capitals for labels (`.uppercase` is switched off outside inputs and the website). Text sizes are one step up because Jost is small.
- In use = `dark night` (ink with an inset gold line): busy tables, occupied rooms, the waiter's tables. Bill printed = amber. Use the tokens; don't bring back Staatliches or Manrope on screens (QR cards, their sheets and bill pictures still draw with them).
- Front Desk: ink board with the date, six figures that filter, and a fan with one ray per bed or private room (`DeskBanner.tsx`); rooms carry a door plate. Ink = occupied, crimson = leaving today, blue `#24507a` = arriving, green outline = free, dashed = closed: the same everywhere, calendar included.
- To look at every screen: build, serve `.output`, and open it with the pretend cloud in `scripts/demos` (made-up outlets only).

## Tandoor closed (owner, 31 Dec 2026)
- Menu page, owner/manager only (the cloud lets only admins change the menu): "Tandoor closed" lists tandoor dishes with ticks and switches them off with the ordinary `available` flag, so every POS, waiter phone and the QR menu follow. `settings.tandoorClosed` keeps the ids it switched off; "Open tandoor" brings back only those still off. `tandoorPicks` remembers the ticks. Default ticks: dishes in a section named tandoor, except tawa breads and parotta; a menu with no such section goes by the Tandoor station. Rules in tandoor-logic.ts (tested); notice on the Menu, billing and waiter screens (`TandoorNotice`).

## Closing report on WhatsApp (owner, 31 Dec 2026)
- Summary page, for one business day: "Closing report on WhatsApp" opens WhatsApp with the text ready (closing-report.ts, tested). Overall sales, discounts, complimentary, due, running, cancelled and edited bills with reasons; never a cash/UPI split, never a guest's name or number. The number (`settings.closingReportPhone`) is set by an admin; Reception sees the button only where Sales Summary is allowed (admin code). Sending by itself needs WhatsApp Business (Meta) keys and an approved template: not set up.

## Menu section timings (owner, 31 Dec 2026)
- Every menu section can have up to four timings a day (`settings.sectionHours`, India time) and a hand switch (`settings.sectionOverride`): Menu page, "Section timings" and the switch beside each section name (owner/manager). Nothing runs at opening time; every screen works it out from the clock (`sectionState`, `dishClosed` in section-hours.ts, tested; `useMinute`). A hand change lasts until the section's next opening time, or until changed back when it has no timings. Section timings replace the dish's own `hours`.
- Closed: QR menu shows it at the end with "Opens at …" and the cloud refuses it (`guard_closed_menu_sections`, `menu_section_open`, migration 20261231210000; keep it equal to section-hours.ts); waiter phones can't add it; the counter gets "Add anyway" (pre-orders, late guests; 30 minutes per section), except a section closed by hand, which only an admin can add from.
- `guest_ordering_hours` returns `sections` (timings and hand changes, never who made them).
- Trademark (owner, 1 Jan 2027): XTSY carries ™ in logos, names and headings on screen, on bills (`(TM)` on thermal paper) and on QR cards, through `tm()` in `src/lib/tm.ts`. Only ™: the applications are pending, so the registered sign must never appear (`tm.test.ts` guards it). Never in search titles, structured data, addresses, handles, WhatsApp texts or the legal name.

## Front Desk: the hotel's booking board, view only (owner, 1 Jan 2027)
- Screen `/restaurant/front-desk` (internal `/frontdesk`; the nav test wants letters only), in POS Manager and POS Billdesk for outlets whose model has rooms (`modelProfile().rooms`), for owner, managers and Reception. **It only reads.** Bookings, check-ins, check-outs and payments are done in ZimmerStack and nothing is ever sent to it (owner's decision, 8 pm): no action buttons here.
- Three views (earlier versions with six tabs were confusing): **Board** (always 4 days; arrows and a date go 90 days back and 90 ahead; a stay fills the columns of its nights and never touches its check-out day; amber occupied, blue to arrive, grey checked out; dark text on amber, white on blue, made for the cream look), **Check-outs & check-ins** (a day's check-outs by 10 AM and check-ins from 11 AM), **Print** (Housekeeping Check Out List and Today's Arrival List only; the owner wants no printed room calendar). Opening Print refreshes from ZimmerStack first and says so when the last full reading is older than `FRESH_MINUTES`.
- Data: `front_desk_stays` (one row per room or bed), `front_desk_house` (rooms, closures, when ZimmerStack was last read in full), both kept 92 days back; screens read through `front_desk_read(_restaurant, _from, _to)`, which runs as the caller (RLS: owner/manager/cashier). The days before yesterday are downloaded only when somebody goes there. `front_desk_boards` is retired.
- **Refresh** (`front-desk-sync` with the person's own sign-in; `refresh` in sync.ts, `refresh.ts` for the words; migration 20270101230000): reads OTA/website bookings, cancellations and free rooms at once when `ZIMMERSTACK_CONNECT_KEY` is set, and starts the full update when `CLAUDE_UPDATE_TOKEN` is set (the API trigger token of the task "XTSY POS Front Desk refresh button", a Claude Code task because chat tasks can't have one; its id is `front_desk_sync.routine`). `front_desk_ask` lets one start every three minutes, however many screens ask. The full update takes about a minute: never promise desk bookings "instantly".
- **Full update**: a Claude scheduled task (the only reader of desk bookings, bed numbers and balances) saves ZimmerStack's answers to files and runs `scripts/front-desk-sync.py`, which prints one `front_desk_put(...)` with only what changed; run it exactly as printed.
- **Live layer** (`live.ts`; edge function `front-desk-sync`; migration 20270101210000): ZimmerStack's signed webhook saves OTA and website bookings at once; pg_cron every minute reads missed events and the free rooms. ZimmerStack sends NO message for a booking, payment, check-in or check-out made at its own desk; `deskChanges` shows such a booking as rooms gone, without a name, until the next full update. Don't claim more on any screen. Secrets, set by the owner in Supabase and never in chat: `ZIMMERSTACK_CONNECT_KEY` (read-only: ari:read, channel-bookings:read, direct-bookings:read), `ZIMMERSTACK_WEBHOOK_SECRET`. Never a write key; never "go live" on ZimmerStack's API keys page (that hands over the hotel's prices and room counts). Without the key the function does nothing.
- ZimmerStack's Assistant access could read desk changes every minute, but it names only Claude and ChatGPT for it: don't connect this app to it without ZimmerStack's written yes.
- Pure logic (tested): `board.ts` (reading, bars, the printed lists: a room change is the same booking or name moving bed that day; a balance counts once per booking), `live.ts` (live bookings over the board, free rooms = ZimmerStack's live count or what the stays leave, a day's guests), `sheets.ts` and `sheet-pdf.ts` (one description, page and PDF). `assets/fonts/sheet*.ttf` are DejaVu cut to Latin plus the rupee sign. Owner's words on paper: "Private room", "Room 4, Beds A, B", 10 AM, no notes.
- **Check-in and check-out times** (owner, 2 Jan 2027, 12:29 pm): only the PMS's `get_booking` has them (`checkedInAt`, `checkedOutAt`), so the full update reads it for the day's check-ins and check-outs without a time (the script names them on stderr) and keeps them in `front_desk_stays.in_at` / `out_at` (migration 20270102123000). Lists show the time, "Yes" while only the fact is known, and an empty box before, to write in by hand. Never show the time of the reading as the check-in time.
- **Number of guests** (owner, 2 Jan 2027, 1:17 pm): "[2 guests]" in small print after each name, and the sum in each list's heading. People, not rooms: a bed is one guest, a private room is adults plus children from `get_booking` (`front_desk_stays.guests`, migration 20270102132000). Not known = nothing shown and no sum; never guess from the room type.
- **The hostel is its own section** (owner, 2 Jan 2027, 12:21 pm: "Front desk is a hostel and not a restaurant"): Front Desk is never in the restaurant's list of screens. `HOSTEL_SCREENS` in AppShell: a section of its own under the hostel's name on computers, a restaurant / hostel switch on phones (no restaurant tab bar there), the hostel's name in the header, address `/hostel/front-desk` (`/restaurant/front-desk` still opens it). The name comes from `front_desk_house.hotel` (`useHostelName`, `hostelName` writes XTSY in capitals): never hard-code it. New hostel screens go in that section.
- **No scheduled updates** (owner, 2 Jan 2027, 11:21 am: "saves API"): the hourly task is switched off. Desk bookings, room changes, check-ins and balances arrive only when somebody presses Refresh or opens Print. Never promise an automatic update on a screen, and don't switch the schedule back on without his word. `20270101235000_room_bill_moves` is applied on live (same morning).
- **Sheets and wording** (owner, 2 Jan 2027, 11:12 am): compact, signed "XTSY™ POS", no ZimmerStack name or link on any screen or sheet ("the PMS" where a word is needed). Housekeeping: going out, with "Check out time" (written by hand; it replaced the Cleaned tick) and a Damage tick, then "In-house guests, staying on", room changes if any, damages. Arrivals carry "Source"; nothing owed reads "Paid" for a guest who is in or booked through a site, "Nil" for a desk booking still to come. In-house guests stand two to a line so a full house fits one page. A booking taken at the desk is stored as "Reception" and shown as "Direct" (`viaLabel`).
- This repository is public: never commit a stay or a real guest's name; tests use invented guests.
- **Rooms now** (`house.ts`, `HouseView.tsx`, first view): figures (in house, still to check out, still to arrive, free tonight, balance due, open restaurant bills) that filter the rooms below; every room with its beds as units (one chip per bed, coloured by state) and "5 of 6 occupied" highlighted in its header, one line per guest. Room numbers stay out of the heading font, which draws 1 like I. A booking's balance is one sum for all its rooms ("for 3 rooms"). Details offer the restaurant bill of an in-house guest's room.
- **Room categories** (owner, 1 Jan 2027, 10:36 pm; `categories`, `inCategory` in house.ts): All rooms, Private rooms (every private room together, Experience by XTSY too), Mixed dormitory (6 and 8 beds), Standard dormitory. One choice for Rooms now and Calendar; the figures follow it. A kind outside these shows as "Other dormitories" only while it has an open bed.
- **Room guests on restaurant tables** (`room-guests.ts`, `use-room-guests.ts`, in `useCart`): a table in the Rooms section named "Room 4A" is ZimmerStack's 4A. Opening it fills name, mobile and guest count once; a started bill keeps its guest. `front_desk_rooms` answers for owner, manager, cashier and captain; the last answer is kept on the device for offline. A mobile typed for that very guest goes to `front_desk_phone_save` and serves the whole booking. Never ask an in-house guest's name or number again, and never show them on the public QR page.
- **Bills follow the guest** (owner, 1 Jan 2027, 11:12 pm; `room-moves.ts` decides and is tested, `room-moves-run.ts` does it, `RoomBillMover` in StaffLayer runs it on every owner/manager/Reception counter; migration 20270101235000): a bill opened for a checked-in guest in their own name carries `stay` (ZimmerStack booking and its rooms; QR room bills too). When the booking is in another room, the bill, its KOTs and unsent dishes move there. One possible room: by itself. Several, or the booking already has a bill there: the counter chooses. Another guest's bill there: nothing moves until it is settled. Never match by name, and never merge two bills without a tap. The cloud gives each move to one counter (`front_desk_move_claim`) and keeps the log in `front_desk_moves` ("Bills moved with their guests" under Rooms now); the bill's own audit log shows the table change too. A screen with the bill open follows it (`onMoved` in `useCart`).
- **A bill ends only when it is paid** (owner, 1 Jan 2027, 11:34 pm): a check-out in ZimmerStack never closes, frees, moves or hides an open food bill. `unpaidAfterCheckout` (room-moves.ts) names them: an alert on the counters, a list on top of Rooms now, and a warning on the bill when the room already has its next guest, so nobody's dishes go on somebody else's bill. Says nothing until the rooms were really read (`ready`).
- **Mobiles** live only in `front_desk_phones` (no screen reads the table), removed two days after the stay. They come from the webhook (when "Include guest contact details" is ticked) or are typed once at the restaurant. Never fill them with the connector's `get_guest_contact`: ZimmerStack gives it for reaching one guest, not for making a list.

## Phone review and the dish-costing privacy migrations (1 Jan 2027, evening)
- **Not on the live outlet database yet**: 20270101120000, 20270101121000, 20270101122000 and 20270101230000 (checked 1 Jan, 9 pm). Apply all four together, in that order, and only AFTER the app build that has `pullOperationalRecords` is published and accepted on Reception. The older app reads dishes straight from `restaurant_records`; with the policy on it would silently stop receiving menu changes.
- 20270101230000 exists because the costing policy refused a purchase the bill desk entered with a NEW item (PostgreSQL applies read rules to INSERT ... ON CONFLICT / RETURNING). Check: `scripts/test-jan1-staff-saves.sh --local-disposable`.
- Only owner/manager changes to a dish are accepted by the cloud ("members update records"), so the Menu screen shows other logins "Available" / "Off" as words, not a switch.
- A report period ends at the next 6 am opening: name it by `businessDayKey(range.to - 1)`, never `range.to` (it read "16 Jan to 17 Jan" for one day, on screen, in Excel and in file names).
- Small bill-line buttons use `pointer-coarse:w-10`; the 44px rule in styles.css lifts height only.
