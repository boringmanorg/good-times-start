import { dayLabel, rupees, splitRoom, typeName, type Board } from "@/lib/front-desk/board";
import { CHECK_IN_FROM, CHECK_OUT_BY } from "@/lib/front-desk/desk";
import {
  type houseTotals,
  shows,
  type Filter,
  type Line,
  type Mark,
  type RoomCard,
} from "@/lib/front-desk/house";
import { cn } from "@/lib/utils";

/** One colour per state, the same on the bed units, the fan, the counts and the words. */
const MARK: Record<Mark, { unit: string; text: string; word: string }> = {
  in: { unit: "border-[#14151f] bg-[#14151f] text-[#f3dda0]", text: "", word: "Occupied" },
  leaving: {
    unit: "border-[#a12444] bg-[#a12444] text-white",
    text: "text-[#a12444]",
    word: "Leaving today",
  },
  coming: {
    unit: "border-[#24507a] bg-[#24507a] text-white",
    text: "text-[#24507a]",
    word: "Arriving today",
  },
  free: { unit: "border-success bg-card text-success", text: "text-success", word: "Free" },
  closed: {
    unit: "border-dashed border-muted-foreground bg-secondary text-muted-foreground",
    text: "text-muted-foreground",
    word: "Closed",
  },
};
const MARKS: Mark[] = ["in", "leaving", "coming", "free", "closed"];
const money = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** The day's figures on the ink board. One tapped shows only its rooms. */
export function HouseFigures({
  board,
  totals: t,
  filter,
  setFilter,
}: {
  board: Board;
  totals: ReturnType<typeof houseTotals>;
  filter: Filter;
  setFilter: (f: Filter) => void;
}) {
  // One category shown: a single count, in its own unit.
  const sold = new Set(board.types.map((x) => x.sold));
  const kinds = sold.size > 1 ? null : sold.has("room") ? "private rooms" : "beds";
  const figures: [Filter, string, string, string][] = [
    ["in", `${t.taken} of ${t.size}`, "Occupied", kinds ?? "rooms and beds"],
    ["out", String(t.out.left), "Still to check out", `of ${t.out.all} today, by ${CHECK_OUT_BY}`],
    [
      "coming",
      String(t.coming.left),
      "Still to arrive",
      `of ${t.coming.all} today, from ${CHECK_IN_FROM}`,
    ],
    [
      "free",
      kinds ? String(t.freeRooms + t.freeBeds) : `${t.freeRooms} + ${t.freeBeds}`,
      "Free tonight",
      kinds ?? "private rooms + beds",
    ],
    [
      "money",
      money(t.money),
      "Balance due",
      `${t.owing} ${t.owing === 1 ? "booking" : "bookings"}`,
    ],
    ["bills", money(t.bills), "Restaurant bills open", "on rooms"],
  ];
  return (
    <div
      role="group"
      aria-label="The hotel today"
      className="mt-5 grid grid-cols-2 border-l border-t border-[#d8ae55]/45 sm:grid-cols-3"
    >
      {figures.map(([key, value, label, note]) => (
        <button
          key={key}
          type="button"
          aria-pressed={filter === key}
          onClick={() => setFilter(filter === key ? "all" : key)}
          className={cn(
            "border-b border-r border-[#d8ae55]/45 px-3.5 py-2.5 text-left",
            filter === key ? "bg-[#d8ae55] text-[#14151f]" : "hover:bg-secondary",
          )}
        >
          <span className="block text-sm font-medium">{label}</span>
          <span
            className={cn(
              "block text-[1.625rem] font-semibold leading-tight tabular-nums",
              filter === key ? "" : "text-[#f3dda0]",
            )}
          >
            {value}
          </span>
          <span className={cn("block text-xs", filter === key ? "" : "text-muted-foreground")}>
            {note}
          </span>
        </button>
      ))}
    </div>
  );
}

const SHOWN: Record<Exclude<Filter, "all">, string> = {
  in: "occupied",
  out: "still to check out",
  coming: "still to arrive",
  free: "free tonight",
  money: "with a balance due",
  bills: "with a restaurant bill open",
};

