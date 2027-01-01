import { useState } from "react";
import { Search } from "lucide-react";
import { dayLabel, rupees, type Board } from "@/lib/front-desk/board";
import { deskList, nextSteps, type DeskList } from "@/lib/front-desk/desk";
import { matchesSearch, type GuestLine } from "@/lib/front-desk/live";
import { roomText, STATE } from "@/lib/front-desk/look";
import { cn } from "@/lib/utils";

const EMPTY: Record<DeskList, string> = {
  arrivals: "Nobody arrives today.",
  house: "Nobody is checked in.",
  departures: "Nobody leaves today.",
};
const STEP = { check_in: "Check in", collect: "Collect", check_out: "Check out" };

/** One of the day's lists: a line for each booking, with its next step at the end. */
export function DeskGuests({
  board,
  guests,
  list,
  today,
  open,
}: {
  board: Board;
  guests: GuestLine[];
  list: DeskList;
  today: string;
  open: (booking: number) => void;
}) {
  const [q, setQ] = useState("");
  const rows = deskList(guests, list, today).filter((g) => matchesSearch(g, q));
  return (
    <>
      <label className="relative mb-3 block w-full sm:w-80">
        <span className="sr-only">Find a guest or room</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Guest name or room, like 4A"
          className="h-11 w-full rounded-lg border border-input bg-card pl-9 pr-3 text-sm"
        />
      </label>
      {rows.length ? (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {rows.map((g) => {
            const next = nextSteps(g, today)[0];
            // Somebody staying on can still leave early, from their own card.
            const step = next === "check_out" && g.leaves > today ? undefined : next;
            return (
              <li key={g.booking}>
                <button
                  type="button"
                  onClick={() => open(g.booking)}
                  className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-left text-sm hover:bg-raised md:grid-cols-[1.5fr_1.7fr_1.4fr_6.5rem_7.5rem]"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-base font-bold">{g.guest}</span>
                    <span className="text-xs text-muted-foreground">{g.via}</span>
                  </span>
                  <span className="order-3 col-span-2 md:order-none md:col-span-1">
                    {roomText(board, g.rooms)}
                  </span>
                  <span className="order-4 text-muted-foreground md:order-none">
                    {dayLabel(g.arrives)} to {dayLabel(g.leaves)}
                  </span>
                  <span
                    className={cn(
                      "text-right text-base font-bold tabular-nums",
                      g.balance > 0 ? "text-gold" : "text-success",
                    )}
                  >
                    {g.balance > 0 ? rupees(g.balance) : "Paid"}
                  </span>
                  <span className="order-5 justify-self-end md:order-none">
                    {step ? (
                      <span className="inline-flex h-9 items-center rounded-lg bg-primary px-3.5 font-semibold text-primary-foreground">
                        {STEP[step]}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">{STATE[g.state].label}</span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {q ? "No guest or room matches." : EMPTY[list]}
        </p>
      )}
    </>
  );
}
