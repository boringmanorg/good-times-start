import { Fragment } from "react";
import { BedDouble } from "lucide-react";
import {
  addDays,
  bars,
  closedSpan,
  dayLabel,
  nightsBetween,
  typeName,
  unplaced,
  type Board,
  type Stay,
} from "@/lib/front-desk/board";
import { roomsNow } from "@/lib/front-desk/live";
import { STATE } from "@/lib/front-desk/look";
import { cn } from "@/lib/utils";
import { DayBar } from "./DayBar";

/** Always four days (owner, 1 Jan 2027); the arrows and the date move them. */
export const DAYS = 4;
const LABEL = "w-[4.75rem] shrink-0 border-r border-border sm:w-44";
const NOW = {
  occupied: ["Occupied", "text-[#8a5200]"],
  arriving: ["Arriving", "text-[#2b56bd]"],
  free: ["Free", "text-success"],
  closed: ["Closed", "text-muted-foreground"],
} as const;

/** The booking board: rooms down the side, four days across, each stay under the nights it is for. */
export function StayBoard({
  board,
  from,
  setFrom,
  open,
}: {
  board: Board;
  from: string;
  setFrom: (d: string) => void;
  open: (booking: number) => void;
}) {
  const today = board.day;
  const at = Math.max(0, board.nights.indexOf(from));
  const nights = board.nights.slice(at, at + DAYS);
  const n = nights.length;
  // How a room stands is about today, so it shows only beside today.
  const now = nights.includes(today) ? roomsNow(board) : new Map<string, keyof typeof NOW>();
  const pc = (x: number) => `${(x / n) * 100}%`;
  const cells = nights.map((d) => (
    <div
      key={d}
      aria-hidden="true"
      className={cn("flex-1 border-r border-border/60", d === today && "bg-primary/[0.04]")}
    />
  ));

  const line = (key: string, label: string, code: string, only?: Stay) => {
    const closed = closedSpan(board, code, nights);
    const state = now.get(code);
    return (
      <div key={key} className="flex h-11 border-b border-border/60">
        <div className={cn(LABEL, "flex items-center justify-between gap-2 px-3")}>
          <span className="truncate text-sm font-bold">{label}</span>
          {state ? (
            <span className={cn("hidden text-xs font-semibold sm:inline", NOW[state][1])}>
              {NOW[state][0]}
            </span>
          ) : null}
        </div>
        <div className="relative flex min-w-0 flex-1">
          {cells}
          {closed ? (
            <div
              className="absolute inset-y-1.5 flex items-center px-3 text-xs text-muted-foreground"
              style={{
                left: pc(closed.start),
                width: pc(closed.end - closed.start),
                backgroundImage:
                  "repeating-linear-gradient(135deg, rgb(120 110 95 / 0.22) 0 6px, transparent 6px 12px)",
              }}
            >
              Closed
            </div>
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
                  "absolute inset-y-1.5 flex items-center gap-1.5 overflow-hidden whitespace-nowrap px-2 text-left text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-ring sm:px-3",
                  STATE[b.stay.state].bar,
                  b.cutLeft ? "border-l-0" : "rounded-l-full",
                  b.cutRight ? "border-r-0" : "rounded-r-full",
                )}
                style={{
                  left: `calc(${pc(b.start)} + ${b.cutLeft ? 0 : 4}px)`,
                  width: `calc(${pc(b.end - b.start)} - ${(b.cutLeft ? 0 : 4) + (b.cutRight ? 0 : 5)}px)`,
                }}
              >
                {b.stay.balance > 0 && b.stay.state !== "out" ? (
                  <span className="shrink-0 rounded-full bg-gold px-1.5 text-[11px] font-bold leading-4 text-gold-foreground">
                    ₹
                  </span>
                ) : null}
                <span className="truncate">{b.stay.guest}</span>
                <span className="ml-auto hidden shrink-0 pl-1 text-[11px] font-medium opacity-75 md:inline">
                  {nightsBetween(b.stay.arrives, b.stay.leaves)}N
                </span>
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
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 border-b border-border p-2.5">
        <DayBar
          board={board}
          day={from}
          setDay={setFrom}
          step={DAYS}
          last={addDays(board.nights.at(-1) ?? today, 1 - DAYS)}
          unit="days"
        />
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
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
      </div>
      <div
        className="overflow-y-auto"
        style={{ maxHeight: "calc(100dvh - 13.5rem)", minHeight: "22rem" }}
        tabIndex={0}
        role="region"
        aria-label="Rooms and days"
      >
        <div className="sticky top-0 z-20 flex border-b border-border bg-card">
          <div className={cn(LABEL, "flex items-center px-3 text-sm font-bold")}>Room</div>
          {nights.map((d) => {
            const [wd, rest] = dayLabel(d).split(", ");
            return (
              <div
                key={d}
                className={cn(
                  "min-w-0 flex-1 border-r border-border/60 py-2 text-center leading-tight",
                  d === today && "bg-primary text-primary-foreground",
                )}
              >
                <div className="text-xs opacity-80">{d === today ? "Today" : wd}</div>
                <div className="text-sm font-bold tabular-nums">{rest}</div>
              </div>
            );
          })}
        </div>
        {board.types.map((t) => (
          <Fragment key={t.id}>
            <div className="flex h-8 items-center gap-2 border-b border-border bg-secondary px-3 text-xs font-bold text-primary">
              <BedDouble className="size-4 shrink-0" />
              {typeName(t)}
              {now.size ? <TakenToday all={t.rooms} now={now} /> : null}
            </div>
            {t.rooms.map((r) => line(r, r, r))}
            {unplaced(board, t)
              .filter((s) => s.leaves > (nights[0] ?? "") && s.arrives <= (nights[n - 1] ?? ""))
              .map((s) => {
                const k = s.rooms.filter((r) => r === `?${t.name}`).length;
                return line(
                  `x${s.booking}-${s.arrives}`,
                  k > 1 ? `To give ${k}` : "To give",
                  `?${t.name}`,
                  s,
                );
              })}
          </Fragment>
        ))}
        <div className="sticky bottom-0 z-20 flex border-t border-border bg-raised">
          <div className={cn(LABEL, "flex items-center px-3 text-sm font-bold")}>Free</div>
          {nights.map((d, i) => (
            <div
              key={d}
              className="min-w-0 flex-1 border-r border-border/60 py-2 text-center text-sm font-bold tabular-nums"
            >
              {d < today ? (
                <span className="text-muted-foreground">–</span>
              ) : (
                board.types.reduce((sum, t) => sum + (t.free[at + i] ?? 0), 0)
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** "14 of 18 occupied today", highlighted only when somebody is in. */
function TakenToday({ all, now }: { all: string[]; now: Map<string, keyof typeof NOW> }) {
  const taken = all.filter((r) => now.get(r) === "occupied").length;
  return (
    <span
      className={cn(
        "ml-auto rounded-full border-2 px-2 text-xs font-bold tabular-nums",
        taken
          ? "border-[#b36b00] bg-[#f5a623] text-[#2e1d00]"
          : "border-border bg-card text-muted-foreground",
      )}
    >
      {taken} of {all.length} occupied today
    </span>
  );
}
