import { useLiveQuery } from "dexie-react-hooks";
import { getDb } from "@/lib/db";
import { getSyncSnapshot } from "@/lib/sync-status";
import { formatINR } from "@/lib/billing";
import { reportOrders } from "@/lib/report-orders";
import { businessDayBounds as dayBounds, businessDateLabel as dateLabel } from "@/lib/business-day";
import type { Order } from "@/lib/types";
import { liveTotals } from "@/lib/live-totals";

/** Today's totals straight from this device's records; re-render whenever any terminal's sync lands. */
export function LiveTotals({ approvedOrders }: { approvedOrders?: Order[] } = {}) {
  const [from, to] = dayBounds(dateLabel());
  const data = useLiveQuery(async () => {
    const [today, running, sync] = await Promise.all([
      approvedOrders ?? reportOrders({ from, to: to - 1 }),
      approvedOrders ? approvedOrders.filter((order) => order.status === "held") : getDb().orders.where("status").equals("held").toArray(),
      getSyncSnapshot(),
    ]);
    return { totals: liveTotals(today, running, from, to), sync };
  }, [from, to, approvedOrders]);
  if (!data) return null;
  const { totals: t, sync } = data;
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
  return (
    <section aria-label="Live totals for today" className="card-elevated overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3 text-xs">
        <span className="flex items-center gap-2 font-semibold uppercase tracking-wider"><span className="size-2 animate-pulse rounded-full bg-success" />Today · live<span className="font-normal normal-case tracking-normal text-muted-foreground">{today}</span></span>
        <span className="text-muted-foreground">
          {sync.lastSyncAt ? `Updated ${new Date(sync.lastSyncAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}` : "Not synced yet"}
          {sync.pendingOrders ? <span className="ml-2 font-semibold text-warning">{sync.pendingOrders} change{sync.pendingOrders === 1 ? "" : "s"} from this device still sending</span> : null}
        </span>
      </div>
      <div className="grid gap-px bg-border sm:grid-cols-2">
        <div className="bg-card px-5 py-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Settled today</div>
          <div className="mt-1 text-3xl font-bold tabular-nums tracking-tight">{formatINR(t.settled, 0)}</div>
          <div className="text-xs text-muted-foreground">{t.bills} bill{t.bills === 1 ? "" : "s"}</div>
        </div>
        <div className="bg-[#fbf1dc] px-5 py-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-warning">Running bills</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">{formatINR(t.running, 0)}</div>
          <div className="text-xs text-muted-foreground">{t.runningCount} open · not paid yet</div>
        </div>
      </div>
    </section>
  );
}
