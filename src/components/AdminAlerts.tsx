import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLiveQuery } from "dexie-react-hooks";
import { useNavigate } from "@tanstack/react-router";
import { Bell, BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ReservationsPanel } from "@/components/ReservationsPanel";
import { useStaff, isAdmin } from "@/lib/staff";
import { getDb } from "@/lib/db";
import { useAppMode } from "@/lib/app-mode";
import { hasClaim, loadTerminals } from "@/lib/terminal-actions";
import { loadGuestOrders } from "@/lib/guest-order-actions";
import { groupHeldBills, heldBillLine, loadHeldBills } from "@/lib/held-bills";
import { toast } from "sonner";
import { HeldBillsPanel } from "@/components/HeldBillsPanel";
import { dueForRebuild, missingBills, type MissingBill } from "@/lib/missing-bills";
import { format } from "date-fns";
import { useReservations } from "@/lib/use-reservations";
import { useEntitlements } from "@/lib/use-entitlements";
import { featureOn } from "@/lib/plans";
import { approvalStatus, entryAmount } from "@/lib/purchase-logic";
import { adminAlerts, type AdminAlert } from "@/lib/admin-alerts";
import { playBookingChime } from "@/lib/booking-alert-audio";
import { cn } from "@/lib/utils";

/*
 * The admin's bell (owner / manager, every app and device): new terminals to approve, purchases to
 * approve, QR orders and booking requests, devices waiting for a seat and the plan's renewal. A new item
 * chimes and, once the admin allows it, shows a phone / desktop notification while the app is open.
 */

const SEEN_KEY = "xtsy-admin-alerts-seen";

function notify(alert: AdminAlert) {
  try {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const n = new Notification(alert.title, { body: alert.detail, tag: alert.id, icon: "/favicon.png" });
    n.onclick = () => { window.focus(); n.close(); };
  } catch { /* some browsers only notify from a service worker: the in-app chime still plays */ }
}

