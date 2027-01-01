import { useEffect, useRef, useState } from "react";
import { ExternalLink, Printer, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Segmented } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import hostelLogo from "@/assets/hostel-logo.png?url";
import { playBookingChime, unlockBookingAudio } from "@/lib/booking-alert-audio";
import { dayLabel, indiaToday, typeName, type Board } from "@/lib/front-desk/board";
import { FRESH_MINUTES, minutesOld, toDo, type DeskList, type Send } from "@/lib/front-desk/desk";
import { deskChanges, guestLines, isLive, withLive, type Live } from "@/lib/front-desk/live";
import type { SheetKind } from "@/lib/front-desk/sheets";
import { cn } from "@/lib/utils";
import { DeskGuests } from "./DeskGuests";
import { SheetView } from "./SheetView";
import { StayBoard } from "./StayBoard";
import { PMS_BOARD, StayPanel } from "./StayPanel";

type View = "board" | DeskList | "print";
const clock = (iso: string, withDay: boolean) =>
  new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    ...(withDay ? { weekday: "short", day: "numeric", month: "short" } : {}),
  });

/**
 * The Front Desk: a booking board, the day's three lists and the sheets to print. Reception does three
 * things here: check in, collect, check out. `send` puts them into ZimmerStack; while there is no such
 * link it is null, and each booking opens ZimmerStack for them instead.
 */
export function FrontDesk({
  board: full,
  live,
  refresh,
  busy,
  send = null,
}: {
  board: Board;
  live: Live;
  refresh: () => void;
  busy: boolean;
  send?: Send | null;
}) {
  const today = indiaToday();
  const [view, setView] = useState<View>("board");
  const [sheet, setSheet] = useState<SheetKind>("housekeeping");
  const [picked, setPicked] = useState<string | null>(null);
  const [opened, setOpened] = useState<number | null>(null);
  const board = withLive(full, live);
  const guests = guestLines(board, today);
  const day =
    picked && board.nights.includes(picked)
      ? picked
      : board.nights.includes(today)
        ? today
        : board.day;
  const age = minutesOld(full.made);
  const old = board.day !== today;
  const on = isLive(live);
  const desk = deskChanges(full, live, today);
  useNewBookingNotice(live, full);
  const go = (v: View) => {
    setView(v);
    // A list for paper starts from the newest data the cloud has.
    if (v === "print") refresh();
  };
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="mr-auto">
          <h1 className="text-2xl font-semibold">Front Desk</h1>
          <p
            className={cn(
              "flex items-center gap-2 text-sm",
              old ? "font-semibold text-gold" : "text-muted-foreground",
            )}
            role="status"
          >
            <span
              aria-hidden="true"
              className={cn("size-2 rounded-full", on ? "bg-success" : "bg-gold")}
            />
            {on ? "Live with ZimmerStack" : `As ZimmerStack was at ${clock(full.made, old)}`}
          </p>
        </div>
        <Button variant="secondary" onClick={refresh} disabled={busy} aria-label="Refresh">
          <RefreshCw className={busy ? "size-4 animate-spin" : "size-4"} />
          <span className="hidden sm:inline">Refresh</span>
        </Button>
        <Button variant="secondary" asChild>
          <a href={PMS_BOARD} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="size-4" />
            ZimmerStack
          </a>
        </Button>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented<View>
          ariaLabel="Front Desk"
          value={view}
          onChange={go}
          options={[
            { value: "board", label: "Board" },
            { value: "arrivals", label: "Arrivals", badge: toDo(guests, "arrivals", today) },
            { value: "house", label: "In house", badge: toDo(guests, "house", today) },
            { value: "departures", label: "Departures", badge: toDo(guests, "departures", today) },
            { value: "print", label: "Print" },
          ]}
        />
      </div>
      {desk.length ? (
        <p
          role="status"
          className="mb-3 rounded-xl border border-gold/60 bg-card px-4 py-2.5 text-sm"
        >
          <strong className="text-warning">Just taken in ZimmerStack:</strong>{" "}
          {desk
            .map(
              (c) => `${c.count} in ${typeName(c.type)}, ${dayLabel(c.from)} to ${dayLabel(c.to)}`,
            )
            .join("; ")}
          . The name comes with the next full update.
        </p>
      ) : null}
      {view === "board" ? (
        <StayBoard board={board} today={today} open={setOpened} />
      ) : view === "print" ? (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Segmented<SheetKind>
              ariaLabel="List to print"
              value={sheet}
              onChange={setSheet}
              options={[
                { value: "housekeeping", label: "Housekeeping" },
                { value: "arrivals", label: "Arrivals" },
                { value: "calendar", label: "Room calendar" },
              ]}
            />
            <select
              aria-label="Day to print"
              value={day}
              onChange={(e) => setPicked(e.target.value)}
              className="h-10 rounded-lg border border-input bg-card px-3 text-sm font-semibold text-foreground"
            >
              {board.nights.map((d) => (
                <option key={d} value={d}>
                  {d === today ? `Today, ${dayLabel(d).split(", ")[1]}` : dayLabel(d)}
                </option>
              ))}
            </select>
          </div>
          {age > FRESH_MINUTES ? (
            <p
              role="alert"
              className="mb-3 flex items-center gap-2 rounded-xl border border-gold/60 bg-card px-4 py-2.5 text-sm"
            >
              <Printer className="size-4 shrink-0 text-gold" />
              <span>
                These lists are from {clock(full.made, old)}. Check ZimmerStack for anything changed
                since before you hand them out.
              </span>
            </p>
          ) : null}
          <SheetView
            kind={sheet}
            board={board}
            day={day}
            logo={/xtsy/i.test(board.hotel) ? hostelLogo : ""}
          />
        </>
      ) : (
        <DeskGuests
          key={view}
          board={board}
          guests={guests}
          list={view}
          today={today}
          open={setOpened}
        />
      )}
      <StayPanel
        board={board}
        guest={guests.find((g) => g.booking === opened) ?? null}
        today={today}
        send={send}
        close={() => setOpened(null)}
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
        toast.success(`New booking from ${b.via}: ${b.guest}`, {
          description: stay,
          duration: 15_000,
        });
      } else if (was && was !== "gone" && b.state === "gone")
        toast.warning(`Cancelled on ${b.via}: ${b.guest}`, { description: stay, duration: 15_000 });
    }
  }, [live, board]);
}
