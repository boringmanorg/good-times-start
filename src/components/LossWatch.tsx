import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { AlertTriangle, ChevronDown, Download, Eye, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getDb } from "@/lib/db";
import { formatINR } from "@/lib/billing";
import { lossWatch, missingNumbers, type LossAlert, type Severity } from "@/lib/loss-watch";
import type { Range } from "@/lib/report-logic";
import { useRestaurantSettings } from "@/lib/use-settings";
import { downloadXlsx } from "@/lib/xlsx";
import type { Kot, Order } from "@/lib/types";
import { cn } from "@/lib/utils";

const WEEK = 7 * 86_400_000;
const when = (at: number) => new Date(at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const TONE: Record<Severity, { chip: string; label: string }> = {
  high: { chip: "bg-destructive text-destructive-foreground", label: "Check today" },
  medium: { chip: "bg-gold text-gold-foreground", label: "Look at" },
  low: { chip: "bg-secondary text-muted-foreground", label: "For your eye" },
};

/** Everything the rules need beyond the period's bills: their kitchen tickets, split parts, running bills, known numbers. */
const stamp = (orders: Order[], range: Range) => `${range.from}:${range.to}:${orders.length}`;

async function loadExtras(orders: Order[], range: Range) {
  const db = getDb();
  const uids = orders.map((o) => o.uid).filter((u): u is string => !!u);
  const families = new Set([...uids, ...orders.map((o) => o.splitOf).filter((u): u is string => !!u)]);
  const [byBill, inPeriod, near, running, customers] = await Promise.all([
    families.size ? db.kots.where("orderUid").anyOf([...families]).toArray() : Promise.resolve([] as Kot[]),
    db.kots.where("createdAt").between(range.from, range.to, true, true).toArray(),
    db.orders.where("createdAt").between(range.from - WEEK, range.to + WEEK, true, true).toArray(),
    db.orders.where("status").equals("held").toArray(),
    db.customers.toArray(),
  ]);
  const have = new Set(orders.map((o) => o.uid ?? `#${o.id}`));
  const parts = near.filter((o) => !have.has(o.uid ?? `#${o.id}`) && ((o.splitOf && families.has(o.splitOf)) || (o.uid && families.has(o.uid))));
  const gaps = missingNumbers([...orders, ...running].map((o) => o.billNo).filter(Boolean), [], 200);
  const known = gaps.length ? (await db.orders.where("billNo").anyOf(gaps).toArray()).map((o) => o.billNo) : [];
  return {
    // Which bills these extras were worked out for, so a change of period never shows a half-checked list.
    stamp: stamp(orders, range),
    kots: [...new Map([...byBill, ...inPeriod].map((k) => [k.uid ?? `#${k.id}`, k])).values()],
    parts, running, known,
    guestDiscounts: new Map(customers.filter((c) => (c.discountPct ?? 0) > 0).map((c) => [c.id, c.discountPct ?? 0])),
  };
}

function AlertCard({ alert }: { alert: LossAlert }) {
  const [open, setOpen] = useState(alert.severity === "high");
  const [all, setAll] = useState(false);
  const shown = all ? alert.bills : alert.bills.slice(0, 8);
  const tone = TONE[alert.severity];
  return (
    <li className={cn("overflow-hidden rounded-2xl border bg-card", alert.severity === "high" ? "border-destructive/50" : "border-border")}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-left hover:bg-secondary/50">
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-2">
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide", tone.chip)}>{tone.label}</span>
            <span className="text-sm font-semibold">{alert.title}</span>
          </span>
          <span className="mt-1 block text-xs text-muted-foreground">{alert.why}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2 text-right">
          <span><span className="block text-base font-bold tabular-nums">{alert.amount > 0 ? formatINR(alert.amount, 0) : alert.bills.length}</span><span className="block text-[11px] text-muted-foreground">{alert.amount > 0 ? `${alert.bills.length} to check` : "to check"}</span></span>
          <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
        </span>
      </button>
      {open ? <>
        <ul className="divide-y divide-border border-t border-border">
          {shown.map((b) => (
            <li key={b.key} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-4 py-2.5 text-sm">
              <span className="min-w-0"><span className="font-semibold">{b.billNo}</span>{b.where ? <span className="ml-2 text-muted-foreground">{b.where}</span> : null}</span>
              <span className="text-right font-semibold tabular-nums">{b.amount > 0 ? formatINR(b.amount, 0) : ""}</span>
              <span className="col-span-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">{b.note}</span>
              {alert.rule !== "missing_numbers" && alert.rule !== "staff_pattern" ? <span className="col-span-2 text-xs text-muted-foreground">{when(b.at)} · {b.who}</span> : null}
            </li>
          ))}
        </ul>
        {alert.bills.length > shown.length ? <button type="button" onClick={() => setAll(true)} className="w-full border-t border-border py-2 text-xs font-semibold text-primary hover:bg-secondary/50">Show all {alert.bills.length}</button> : null}
      </> : null}
    </li>
  );
}

/** Owner and manager only: bills worth a second look in the chosen period, and how each login compares. */
export function LossWatch({ orders, range, file }: { orders: Order[]; range: Range; file: string }) {
  const settings = useRestaurantSettings();
  const extras = useLiveQuery(() => loadExtras(orders, range), [range.from, range.to, orders.length]);
  if (!extras || extras.stamp !== stamp(orders, range)) return <p className="py-10 text-center text-sm text-muted-foreground">Checking the bills…</p>;
  const w = lossWatch({
    orders: orders.filter((o) => o.status !== "held"), kots: extras.kots, parts: extras.parts, running: extras.running,
    knownNumbers: extras.known, guestDiscounts: extras.guestDiscounts, range,
    ...(settings.staffDiscountLimit !== undefined ? { discountLimit: settings.staffDiscountLimit } : {}),
  });
  const head = w.level === "act" ? { icon: AlertTriangle, text: "Needs your attention", note: "Start with the bills marked Check today.", tone: "border-destructive/50 bg-destructive/10 text-destructive" }
    : w.level === "watch" ? { icon: Eye, text: "A few things to look at", note: "Nothing urgent. Go through the list when the counter is quiet.", tone: "border-gold/60 bg-gold/10 text-warning" }
    : { icon: ShieldCheck, text: "Nothing unusual in this period", note: "No cancelled, discounted or unpaid bills stand out.", tone: "border-success/40 bg-success/10 text-success" };
  const exportIt = () => downloadXlsx(`loss-watch-${file}`, [
    { name: "Bills to check", title: `${settings.name} — Loss watch`, columns: [{ header: "Level" }, { header: "What" }, { header: "Bill" }, { header: "Table" }, { header: "When" }, { header: "Login" }, { header: "Amount", format: "inr" }, { header: "Detail" }],
      rows: w.alerts.flatMap((a) => a.bills.map((b) => [TONE[a.severity].label, a.title, b.billNo, b.where, when(b.at), b.who, b.amount, b.note])) },
    { name: "By login", title: "Each login in this period", columns: [{ header: "Login" }, { header: "Bills" }, { header: "Sales", format: "inr" }, { header: "Cancelled" }, { header: "Cancelled value", format: "inr" }, { header: "Discounted" }, { header: "Discount given", format: "inr" }, { header: "No payment (NC)" }, { header: "Corrections" }, { header: "Cash share %" }, { header: "Stands out" }],
      rows: w.staff.map((s) => [s.name, s.bills, s.net, s.voids, s.voidValue, s.discounted, s.discountValue, s.complimentary, s.corrections, s.cashShare === null ? "" : Math.round(s.cashShare * 100), s.flags.join("; ")]) },
  ], { title: `${settings.name} loss watch` });

  return (
    <div className="space-y-4">
      <div className={cn("grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-2xl border p-4 sm:flex", head.tone)}>
        <head.icon className="size-6 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold">{head.text}</p>
          <p className="text-sm text-foreground/80">{head.note}</p>
        </div>
        {w.alerts.length ? <Button variant="outline" size="sm" className="col-span-2 text-foreground" onClick={exportIt}><Download />Excel</Button> : null}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([["Value to check", formatINR(w.toCheck, 0), "Behind the first two levels"], ["Check today", String(w.high), "Cancelled after paying or printing, missing numbers"], ["Look at", String(w.medium), "Discounts, no-payment bills, kitchen mismatches"], ["Logins that stand out", String(w.staff.filter((s) => s.flags.length).length), "Compared with everyone else"]] as const).map(([label, value, note]) => (
          <div key={label} className="card-elevated p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
            <div className="mt-1 text-xs text-muted-foreground">{note}</div>
          </div>
        ))}
      </div>
      {w.alerts.length ? <ul className="space-y-3">{w.alerts.map((a) => <AlertCard key={a.rule} alert={a} />)}</ul> : null}
      {w.staff.length ? (
        <section className="card-elevated p-4">
          <h2 className="text-sm font-semibold">Each login in this period</h2>
          <p className="mb-3 text-xs text-muted-foreground">Who closed the bills. A high cash share by itself means nothing; read it beside cancellations and discounts.</p>
          <ul className="divide-y divide-border">
            {w.staff.map((s) => (
              <li key={s.name} className="py-3">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
                  <span className="truncate text-sm font-semibold">{s.name}</span>
                  <span className="text-sm font-semibold tabular-nums">{formatINR(s.net, 0)}<span className="ml-1.5 text-xs font-normal text-muted-foreground">{s.bills} {s.bills === 1 ? "bill" : "bills"}</span></span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Cancelled {s.voids}{s.voidValue ? ` (${formatINR(s.voidValue, 0)})` : ""} · Discounted {s.discounted}{s.discountValue ? ` (${formatINR(s.discountValue, 0)})` : ""} · No payment {s.complimentary} · Corrections {s.corrections}{s.cashShare !== null ? ` · Cash ${Math.round(s.cashShare * 100)}%` : ""}
                </p>
                {s.flags.map((f) => <p key={f} className="mt-1 flex items-start gap-1.5 text-xs font-semibold text-warning"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" />{f}</p>)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <p className="text-xs text-muted-foreground">Loss watch reads the bills and kitchen tickets on this device. It points at bills to check and never changes one. Sync every terminal first for a complete picture.</p>
    </div>
  );
}