export function AdminAlerts() {
  const { user } = useStaff();
  const admin = isAdmin(user);
  const rid = user?.restaurantId ?? "";
  const app = useAppMode(user);
  const plan = useEntitlements();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [bookings, setBookings] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(() => (typeof Notification === "undefined" ? "unsupported" : Notification.permission));

  const terminals = useQuery({ queryKey: ["terminals", rid], queryFn: () => loadTerminals(rid), enabled: admin && !!rid, refetchInterval: 120_000, staleTime: 60_000 });
  const qrOn = featureOn(plan, "qr_ordering") || featureOn(plan, "online_ordering");
  const guest = useQuery({ queryKey: ["guest-orders", rid], queryFn: () => loadGuestOrders(rid), enabled: admin && !!rid && qrOn, refetchInterval: 60_000 });
  const reservations = useReservations();
  const held = useQuery({ queryKey: ["held-bills", rid], queryFn: () => loadHeldBills(rid), enabled: admin && !!rid, refetchInterval: 2 * 60_000, staleTime: 60_000 });
  const [heldOpen, setHeldOpen] = useState(false);
  const [missingOpen, setMissingOpen] = useState(false);
  // Kitchen tickets of the last 60 days whose bill this admin device doesn't have.
  const missing = useLiveQuery(async () => {
    if (!admin) return [];
    const db = getDb();
    const since = Date.now() - 60 * 86_400_000;
    const [kots, uids] = await Promise.all([
      db.kots.filter((k) => k.createdAt >= since && !!k.orderUid).toArray(),
      db.orders.orderBy("uid").keys().then((keys) => new Set(keys.map(String))),
    ]);
    return missingBills(kots, uids);
  }, [admin], [] as MissingBill[]);
  // Auto sync, last resort: a bill whose tickets reached the cloud but whose bill never did, and that
  // no counter has handed over in 15 minutes, is rebuilt here from its tickets and uploaded.
  const rebuilding = useRef(false);
  useEffect(() => {
    if (!admin || !rid || rebuilding.current) return;
    const heldIds = new Set((held.data ?? []).map((h) => h.record_id));
    const due = missing.filter((m) => !heldIds.has(m.orderUid) && dueForRebuild(m, Date.now()));
    if (!due.length) return;
    rebuilding.current = true;
    void (async () => {
      const [{ rebuildMissingBill }, { syncCloudData }] = await Promise.all([import("@/lib/missing-bills-actions"), import("@/lib/cloud-sync")]);
      let done = 0;
      for (const m of due) {
        try {
          const order = await rebuildMissingBill(m, rid);
          if (order) { done += 1; toast.success(`${m.table ? `Table ${m.table}` : "A bill"} rebuilt from ${m.tickets.length} kitchen ticket${m.tickets.length === 1 ? "" : "s"} and synced`, { description: "Guest details and discounts weren't on the tickets: add them on the bill." }); }
        } catch { /* listed in the bell; tried again later */ }
      }
      if (done) await syncCloudData(rid).catch(() => undefined);
    })().finally(() => { rebuilding.current = false; });
  }, [admin, rid, missing, held.data]);
  // Auto sync (owner, 21 Dec 2026): an admin terminal takes in bills a counter couldn't upload as
  // soon as it sees them, so no bill stays on one counter waiting for someone to press Accept.
  const adopting = useRef(false);
  useEffect(() => {
    const groups = groupHeldBills(held.data ?? []);
    if (!admin || !rid || !groups.length || adopting.current) return;
    adopting.current = true;
    void (async () => {
      const { adoptHeldRecords } = await import("@/lib/cloud-sync");
      for (const g of groups) {
        try {
          await adoptHeldRecords(rid, [...(g.order ? [g.order] : []), ...g.tickets]);
          toast.success(`${heldBillLine(g)}: synced from ${(g.order ?? g.tickets[0])?.sent_by_name || "a counter"}`);
        } catch { /* stays listed in the bell; tried again on the next check */ }
      }
    })().finally(() => { adopting.current = false; void held.refetch(); });
  }, [admin, rid, held.data, held]);
  const purchases = useLiveQuery(() => (admin ? getDb().stockEntries.filter((e) => approvalStatus(e) === "pending").toArray() : []), [admin], []);

  const alerts = useMemo(() => {
    if (!admin) return [];
    const list = terminals.data ?? [];
    const due = plan?.paidUntil && !plan.complimentary ? Date.parse(plan.paidUntil) : null;
    return adminAlerts({
      pendingTerminals: list.filter((t) => t.status === "pending"),
      terminalRequests: list.filter(hasClaim).map((t) => ({ device_id: t.device_id, name: t.description, claim_email: t.claim_email ?? "" })),
      waitingForSeat: list.filter((t) => t.status === "over_plan").length,
      pendingPurchases: (purchases ?? []).map((e) => ({ id: e.id, returns: !!e.purchaseId, amount: entryAmount(e) })),
      qrOrders: (guest.data ?? []).filter((o) => o.status === "new").length,
      heldBills: groupHeldBills(held.data ?? []).length,
      missingBills: missing.filter((m) => !(held.data ?? []).some((h) => h.record_id === m.orderUid)).length,
      unsentTerminals: list.filter((t) => (t.unsent_bills ?? 0) > 0 && t.unsent_since && t.sync_reported_at).map((t) => ({
        device_id: t.device_id, name: t.description || t.series || "A terminal", count: t.unsent_bills ?? 0,
        since: Date.parse(t.unsent_since!), reportedAt: Date.parse(t.sync_reported_at!),
      })),
      bookingRequests: featureOn(plan, "bookings") ? reservations.rows.filter((r) => r.status === "pending" && Date.parse(r.end_at) > Date.now()).length : 0,
      plan: plan && !plan.complimentary ? { name: plan.planName, dueDate: due, lapsed: !plan.live, paused: plan.status === "suspended" } : null,
    });
  }, [admin, terminals.data, purchases, guest.data, reservations.rows, plan, held.data, missing]);

  // A new item chimes (and notifies) once; the first look on a device only remembers what's there.
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!admin) return;
    if (seen.current === null) {
      try { seen.current = new Set(JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? "[]") as string[]); } catch { seen.current = new Set(); }
    }
    const fresh = alerts.filter((a) => a.urgent && !seen.current?.has(a.id));
    if (fresh.length) {
      void playBookingChime();
      for (const a of fresh.slice(0, 3)) notify(a);
    }
    seen.current = new Set([...alerts.map((a) => a.id)]);
    try { window.localStorage.setItem(SEEN_KEY, JSON.stringify([...seen.current].slice(-200))); } catch { /* storage unavailable */ }
  }, [admin, alerts]);

  if (!admin || !rid) return null;
  const urgent = alerts.filter((a) => a.urgent).length;
  const act = (a: AdminAlert) => {
    setOpen(false);
    if ("event" in a.action) {
      if (a.action.event === "pos:held-bills") { setHeldOpen(true); return; }
      if (a.action.event === "pos:missing-bills") { setMissingOpen(true); return; }
      if (a.action.event === "pos:bookings" && app === "manager") { setBookings(true); return; }
      if (app === "manager") return; // QR orders are accepted at the counter (POS Billdesk)
      window.dispatchEvent(new Event(a.action.event));
      return;
    }
    if (a.action.to === "/stock") void navigate({ to: "/stock/{-$sub}" });
    else void navigate({ to: "/settings/{-$sub}", hash: a.action.hash });
  };
  const allow = async () => {
    try { const p = await Notification.requestPermission(); setPermission(p); } catch { /* unsupported */ }
  };

  return (
    <>
      <Button size="sm" variant={urgent ? "default" : "outline"} aria-label={`Alerts${alerts.length ? `: ${alerts.length}` : ""}`} title="Alerts for the admin" onClick={() => setOpen(true)}
        className={cn(urgent && "bg-gold text-gold-foreground hover:bg-gold/90")}>
        {urgent ? <BellRing className="size-4" /> : <Bell className="size-4" />}
        {alerts.length ? <span className="rounded-full bg-background/90 px-1.5 text-[11px] font-bold tabular-nums text-foreground">{alerts.length}</span> : null}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] max-w-md overflow-y-auto">
          <DialogTitle>Alerts</DialogTitle>
          {permission === "default" ? (
            <div className="rounded-xl bg-primary-tint/50 p-3 text-sm">
              <p>Get a phone or desktop notification for new terminals, purchases and orders while POS Manager is open.</p>
              <Button size="sm" className="mt-2" onClick={() => void allow()}>Turn on notifications</Button>
            </div>
          ) : null}
          {!alerts.length ? <p className="py-6 text-center text-sm text-muted-foreground">All clear. Nothing is waiting for you.</p> : (
            <ul className="space-y-2">
              {alerts.map((a) => (
                <li key={a.id} className={cn("rounded-xl border p-3", a.urgent ? "border-gold/50 bg-gold/10" : "border-border bg-card")}>
                  <p className={cn("text-sm font-semibold", a.urgent && "text-warning")}>{a.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{a.detail}</p>
                  {"event" in a.action && a.action.event === "pos:qr-requests" && app === "manager"
                    ? <p className="mt-2 text-xs font-medium text-muted-foreground">Accept them on POS Billdesk.</p>
                    : <Button size="sm" variant="outline" className="mt-2" onClick={() => act(a)}>{a.label}</Button>}
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={heldOpen} onOpenChange={setHeldOpen}>
        <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto"><DialogTitle>Bills held back on counters</DialogTitle>
          <HeldBillsPanel rows={held.data ?? []} restaurantId={rid} onDone={() => void held.refetch()} />
        </DialogContent>
      </Dialog>
      <Dialog open={missingOpen} onOpenChange={setMissingOpen}>
        <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto"><DialogTitle>Bills missing from the cloud</DialogTitle>
          <p className="text-xs text-muted-foreground">The kitchen got these tickets, but their bill is only on the counter that made it. Once that counter is open and online on the latest version, the bill comes across by itself.</p>
          <ul className="space-y-2">
            {missing.map((m) => (
              <li key={m.orderUid} className="rounded-xl border border-gold/50 bg-gold/10 p-3 text-sm">
                <p className="font-semibold">{m.table ? `Table ${m.table}` : "Counter bill"} · {m.items} item{m.items === 1 ? "" : "s"}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{m.tickets.join(", ") || "Kitchen tickets"} · first {format(new Date(m.firstAt), "d MMM, h:mm a")} · last {format(new Date(m.lastAt), "d MMM, h:mm a")}</p>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
      <Dialog open={bookings} onOpenChange={setBookings}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto"><DialogTitle>Table bookings</DialogTitle>
          <ReservationsPanel upcoming onOpenOrder={() => setBookings(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