/** Every room and bed with who is in it. */
export function HouseView({
  cards,
  filter,
  setFilter,
  open,
}: {
  cards: RoomCard[];
  filter: Filter;
  setFilter: (f: Filter) => void;
  open: (booking: number) => void;
}) {
  const shown = cards
    .map((c) => ({ ...c, lines: c.lines.filter((l) => shows(l, filter)) }))
    .filter((c) => c.lines.length);
  return (
    <div>
      {filter !== "all" ? (
        <p role="status" className="mb-3 text-sm text-muted-foreground">
          Showing rooms {SHOWN[filter]}.{" "}
          <button
            type="button"
            onClick={() => setFilter("all")}
            className="font-semibold text-primary hover:underline"
          >
            Show every room
          </button>
        </p>
      ) : null}
      <ul aria-label="Colours" className="mb-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        {MARKS.map((m) => (
          <li key={m} className="flex items-center gap-2">
            <span aria-hidden="true" className={cn("size-4 rounded-[3px] border", MARK[m].unit)} />
            {MARK[m].word}
          </li>
        ))}
      </ul>
      <div className="gap-2.5 sm:columns-2 lg:columns-3 2xl:columns-4">
        {shown.map((c) => (
          <article
            key={c.room}
            className="mb-3 break-inside-avoid overflow-hidden rounded border border-border bg-card"
          >
            {c.size === 1 && c.lines.length === 1 ? (
              // A private room is one card: the door plate beside its guest.
              <Row line={c.lines[0]!} open={open} units={1} room={c} />
            ) : (
              <>
                <header className="flex items-center gap-3 border-b border-border p-2.5">
                  <Plate room={c.room} mark={c.taken ? "in" : "free"} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold leading-tight">
                      {typeName(c.type)}
                    </p>
                    <Meter card={c} />
                  </div>
                </header>
                <ul className="divide-y divide-border/70">
                  {c.lines.map((l) => (
                    <li key={l.codes[0]}>
                      <Row
                        line={l}
                        open={open}
                        units={Math.max(...c.lines.map((x) => x.codes.length))}
                      />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </article>
        ))}
      </div>
      {shown.length ? null : (
        <p className="rounded border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          No rooms here right now.
        </p>
      )}
    </div>
  );
}

/** One bed by its letter, or a private room by its number, in the colour of how it stands. */
function Unit({ code, mark }: { code: string; mark: Mark }) {
  const { room, bed } = splitRoom(code);
  return (
    <span
      title={`${bed ? `Bed ${bed}` : `Room ${room || code}`}: ${MARK[mark].word}`}
      className={cn(
        "grid h-7 min-w-7 place-items-center rounded-[3px] border px-1 text-sm font-bold leading-none tabular-nums",
        MARK[mark].unit,
      )}
    >
      {bed || room || code}
    </span>
  );
}

/** The number plate on the door: ink and gold while anybody is in. */
function Plate({ room, mark }: { room: string; mark: Mark }) {
  return (
    <span
      role="heading"
      aria-level={2}
      aria-label={`Room ${room}`}
      className={cn(
        "grid h-12 min-w-12 shrink-0 place-items-center rounded border-2 px-2.5 text-2xl font-bold leading-none tabular-nums",
        mark === "in" ? "night" : mark === "free" ? "border-border bg-background" : MARK[mark].unit,
      )}
    >
      <span className="night-name">{room}</span>
    </span>
  );
}

/** "5 of 6 occupied" over one short bar per bed. */
function Meter({ card: c }: { card: RoomCard }) {
  return (
    <>
      <p className="text-sm text-muted-foreground">
        <strong className="text-foreground">
          {c.taken} of {c.size}
        </strong>{" "}
        occupied
      </p>
      <span aria-hidden="true" className="mt-1 flex gap-[3px]">
        {c.lines
          .flatMap((l) => l.codes.map((code) => [code, l.mark] as const))
          .map(([code, mark]) => (
            <span key={code} className={cn("h-1.5 flex-1 border", MARK[mark].unit)} />
          ))}
      </span>
    </>
  );
}

function Row({
  line: l,
  open,
  units,
  room,
}: {
  line: Line;
  open: (booking: number) => void;
  /** The most beds on one line of this room, so its names stand in one column without waste. */
  units: number;
  /** A private room, shown with its door plate and type instead of a bed unit. */
  room?: RoomCard;
}) {
  const s = l.stay;
  const look = MARK[l.mark];
  const body = (
    <>
      {room ? (
        <Plate room={room.room} mark={l.mark} />
      ) : (
        <span
          className={cn(
            "flex shrink-0 flex-wrap gap-1",
            units > 2 ? "w-[6.25rem]" : units > 1 ? "w-[3.75rem]" : "min-w-7",
          )}
        >
          {l.codes.map((code) => (
            <Unit key={code} code={code} mark={l.mark} />
          ))}
        </span>
      )}
      <span className="min-w-0 flex-1">
        {room ? (
          <span className="block truncate text-xs font-medium text-muted-foreground">
            {typeName(room.type)}
          </span>
        ) : null}
        <span
          className={cn(
            "block text-base font-semibold leading-snug [overflow-wrap:anywhere]",
            !s && look.text,
          )}
        >
          {s
            ? s.guest
            : `${l.beds ? `${l.codes.length} ${l.codes.length === 1 ? "bed" : "beds"} ` : ""}${l.mark === "closed" ? "closed" : "free"}`.replace(
                /^[cf]/,
                (x) => x.toUpperCase(),
              )}
        </span>
        <span className={cn("block text-xs", s && look.text ? look.text : "text-muted-foreground")}>
          {l.mark === "in"
            ? `Until ${dayLabel(s!.leaves)}`
            : l.mark === "leaving"
              ? `Checks out today, ${CHECK_OUT_BY}`
              : l.mark === "coming"
                ? `Arrives today, until ${dayLabel(s!.leaves)}`
                : l.mark === "closed"
                  ? `Until ${dayLabel(l.closedUntil!)}`
                  : (l.note ?? "Ready")}
        </span>
        {l.next ? (
          <span className="block truncate text-xs font-semibold text-[#24507a]">
            Next today: {l.next}
          </span>
        ) : null}
      </span>
      <span className="shrink-0 text-right text-sm tabular-nums">
        {s ? (
          <span className={cn("block font-bold", s.balance > 0 ? "text-gold" : "text-success")}>
            {s.balance > 0 ? rupees(s.balance) : "Paid"}
          </span>
        ) : null}
        {s && s.balance > 0 && l.across > 1 ? (
          <span className="block text-xs text-muted-foreground">for {l.across} rooms</span>
        ) : null}
        {l.bill > 0 ? (
          <span className="block text-xs text-muted-foreground">Food bill {money(l.bill)}</span>
        ) : null}
      </span>
    </>
  );
  const box = "flex w-full items-start gap-2.5 px-3 py-2.5 text-left";
  return s ? (
    <button
      type="button"
      onClick={() => open(s.booking)}
      className={cn(box, "hover:bg-secondary/60")}
    >
      {body}
    </button>
  ) : (
    <div className={box}>{body}</div>
  );
}
