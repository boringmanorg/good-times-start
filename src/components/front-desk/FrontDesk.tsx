import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Segmented } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import hostelLogo from "@/assets/hostel-logo.png?url";
import { playBookingChime, unlockBookingAudio } from "@/lib/booking-alert-audio";
import { addDays, dayLabel, rupees, typeName, type Board, viaLabel } from "@/lib/front-desk/board";
import { FRESH_MINUTES, minutesOld } from "@/lib/front-desk/desk";
import {
  categories,
  houseTotals,
  inCategory,
  roomCards,
  type Category,
  type Filter,
} from "@/lib/front-desk/house";
import { bookings, deskChanges, isLive, withLive, type Live } from "@/lib/front-desk/live";
import type { LeftBill } from "@/lib/front-desk/room-moves";
import type { SheetKind } from "@/lib/front-desk/sheets";
import { cn } from "@/lib/utils";
import { DayBar } from "./DayBar";
import { DayGuests } from "./DayGuests";
import { BedFan, DeskBanner } from "./DeskBanner";
import { HouseFigures, HouseView } from "./HouseView";
import { SheetView } from "./SheetView";
import { StayBoard } from "./StayBoard";
import { StayPanel } from "./StayPanel";

type View = "house" | "board" | "day" | "print";
const VIEWS: { value: View; label: string }[] = [
  { value: "house", label: "Rooms now" },
  { value: "board", label: "Calendar" },
  { value: "day", label: "Check-outs & check-ins" },
  { value: "print", label: "Print" },
];
const clock = (iso: string, withDay: boolean) =>
  new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    ...(withDay ? { weekday: "short", day: "numeric", month: "short" } : {}),
  });

/**
 * The Front Desk: the whole hotel today room by room, a four-day booking board, a day's check-outs and check-ins, and the sheets to print.
 * View only (owner, 1 Jan 2027): it reads what ZimmerStack has and sends nothing back.
 */
