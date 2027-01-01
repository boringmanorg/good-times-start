import { useMemo, useState } from "react";
import { dayLabel, rupees, splitRoom, typeName, type Board } from "@/lib/front-desk/board";
import { CHECK_IN_FROM, CHECK_OUT_BY } from "@/lib/front-desk/desk";
import {
  houseTotals,
  roomCards,
  shows,
  type Filter,
  type Line,
  type Mark,
  type RoomCard,
} from "@/lib/front-desk/house";
import { cn } from "@/lib/utils";

/** One colour per state, the same on the bed units, the counts and the words. */
const MARK: Record<Mark, { unit: string; text: string; word: string }> = {
  in: { unit: "border-[#b36b00] bg-[#f5a623] text-[#2e1d00]", text: "", word: "Occupied" },
  leaving: {
    unit: "border-[#8f2f12] bg-[#c2441c] text-white",
    text: "text-[#a93a16]",
    word: "Leaving today",
  },
  coming: {
    unit: "border-[#234aa8] bg-[#2f5fd0] text-white",
    text: "text-[#2b56bd]",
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

/** The hotel today: the figures, then every room and bed with who is in it. A figure tapped shows only its rooms. */
export function HouseView({
  board,
  bills,
  open,
}: {
  board: Board;
  /** Open restaurant bills by room or bed code. */
  bills: ReadonlyMap<string, number>;
  open: (booking: number) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const cards = useMemo(() => roomCards(board, bills), [board, bills]);
  const t = useMemo(() => houseTotals(board, cards), [board, cards]);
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
  const shown = cards
    .map((c) => ({ ...c, lines: c.lines.filter((l) => shows(l, filter)) }))
    .filter((c) => c.lines.length);
  return (
    <div>
      <div
        role="group"
        aria-label="The hotel today"
        className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6"
      >
        {figures.map(([key, value, label, note]) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => setFilter(filter === key ? "all" : key)}
            className={cn(
              "rounded-xl border bg-card px-4 py-3 text-left hover:border-primary",
              filter === key ? "border-primary ring-1 ring-primary" : "border-border",
            )}
          >
            <span className="block text-sm font-semibold">{label}</span>
            <span className="block text-2xl font-bold tabular-nums leading-tight">{value}</span>
            <span className="block text-xs text-muted-foreground">{note}</span>
          </button>
        ))}
      </div>
      {filter !== "all" ? (
        <p role="status" className="mb-3 text-sm text-muted-foreground">
          Showing: {figures.find((f) => f[0] === filter)?.[2].toLowerCase()}.{" "}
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
            <span aria-hidden="true" className={cn("size-4 rounded border-2", MARK[m].unit)} />
            {MARK[m].word}
          </li>
        ))}
      </ul>
      <div className="gap-2.5 sm:columns-2 lg:columns-3 2xl:columns-4">
        {shown.map((c) => (
          <article
            key={c.room}
            className="mb-2.5 break-inside-avoid overflow-hidden rounded-xl border border-border bg-card"
          >
            <header className="flex items-center gap-2 border-b border-border bg-secondary px-3 py-2">
              <div className="min-w-0 flex-1">
                {/* The heading font draws 1 like I: room numbers stay in the text font. */}
                <h2
                  className="text-base font-bold leading-tight"
                  style={{ fontFamily: "inherit", textTransform: "none", letterSpacing: 0 }}
                >
                  Room {c.room}
                </h2>
                <p className="text-xs text-muted-foreground">{typeName(c.type)}</p>
              </div>
              <Count card={c} />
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
          </article>
        ))}
      </div>
      {shown.length ? null : (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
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
        "grid h-7 min-w-7 place-items-center rounded-md border-2 px-1 text-sm font-bold leading-none tabular-nums",
        MARK[mark].unit,
      )}
    >
      {bed || room || code}
    </span>
  );
}

/** "5 of 6 occupied", filled the way the room is filled. A private room says how it stands. */
function Count({ card: c }: { card: RoomCard }) {
  const only = c.size === 1 ? c.lines[0]?.mark : undefined;
  const look = only ?? (c.taken ? "in" : undefined);
  return (
    <span
      className={cn(
        "ml-auto shrink-0 whitespace-nowrap rounded-full border-2 px-2.5 py-0.5 text-sm font-bold tabular-nums",
        look ? MARK[look].unit : "border-border bg-card text-muted-foreground",
      )}
    >
      {only ? MARK[only].word : `${c.taken} of ${c.size} occupied`}
    </span>
  );
}

function Row({
  line: l,
  open,
  units,
}: {
  line: Line;
  open: (booking: number) => void;
  /** The most beds on one line of this room, so its names stand in one column without waste. */
  units: number;
}) {
  const s = l.stay;
  const look = MARK[l.mark];
  const body = (
    <>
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
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "block text-sm font-semibold leading-snug [overflow-wrap:anywhere]",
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
          <span className="block truncate text-xs font-semibold text-[#2b56bd]">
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
    <button type="button" onClick={() => open(s.booking)} className={cn(box, "hover:bg-raised")}>
      {body}
    </button>
  ) : (
    <div className={box}>{body}</div>
  );
}
