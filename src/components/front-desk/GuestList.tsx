import { useState } from "react";
import { Search } from "lucide-react";
import { Segmented } from "@/components/Segmented";
import { dayLabel, rupees, type Board } from "@/lib/front-desk/board";
import {
  guestLines,
  matchesFilter,
  matchesSearch,
  type GuestFilter,
  type GuestLine,
} from "@/lib/front-desk/live";
import { roomText, STATE } from "@/lib/front-desk/look";
import { cn } from "@/lib/utils";
import { StayDialog } from "./StayDialog";

const FILTERS: [GuestFilter, string][] = [
  ["all", "All"],
  ["arriving", "Still to arrive"],
  ["staying", "Staying"],
  ["leaving", "Leaving today"],
  ["left", "Left today"],
  ["upcoming", "Coming days"],
  ["owing", "Balance due"],
];

/** Everybody here now or on the way, found by name or room. */
export function GuestList({ board, today }: { board: Board; today: string }) {
  const [filter, setFilter] = useState<GuestFilter>("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<GuestLine | null>(null);
  const all = guestLines(board, today);
  const rows = all.filter((g) => matchesFilter(g, filter, today) && matchesSearch(g, q));
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Segmented<GuestFilter>
          ariaLabel="Guests shown"
          size="sm"
          value={filter}
          onChange={setFilter}
          options={FILTERS.map(([value, label]) => ({
            value,
            label: `${label} ${all.filter((g) => matchesFilter(g, value, today)).length}`,
          }))}
        />
        <label className="relative w-full sm:ml-auto sm:w-64">
          <span className="sr-only">Find a guest or room</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Guest name or room, like 4A"
            className="h-10 w-full rounded-lg border border-input bg-card pl-9 pr-3 text-sm"
          />
        </label>
      </div>
      {rows.length ? (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {rows.map((g) => (
            <li key={g.booking}>
              <button
                type="button"
                onClick={() => setOpen(g)}
                className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-left text-sm hover:bg-raised md:grid-cols-[1.4fr_1.6fr_1.4fr_7rem_6rem]"
              >
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{g.guest}</span>
                  <span className="text-xs text-muted-foreground">{g.via}</span>
                </span>
                <span className="order-3 col-span-2 text-muted-foreground md:order-none md:col-span-1 md:text-foreground">
                  {roomText(board, g.rooms)}
                </span>
                <span className="order-4 col-span-2 text-muted-foreground md:order-none md:col-span-1">
                  {dayLabel(g.arrives)} to {dayLabel(g.leaves)}
                  <span className="whitespace-nowrap">
                    {" "}
                    ({g.nights} {g.nights === 1 ? "night" : "nights"})
                  </span>
                </span>
                <span className="order-5 text-xs font-semibold md:order-none">
                  {STATE[g.state].label}
                </span>
                <span
                  className={cn(
                    "text-right font-bold tabular-nums",
                    g.balance > 0 ? "text-gold" : "font-medium text-muted-foreground",
                  )}
                >
                  {g.balance > 0 ? rupees(g.balance) : "Nil"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-8 text-center text-sm text-muted-foreground">No guests match.</p>
      )}
      <StayDialog board={board} stay={open} close={() => setOpen(null)} />
    </>
  );
}
