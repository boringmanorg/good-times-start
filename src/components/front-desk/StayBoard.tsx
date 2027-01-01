import { Fragment, useEffect, useState } from "react";
import { BedDouble, ChevronLeft, ChevronRight } from "lucide-react";
import { Segmented } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import {
  bars,
  closedNights,
  dayLabel,
  nightsBetween,
  typeName,
  unplaced,
  type Board,
  type Stay,
} from "@/lib/front-desk/board";
import { houseTotals, roomCards } from "@/lib/front-desk/live";
import { STATE } from "@/lib/front-desk/look";
import { cn } from "@/lib/utils";

type Range = 4 | 7 | 14;
const LABEL = "sticky left-0 z-20 w-[6.5rem] shrink-0 border-r border-border sm:w-44";
const NOW = {
  occupied: ["Occupied", "text-[#f5a623]"],
  arriving: ["Arriving", "text-[#8fb2ff]"],
  free: ["Free", "text-success"],
  closed: ["Closed", "text-muted-foreground"],
} as const;
const dayGone = () => ((Date.now() + 5.5 * 3_600_000) % 86_400_000) / 86_400_000;
const plus = (d: string, n: number) =>
  new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);

/** The booking board: rooms down the side, days across, one bar for each stay. */
export function StayBoard({
  board,
  today,
  open,
}: {
  board: Board;
  today: string;
  open: (booking: number) => void;
}) {
  const [range, setRange] = useState<Range>(() =>
    typeof window !== "undefined" && window.innerWidth < 640 ? 4 : 7,
  );
  const [from, setFrom] = useState(0);
  const [gone, setGone] = useState(dayGone);
  useEffect(() => {
    const t = window.setInterval(() => setGone(dayGone()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const size = board.nights.length;
  const first = Math.min(from, Math.max(0, size - range));
  const nights = board.nights.slice(first, first + range);
  const n = nights.length;
  const col = { minWidth: `${n * (range === 14 ? 5 : 6.5)}rem` };
  const todayAt = nights.indexOf(today);
  const house = houseTotals(board).slice(first, first + range);
  const now = new Map(roomCards(board, today).map((r) => [r.code, r.now]));
  const cells = nights.map((d) => (
    <div
      key={d}
      aria-hidden="true"
      className={cn("flex-1 border-r border-border/60", d === today && "bg-white/[0.04]")}
    />
  ));

  const line = (key: string, label: string, code: string, only?: Stay) => {
    const closed = closedNights(board, code, nights);
    const state = now.get(code);
    return (
      <div key={key} className="flex h-11 border-b border-border/60">
        <div className={cn(LABEL, "flex items-center justify-between gap-2 bg-card px-3")}>
          <span className="truncate text-sm font-bold">{label}</span>
          {state ? (
            <span className={cn("hidden text-xs font-semibold sm:inline", NOW[state][1])}>
              {NOW[state][0]}
            </span>
          ) : null}
        </div>
        <div className="relative flex flex-1" style={col}>
          {cells}
          {closed ? (
            <div
              className="absolute inset-y-1.5 left-0 flex items-center rounded-r-full px-3 text-xs text-muted-foreground"
              style={{
                width: `${(closed / n) * 100}%`,
                backgroundImage:
                  "repeating-linear-gradient(135deg, rgb(255 255 255 / 0.07) 0 6px, transparent 6px 12px)",
              }}
            >
              Closed
            </div>
          ) : null}
          {todayAt >= 0 ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 w-0.5 bg-destructive/80"
              style={{ left: `${((todayAt + gone) / n) * 100}%` }}
            />
          ) : null}
          {bars(board, code, nights)
            .filter((b) => !only || b.stay === only)
            .map((b) => (
              <button
                key={`${b.stay.booking}-${b.stay.arrives}`}
                type="button"
                onClick={() => open(b.stay.booking)}
                aria-label={`${b.stay.guest}, ${label}, ${dayLabel(b.stay.arrives)} to ${dayLabel(b.stay.leaves)}, ${STATE[b.stay.state].label}${b.stay.balance > 0 ? ", balance due" : ""}`}
                className={cn(
                  "absolute inset-y-1.5 flex items-center gap-1.5 overflow-hidden whitespace-nowrap px-2.5 text-left text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-ring",
                  STATE[b.stay.state].bar,
                  b.cutLeft ? "border-l-0" : "rounded-l-full",
                  b.cutRight ? "border-r-0" : "rounded-r-full",
                )}
                style={{
                  left: `calc(${(b.start / n) * 100}% + 2px)`,
                  width: `calc(${((b.end - b.start) / n) * 100}% - 4px)`,
                }}
              >
                {b.stay.balance > 0 && b.stay.state !== "out" ? (
                  <span className="shrink-0 rounded-full bg-gold px-1.5 text-[11px] font-bold leading-4 text-gold-foreground">
                    ₹
                  </span>
                ) : null}
                <span className="truncate">{b.stay.guest}</span>
                {range < 14 && b.end - b.start > 0.6 ? (
                  <span className="ml-auto hidden shrink-0 pl-1 text-[11px] font-medium opacity-75 md:inline">
                    {nightsBetween(b.stay.arrives, b.stay.leaves)}N
                  </span>
                ) : null}
              </button>
            ))}
        </div>
      </div>
    );
  };

  return (
    <section
      aria-label="Booking board"
      className="overflow-hidden rounded-xl border border-border bg-card"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-2.5">
        <Button
          variant="secondary"
          size="icon"
          aria-label="Earlier days"
          disabled={first === 0}
          onClick={() => setFrom(Math.max(0, first - range))}
        >
          <ChevronLeft className="size-5" />
        </Button>
        <p className="min-w-36 text-center text-sm font-bold" aria-live="polite">
          {dayLabel(nights[0] ?? today).split(", ")[1]} to{" "}
          {dayLabel(nights[n - 1] ?? today).split(", ")[1]}
        </p>
        <Button
          variant="secondary"
          size="icon"
          aria-label="Later days"
          disabled={first + range >= size}
          onClick={() => setFrom(first + range)}
        >
          <ChevronRight className="size-5" />
        </Button>
        <Button
          variant="secondary"
          disabled={todayAt >= 0}
          onClick={() => setFrom(Math.max(0, board.nights.indexOf(today)))}
        >
          Today
        </Button>
        <ul className="order-last flex w-full flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground lg:order-none lg:ml-4 lg:w-auto">
          {(["in", "due", "out"] as const).map((k) => (
            <li key={k} className="flex items-center gap-1.5">
              <span className={cn("size-2.5 rounded-full", STATE[k].dot)} />
              {STATE[k].label}
            </li>
          ))}
          <li className="flex items-center gap-1.5">
            <span className="rounded-full bg-gold px-1.5 text-[10px] font-bold leading-4 text-gold-foreground">
              ₹
            </span>
            Balance due
          </li>
        </ul>
        <Segmented<Range>
          ariaLabel="Days shown"
          className="ml-auto"
          value={range}
          onChange={setRange}
          options={[
            { value: 4, label: "4 days" },
            { value: 7, label: "1 week" },
            { value: 14, label: "2 weeks" },
          ]}
        />
      </div>
      <div
        className="overflow-auto"
        style={{ maxHeight: "calc(100dvh - 13.5rem)", minHeight: "22rem" }}
        tabIndex={0}
        role="region"
        aria-label="Rooms and days"
      >
        <div className="sticky top-0 z-30 flex border-b border-border bg-card">
          <div className={cn(LABEL, "flex items-center bg-card px-3 text-sm font-bold")}>Room</div>
          <div className="flex flex-1" style={col}>
            {nights.map((d) => {
              const [wd, rest] = dayLabel(d).split(", ");
              return (
                <div
                  key={d}
                  className={cn(
                    "flex-1 border-r border-border/60 py-2 text-center leading-tight",
                    d === today && "bg-primary text-primary-foreground",
                  )}
                >
                  <div className="text-xs opacity-80">{d === today ? "Today" : wd}</div>
                  <div className="text-sm font-bold tabular-nums">{rest}</div>
                </div>
              );
            })}
          </div>
        </div>
        {board.types.map((t) => (
          <Fragment key={t.id}>
            <div className="flex h-8 border-b border-border bg-secondary">
              <div
                className={cn(
                  LABEL,
                  "z-20 flex items-center gap-2 overflow-visible whitespace-nowrap border-r-0 bg-transparent px-3 text-xs font-bold text-primary",
                )}
              >
                <BedDouble className="hidden size-4 shrink-0 sm:block" />
                {typeName(t)}
              </div>
              <div className="flex-1" style={col} />
            </div>
            {t.rooms.map((r) => line(r, r, r))}
            {unplaced(board, t)
              .filter(
                (s) => s.leaves > (nights[0] ?? "") && s.arrives < plus(nights[n - 1] ?? today, 1),
              )
              .map((s) => {
                const k = s.rooms.filter((r) => r === `?${t.name}`).length;
                return line(
                  `x${s.booking}-${s.arrives}`,
                  k > 1 ? `To give (${k})` : "To give",
                  `?${t.name}`,
                  s,
                );
              })}
          </Fragment>
        ))}
        <div className="sticky bottom-0 z-30 flex border-t border-border bg-raised">
          <div className={cn(LABEL, "flex items-center bg-raised px-3 text-sm font-bold")}>
            Free
          </div>
          <div className="flex flex-1" style={col}>
            {house.map((x) => (
              <div
                key={x.night}
                className="flex-1 border-r border-border/60 py-1.5 text-center leading-tight"
              >
                <div
                  className={cn("text-sm font-bold tabular-nums", !x.free && "text-destructive")}
                >
                  {x.free}
                </div>
                <div className="text-[11px] text-muted-foreground tabular-nums">{x.full}% full</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
