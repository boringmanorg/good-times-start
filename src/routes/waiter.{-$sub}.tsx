import { AppUpdateWatcher } from "@/components/AppUpdateWatcher";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { toast } from "sonner";
import { ArrowLeft, ArrowRightLeft, Bell, Check, ChefHat, Combine, LogOut, Minus, Plus, Printer, Search, Users, WifiOff } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { signOutStaff } from "@/lib/staff-session";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { VegMark } from "@/components/VegMark";
import { ItemOptions } from "@/components/ItemOptions";
import { GuestDetailsFields } from "@/components/GuestDetailsFields";
import { InstallButton } from "@/components/AppInstall";
import { queueCounterPrint } from "@/lib/counter-print";
import { useStaff } from "@/lib/staff";
import { dishClosed, openFirst, sectionState } from "@/lib/section-hours";
import { useMinute } from "@/lib/use-minute";
import { TandoorNotice } from "@/components/TandoorSwitch";
import { allow } from "@/lib/pin-gate";
import { can } from "@/lib/permissions";
import { kotsForOrder, useCart } from "@/lib/cart-store";
import { deviceFloor } from "@/lib/floor-data";
import { BillCloudNotice } from "@/components/BillCloudNotice";
import { getDb, markDirty } from "@/lib/db";
import { safeToSignOut } from "@/lib/unsent";
import { placeName } from "@/lib/table-logic";
import { SyncChip } from "@/components/AppShell";
import { Segmented } from "@/components/Segmented";
import { formatINR } from "@/lib/billing";
import { guestVisible, inBook, needsOptions, orderCategories, priceFor, stockLeft, type MenuBook } from "@/lib/menu-logic";
import { useRestaurantSettings } from "@/lib/use-settings";
import type { MenuItem, RestaurantTable } from "@/lib/types";
import { ConfirmButton } from "@/components/ConfirmButton";
import { holdLabel } from "@/lib/table-hold";
import { ReservationsPanel } from "@/components/ReservationsPanel";
import { useReservations } from "@/lib/use-reservations";
import { BillPrintButton } from "@/components/BillPrintButton";
import { withReservations } from "@/lib/reservations";
import { billLabel } from "@/lib/bill-numbering";
import { signInPath } from "@/lib/login-doors";
import { SILENT_PARAMS, silent } from "@/lib/silent-route";
import { WAITER_OFFLINE, useOnline, waiterOnline } from "@/lib/use-online";
import { mergeTables, moveTable } from "@/lib/table-actions";
import { indiaToday } from "@/lib/front-desk/board";
import { guestAt } from "@/lib/front-desk/room-guests";
import { useRoomGuests } from "@/lib/front-desk/use-room-guests";
import { kotWhen } from "@/lib/dashboard-logic";

export const Route = createFileRoute("/waiter/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => ({
    meta: [
      { title: "Waiter Pro" },
      { name: "description", content: "Take table orders on a tablet and send them straight to the kitchen." }, { property: "og:title", content: "Waiter Pro" }, { property: "og:description", content: "Take table orders on a tablet and send them straight to the kitchen." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },],
  }),
  component: WaiterApp,
});

const STATUS_STYLE: Record<RestaurantTable["status"], string> = {
  free: "bg-card text-foreground ring-1 ring-border",
  occupied: "bg-primary text-primary-foreground",
  billed: "bg-foreground text-background",
  reserved: "border-2 border-dashed border-gold text-gold",
};

function minutes(since?: number) {
  if (!since) return "";
  const m = Math.max(0, Math.round((Date.now() - since) / 60000));
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
}

function useIsTablet() {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const q = window.matchMedia("(min-width: 700px)");
    const update = () => setWide(q.matches);
    update();
    q.addEventListener("change", update);
    return () => q.removeEventListener("change", update);
  }, []);
  return wide;
}

