import { useLiveQuery } from "dexie-react-hooks";
import { Ban } from "lucide-react";
import { kotsForBill } from "@/lib/db";
import { cancelledBatches, itemsText } from "@/lib/cancelled-items";
import type { Order } from "@/lib/types";

const time = (at: number) => new Date(at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Under a bill in Orders history: why it was cancelled, and every item taken off after the kitchen had it. */
export function CancelledItems({ order }: { order: Order }) {
  const kots = useLiveQuery(() => kotsForBill(order.uid, order.id), [order.uid, order.id], []);
  const batches = cancelledBatches(kots);
  const voided = order.status === "void";
  if (!voided && !batches.length) return null;
  const onBill = order.lines.filter((l) => l.qty > 0);
  return (
    <div className="mb-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
      {voided ? (
        <>
          <p className="flex items-center gap-1.5 font-semibold text-destructive"><Ban className="size-4" />Bill cancelled{order.cancelledAt ? ` · ${time(order.cancelledAt)}` : ""}{order.closedBy ? ` · by ${order.closedBy}` : ""}</p>
          {order.voidReason ? <p className="mt-0.5 text-xs text-muted-foreground">Reason: {order.voidReason}</p> : null}
          <p className="mt-1.5 text-xs font-semibold">Items on the bill when cancelled</p>
          <p className="text-xs">{onBill.length ? itemsText(onBill) : "None left: every item had been cancelled first (below)."}</p>
        </>
      ) : null}
      {batches.length ? (
        <>
          <p className={`text-xs font-semibold ${voided ? "mt-2" : "flex items-center gap-1.5 text-destructive"}`}>{voided ? null : <Ban className="size-4" />}Items cancelled after the kitchen had them</p>
          <ul className="mt-1 space-y-1">
            {batches.map((b) => (
              <li key={`${b.kotNo}:${b.at}`} className="text-xs"><span className="font-semibold">{b.kotNo || "Cancel KOT"}</span> · {time(b.at)} · {itemsText(b.items)}</li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