export function FrontDesk({
  board: full,
  live,
  refresh,
  busy,
  past,
  bills,
  phoneOf,
  order,
  log,
  left = [],
  openLeft,
}: {
  board: Board;
  live: Live;
  /** Asks ZimmerStack itself; quiet says only what went wrong. */
  refresh: (quiet?: boolean) => void;
  busy: boolean;
  /** The days before yesterday are read only when somebody goes there. */
  past: { ask: () => void; opening: boolean; failed: boolean };
  /** Open restaurant bills by room or bed code. */
  bills: ReadonlyMap<string, number>;
  phoneOf: (booking: number) => string | null;
  /** Opens the restaurant bill of a room or bed; missing where this login can't bill. */
  order?: ((code: string) => void) | undefined;
  /** Bills that followed their guests, under the rooms. */
  log?: ReactNode;
  /** Open food bills of guests who have checked out. */
  left?: LeftBill[];
  openLeft?: ((b: LeftBill) => void) | undefined;
}) {
  const today = full.day;
  const [view, setView] = useState<View>("house");
  const [category, setCategory] = useState<Category>("all");
  const [sheet, setSheet] = useState<SheetKind>("housekeeping");
  const [day, setDayState] = useState(today);
  const [opened, setOpened] = useState<number | null>(null);
  const board = useMemo(() => withLive(full, live), [full, live]);
  const choices = useMemo(() => categories(board), [board]);
  // A category can close while it is chosen.
  const chosen = choices.some((c) => c.value === category) ? category : "all";
  const part = useMemo(() => inCategory(board, chosen), [board, chosen]);
  const [filter, setFilter] = useState<Filter>("all");
  const cards = useMemo(() => roomCards(part, bills), [part, bills]);
  const totals = useMemo(() => houseTotals(part, cards), [part, cards]);
  const marks = useMemo(
    () => cards.flatMap((c) => c.lines.flatMap((l) => l.codes.map(() => l.mark))),
    [cards],
  );
  const age = minutesOld(full.made);
  const on = isLive(live);
  const notToday =
    new Date(Date.parse(full.made) + 5.5 * 3_600_000).toISOString().slice(0, 10) !== today;
  const desk = useMemo(() => deskChanges(full, live, today), [full, live, today]);
  useNewBookingNotice(live, full);
  const setDay = (d: string) => {
    setDayState(d);
    if (d < today) past.ask();
  };
  const early = day < addDays(today, -1);
  const booking =
    opened === null ? null : (bookings(board.stays.filter((s) => s.booking === opened))[0] ?? null);
  return (
    <>
      <DeskBanner
        title={new Date(`${today}T12:00:00Z`).toLocaleDateString("en-IN", {
          timeZone: "UTC",
          weekday: "long",
          day: "numeric",
          month: "long",
        })}
        status={
          <p
            className={cn(
              "mt-1.5 flex items-center gap-2 text-sm",
              notToday ? "font-semibold text-gold" : "text-muted-foreground",
            )}
            role="status"
          >
            <span
              aria-hidden="true"
              className={cn("size-2 rounded-full", on ? "bg-success" : "bg-gold")}
            />
            {on ? "Live. Full update " : "Updated "}
            {clock(full.made, notToday)}
          </p>
        }
        action={
          <Button onClick={() => refresh()} disabled={busy} aria-label="Refresh">
            <RefreshCw className={busy ? "size-4 animate-spin" : "size-4"} />
            <span className="hidden sm:inline">{busy ? "Syncing…" : "Refresh"}</span>
          </Button>
        }
        art={
          view === "house" ? <BedFan marks={marks} taken={totals.taken} size={totals.size} /> : null
        }
      >
        {view === "house" ? (
          <HouseFigures board={part} totals={totals} filter={filter} setFilter={setFilter} />
        ) : null}
      </DeskBanner>
      <div
        role="radiogroup"
        aria-label="Front Desk"
        className="no-scrollbar flex gap-1 overflow-x-auto border-b border-border bg-card px-2 lg:px-4"
      >
        {VIEWS.map((v) => (
          <button
            key={v.value}
            type="button"
            role="radio"
            aria-checked={view === v.value}
            onClick={() => {
              setView(v.value);
              // A list for paper starts from ZimmerStack as it is now.
              if (v.value === "print" && !busy && age >= 2) refresh(true);
            }}
            className={cn(
              "min-h-12 shrink-0 border-b-[3px] px-3 pt-[3px] text-base font-semibold",
              view === v.value
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {v.label}
          </button>
        ))}
      </div>
      <div className="p-4 lg:p-6">
        {desk.length ? (
          <p
            role="status"
            className="mb-3 rounded-xl border border-gold/60 bg-card px-4 py-2.5 text-sm"
          >
            <strong className="text-warning">Just booked at the desk:</strong>{" "}
            {desk
              .map(
                (c) =>
                  `${c.count} in ${typeName(c.type)}, ${dayLabel(c.from)} to ${dayLabel(c.to)}`,
              )
              .join("; ")}
            . The name comes with the next full update.
          </p>
        ) : null}
        {early && (past.opening || past.failed) ? (
          <p role="status" className="mb-3 text-sm text-muted-foreground">
            {past.failed
              ? "The earlier days couldn't be opened. Check the internet and try again."
              : "Opening the earlier days…"}
          </p>
        ) : null}
        {(view === "house" || view === "board") && choices.length > 2 ? (
          <div role="radiogroup" aria-label="Room category" className="mb-4 flex flex-wrap gap-2">
            {choices.map((c) => (
              <button
                key={c.value}
                type="button"
                role="radio"
                aria-checked={chosen === c.value}
                onClick={() => setCategory(c.value)}
                className={cn(
                  "min-h-10 rounded border px-4 text-sm font-semibold",
                  chosen === c.value
                    ? "border-[#14151f] bg-[#14151f] text-[#f3dda0]"
                    : "border-border bg-card hover:border-[#14151f]",
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
        ) : null}
        {view === "house" ? (
          <>
            {left.length ? (
              <section className="mb-4 overflow-hidden rounded-xl border-2 border-gold bg-card">
                <h2 className="bg-gold/15 px-4 py-2.5 text-base font-bold">
                  Checked out, food bill not paid: {rupees(left.reduce((n, b) => n + b.total, 0))}
                </h2>
                <ul className="divide-y divide-border">
                  {left.map((b) => (
                    <li
                      key={b.uid}
                      className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm"
                    >
                      <span className="font-bold">{b.guest}</span>
                      <span>{b.label}</span>
                      {b.phone ? <span className="tabular-nums">{b.phone}</span> : null}
                      <span className="ml-auto text-base font-bold tabular-nums">
                        {rupees(b.total)}
                      </span>
                      {order && openLeft ? (
                        <Button size="sm" onClick={() => openLeft(b)}>
                          Open the bill
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <HouseView cards={cards} filter={filter} setFilter={setFilter} open={setOpened} />
            {log}
          </>
        ) : view === "board" ? (
          <StayBoard board={part} from={day} setFrom={setDay} open={setOpened} />
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              {view === "print" ? (
                <Segmented<SheetKind>
                  ariaLabel="List to print"
                  value={sheet}
                  onChange={setSheet}
                  options={[
                    { value: "housekeeping", label: "Housekeeping" },
                    { value: "arrivals", label: "Arrivals" },
                  ]}
                />
              ) : null}
              <DayBar
                board={board}
                day={day}
                setDay={setDay}
                step={1}
                last={board.nights.at(-1) ?? today}
                unit="day"
              />
            </div>
            {view === "day" ? (
              <DayGuests board={board} day={day} open={setOpened} />
            ) : (
              <>
                {age > FRESH_MINUTES ? (
                  <p
                    role="alert"
                    className="mb-3 rounded-xl border border-gold/60 bg-card px-4 py-2.5 text-sm"
                  >
                    These lists are from {clock(full.made, notToday)}. Check the PMS for anything
                    changed since before you hand them out.
                  </p>
                ) : null}
                <SheetView
                  kind={sheet}
                  board={board}
                  day={day}
                  logo={/xtsy/i.test(board.hotel) ? hostelLogo : ""}
                />
              </>
            )}
          </>
        )}
      </div>
      <StayPanel
        board={board}
        booking={booking}
        close={() => setOpened(null)}
        phone={booking ? phoneOf(booking.booking) : null}
        order={order}
      />
    </>
  );
}

/** Says so when a booking comes in, changes to cancelled, or goes, while this screen is open. */
function useNewBookingNotice(live: Live, board: Board) {
  const seen = useRef<Map<number, string> | null>(null);
  // Browsers allow sound only after a tap.
  useEffect(() => {
    const unlock = () => void unlockBookingAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);
  useEffect(() => {
    const before = seen.current;
    seen.current = new Map(live.bookings.map((b) => [b.id, b.state]));
    // The first read is what was already there, and a first sync brings weeks at once: neither is news.
    if (!before || !before.size) return;
    for (const b of live.bookings) {
      const was = before.get(b.id);
      const where = board.types
        .filter((t) => b.rooms.some((r) => r[0] === t.id))
        .map(typeName)
        .join(", ");
      const stay = `${dayLabel(b.arrives)} to ${dayLabel(b.leaves)}${where ? `, ${where}` : ""}`;
      if (was === undefined && b.state !== "gone") {
        void playBookingChime();
        toast.success(`New booking from ${viaLabel(b.via)}: ${b.guest}`, {
          description: stay,
          duration: 15_000,
        });
      } else if (was && was !== "gone" && b.state === "gone")
        toast.warning(`Cancelled on ${viaLabel(b.via)}: ${b.guest}`, {
          description: stay,
          duration: 15_000,
        });
    }
  }, [live, board]);
}
