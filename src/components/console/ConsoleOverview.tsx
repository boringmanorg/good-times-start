import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ago, confirmGiftCardPayment, loadOverview, loadPendingGiftCards } from "@/lib/console-api";
import { Bars, Failed, Loading, Panel, Stat } from "./ConsoleBits";
import { CatalogueDriftBanner, ConsoleActivity } from "./ConsoleActivity";

export function ConsoleOverview() {
  const q = useQuery({ queryKey: ["console", "overview"], queryFn: loadOverview, refetchInterval: 60_000 });
  if (q.isLoading) return <Loading what="the overview" />;
  if (q.error || !q.data) return <Failed error={q.error} />;
  const o = q.data;
  const now = Date.now();
  const hours = Array.from({ length: 24 }, (_, i) => {
    const at = new Date(now - (23 - i) * 3_600_000); at.setMinutes(0, 0, 0);
    const n = o.changesByHour.find((h) => Math.abs(Date.parse(h.hour) - at.getTime()) < 60_000)?.n ?? 0;
    return { key: String(i), n, tip: `${at.toLocaleTimeString("en-IN", { hour: "numeric" })}: ${n} changes` };
  });
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-brand text-3xl">Overview</h1>
        <p className="text-sm text-muted-foreground">All restaurants on XTSY POS · updated {ago(o.at)}</p>
      </div>
      <CatalogueDriftBanner />
      <GiftCardsToConfirm />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Restaurants" value={o.restaurants} note={`${o.liveAccounts} of ${o.accounts} subscriptions live`} />
        <Stat label="Monthly recurring" value={`₹${o.mrr.toLocaleString("en-IN")}`} note={`${o.complimentary} complimentary · no online payments`} />
        <Stat label="Devices online now" value={`${o.devicesOnline} / ${o.devices}`} note={`${o.devicesToday} seen today`} tone={o.devicesOnline ? "good" : undefined} />
        <Stat label="Waiting for a seat" value={o.devicesOverPlan} note={`${o.devicesBlocked} blocked by admins`} tone={o.devicesOverPlan ? "warn" : undefined} />
        <Stat label="Bills changed (24 h)" value={o.bills24h} note={`${o.kots24h} KOTs`} />
        <Stat label="Guest QR orders (24 h)" value={o.guestOrders24h} note={`${o.bookings7d} bookings in 7 days`} />
        <Stat label="Synced changes (1 h)" value={o.changes1h} note={`${o.changes24h.toLocaleString("en-IN")} in 24 h`} />
        <Stat label="Staff logins" value={o.staffUsers} note={`${o.auditEvents24h} audit events (24 h)`} />
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="Sync activity, last 24 hours" className="lg:col-span-2">
          <Bars data={hours} label="Changes synced per hour, last 24 hours" />
          <div className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>24 h ago</span><span>now</span></div>
        </Panel>
        <Panel title="Plan mix">
          <ul className="space-y-2 text-sm">
            {Object.entries(o.byPlan).map(([plan, n]) => <li key={plan} className="flex justify-between"><span className="capitalize">{plan.replace("_", " ")}</span><span className="font-semibold tabular-nums">{n}</span></li>)}
          </ul>
        </Panel>
      </div>
      <Panel title="Latest activity" action={<a href="#activity" className="text-sm font-semibold text-primary hover:underline">See all</a>}>
        <ConsoleActivity compact />
      </Panel>
    </div>
  );
}


const PAY_LABEL: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", bank: "Bank transfer" };

/** New gift cards wait here until someone other than the issuer confirms the money came in. */
function GiftCardsToConfirm() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["console", "gift-cards-pending"], queryFn: loadPendingGiftCards, refetchInterval: 60_000 });
  const confirm = useMutation({
    mutationFn: confirmGiftCardPayment,
    onSuccess: () => { toast.success("Payment confirmed. The card can be used now."); void qc.invalidateQueries({ queryKey: ["console", "gift-cards-pending"] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't confirm. Try again."),
  });
  if (!q.data?.length) return null;
  return (
    <Panel title={`Gift cards waiting for a payment check (${q.data.length})`}>
      <p className="mb-2 text-sm text-muted-foreground">Confirm only after checking the money reached the restaurant. Until then the card can't be spent.</p>
      <ul className="divide-y divide-border text-sm">
        {q.data.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="min-w-0">
              <span className="font-mono font-semibold">{c.code}</span> · ₹{Number(c.amount).toLocaleString("en-IN")} · {c.outlet}
              <span className="block text-xs text-muted-foreground">{c.buyer ?? "Guest"}{c.phone ? ` · ${c.phone}` : ""} · {PAY_LABEL[c.payMode ?? ""] ?? "Payment not recorded"}{c.payRef ? ` · ref ${c.payRef}` : ""} · {ago(c.issuedAt)}</span>
            </span>
            <Button size="sm" disabled={confirm.isPending}
              onClick={() => { if (window.confirm(`Confirm that ₹${Number(c.amount).toLocaleString("en-IN")} was received for ${c.code}?`)) confirm.mutate(c.id); }}>Confirm payment</Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
