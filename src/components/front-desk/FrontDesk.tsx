import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Segmented } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import hostelLogo from "@/assets/hostel-logo.png?url";
import { dayLabel, dayLists, freeOn, indiaToday, rupees, type Board } from "@/lib/front-desk/board";
import { RoomCalendar } from "./RoomCalendar";
import { SheetView } from "./SheetView";

type View = "calendar" | "housekeeping" | "arrivals" | "print";

/** The Front Desk screen for one board: the day's numbers, the calendar and the sheets to print. */
export function FrontDesk({
  board,
  refresh,
  busy,
}: {
  board: Board;
  refresh: () => void;
  busy: boolean;
}) {
  const today = indiaToday();
  const [view, setView] = useState<View>("calendar");
  const current = board.nights.includes(today) ? today : board.day;
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked && board.nights.includes(picked) ? picked : current;
  const lists = dayLists(board, day);
  const free = freeOn(board, day);
  const made = new Date(board.made);
  const old = board.day !== today;
  const logo = /xtsy/i.test(board.hotel) ? hostelLogo : "";
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-semibold">Front Desk</h1>
          <p
            className={old ? "text-sm font-semibold text-gold" : "text-sm text-muted-foreground"}
            role={old ? "alert" : undefined}
          >
            {old ? "Today's update hasn't come. Showing rooms as of " : "Rooms as of "}
            {made.toLocaleString("en-IN", {
              timeZone: "Asia/Kolkata",
              weekday: "short",
              day: "numeric",
              month: "short",
              hour: "numeric",
              minute: "2-digit",
            })}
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
          { value: "housekeeping", label: "Housekeeping list" },
          { value: "arrivals", label: "Arrival list" },
          { value: "print", label: "Print calendar" },
        ]}
      />
      {view === "calendar" ? (
        <RoomCalendar board={board} today={today} />
      ) : (
        <SheetView
          kind={view === "print" ? "calendar" : view}
          board={board}
          day={day}
          logo={logo}
        />
      )}
    </>
  );
}
