import { useEntitlements } from "@/lib/use-entitlements";
import { featureOn } from "@/lib/plans";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { placeName } from "@/lib/table-logic";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, CalendarClock, Check, ChefHat, Clock, Combine, IndianRupee, MapPin, Phone, Send, ShoppingBag, Smartphone, Truck, Users, UtensilsCrossed, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase-app";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { VegMark } from "@/components/VegMark";
import { printKots } from "@/lib/print-jobs";
import { useStaff } from "@/lib/staff";
import { useLiveQuery } from "dexie-react-hooks";
import { getDb } from "@/lib/db";
import { useAccount } from "@/lib/use-account";
import { formatINR } from "@/lib/billing";
import { acceptGuestOrder, isActiveGuestOrder, loadGuestOrders, roomMergePreview, setGuestOrderStatus } from "@/lib/guest-order-actions";
import { maskedPhone, qrSeriesLabel, sortGuestOrders, splitMapPin, type GuestOrder, guestOrderClosing, needsTableOnAccept, seatingChoices, type RoomChoice } from "@/lib/guest-order-logic";
import { Segmented } from "@/components/Segmented";
import { fillTemplate, waLink } from "@/lib/marketing-logic";
import { useRestaurantSettings } from "@/lib/use-settings";
import { cn } from "@/lib/utils";
import { guestPaymentProofLink } from "@/lib/guest-payment.functions";
import { canConfirmForPayment, isPayState, payLabel, payLaterAllowed, paymentStepDone, type PayState } from "@/lib/guest-payment-logic";
import { sendOrderReadyMessage } from "@/lib/whatsapp.functions";
import { can } from "@/lib/permissions";
import { guestPaymentApproval } from "@/lib/pin-gate";
import { OrdersOverview } from "./OrdersOverview";
import { useReservations } from "@/lib/use-reservations";
import { ReservationsPanel } from "./ReservationsPanel";
import { QrOrderHistory } from "./QrOrderHistory";

function chime(ctx: AudioContext) {
  const now = ctx.currentTime;
  [660, 990, 1320].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now + i * 0.16);
    gain.gain.exponentialRampToValueAtTime(0.3, now + i * 0.16 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.22);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + i * 0.16);
    osc.stop(now + i * 0.16 + 0.26);
  });
}

const minutesAgo = (iso: string) => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

const REJECT_REASONS = ["A dish is unavailable", "Kitchen is closing", "Too busy right now"];

/** Live list of guest orders for the active outlet; chimes when a new one arrives. */
function useGuestOrders(restaurantId: string | null, enabled: boolean) {
  const queryClient = useQueryClient();
  const key = useMemo(() => ["guest-orders", restaurantId], [restaurantId]);
  const query = useQuery({
    queryKey: key,
    enabled: enabled && !!restaurantId,
    queryFn: () => loadGuestOrders(restaurantId ?? ""),
    // Realtime brings new orders at once; this is only the safety net for a dead socket.
    refetchInterval: 60_000,
    refetchIntervalInBackground: true,
  });
  useEffect(() => {
    if (!enabled || !restaurantId) return;

    // A stable topic can briefly resolve to an existing channel during React
    // StrictMode remounts or fast refresh while removeChannel() is still pending.
    // Supabase rejects .on() when that channel has already been subscribed.
    // Give every effect instance its own topic so callbacks are always attached
    // before subscribe(), even when cleanup and remount overlap.
    const instanceId = globalThis.crypto?.randomUUID?.()
      ?? `1793995796193-${Math.random().toString(36).slice(2)}`;
    const channel = supabase.channel(`guest-orders-${restaurantId}-${instanceId}`);

    channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table: "guest_orders", filter: `restaurant_id=eq.${restaurantId}` },
      () => { void queryClient.invalidateQueries({ queryKey: key }); },
    );

    // On (re)connect, fetch anything that arrived while the connection was down.
    channel.subscribe((status: string) => {
      if (status === "SUBSCRIBED") void queryClient.invalidateQueries({ queryKey: key });
    });

    return () => { void supabase.removeChannel(channel); };
  }, [enabled, restaurantId, queryClient, key]);
  useEffect(() => {
    if (!enabled) queryClient.removeQueries({ queryKey: key });
  }, [enabled, queryClient, key]);
  // Disabling a query does not remove its cached personal data; never render that copy off-plan.
  return { ...query, data: enabled ? query.data : undefined };
}

