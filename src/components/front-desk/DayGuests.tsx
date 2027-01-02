import { LogIn, LogOut } from "lucide-react";
import { clockTime, dayLabel, rupees, type Board, viaLabel } from "@/lib/front-desk/board";
import { CHECK_IN_FROM, CHECK_OUT_BY } from "@/lib/front-desk/desk";
import { dayGuests, type Booking } from "@/lib/front-desk/live";
import { roomText, STATE } from "@/lib/front-desk/look";
import { cn } from "@/lib/utils";

/** A day's check-outs and check-ins side by side. */
export function DayGuests({
  board,
  day,
  open,
}: {
  board: Board;
  day: string;
  open: (booking: number) => void;
}) {
  const g = dayGuests(board, day);
  const list = (kind: "out" | "in", rows: Booking[]) => {
    const Icon = kind === "out" ? LogOut : LogIn;
    return (
      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <header className="dark flex items-center gap-2.5 bg-background px-4 py-3 text-foreground">
          <Icon className="size-5 text-primary" />
          <h2 className="text-base font-bold">{kind === "out" ? "Check-outs" : "Check-ins"}</h2>
          <span className="text-sm text-muted-foreground">
            {kind === "out" ? `by ${CHECK_OUT_BY}` : `from ${CHECK_IN_FROM}`}
          </span>
          <span className="ml-auto text-xl font-bold tabular-nums text-primary">{rows.length}</span>
        </header>
        {rows.length ? (
          <ul className="divide-y divide-border">
            {rows.map((b) => {
              const part =
                kind === "out"
                  ? b.parts.filter((p) => p.leaves === day)
                  : b.parts.filter((p) => p.arrives === day);
              const done = kind === "out" ? b.state === "out" : b.state !== "due";
              return (
                <li key={b.booking}>
                  <button
                    type="button"
                    onClick={() => open(b.booking)}
                    className="grid w-full grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 px-4 py-3 text-left text-sm hover:bg-secondary/60"
                  >
                    <span
                      className={cn(
                        "truncate text-base font-bold",
                        done && "text-muted-foreground",
                      )}
                    >
                      {b.guest}
                    </span>
                    <span
                      className={cn(
                        "text-right text-base font-bold tabular-nums",
                        b.balance > 0 ? "text-gold" : "text-success",
                      )}
                    >
                      {b.balance > 0 ? rupees(b.balance) : "Paid"}
                    </span>
                    <span>
                      {roomText(
                        board,
                        part.flatMap((p) => p.rooms),
                      )}
                    </span>
                    <span className="flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
                      <span className={cn("size-2 rounded-full", STATE[b.state].dot)} />
                      {STATE[b.state].label}
                      {kind === "in" && b.state === "in" && b.inAt
                        ? `, ${clockTime(b.inAt)}`
                        : null}
                      {kind === "out" && b.state === "out" && b.outAt
                        ? `, ${clockTime(b.outAt)}`
                        : null}
                    </span>
                    <span className="col-span-2 text-xs text-muted-foreground">
                      {kind === "out"
                        ? `Came ${dayLabel(b.arrives)}`
                        : `Until ${dayLabel(b.leaves)}`}
                      , {viaLabel(b.via)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">
            {kind === "out" ? "No check-outs this day." : "No check-ins this day."}
          </p>
        )}
      </section>
    );
  };
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {list("out", g.out)}
      {list("in", g.in)}
    </div>
  );
}
