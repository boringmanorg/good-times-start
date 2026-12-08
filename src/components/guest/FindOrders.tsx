import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, type FormEvent } from "react";
import { Receipt, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatINR } from "@/lib/billing";
import { GUEST_STATUS_LABEL } from "@/lib/guest-order-logic";
import { HELPDESK_EMAIL, LOOKUP_DAYS, isLiveOrder, lookupDays, lookupPhone, lookupProblem, olderBillsNote, type FoundOrder } from "@/lib/guest-lookup-logic";
import { supabase } from "@/lib/supabase-app";

/**
 * Guests find their orders with their mobile number and the date (guest-lookup-logic.ts): live
 * status for today's, details for the last 7 days. No account and nothing is stored on the phone.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (fn: string, args: Record<string, unknown>) => (supabase as any).rpc(fn, args) as Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
const field = "mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 text-base outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

export function FindOrders({ slug, onBack }: { slug: string; onBack: () => void }) {
  const days = useMemo(() => lookupDays(Date.now()), []);
  const [phone, setPhone] = useState("");
  const [day, setDay] = useState(days[0]?.value ?? "");
  const [asked, setAsked] = useState<{ phone: string; day: string } | null>(null);
  const [message, setMessage] = useState("");

  const found = useQuery({
    queryKey: ["guest-lookup", slug, asked?.phone, asked?.day],
    enabled: asked !== null,
    queryFn: async (): Promise<FoundOrder[]> => {
      const { data, error } = await rpc("guest_orders_lookup", { _slug: slug, _phone: asked!.phone, _day: asked!.day });
      if (error) throw new Error(error.code === "PGRST202" ? "soon" : "failed");
      const r = data as { orders?: FoundOrder[]; error?: string } | null;
      if (r?.error === "too_old") throw new Error("old");
      if (!r?.orders) throw new Error("failed");
      return r.orders;
    },
    retry: false,
    // Today's orders that are still moving refresh by themselves; no faster than 20 s.
    refetchInterval: (q) => ((q.state.data as FoundOrder[] | undefined)?.some((o) => isLiveOrder(o.status)) ? 20_000 : false),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problem = lookupProblem(phone, day, Date.now());
    setMessage(problem ?? "");
    if (!problem) setAsked({ phone: lookupPhone(phone)!, day });
  };
  const failure = found.error instanceof Error ? found.error.message : "";
  const dayLabel = days.find((d) => d.value === asked?.day)?.label.toLowerCase() ?? "that day";

  return (
    <section className="px-5 pt-6">
      <h2 className="flex items-center gap-2 text-2xl"><Receipt className="size-5 text-primary" />Find my order</h2>
      <p className="mt-1 text-sm text-muted-foreground">Type the mobile number you ordered with and choose the date. Orders show here for {LOOKUP_DAYS} days.</p>
      <form onSubmit={submit} className="mt-4 grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="text-sm font-medium">Mobile number
          <input type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={16} required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10 digits" className={field} />
        </label>
        <label className="text-sm font-medium">Date of order
          <select value={day} onChange={(e) => setDay(e.target.value)} className={field}>
            {days.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </label>
        <Button type="submit" className="h-11" disabled={found.isFetching && asked !== null}><Search />{found.isFetching ? "Looking…" : "Find"}</Button>
      </form>
      {message ? <p role="alert" className="mt-3 text-sm text-destructive">{message}</p> : null}
      {failure === "soon" ? <p role="alert" className="mt-3 text-sm text-destructive">Order lookup isn&apos;t switched on yet. Please ask the staff.</p> : null}
      {failure === "old" ? <p role="alert" className="mt-3 text-sm text-destructive">{olderBillsNote()}</p> : null}
      {failure === "failed" ? <p role="alert" className="mt-3 text-sm text-destructive">Couldn&apos;t look that up. Check your internet connection and try again.</p> : null}

      {found.data && !found.isError ? (
        found.data.length === 0
          ? <p role="status" className="mt-4 rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">No order found for that number {dayLabel}. Check the number and the date, or ask the staff.</p>
          : <ul className="mt-4 space-y-3" aria-label="Your orders">
            {found.data.map((o) => {
              const ended = o.status === "rejected" || o.status === "cancelled";
              const bill = o.bill && o.bill.status === "settled" ? o.bill : null;
              return (
                <li key={o.code + o.createdAt} className="rounded-2xl border border-border bg-card p-4">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-bold">{o.qrNo ? `QR/${String(o.qrNo).padStart(4, "0")}` : o.code}{o.billNo ? <span className="font-sans font-medium text-muted-foreground"> · Bill {o.billNo}</span> : null}</p>
                      <p className="text-xs text-muted-foreground">{timeOf(o.createdAt)}{o.tableLabel ? ` · ${o.tableLabel}` : ""}</p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${ended ? "bg-destructive/15 text-destructive" : isLiveOrder(o.status) ? "bg-gold/15 text-warning" : "bg-success/15 text-success"}`}>{GUEST_STATUS_LABEL[o.status] ?? o.status}</span>
                  </div>
                  {o.reason && ended ? <p className="mt-1 text-sm text-muted-foreground">{o.reason}</p> : null}
                  <ul className="mt-3 divide-y divide-dashed divide-border text-sm">
                    {o.lines.map((l, i) => (
                      <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-1.5">
                        <span className="min-w-0">{l.qty} × {l.name}</span>
                        <span className="tabular-nums">{formatINR(l.price * l.qty, 0)}</span>
                      </li>
                    ))}
                  </ul>
                  <dl className="mt-2 space-y-0.5 border-t border-border pt-2 text-sm">
                    {bill ? <>
                      {bill.discountAmt ? <Row k="Discount" v={`−${formatINR(bill.discountAmt, 2)}`} /> : null}
                      {(bill.cgst ?? 0) + (bill.sgst ?? 0) > 0 ? <Row k="GST" v={formatINR((bill.cgst ?? 0) + (bill.sgst ?? 0), 2)} /> : null}
                      {bill.roundOff ? <Row k="Round off" v={formatINR(bill.roundOff, 2)} /> : null}
                      <Row k="Bill total (paid)" v={formatINR(bill.total ?? 0, 0)} strong />
                    </> : <Row k="Items total" v={formatINR(o.subtotal, 0)} strong />}
                  </dl>
                  {!bill && !ended ? <p className="mt-1 text-xs text-muted-foreground">Taxes and charges, if any, are added on the final bill.</p> : null}
                </li>
              );
            })}
          </ul>
      ) : null}

      <p className="mt-5 text-xs text-muted-foreground">Need a bill older than {LOOKUP_DAYS} days? Write to <a className="font-semibold text-primary underline" href={`mailto:${HELPDESK_EMAIL}`}>{HELPDESK_EMAIL}</a> with your mobile number and the date.</p>
      <Button variant="outline" className="mt-4" onClick={onBack}>Back to the menu</Button>
    </section>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return <div className={`grid grid-cols-[minmax(0,1fr)_auto] gap-3 ${strong ? "font-bold" : "text-muted-foreground"}`}><dt>{k}</dt><dd className="tabular-nums">{v}</dd></div>;
}
