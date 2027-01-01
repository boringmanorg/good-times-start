import { Fragment, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Segmented } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import {
  bars,
  closedNights,
  dayLabel,
  typeName,
  unplaced,
  type Board,
  type Stay,
} from "@/lib/front-desk/board";
import { houseTotals, roomCards } from "@/lib/front-desk/live";
import { STATE } from "@/lib/front-desk/look";
import { cn } from "@/lib/utils";
import { StayDialog } from "./StayDialog";

type Range = 4 | 7 | 14;
const NOW = {
  occupied: "bg-primary",
  arriving: "bg-gold",
  free: "bg-success",
  closed: "bg-muted-foreground",
};
const NOW_TEXT = {
  occupied: "Occupied",
  arriving: "Arriving today",
  free: "Free now",
  closed: "Closed",
};
const LABEL = "sticky left-0 z-20 w-24 shrink-0 border-r border-border sm:w-36";
/** How far today has gone, 0 to 1, by the clock in India. */
const dayGone = () => ((Date.now() + 5.5 * 3_600_000) % 86_400_000) / 86_400_000;

/** Every room and bed against the nights the board covers, with the free count on each type's line. */
export function RoomCalendar({ board, today }: { board: Board; today: string }) {
  const [open, setOpen] = useState<Stay | null>(null);
  const [range, setRange] = useState<Range>(() =>
    typeof window !== "undefined" && window.innerWidth < 640 ? 4 : 14,
  );
  const [from, setFrom] = useState(0);
  const [gone, setGone] = useState(dayGone);
  useEffect(() => {
    const t = window.setInterval(() => setGone(dayGone()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const first = Math.min(from, Math.max(0, board.nights.length - range));
  const nights = board.nights.slice(first, first + range);
  const n = nights.length;
  const col = { minWidth: `${n * (range === 14 ? 4.75 : 5.5)}rem` };
  const todayAt = nights.indexOf(today);
  const house = houseTotals(board).slice(first, first + range);
  const now = new Map(roomCards(board, today).map((r) => [r.code, r.now]));
  const line = (key: string, label: string, code: string, only?: Stay) => {
    const closed = closedNights(board, code, nights);
    return (
      <div key={key} className="flex h-8 border-b border-border/60">
        <div
          className={cn(LABEL, "flex items-center gap-2 bg-card px-3 text-[13px] font-semibold")}
        >
          {now.has(code) ? (
            <span
              role="img"
              aria-label={NOW_TEXT[now.get(code)!]}
              title={NOW_TEXT[now.get(code)!]}
              className={cn("size-2 shrink-0 rounded-full", NOW[now.get(code)!])}
            />
          ) : null}
          <span className="truncate">{label}</span>
        </div>
        <div className="relative flex flex-1" style={col}>
          {nights.map((d) => (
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
          {todayAt >= 0 ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 w-px bg-destructive"
              style={{ left: `${((todayAt + gone) / n) * 100}%` }}
            />
          ) : null}
          {bars(board, code, nights)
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
                {range < 14 && b.end - b.start > 0.6 ? (
                  <span className="ml-auto hidden shrink-0 pl-1 text-[11px] sm:inline font-medium opacity-80">
                    {b.stay.via}
                  </span>
                ) : null}
              </button>
            ))}
        </div>
      </div>
    );
  };
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented<Range>
          ariaLabel="Nights shown"
          size="sm"
          value={range}
          onChange={setRange}
          options={[
            { value: 4, label: "4 days" },
            { value: 7, label: "1 week" },
            { value: 14, label: "2 weeks" },
          ]}
        />
        {range < board.nights.length ? (
          <div className="flex items-center gap-1">
            <Button
              variant="secondary"
              size="icon"
              aria-label="Earlier nights"
              disabled={first === 0}
              onClick={() => setFrom(Math.max(0, first - range))}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              variant="secondary"
              size="icon"
              aria-label="Later nights"
              disabled={first + range >= board.nights.length}
              onClick={() => setFrom(first + range)}
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        ) : null}
        <p className="text-sm text-muted-foreground">
          {dayLabel(nights[0] ?? today)} to {dayLabel(nights[n - 1] ?? today)}
        </p>
      </div>
      <div
        className="overflow-auto rounded-xl border border-border bg-card"
        style={{ maxHeight: "calc(100dvh - 12rem)", minHeight: "20rem" }}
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
            {nights.map((d) => {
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
                {t.free.slice(first, first + range).map((f, i) => (
                  <div
                    key={nights[i]}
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
            {unplaced(board, t)
              .filter((s) => s.leaves > (nights[0] ?? "") && s.arrives <= (nights[n - 1] ?? ""))
              .map((s) => {
                const k = s.rooms.filter((r) => r === `?${t.name}`).length;
                return line(
                  `x${s.booking}-${s.arrives}`,
                  k > 1 ? `No bed yet ×${k}` : t.sold === "bed" ? "No bed yet" : "No room yet",
                  `?${t.name}`,
                  s,
                );
              })}
          </Fragment>
        ))}
        {(
          [
            ["Free", (x: (typeof house)[number]) => String(x.free)],
            ["Full", (x: (typeof house)[number]) => `${x.full}%`],
          ] as const
        ).map(([label, text], k) => (
          <div
            key={label}
            className={cn(
              "sticky z-30 flex h-8 border-t border-border bg-raised",
              k ? "bottom-0" : "bottom-[31px]",
            )}
          >
            <div className={cn(LABEL, "flex items-center bg-raised px-3 text-xs font-bold")}>
              {label}
            </div>
            <div className="flex flex-1" style={col}>
              {house.map((x) => (
                <div
                  key={x.night}
                  className="flex flex-1 items-center justify-center border-r border-border/50 text-[13px] font-bold tabular-nums"
                >
                  {text(x)}
                </div>
              ))}
            </div>
          </div>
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
        {(["occupied", "arriving", "free", "closed"] as const).map((k) => (
          <li key={k} className="flex items-center gap-2">
            <span className={cn("size-2 rounded-full", NOW[k])} />
            {NOW_TEXT[k]}
          </li>
        ))}
      </ul>
      <StayDialog board={board} stay={open} close={() => setOpen(null)} />
    </>
  );
}
