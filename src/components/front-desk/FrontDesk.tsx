import { useEffect, useRef, useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Segmented } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import hostelLogo from "@/assets/hostel-logo.png?url";
import {
  dayLabel,
  dayLists,
  freeOn,
  indiaToday,
  rupees,
  typeName,
  type Board,
} from "@/lib/front-desk/board";
import { playBookingChime, unlockBookingAudio } from "@/lib/booking-alert-audio";
import { bookedToday, deskChanges, isLive, withLive, type Live } from "@/lib/front-desk/live";
import type { SheetKind } from "@/lib/front-desk/sheets";
import { cn } from "@/lib/utils";
import { Availability } from "./Availability";
import { GuestList } from "./GuestList";
import { NewBookings } from "./NewBookings";
import { RoomCalendar } from "./RoomCalendar";
import { RoomGrid } from "./RoomGrid";
import { SheetView } from "./SheetView";

type View = "calendar" | "rooms" | "guests" | "availability" | "new" | "print";
const clock = (iso: string, withDay: boolean) =>
  new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    ...(withDay ? { weekday: "short", day: "numeric", month: "short" } : {}),
  });

/** The Front Desk screen: the last full board with every live booking since laid over it. */
export function FrontDesk({
  board: full,
  live,
  refresh,
  busy,
}: {
  board: Board;
  live: Live;
  refresh: () => void;
  busy: boolean;
}) {
  const today = indiaToday();
  const [view, setView] = useState<View>("calendar");
  const [sheet, setSheet] = useState<SheetKind>("housekeeping");
  const [picked, setPicked] = useState<string | null>(null);
  const board = withLive(full, live);
  const current = board.nights.includes(today) ? today : board.day;
  const day = picked && board.nights.includes(picked) ? picked : current;
  const lists = dayLists(board, day);
  const free = freeOn(board, day);
  const old = board.day !== today;
  const on = isLive(live);
  const desk = deskChanges(full, live, today).length;
  const logo = /xtsy/i.test(board.hotel) ? hostelLogo : "";
  useNewBookingNotice(live, full);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-semibold">Front Desk</h1>
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <span
              aria-hidden="true"
              className={cn("size-2 rounded-full", on ? "bg-success" : "bg-gold")}
            />
            {on
              ? "Live with ZimmerStack"
              : live.checkedAt
                ? `Live sync stopped at ${clock(live.checkedAt, true)}`
                : "Live sync is not connected yet"}
          </p>
          <p
            className={old ? "text-sm font-semibold text-gold" : "text-xs text-muted-foreground"}
            role={old ? "alert" : undefined}
          >
            {old ? "Today's full update hasn't come. The last was " : "Last full update "}
            {clock(board.made, true)}
          </p>
        </div>
        <label className="text-sm text-muted-foreground">
          Day{" "}
          <select
            value={day}
            onChange={(e) => setPicked(e.target.value)}
            className="ml-1 h-10 rounded-lg border border-input bg-card px-3 text-sm font-semibold text-foreground"
          >
            {board.nights.map((d) => (
              <option key={d} value={d}>
                {d === today ? `Today, ${dayLabel(d).split(", ")[1]}` : dayLabel(d)}
              </option>
            ))}
          </select>
        </label>
        <Button variant="secondary" onClick={refresh} disabled={busy}>
          <RefreshCw className={busy ? "size-4 animate-spin" : "size-4"} />
          Refresh
        </Button>
        <Button variant="secondary" asChild>
          <a
            href="https://pms.zimmerstack.com/app/booking/board"
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink className="size-4" />
            Open ZimmerStack
          </a>
        </Button>
      </div>
      <dl className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {(
          [
            ["Checking in", String(lists.arrivals.length)],
            ["Going out", String(new Set(lists.out.map((o) => o.guest)).size)],
            ["Room changes", String(lists.changes.length)],
            [
              day === today ? "Free tonight" : "Free that night",
              `${free.rooms} room${free.rooms === 1 ? "" : "s"}, ${free.beds} bed${free.beds === 1 ? "" : "s"}`,
            ],
            ["To collect from arrivals", rupees(lists.total)],
          ] as const
        ).map(([k, v]) => (
          <div
            key={k}
            className="rounded-xl border border-border bg-card px-4 py-3 last:col-span-2 lg:last:col-span-1"
          >
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="mt-0.5 text-lg font-bold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <Segmented<View>
        ariaLabel="Front Desk view"
        className="mb-4"
        value={view}
        onChange={setView}
        options={[
          { value: "calendar", label: "Calendar" },
          { value: "rooms", label: "Rooms" },
          { value: "guests", label: "Guests" },
          { value: "availability", label: "Availability" },
          {
            value: "new",
            label: "New bookings",
            badge: bookedToday(live, today).filter((b) => b.state !== "gone").length + desk,
          },
          { value: "print", label: "Print lists" },
        ]}
      />
      {view === "calendar" ? (
        <RoomCalendar board={board} today={today} />
      ) : view === "rooms" ? (
        <RoomGrid board={board} today={today} />
      ) : view === "guests" ? (
        <GuestList board={board} today={today} />
      ) : view === "availability" ? (
        <Availability board={board} today={today} />
      ) : view === "new" ? (
        <NewBookings board={full} live={live} today={today} />
      ) : (
        <>
          <div className="mb-4">
            <Segmented<SheetKind>
              ariaLabel="List to print"
              size="sm"
              value={sheet}
              onChange={setSheet}
              options={[
                { value: "housekeeping", label: "Housekeeping check-out list" },
                { value: "arrivals", label: "Arrival list" },
                { value: "calendar", label: "Room calendar" },
              ]}
            />
          </div>
          <SheetView kind={sheet} board={board} day={day} logo={logo} />
        </>
      )}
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
