import { useState } from "react";
import { dayLabel, rupees, typeName, type Board } from "@/lib/front-desk/board";
import { houseTotals, takenOn } from "@/lib/front-desk/live";
import { cn } from "@/lib/utils";

/** How full the house is each night; a night opens into its room types and prices. */
export function Availability({ board, today }: { board: Board; today: string }) {
  const nights = houseTotals(board);
  const [picked, setPicked] = useState<string | null>(null);
  const night =
    picked && board.nights.includes(picked)
      ? picked
      : (board.nights.find((n) => n >= today) ?? board.nights[0]!);
  const i = board.nights.indexOf(night);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_26rem]">
      <ul className="grid grid-cols-2 content-start gap-2 sm:grid-cols-4 xl:grid-cols-7">
        {nights.map((n) => (
          <li key={n.night}>
            <button
              type="button"
              aria-pressed={n.night === night}
              onClick={() => setPicked(n.night)}
              className={cn(
                "w-full rounded-xl border bg-card p-3 text-left hover:bg-raised",
                n.night === night ? "border-primary" : "border-border",
              )}
            >
              <span className="text-xs text-muted-foreground">
                {n.night === today ? "Today" : dayLabel(n.night)}
              </span>
              <span className="mt-1 block text-lg font-bold tabular-nums">{n.free} free</span>
              <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-secondary">
                <span
                  className="block h-full rounded-full bg-primary"
                  style={{ width: `${Math.min(100, n.full)}%` }}
                />
              </span>
              <span className="mt-1 block text-xs text-muted-foreground tabular-nums">
                {n.taken} taken, {n.full}% full
              </span>
            </button>
          </li>
        ))}
      </ul>
      <section className="self-start rounded-xl border border-border bg-card p-4">
        <h2 className="mb-2 text-sm font-bold text-primary">{dayLabel(night, "long")}</h2>
        <table className="w-full text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="py-1.5 text-left font-medium">Room type</th>
              <th className="px-2 text-right font-medium">Taken</th>
              <th className="px-2 text-right font-medium">Free</th>
              <th className="text-right font-medium">From</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {board.types.map((t) => (
              <tr key={t.id} className="border-t border-border/60">
                <td className="py-2 pr-2">{typeName(t)}</td>
                <td className="px-2 text-right">{takenOn(board, t, night)}</td>
                <td className={cn("px-2 text-right font-bold", !t.free[i] && "text-destructive")}>
                  {t.free[i] ?? "–"}
                </td>
                <td className="text-right">{t.price[i] ? rupees(t.price[i]!) : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-muted-foreground">
          Prices are from the morning's full update. ZimmerStack may have changed them since.
        </p>
      </section>
    </div>
  );
}
