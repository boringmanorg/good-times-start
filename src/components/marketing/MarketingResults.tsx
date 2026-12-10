import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useQuery } from "@tanstack/react-query";
import { Check, ShoppingBag, Users } from "lucide-react";
import { Segmented } from "@/components/Segmented";
import { getDb } from "@/lib/db";
import { loadScans } from "@/lib/marketing-actions";
import { ordersBySourceList, sourceLabel } from "@/lib/marketing-logic";

export function MarketingResults({ restaurantId }: { restaurantId: string }) {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const tables = useLiveQuery(() => getDb().restTables.toArray(), [], []);
  const optedIn = useLiveQuery(async () => (await getDb().customers.toArray()).filter((c) => c.whatsapp?.optIn).length, [], 0);
  const q = useQuery({ queryKey: ["scans", restaurantId, days], queryFn: () => loadScans(restaurantId, days), staleTime: 60_000, networkMode: "always" });
  const rows = useMemo(() => (q.data ? ordersBySourceList(q.data.ordersBySource) : []), [q.data]);
  const totalOrders = rows.reduce((n, r) => n + r.orders, 0);
  const top = Math.max(1, ...rows.map((r) => r.orders));

  return (
    <div className="space-y-6">
      <Segmented ariaLabel="Period" value={days} onChange={setDays} options={[{ value: 7, label: "7 days" }, { value: 30, label: "30 days" }, { value: 90, label: "90 days" }]} />
      {q.isError ? <p className="text-sm text-muted-foreground">{q.error instanceof Error ? q.error.message : "Couldn't load results."}</p> : null}
      {q.data?.offline ? <p className="text-sm text-muted-foreground">Offline: these are the results this terminal last loaded, {new Date(q.data.savedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.</p> : null}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Tile icon={ShoppingBag} label="Guest orders" value={totalOrders} />
        <Tile icon={Check} label="Said yes to WhatsApp" value={q.data?.optIns ?? 0} note="in this period" />
        <Tile icon={Users} label="WhatsApp audience" value={optedIn} note="all time" />
      </div>

      <section>
        <h2 className="text-base font-bold">Which QR codes work</h2>
        <p className="mt-1 text-sm text-muted-foreground">Guest orders placed from each QR code or link. Rejected and cancelled orders are left out.</p>
        {rows.length ? (
          <ul className="mt-3 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {rows.map((r) => (
              <li key={r.source} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 p-3.5 sm:grid-cols-[12rem_1fr_auto]">
                <span className="font-semibold">{sourceLabel(r.source, tables)}</span>
                <span className="order-3 col-span-2 h-2 overflow-hidden rounded-full bg-secondary sm:order-none sm:col-span-1"><span className="block h-full rounded-full bg-primary" style={{ width: `${(r.orders / top) * 100}%` }} /></span>
                <span className="text-right text-sm tabular-nums"><strong>{r.orders}</strong> {r.orders === 1 ? "order" : "orders"}</span>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-muted-foreground">{q.isLoading ? "Loading…" : "No guest orders yet. Print your QR codes from the QR kit."}</p>}
      </section>
    </div>
  );
}

function Tile({ icon: Icon, label, value, note }: { icon: typeof Check; label: string; value: number; note?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Icon className="size-3.5" />{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value.toLocaleString("en-IN")}</p>
      {note ? <p className="text-[11px] text-muted-foreground">{note}</p> : null}
    </div>
  );
}