export function GuestOrdersButton() {
  const { user } = useStaff();
  const plan = useEntitlements();
  const account = useAccount().data;
  const ordering = account?.outlet.ordering ?? {};
  const qrAllowed = featureOn(plan, "qr_ordering") || featureOn(plan, "online_ordering");
  const enabled = !!user?.restaurantId && user.role !== "kitchen" && qrAllowed && (!!ordering.table || !!ordering.online);
  const orders: GuestOrder[] = useGuestOrders(user?.restaurantId ?? null, enabled).data ?? [];
  const waiting = orders.filter((o) => o.status === "new");
  const bookings = useReservations();
  const bookingRequests = bookings.rows.filter((r) => r.status === "pending" && Date.parse(r.end_at) > Date.now());
  const requestCount = waiting.length;
  const finished = useFinishedGuestBills(orders, user?.displayName ?? "Counter");
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingView, setBookingView] = useState<"qr" | "tables">("qr");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => { setBookingView("qr"); setBookingOpen(true); };
    const showBookings = () => { setBookingView("tables"); setBookingOpen(true); };
    window.addEventListener("pos:qr-requests", show);
    window.addEventListener("pos:bookings", showBookings);
    return () => { window.removeEventListener("pos:qr-requests", show); window.removeEventListener("pos:bookings", showBookings); };
  }, []);
  const audio = useRef<AudioContext | null>(null);
  const seen = useRef<Set<string> | null>(null);

  // Browsers allow sound only after a tap; prepare it on the first one.
  useEffect(() => {
    const unlock = () => {
      if (audio.current) return;
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) audio.current = new Ctx();
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);
  useEffect(() => {
    const ids = new Set<string>(waiting.map((o) => o.id));
    if (seen.current) {
      const fresh = waiting.filter((o) => !seen.current?.has(o.id));
      if (fresh.length) {
        if (audio.current) { void audio.current.resume(); chime(audio.current); }
        toast(`New ${fresh[0]?.channel === "table" ? `table order from ${fresh[0]?.table_label ?? "a table"}` : "pickup order"}`, { action: { label: "Open", onClick: () => { setBookingView("qr"); setBookingOpen(true); } } });
      }
    }
    seen.current = ids;
  }, [waiting]);

  if (!user?.restaurantId || user.role === "kitchen") return null;
  // Off-plan guest details are neither queried nor rendered from a previously cached response.
  const showQr = enabled;
  const showTables = featureOn(plan, "bookings");
  const view = !showQr ? "tables" : !showTables ? "qr" : bookingView;
  return (
    <>
      {showQr || showTables ? <Button size="sm" variant={requestCount || bookingRequests.length ? "default" : "outline"} aria-label="Bookings" title="QR orders, guest requests and table bookings"
        onClick={() => { setBookingView(!requestCount && bookingRequests.length ? "tables" : "qr"); setBookingOpen(true); }}
        className={requestCount ? "animate-pulse bg-gold text-gold-foreground hover:bg-gold/90" : bookingRequests.length ? "border-gold bg-gold text-gold-foreground hover:bg-gold/90" : ""}>
        <CalendarClock className="size-4" /><span className="hidden sm:inline">Bookings</span>{requestCount + bookingRequests.length ? <span className="rounded-full bg-gold-foreground px-1.5 text-[11px] font-bold tabular-nums text-gold">{requestCount + bookingRequests.length}</span> : null}
      </Button> : null}
      <Dialog open={bookingOpen} onOpenChange={setBookingOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto"><DialogTitle>Bookings</DialogTitle>
          {showQr && showTables ? <Segmented ariaLabel="Bookings view" stretch value={view} onChange={setBookingView} options={[{ value: "qr", label: "QR orders", badge: requestCount }, { value: "tables", label: "Table bookings", badge: bookingRequests.length }]} /> : null}
          {view === "qr" ? <GuestOrdersPanel orders={orders} closed={finished} onDone={() => setBookingOpen(false)} /> : <ReservationsPanel upcoming onOpenOrder={() => setBookingOpen(false)} />}
        </DialogContent>
      </Dialog>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)} aria-label="Orders">
        <BellRing className="size-4" />
        <span className="hidden sm:inline">Orders</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex h-[min(48rem,92dvh)] w-[calc(100%-1rem)] max-w-2xl flex-col overflow-hidden p-4 sm:p-6">
          <OrdersOverview onClose={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

type FinishedBill = { status: "settled" | "void"; billNo: string };

/**
 * A QR order whose bill was settled or cancelled is finished. Runs wherever the Bookings button is
 * shown (every signed-in screen), not only while the dialog is open, so the guest's page and the
 * Accepted list close as soon as any terminal settles the bill, and the order keeps its POS number.
 */
function useFinishedGuestBills(orders: GuestOrder[], staffName: string): Map<string, FinishedBill> {
  // Only orders still open need their bill checked.
  const uids = orders.filter((o) => o.status === "accepted" || o.status === "ready").map((o) => o.order_uid).filter((u): u is string => !!u);
  const finishedBills = useLiveQuery(async () => {
    const map = new Map<string, FinishedBill>();
    if (!uids.length) return map;
    const bills = await getDb().orders.where("uid").anyOf(uids).toArray();
    for (const b of bills) if (b.status === "void" || b.status === "settled") map.set(b.uid ?? "", { status: b.status, billNo: b.billNo ?? "" });
    // Removed bills are no longer on this device; ask the cloud so their QR order still closes.
    const found = new Set(bills.map((b) => b.uid));
    const missing = uids.filter((u) => !found.has(u));
    if (missing.length && navigator.onLine) {
      const { data } = await supabase.from("restaurant_records").select("record_id, deleted, payload").eq("kind", "order").in("record_id", missing);
      for (const r of data ?? []) {
        const p = (r.payload as { status?: string; billNo?: string } | null) ?? {};
        if (!r.deleted && p.status === "settled") map.set(r.record_id, { status: "settled", billNo: p.billNo ?? "" });
        else if (r.deleted || p.status === "void") map.set(r.record_id, { status: "void", billNo: "" });
      }
    }
    return map;
  }, [uids.join(",")]);
  const closed = useMemo(() => finishedBills ?? new Map<string, FinishedBill>(), [finishedBills]);
  const closing = useRef(new Set<string>());
  useEffect(() => {
    for (const o of orders) {
      const next = guestOrderClosing(o, closed.get(o.order_uid ?? ""));
      if (!next || closing.current.has(o.id)) continue;
      closing.current.add(o.id);
      const done = setGuestOrderStatus(o, next.status, staffName, next.reason, next.billNo ? { bill_no: next.billNo } : undefined);
      // Another terminal may have closed it first (its status no longer matches); otherwise try again later.
      void done.catch(() => { closing.current.delete(o.id); });
    }
  }, [orders, closed, staffName]);
  return closed;
}

type View = "requests" | "accepted" | "history";

function GuestOrdersPanel({ orders, closed, onDone }: { orders: GuestOrder[]; closed: Map<string, FinishedBill>; onDone: () => void }) {
  const [view, setView] = useState<View>("requests");
  const groups: Record<Exclude<View, "history">, GuestOrder[]> = {
    requests: orders.filter((o) => o.status === "new"),
    accepted: orders.filter((o) => (o.status === "accepted" || o.status === "ready") && !closed.has(o.order_uid ?? "")),
  };
  const list = view === "history" ? [] : sortGuestOrders(groups[view]);
  return (
    <div>
      <Segmented ariaLabel="Order status" stretch className="mt-3" value={view} onChange={setView}
        options={[...([["requests", "Requests"], ["accepted", "Accepted"]] as const).map(([v, l]) => ({ value: v, label: l, badge: groups[v].length })), { value: "history" as const, label: "History" }]} />
      <div className="mt-3 space-y-3">
        {view === "history" ? <QrOrderHistory onOpenBill={onDone} /> : list.length ? list.map((o) => <GuestOrderCard key={o.id} order={o} onOpenBill={onDone} />) : (
          <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{view === "requests" ? "No new QR orders. New ones chime and appear here." : "No accepted QR orders waiting."}</p>
        )}
      </div>
    </div>
  );
}

function GuestOrderCard({ order, onOpenBill }: { order: GuestOrder; onOpenBill: () => void }) {
  const { user } = useStaff();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const staff = user?.displayName ?? "Staff";
  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: ["guest-orders", user?.restaurantId ?? null] }), [queryClient, user?.restaurantId]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); } catch (error) { toast.error(error instanceof Error ? error.message : "Something went wrong"); } finally { setBusy(false); void refresh(); }
  };
  // Public dine-in guests are seated by staff: pick the table before accepting.
  const seatNeeded = needsTableOnAccept(order) && order.status === "new";
  // A room order whose room already has a running bill: the desk confirms the merge, seeing both amounts.
  const room = useLiveQuery(() => roomMergePreview(order), [order.status, order.channel, order.table_id, order.customer_phone, order.lines]) ?? null;
  const [roomChoice, setRoomChoice] = useState<RoomChoice | "">("");
  const pickSeat = seatNeeded || (!!room && roomChoice === "seat");
  const floor = useLiveQuery(async () => (pickSeat ? await getDb().restTables.toArray() : []), [pickSeat]);
  // Public dine-in seats at dining tables; a room guest may also be moved to another room.
  const seats = useMemo(() => (room
    ? seatingChoices((floor ?? []).map((t) => ({ ...t, section: "" })))
    : seatingChoices(floor ?? [])).filter((t) => t.id !== order.table_id), [floor, order.table_id, room]);
  const [seatAt, setSeatAt] = useState("");
  const delivery = order.channel === "online" && order.order_type === "delivery";
  const publicDineIn = order.channel === "online" && order.order_type === "dine-in";
  // Every QR order waits for payment; the outlet may choose "Pay later" for guests on the property.
  const pay: PayState = isPayState(order.pay_state) ? order.pay_state : "none";
  const [payLater, setPayLater] = useState(false);
  const canPayLater = payLaterAllowed(order.channel, order.order_type);
  const payDone = paymentStepDone(pay, payLater && canPayLater);
  const placeBlocked = (seatNeeded && !seatAt) || (!!room && (!roomChoice || (roomChoice === "seat" && !seatAt)));
  const confirmForPayment = () => run(async () => {
    const { error } = await (supabase.rpc as unknown as (fn: string, args: Record<string, unknown>) => Promise<{ error: { message: string } | null }>)("confirm_guest_order_payment", { _id: order.id });
    if (error) throw new Error(error.message);
    toast.success(`${order.code}: the guest can pay now`);
  });
  const verifyPayment = () => run(async () => {
    const approval = await guestPaymentApproval(user, user?.restaurantId);
    if (approval === null) return;
    const { error } = await (supabase.rpc as unknown as (fn: string, args: Record<string, unknown>) => Promise<{ error: { message: string } | null }>)("verify_guest_order_payment", { _id: order.id, _approval: approval ?? null });
    if (error) throw new Error(error.message);
    toast.success(`${order.code}: payment marked received`);
  });
  const openProof = () => run(async () => {
    const { url } = await guestPaymentProofLink({ data: { orderId: order.id } });
    const blob = await (await fetch(url)).blob();
    const href = URL.createObjectURL(blob);
    window.open(href, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(href), 60_000);
  });
  const accept = () => run(async () => {
    const result = await acceptGuestOrder(order, staff, seatAt || undefined, room && roomChoice ? roomChoice : undefined);
    if (!result) { toast.error(`Order ${order.code} was already handled on another device`); return; }
    void printKots(result.kots, "sent");
    toast.success(`${order.code} ${room && roomChoice === "merge" ? `merged into ${placeName(room.roomLabel)}'s bill` : "accepted"}: ${result.kots.length} KOT${result.kots.length === 1 ? "" : "s"} sent${payLater && pay !== "paid" ? " · pay later" : ""}`);
    if (result.missing.length) toast.warning(`Not on this device's menu: ${result.missing.join(", ")}. Added at the guest's price; check the bill.`);
  });
  const status = (next: GuestOrder["status"], why = "") => run(() => setGuestOrderStatus(order, next, staff, why));
  const restaurant = useRestaurantSettings().name;
  const readyText = fillTemplate(delivery ? "Hi {first}, your order {offer} from {restaurant} is on its way to you." : "Hi {first}, your order {offer} from {restaurant} is ready for pickup. See you soon!", { name: order.customer_name, offer: order.code, restaurant });
  const markReady = () => run(async () => {
    await setGuestOrderStatus(order, "ready", staff);
    // Automatic WhatsApp, only if the owner switched it on and the guest said yes.
    if (order.whatsapp_opt_in) {
      try {
        const sent = await sendOrderReadyMessage({ data: { guestOrderId: order.id } });
        if (sent.sent) toast.success(`${order.customer_name || "Guest"} told on WhatsApp`);
      } catch { /* the one-tap button below still works */ }
    }
  });
  const openBill = () => {
    onOpenBill();
    if (order.order_uid) void navigate({ to: "/", search: { bill: order.order_uid } });
  };

  return (
    <article className={`rounded-xl border p-4 ${order.status === "new" ? "border-gold bg-gold/5" : "border-border bg-card"}`}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-lg font-extrabold">{order.code}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold">
              {order.channel === "table" ? <><UtensilsCrossed className="size-3" />{placeName(order.table_label ?? "")}</>
                : delivery ? <><Truck className="size-3" />Delivery</>
                : publicDineIn ? <><Users className="size-3" />Dine in · seat guest</>
                : <><ShoppingBag className="size-3" />Pickup{order.pickup_at ? ` ${timeOf(order.pickup_at)}` : " ASAP"}</>}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground"><Clock className="mr-1 inline size-3" />{minutesAgo(order.created_at)} min ago{order.handled_by ? ` · ${order.handled_by}` : ""}{order.bill_no ? ` · Bill ${order.bill_no}` : ""}</p>
        </div>
        <div className="text-right">
          <div className="text-lg font-bold">{formatINR(order.subtotal, 0)}</div>
          <div className="text-[11px] text-muted-foreground">before tax</div>
        </div>
      </header>
      {order.customer_name || order.customer_phone ? (
        <p className="mt-2 text-sm"><span className="font-semibold">{order.customer_name}</span>{order.customer_phone ? <a href={`tel:${order.customer_phone}`} className="ml-2 inline-flex items-center gap-1 text-primary"><Phone className="size-3" />{order.customer_phone}</a> : null}
          {order.whatsapp_opt_in ? <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success"><Send className="size-3" />Offers OK</span> : null}</p>
      ) : null}
      <ul className="mt-2 space-y-1 text-sm">
        {order.lines.map((l, i) => (
          <li key={i} className="flex items-start gap-2"><span className="mt-1"><VegMark veg={l.veg ?? false} /></span><span className="flex-1"><strong>{l.qty} ×</strong> {l.name}{l.note ? <span className="block text-xs text-muted-foreground">{l.note}</span> : null}</span></li>
        ))}
      </ul>
      {delivery && order.delivery_address ? (() => {
        const where = splitMapPin(order.delivery_address);
        return <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-secondary px-3 py-2 text-sm"><MapPin className="mt-0.5 size-4 shrink-0 text-primary" /><span className="min-w-0 flex-1">{where.address}{order.delivery_landmark ? <span className="block text-xs text-muted-foreground">Near {order.delivery_landmark}</span> : null}
          {where.pin ? <a href={where.pin} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-primary underline">Open location pin in Google Maps</a> : null}</span></div>;
      })() : null}
      {order.note ? <p className="mt-2 rounded-lg bg-secondary px-3 py-2 text-sm">“{order.note}”</p> : null}
      {order.status === "new" && payDone && room && can(user, "guestOrders.handle") ? (
        <div className="mt-3 rounded-lg border border-gold bg-gold/10 p-3 text-sm">
          <p className="font-semibold text-warning">{placeName(room.roomLabel)} has a running bill · {formatINR(room.billTotal, 0)}{room.billName ? ` · ${room.billName}` : ""}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{room.phoneMatches ? "Same mobile as this QR order." : room.billPhone ? `Bill mobile ${maskedPhone(room.billPhone)}, this order ${maskedPhone((order.customer_phone ?? "").replace(/\D/g, "").slice(-10))}.` : "The running bill has no mobile number."}</p>
          <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Where this order goes">
            {([["merge", `Add to ${placeName(room.roomLabel)}'s bill`], ["seat", "Seat at another table or room"]] as const).map(([v, l]) => (
              <button key={v} type="button" role="radio" aria-checked={roomChoice === v} onClick={() => setRoomChoice(v)} className={cn("rounded-full px-3 py-1.5 text-xs font-semibold ring-1", roomChoice === v ? "bg-primary text-primary-foreground ring-primary" : "bg-card ring-border")}>{l}</button>
            ))}
          </div>
          {roomChoice === "merge" ? (
            <dl className="mt-3 space-y-1 rounded-lg bg-card p-3 text-sm tabular-nums">
              <div className="flex justify-between"><dt>Running bill</dt><dd>{formatINR(room.billTotal, 0)}</dd></div>
              <div className="flex justify-between"><dt>This QR order{order.qr_no ? ` · ${qrSeriesLabel(order.qr_no)}` : ""}</dt><dd>+ {formatINR(room.orderTotal, 0)}</dd></div>
              <div className="flex justify-between border-t border-border pt-1 font-bold"><dt>After merge</dt><dd>{formatINR(room.mergedTotal, 0)}</dd></div>
            </dl>
          ) : null}
        </div>
      ) : null}
      {pickSeat && can(user, "guestOrders.handle") && payDone ? (
        <label className="mt-3 block text-sm font-semibold">Seat at
          <select value={seatAt} onChange={(e) => setSeatAt(e.target.value)} className="mt-1 block h-10 w-full rounded-lg border border-input bg-card px-3 text-sm font-normal">
            <option value="">{room ? "Choose a table or room…" : "Choose a table…"}</option>
            {seats.map((t) => <option key={t.id} value={t.id}>{placeName(t.label)}{t.busy ? " (has a bill)" : ""}{t.seats ? ` · ${t.seats} seats` : ""}</option>)}
          </select>
        </label>
      ) : null}
      {order.payment === "upi" ? (
        <p className={cn("mt-2 inline-flex flex-wrap items-center gap-1 text-xs font-semibold", pay === "paid" ? "text-success" : pay === "none" ? "text-primary" : "text-warning")}>
          <Smartphone className="size-3.5" />{payLabel(pay, order.payment)}{order.upi_ref ? ` · ref ${order.upi_ref}` : ""}
          {pay === "paid" || pay === "proof_sent" ? <button type="button" onClick={() => void openProof()} disabled={busy} className="underline underline-offset-2">View screenshot</button> : null}
        </p>
      ) : null}
      {order.reason && !isActiveGuestOrder(order) ? <p className="mt-2 text-xs text-muted-foreground">{order.reason}</p> : null}

      {rejecting ? (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap gap-1.5">{REJECT_REASONS.map((r) => <button key={r} type="button" onClick={() => setReason(r)} className={`rounded-full px-3 py-1 text-xs font-semibold ${reason === r ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{r}</button>)}</div>
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={120} placeholder="Reason the guest will see" className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm" />
          <div className="flex gap-2"><Button variant="destructive" disabled={busy || reason.trim().length < 3} onClick={() => void status("rejected", reason.trim())}>Reject order</Button><Button variant="ghost" onClick={() => setRejecting(false)}>Back</Button></div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {order.status === "new" && can(user, "guestOrders.handle") ? <>
            {!payDone ? <>
              {/* Step 1: payment. Every QR order waits for it; "Pay later" is the outlet's choice for guests on the property. */}
              {pay === "proof_sent"
                ? <Button disabled={busy} onClick={() => void verifyPayment()}><Check />{busy ? "Saving…" : "Payment received"}</Button>
                : canConfirmForPayment(order.status, pay)
                ? <Button disabled={busy} onClick={() => void confirmForPayment()}><IndianRupee />{busy ? "Confirming…" : "Confirm — ask for payment"}</Button>
                : <p className="w-full text-xs text-muted-foreground">Waiting for the guest to pay and send the screenshot.</p>}
              {canPayLater ? <Button variant="outline" disabled={busy} onClick={() => setPayLater(true)}><Clock />Pay later</Button> : null}
            </> : <>
              {/* Step 2: placement. A room with a running bill needs the merge confirmed with both amounts in view. */}
              {payLater && pay !== "paid" && pay !== "none" ? <p className="w-full text-xs font-semibold text-warning">Pay later: collect it on the bill. <button type="button" className="underline underline-offset-2" onClick={() => setPayLater(false)}>Undo</button></p> : null}
              {room && roomChoice === "merge"
                ? <Button disabled={busy} onClick={() => void accept()}><Combine />{busy ? "Merging…" : `Confirm merge & send KOT`}</Button>
                : <ConfirmButton id={`accept-${order.id}`} disabled={busy || placeBlocked} onConfirm={accept} className={buttonVariants()} armedClassName="!bg-gold !text-gold-foreground" confirm={<><ChefHat />Tap again to accept</>}><ChefHat />{busy ? "Accepting…" : "Accept & send KOT"}</ConfirmButton>}
            </>}
            <Button variant="ghost" className="text-destructive" disabled={busy} onClick={() => setRejecting(true)}><X />Reject</Button>
          </> : null}
          {order.status === "accepted" && order.channel === "online" && !publicDineIn ? <ConfirmButton id={`ready-${order.id}`} disabled={busy} onConfirm={markReady} className={buttonVariants()} armedClassName="!bg-gold !text-gold-foreground" confirm={delivery ? "Tap again: tell guest it's on the way" : "Tap again: tell guest it's ready"}>{delivery ? <Truck /> : <Check />}{delivery ? "Out for delivery" : "Ready for pickup"}</ConfirmButton> : null}
          {order.status === "ready" && order.customer_phone ? <Button variant="outline" asChild><a href={waLink(order.customer_phone, readyText)} target="_blank" rel="noreferrer"><Send />WhatsApp guest</a></Button> : null}
          {order.status === "accepted" && (order.channel === "table" || publicDineIn) ? <ConfirmButton id={`served-${order.id}`} disabled={busy} onConfirm={() => status("completed")} className={buttonVariants({ variant: "secondary" })} armedClassName="!bg-gold !text-gold-foreground" confirm="Tap again"><Check />Served</ConfirmButton> : null}
          {order.status === "ready" ? <ConfirmButton id={`picked-${order.id}`} disabled={busy} onConfirm={() => status("completed")} className={buttonVariants()} armedClassName="!bg-gold !text-gold-foreground" confirm="Tap again"><Check />{delivery ? "Delivered" : "Picked up"}</ConfirmButton> : null}
          {order.status === "accepted" || order.status === "ready" ? <Button variant="outline" onClick={openBill}>Open bill</Button> : null}
        </div>
      )}
    </article>
  );
}
