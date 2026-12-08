import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { AlertTriangle, Info, Plus, Sparkles } from "lucide-react";
import { getDb } from "@/lib/db";
import { formatINR } from "@/lib/billing";
import { pairIndex, settleChecks, suggestDishes } from "@/lib/billing-brain";
import type { CartLine, MenuItem } from "@/lib/types";
import { cn } from "@/lib/utils";

const HISTORY_DAYS = 60;

/**
 * On the bill, above the totals: what guests usually add to these dishes (one tap adds it), and
 * anything worth a glance before settling. It only advises; it never blocks or changes a bill.
 */
export function BillBrain({ lines, menu, discountPct, guestDiscount, discountLimit, removedQty, onPick }: {
  lines: CartLine[];
  menu: MenuItem[];
  discountPct: number;
  guestDiscount: number;
  discountLimit: number;
  removedQty: number;
  onPick: (item: MenuItem) => void;
}) {
  const history = useLiveQuery(() => getDb().orders.where("settledAt").above(Date.now() - HISTORY_DAYS * 86_400_000).toArray(), [], []);
  const index = useMemo(() => pairIndex(history), [history]);
  const suggestions = useMemo(() => suggestDishes(index, lines, menu), [index, lines, menu]);
  const checks = settleChecks({ lines, discountPct, guestDiscount, discountLimit, removedQty });
  if (!suggestions.length && !checks.length) return null;
  return (
    <div className="mb-2 space-y-1.5">
      {suggestions.length ? (
        <div role="group" aria-label="Often ordered with this" className="flex items-center gap-1.5">
          <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-muted-foreground"><Sparkles className="size-3.5 text-primary" />Goes with</span>
          <div className="no-scrollbar flex min-w-0 gap-1.5 overflow-x-auto">
            {suggestions.map((s) => (
              <button key={s.item.id} type="button" onClick={() => onPick(s.item)} title={`Often ordered with ${s.because}`}
                className="flex shrink-0 items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-semibold hover:bg-secondary">
                <Plus className="size-3 text-primary" />{s.item.name}<span className="font-normal text-muted-foreground">{formatINR(s.item.price, 0)}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {checks.length ? (
        <ul aria-label="Before you settle" className="space-y-1">
          {checks.map((c) => (
            <li key={c.id} className={cn("flex items-start gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium", c.tone === "warn" ? "bg-gold/10 text-warning" : "bg-secondary text-muted-foreground")}>
              {c.tone === "warn" ? <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> : <Info className="mt-0.5 size-3.5 shrink-0" />}<span>{c.text}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
