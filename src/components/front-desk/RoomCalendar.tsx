import { Fragment, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  bars,
  closedNights,
  dayLabel,
  nightsBetween,
  placeText,
  places,
  rupees,
  typeName,
  unplaced,
  type Board,
  type Stay,
} from "@/lib/front-desk/board";
import { cn } from "@/lib/utils";

const STATE: Record<Stay["state"], { label: string; bar: string }> = {
  in: { label: "Checked in", bar: "bg-primary text-primary-foreground" },
  due: { label: "Booked", bar: "border border-primary/70 bg-primary-tint text-foreground" },
  out: { label: "Checked out", bar: "bg-secondary text-muted-foreground" },
};
const LABEL = "sticky left-0 z-20 w-24 shrink-0 border-r border-border sm:w-32";

/** Every room and bed against the nights the board covers, with the free count on each type's line. */
export function RoomCalendar({ board, today }: { board: Board; today: string }) {
  const [open, setOpen] = useState<Stay | null>(null);
  const n = board.nights.length;
  const col = { minWidth: `${n * 4.75}rem` };
  const line = (key: string, label: string, code: string, only?: Stay) => {
    const closed = closedNights(board, code);
    return (
      <div key={key} className="flex h-8 border-b border-border/60">
        <div className={cn(LABEL, "flex items-center bg-card px-3 text-[13px] font-semibold")}>
          {label}
        </div>
        <div className="relative flex flex-1" style={col}>
          {board.nights.map((d) => (
            <div
              key={d}
              aria-hidden="true"
              className={cn("flex-1 border-r border-border/50", d === today && "bg-primary/5")}
            />
          ))}
          {closed ? (
            <div
              className="absolute inset-y-1 left-0 flex items-center rounded-r-md bg-secondary/70 px-2 text-[11px] text-muted-foreground"
              style={{ width: `${(closed / n) * 100}%` }}
            >
              Closed
            </div>
          ) : null}
          {bars(board, code)
            .filter((b) => !only || b.stay === only)
            .map((b) => (
              <button
                key={`${b.stay.booking}-${b.stay.arrives}`}
                type="button"
                onClick={() => setOpen(b.stay)}
                aria-label={`${b.stay.guest}, ${label}, ${dayLabel(b.stay.arrives)} to ${dayLabel(b.stay.leaves)}, ${STATE[b.stay.state].label}`}
                className={cn(
                  "absolute inset-y-1 flex items-center gap-1 overflow-hidden whitespace-nowrap px-2 text-left text-xs font-semibold focus-visible:outline-2 focus-visible:outline-ring",
                  STATE[b.stay.state].bar,
                  !b.cutLeft && "rounded-l-md",
                  !b.cutRight && "rounded-r-md",
                )}
                style={{
                  left: `calc(${(b.start / n) * 100}% + 1px)`,
                  width: `calc(${((b.end - b.start) / n) * 100}% - 2px)`,
                }}
              >
                {b.stay.balance > 0 ? (
                  <span
                    aria-hidden="true"
                    className="size-1.5 shrink-0 rounded-full bg-gold ring-1 ring-black/40"
                  />
                ) : null}
                <span className="truncate">{b.stay.guest}</span>
              </button>
            ))}
        </div>
      </div>
    );
  };
  return (
    <>
      <div
        className="overflow-auto rounded-xl border border-border bg-card"
        style={{ maxHeight: "calc(100dvh - 15rem)", minHeight: "20rem" }}
        tabIndex={0}
        role="region"
        aria-label="Room calendar"
      >
        <div className="sticky top-0 z-30 flex border-b border-border bg-card">
          <div
            className={cn(LABEL, "flex items-end bg-card px-3 py-2 text-xs text-muted-foreground")}
          >
            Room
          </div>
          <div className="flex flex-1" style={col}>
            {board.nights.map((d) => {
              const [wd, rest] = dayLabel(d).split(", ");
              return (
                <div
                  key={d}
                  className={cn(
                    "flex-1 border-r border-border/50 py-1.5 text-center leading-tight",
                    d === today && "bg-primary text-primary-foreground",
                  )}
                >
                  <div className="text-[11px] opacity-80">{d === today ? "Today" : wd}</div>
                  <div className="text-[13px] font-semibold tabular-nums">{rest}</div>
                </div>
              );
            })}
          </div>
        </div>
        {board.types.map((t) => (
          <Fragment key={t.id}>
            <div className="flex border-b border-border bg-secondary">
              <div
                className={cn(
                  LABEL,
                  "flex min-h-9 items-center bg-secondary px-3 py-1 text-xs font-bold leading-tight text-primary",
                )}
              >
                {typeName(t)}
              </div>
              <div className="flex flex-1" style={col}>
                {t.free.map((f, i) => (
                  <div
                    key={board.nights[i]}
                    className={cn(
                      "flex flex-1 items-center justify-center border-r border-border/50 text-xs font-semibold tabular-nums",
                      f ? "text-foreground" : "text-destructive",
                    )}
                  >
                    {f === null ? "–" : f ? `${f} free` : "Full"}
                  </div>
                ))}
              </div>
            </div>
            {t.rooms.map((r) => line(r, r, r))}
            {unplaced(board, t).map((s) => line(`x${s.booking}`, "No room yet", `?${t.name}`, s))}
          </Fragment>
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        {(["in", "due", "out"] as const).map((k) => (
          <li key={k} className="flex items-center gap-2">
            <span className={cn("h-3 w-6 rounded", STATE[k].bar)} />
            {STATE[k].label}
          </li>
        ))}
        <li className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-gold" />
          Balance to collect
        </li>
      </ul>
      <Dialog
        open={!!open}
        onOpenChange={(v) => {
          if (!v) setOpen(null);
        }}
      >
        <DialogContent className="max-w-sm">
          {open ? (
            <>
              <DialogTitle>{open.guest}</DialogTitle>
              <dl className="space-y-2 text-sm">
                {(
                  [
                    ["Room", places(board, open.rooms).map(placeText).join("; ")],
                    ["Check-in", dayLabel(open.arrives)],
                    ["Check-out", dayLabel(open.leaves)],
                    ["Nights", String(nightsBetween(open.arrives, open.leaves))],
                    ["Booked through", open.via],
                    ["Status", STATE[open.state].label],
                    ["Balance", rupees(open.balance)],
                  ] as const
                ).map(([k, v]) => (
                  <div
                    key={k}
                    className="flex justify-between gap-4 border-b border-border/60 pb-2 last:border-0"
                  >
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd
                      className={cn(
                        "text-right font-semibold",
                        k === "Balance" && open.balance > 0 && "text-gold",
                      )}
                    >
                      {v}
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