function WaiterApp() {
  const { user, loading } = useStaff();
  const settings = useRestaurantSettings();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tableId, setTableIdState] = useState<string | undefined>(undefined);
  const [showBookings, setShowBookings] = useState(false);
  useEffect(() => {
    const open = () => setShowBookings(true);
    window.addEventListener("pos:bookings", open);
    return () => window.removeEventListener("pos:bookings", open);
  }, []);
  const bookings = useReservations();
  const online = useOnline();
  const [, tick] = useState(0);
  useEffect(() => { const t = window.setInterval(() => tick((n) => n + 1), 30_000); return () => window.clearInterval(t); }, []);

  const floor = useLiveQuery(deviceFloor, [], []);
  const tables = withReservations(floor, bookings.rows, Date.now());
  const { guests: roomGuests } = useRoomGuests();
  const printStatus = useLiveQuery(async () => ({ pending: await getDb().meta.where('key').startsWith('counterPrint:').count(), error: (await getDb().meta.get('counterPrintError'))?.value }), [], { pending: 0, error: undefined });
  const sections = useMemo(() => { const used = [...new Set(tables.map((t) => t.section))]; return [...["Rooms", "Dine-in"].filter((s) => used.includes(s)), ...used.filter((s) => s !== "Rooms" && s !== "Dine-in").sort()]; }, [tables]);

  const signOut = async () => {
    if (!(await safeToSignOut(user?.restaurantId))) return;
    await queryClient.cancelQueries();
    queryClient.clear();
    await signOutStaff();
    await navigate({ to: signInPath(), replace: true });
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <header className="flex items-center justify-between gap-3 border-b border-border px-4 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] shadow-[inset_0_-1px_0_color-mix(in_srgb,var(--color-primary)_28%,transparent)]">
        <div className="min-w-0">
          <div className="font-brand truncate text-[17px] leading-tight sm:text-[19px]">{settings.name || "Waiter Pro"}</div>
          <div className="truncate text-[10.5px] font-semibold uppercase tracking-[0.08em] text-primary sm:tracking-[0.14em]">{user ? `Waiter Pro · ${user.displayName}` : loading ? "" : "Waiter Pro"}</div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {user ? <Button size="sm" variant="outline" aria-label="Reservations" onClick={() => setShowBookings(true)}><Users /><span className="hidden sm:inline">Reservations</span></Button> : null}
          <InstallButton />
          {user ? <SyncChip statusOnly /> : null}
          {user ? <AppUpdateWatcher /> : null}
          {user ? <Button size="icon" variant="ghost" aria-label="Sign out" title="Sign out" onClick={() => void signOut()}><LogOut /></Button> : null}
        </div>
      </header>
      <Dialog open={showBookings} onOpenChange={setShowBookings}><DialogContent aria-label="Guest reservations" className="max-h-screen overflow-y-auto"><DialogTitle>Guest arrivals</DialogTitle><ReservationsPanel upcoming onOpenOrder={() => setShowBookings(false)} /></DialogContent></Dialog>
      {!online ? <p role="alert" className="flex items-center gap-2 border-b border-destructive/40 bg-destructive/10 px-4 py-2 text-sm font-semibold text-destructive"><WifiOff className="size-4 shrink-0" />{WAITER_OFFLINE}</p> : null}
      {printStatus.pending ? <p role="status" className="border-b border-border px-4 py-2 text-sm">{printStatus.pending} print request{printStatus.pending === 1 ? '' : 's'} waiting for the counter{printStatus.error ? ` · ${printStatus.error}` : ''}</p> : null}

      <div className="flex min-h-0 flex-1">
        <aside className={`${tableId ? "hidden md:flex" : "flex w-full"} shrink-0 flex-col overflow-y-auto border-r border-border p-3 md:w-56 xl:w-64`} aria-label="Tables">
          {tables.length === 0 ? <p className="p-2 text-sm text-muted-foreground">No tables yet. Set up the floor on the counter POS.</p> : null}
          {sections.map((sec) => (
            <section key={sec} className="mb-4">
              <h2 className="mb-2 px-1 text-xs font-semibold text-muted-foreground">{sec}</h2>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-2">
                {tables.filter((t) => t.section === sec).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true })).map((t) => (
                  <button key={t.id} onClick={() => setTableIdState(t.id)} aria-pressed={tableId === t.id}
                    aria-label={`${t.label}, ${t.status === "free" ? "Free" : t.status === "occupied" ? "Occupied" : t.status === "billed" ? "Bill ready" : "Reserved"}${t.status === "occupied" || t.status === "billed" ? `, ${formatINR(t.runningTotal, 0)} running total` : ""}`} className={`relative flex min-h-20 flex-col items-center justify-center rounded-xl px-1.5 py-2 transition-transform active:scale-95 ${STATUS_STYLE[t.status]} ${tableId === t.id ? "outline outline-2 outline-offset-2 outline-foreground" : ""}`}>
                    <span className={`${t.label.length > 6 ? "text-sm" : "text-lg"} max-w-full break-words text-center font-extrabold leading-tight`}>{t.label}</span>
                    <span className="mt-0.5 text-[10px] font-bold uppercase tracking-wide">{t.status === "free" ? "Free" : t.status === "occupied" ? "Occupied" : t.status === "billed" ? "Bill ready" : "Reserved"}</span>
                    <span className="mt-1 text-[11px] font-semibold opacity-80">
                      {(t.status === "occupied" || t.status === "billed") && t.qrTotal && !t.runningTotal ? `QR ${formatINR(t.qrTotal, 0)} · ${minutes(t.since)}` : t.status === "occupied" || t.status === "billed" ? `${formatINR(t.runningTotal, 0)}${t.qrTotal ? ` + QR ${formatINR(t.qrTotal, 0)}` : ""} · ${minutes(t.since)}` : t.status === "reserved" ? "Reserved" : <><Users className="inline size-3" /> {t.seats}</>}
                    </span>
                    {guestAt(roomGuests, t, indiaToday()) ? <span className="mt-0.5 max-w-full truncate px-1 text-[11px] font-semibold">{guestAt(roomGuests, t, indiaToday())?.guest}</span> : null}
                    {t.status === "billed" ? <Bell className="absolute right-1.5 top-1.5 size-3.5" aria-hidden="true" /> : null}
                    {holdLabel(t, Date.now()) ? <span className="mt-0.5 max-w-full truncate px-1 text-[10px] font-semibold opacity-90">{holdLabel(t, Date.now())}</span> : null}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </aside>

        {tableId ? <OrderPad key={tableId} tableId={tableId} onBack={() => setTableIdState(undefined)} onMoved={setTableIdState} /> : (
          <div className="hidden flex-1 flex-col items-center justify-center gap-2 p-8 text-center md:flex">
            <p className="text-2xl font-extrabold">Pick a table</p>
            <p className="max-w-sm text-sm text-muted-foreground">Each table shows its status: Free, Occupied, Bill ready, or Reserved.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function OrderPad({ tableId, onBack, onMoved }: { tableId: string; onBack: () => void; onMoved: (tableId: string) => void }) {
  const cart = useCart(tableId, (id, label) => { onMoved(id); toast.info(`This bill is now on ${placeName(label)}.`); });
  const settings = useRestaurantSettings();
  const menu = useLiveQuery(() => getDb().menu.toArray(), [], []);
  const inventory = useLiveQuery(() => getDb().inventory.toArray(), [], []);
  const table = useLiveQuery(() => getDb().restTables.get(tableId), [tableId]);
  const [cat, setCat] = useState<string>("");
  const [q, setQ] = useState("");
  const [choosing, setChoosing] = useState<MenuItem | null>(null);
  const [sending, setSending] = useState(false);
  // Phones show one pane at a time; tablets show both side by side.
  const [pane, setPane] = useState<"menu" | "order">("menu");

  const hasCombos = menu.some((m) => m.combo && guestVisible(m));
  const [bookPick, setBook] = useState<MenuBook>("menu");
  const book: MenuBook = hasCombos ? bookPick : "menu";
  const now = useMinute();
  const categories = useMemo(() => openFirst(orderCategories(menu.filter((m) => guestVisible(m) && inBook(m, book)).map((m) => m.category), settings.categoryOrder), settings, now), [menu, settings, book, now]);
  const activeCat = categories.includes(cat) ? cat : categories[0] || "";
  const term = q.trim().toLowerCase();
  // Dishes unticked from "Show on menu and QR" are for Billdesk and admin only (owner, 29 Dec 2026).
  const items = menu.filter((m) => guestVisible(m) && (term ? m.name.toLowerCase().includes(term) : inBook(m, book) && m.category === activeCat));
  // Use persisted KOT rows as the source of truth; the order snapshot can lag after printing.
  const pendingById = new Map(cart.pendingKitchenLines.map((line) => [line.itemId, line.qty]));
  const unsent = cart.pendingKitchenLines.reduce((s, l) => s + l.qty, 0);
  const cancels = cart.pendingCancelLines.reduce((s, l) => s + l.qty, 0);

  const add = (item: MenuItem) => {
    const closed = dishClosed(item, settings, Date.now());
    if (closed) { toast.error(`${item.name} is closed now. ${closed.note}. The counter can add it if needed.`); return; }
    const left = stockLeft(item.id, inventory);
    const inBill = cart.lines.filter((l) => (l.menuItemId ?? l.itemId) === item.id).reduce((s, l) => s + l.qty, 0);
    if (left !== null && inBill >= left) { toast.error(left === 0 ? `${item.name} is sold out` : `Only ${left} ${item.name} left`); return; }
    if (needsOptions(item)) setChoosing(item); else cart.addItem(item);
  };

  const { user } = useStaff();
  const online = useOnline();
  const offline = () => { toast.error(WAITER_OFFLINE); };
  const [moving, setMoving] = useState<"" | "move" | "merge">("");
  const floorTables = useLiveQuery(deviceFloor, [], []);
  const moveTargets = floorTables.filter((t) => t.id !== tableId && (moving === "move" ? t.status === "free" || t.status === "reserved" : t.status === "occupied" || t.status === "billed"));
  // Same tickets as the Billdesk shows for this bill (including a continued bill's earlier ones).
  const kotsSent = useLiveQuery(async () => (cart.activeOrder?.id !== undefined ? (await kotsForOrder(cart.activeOrder.id, cart.activeOrder.uid)).sort((a, b) => b.createdAt - a.createdAt) : []), [cart.activeOrder?.id, cart.activeOrder?.uid], []);
  const moveTo = async (toId: string, label: string) => {
    if (!waiterOnline()) { offline(); return; }
    if (!(await allow(user, "tables.move", moving === "move" ? "Move the table" : "Merge the tables"))) return;
    try {
      if (moving === "move") await moveTable(tableId, toId); else await mergeTables(tableId, toId);
      toast.success(moving === "move" ? `Moved to ${placeName(label)}` : `${placeName(table?.label ?? tableId)} merged into ${placeName(label)}`);
      setMoving("");
      onBack();
    } catch (e) { toast.error(e instanceof Error ? e.message : "That didn't work. Try again."); }
  };
  const send = async () => {
    if (!waiterOnline()) { offline(); return; }
    // Cancelling items the kitchen has: the admin code is asked once, for the whole cancellation.
    if (cancels && !(await allow(user, "kot.edit", `Send cancellation of ${cancels} ${cancels === 1 ? "item" : "items"} the kitchen has`))) return;
    if (unsent && !(await allow(user, "kot.send", "Send the KOT"))) return;
    setSending(true);
    try {
      const kots = await cart.sendKitchen();
      if (kots.length && user?.restaurantId) await queueCounterPrint(user.restaurantId, "kot", kots);
    } finally {
      setSending(false);
    }
  };

  const askForBill = async () => {
    if (!waiterOnline()) { offline(); return; }
    if (!(await allow(user, "bill.print", "Print the bill"))) return;
    // The guest gets the running bill at the table; the counter sees the table is ready to pay.
    if (!cart.activeOrder) return;
    // Await durable queueing before marking the table's bill as requested.
    if (!user?.restaurantId) { toast.error("Restaurant connection is unavailable. The bill was not queued."); return; }
    await queueCounterPrint(user.restaurantId, "bill", { ...cart.activeOrder, source: "waiter" });
    if (table?.status !== "billed") {
      await getDb().restTables.update(tableId, { status: "billed" });
      await markDirty(["table", tableId]);
    }
    toast.success(`Bill requested for ${placeName(table?.label ?? tableId)}. Printing is queued at the counter.`);
  };

  const count = cart.lines.reduce((s, l) => s + l.qty, 0);
  return (
    <div className="flex min-w-0 flex-1 flex-col md:flex-row">
      <div className="flex items-center gap-2 border-b border-border px-2 py-1.5 md:hidden">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1 rounded-lg px-2 py-2 text-sm font-semibold text-primary"><ArrowLeft className="size-4" />Tables</button>
        <span className="text-lg font-extrabold">{table?.label ?? tableId}</span>
        <div className="ml-auto flex rounded-lg bg-secondary p-0.5 text-sm font-semibold" role="tablist" aria-label="Show">
          <button type="button" role="tab" aria-selected={pane === "menu"} onClick={() => setPane("menu")} className={`rounded-md px-3 py-1.5 ${pane === "menu" ? "bg-card shadow-sm" : "text-muted-foreground"}`}>Menu</button>
          <button type="button" role="tab" aria-selected={pane === "order"} onClick={() => setPane("order")} className={`rounded-md px-3 py-1.5 ${pane === "order" ? "bg-card shadow-sm" : "text-muted-foreground"}`}>Order{count ? ` (${count})` : ""}</button>
        </div>
      </div>
      <section className={`${pane === "menu" ? "flex" : "hidden"} min-h-0 min-w-0 flex-1 flex-col bg-secondary/40 md:flex`} aria-label="Menu">
        {cart.hold ? (
          <p role="status" className="m-3 mb-0 rounded-xl bg-gold/20 p-3 text-sm font-semibold text-foreground">
            {cart.hold.by} is taking this table's order{cart.hold.minutes ? ` (${cart.hold.minutes} min)` : ""}. You can add to it once it reaches the kitchen.
          </p>
        ) : null}
        <div className="space-y-2 p-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a dish" className="w-full rounded-xl border border-input bg-card py-3 pl-9 pr-3 text-base" />
          </div>
          <TandoorNotice menu={menu} canOpen={false} />
          {hasCombos ? <Segmented ariaLabel="Menu or combos" value={book} onChange={(v) => { setBook(v); setQ(""); setCat(""); }} options={[{ value: "menu", label: "Menu" }, { value: "combos", label: "Combos" }]} /> : null}
          {!term ? (
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {categories.map((c) => (
                <button key={c} onClick={() => setCat(c)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${c === activeCat ? "bg-primary text-primary-foreground" : "bg-card text-foreground ring-1 ring-border"}`}>{c}{sectionState(c, settings, now).open ? "" : " · closed"}</button>
              ))}
            </div>
          ) : null}
        </div>
        <div className="grid flex-1 auto-rows-min grid-cols-2 gap-2.5 overflow-y-auto px-3 pb-3 md:grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {items.map((m) => {
            const off = dishClosed(m, settings, now);
            const left = stockLeft(m.id, inventory);
            return (
              <button key={m.id} onClick={() => add(m)} disabled={left === 0 || !!cart.hold}
                className={`flex min-h-20 flex-col justify-between rounded-xl bg-card p-3 text-left ring-1 ring-border transition-transform active:scale-[0.97] disabled:opacity-40 ${off ? "opacity-60" : ""}`}>
                <span className="flex items-start gap-2"><span className="mt-1"><VegMark veg={m.veg} /></span><span className="text-[15px] font-semibold leading-snug">{m.name}</span></span>
                <span className="mt-1 flex items-center justify-between text-sm">
                  <span className="font-bold">{m.variants?.length ? `from ${formatINR(m.price, 0)}` : formatINR(priceFor(m, "dine-in"), 0)}</span>
                  <span className="text-xs text-muted-foreground">{left === 0 ? "Sold out" : off ? off.note : needsOptions(m) ? "Options" : ""}</span>
                </span>
              </button>
            );
          })}
          {items.length === 0 ? <p className="col-span-full py-10 text-center text-sm text-muted-foreground">{term ? `No dishes match "${q}"` : "No dishes in this section"}</p> : null}
        </div>
        {unsent || cancels ? (
          <div className="border-t border-border p-2 md:hidden">
            <button type="button" onClick={() => setPane("order")} className="flex h-12 w-full items-center justify-between rounded-xl bg-primary px-4 text-primary-foreground">
              <span className="text-sm font-semibold">{unsent ? `${unsent} new` : `${cancels} to cancel`} · {formatINR(cart.totals.total, 0)}</span><span className="text-sm font-bold">Review & send →</span>
            </button>
          </div>
        ) : null}
      </section>

      <section className={`${pane === "order" ? "flex" : "hidden"} min-h-0 w-full shrink-0 flex-col border-border md:flex md:w-80 md:border-l xl:w-96`} aria-label={`Order for table ${table?.label ?? tableId}`}>
        <div className="flex items-end justify-between gap-2 px-4 pb-3 pt-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">{cart.activeOrder ? billLabel(cart.activeOrder) : "New order"}{cart.activeOrder ? <BillPrintButton order={cart.activeOrder} /> : null}</div>
            {cart.activeOrder ? (
              <div className="mt-1 flex gap-1">
                <button type="button" onClick={() => setMoving("move")} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold ring-1 ring-border"><ArrowRightLeft className="size-3" />Move</button>
                <button type="button" onClick={() => setMoving("merge")} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold ring-1 ring-border"><Combine className="size-3" />Merge</button>
              </div>
            ) : null}
            <div className="text-4xl font-extrabold leading-none">{table?.label ?? tableId}</div>
          </div>
          <div className="text-right">
            <div className="text-xs text-muted-foreground">{cart.lines.reduce((s, l) => s + l.qty, 0)} items</div>
            <div className="text-2xl font-extrabold">{formatINR(cart.totals.total, 0)}</div>
          </div>
        </div>
        <div className="px-3 pb-2">
          <GuestDetailsFields customer={cart.customer} setCustomer={cart.setCustomer} guestCount={cart.guestCount}
            setGuestCount={cart.setGuestCount} orderType="dine-in" tableSeats={cart.activeOrder?.stay ? Math.max(table?.seats ?? 1, cart.guestCount ?? 1) : table?.seats} roomGuest={cart.roomGuest} othersBill={!!cart.activeOrder?.stay && !!cart.roomGuest && cart.activeOrder.stay.booking !== cart.roomGuest.booking} />
        </div>
        <ul className="flex-1 space-y-2 overflow-y-auto px-3">
          {cart.lines.length === 0 ? <li className="py-10 text-center text-sm text-muted-foreground">Tap dishes to start this table's order</li> : null}
          {cart.lines.map((l) => {
            const fresh = pendingById.get(l.itemId) ?? 0;
            const kitchenHas = Math.max(0, l.qty - fresh);
            return (
              <li key={l.itemId} className={`rounded-xl p-3 ${fresh ? "bg-primary/15 ring-1 ring-primary/50" : "bg-card"}`}>
                <div className="flex items-start gap-2">
                  <span className="mt-1"><VegMark veg={l.veg} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold leading-snug">{l.name}</div>
                    <div className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                      {kitchenHas ? <><Check className="size-3" />{kitchenHas} with kitchen</> : null}
                      {fresh ? <span className="font-semibold text-primary">{kitchenHas ? `, ${fresh} new` : `${fresh} new`}</span> : null}
                    </div>
                  </div>
                  <div className="flex items-center rounded-lg bg-secondary">
                    <button aria-label={`Fewer ${l.name}`} disabled={l.qty - 1 < kitchenHas && !can(user, "kot.edit")} onClick={() => cart.setQty(l.itemId, l.qty - 1)} className="p-2.5 disabled:opacity-30"><Minus className="size-4" /></button>
                    <span className="w-6 text-center font-bold">{l.qty}</span>
                    <button aria-label={`More ${l.name}`} onClick={() => cart.setQty(l.itemId, l.qty + 1)} className="p-2.5"><Plus className="size-4" /></button>
                  </div>
                </div>
                <input placeholder="Note for the kitchen" value={l.note ?? ""} onChange={(e) => cart.setNote(l.itemId, e.target.value)}
                  className="mt-2 w-full rounded-lg border border-input bg-transparent px-2 py-1.5 text-xs placeholder:text-muted-foreground" />
              </li>
            );
          })}
        </ul>
        {kotsSent.length ? (
          <details className="mx-3 mb-2 rounded-xl bg-card px-3 py-2 text-xs">
            <summary className="cursor-pointer font-semibold">{new Set(kotsSent.map((k) => k.kotNo || k.submissionId || k.uid)).size} sent to the kitchen · last {kotWhen(kotsSent[0]!.createdAt)}</summary>
            <ul className="mt-2 space-y-1.5">
              {kotsSent.slice(0, 12).map((k) => (
                <li key={k.uid ?? k.id} className={`flex justify-between gap-2 ${k.kind === "cancel" ? "text-destructive" : ""}`}><span className="min-w-0">{k.kotNo || "KOT"}{k.kind === "cancel" ? <span className="ml-1 rounded bg-destructive/10 px-1 text-[11px] font-semibold">Cancelled</span> : null}{k.qrNo ? ` · ${k.qrNo}` : ""} · {k.station}: <span className={k.kind === "cancel" ? "line-through" : ""}>{k.lines.map((l) => `${l.qty}× ${l.name}`).join(", ")}</span></span><span className="shrink-0 text-muted-foreground">{kotWhen(k.createdAt)}</span></li>
              ))}
            </ul>
          </details>
        ) : null}
        <div className="space-y-2 border-t border-border p-3">
          <BillCloudNotice uid={cart.activeOrder?.uid} />
          {cancels ? <p className="text-xs font-semibold text-warning">{cancels} item{cancels === 1 ? "" : "s"} to cancel with the kitchen</p> : null}
          <ConfirmButton id="waiter-send" onConfirm={send} disabled={sending || !online || (!unsent && !cancels)}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-primary text-base font-extrabold text-primary-foreground transition-transform active:scale-[0.98] disabled:opacity-40"
            armedClassName="!bg-gold !text-gold-foreground" confirm={<><ChefHat className="size-5" />Tap again to send</>}>
            <ChefHat className="size-5" />{sending ? "Sending…" : unsent ? `Send ${unsent} to kitchen` : cancels ? "Send cancellation" : "Kitchen has everything"}
          </ConfirmButton>
          <button onClick={() => void askForBill()} disabled={!online || !cart.activeOrder || unsent > 0}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold ring-1 ring-border disabled:opacity-40">
            <Printer className="size-4" />{table?.status === "billed" ? "Print bill again" : "Print bill"}
          </button>
        </div>
      </section>

      <Dialog open={!!moving} onOpenChange={(o) => { if (!o) setMoving(""); }}>
        <DialogContent className="max-w-sm">
          <DialogTitle>{moving === "move" ? `Move ${placeName(table?.label ?? tableId)} to` : `Merge ${placeName(table?.label ?? tableId)} into`}</DialogTitle>
          {moveTargets.length ? (
            <div className="grid grid-cols-3 gap-2">
              {moveTargets.map((t) => <button key={t.id} type="button" disabled={!online} onClick={() => void moveTo(t.id, t.label)} className="rounded-lg border border-border px-2 py-3 text-center font-bold hover:border-primary disabled:opacity-40">{t.label}</button>)}
            </div>
          ) : <p className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">{moving === "move" ? "No free tables right now." : "No other table has a running bill."}</p>}
        </DialogContent>
      </Dialog>
      <Dialog open={!!choosing} onOpenChange={(o) => { if (!o) setChoosing(null); }}>
        <DialogContent className="max-w-sm">
          {choosing ? <ItemOptions key={choosing.id} item={choosing} orderType="dine-in" onAdd={(v, a) => { cart.addItem(choosing, v, a); setChoosing(null); }} /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

