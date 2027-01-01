import { useMemo, useState } from "react";
import { dayLabel, rupees, typeName, type Board } from "@/lib/front-desk/board";
import { CHECK_IN_FROM, CHECK_OUT_BY } from "@/lib/front-desk/desk";
import { houseTotals, roomCards, shows, type Filter, type Line } from "@/lib/front-desk/house";
import { cn } from "@/lib/utils";

const MARK: Record<Line["mark"], { edge: string; text: string }> = {
  in: { edge: "bg-[#f5a623]", text: "" },
  leaving: { edge: "bg-[#ff7a6b]", text: "text-[#ff9d91]" },
  coming: { edge: "bg-[#5b8def]", text: "text-[#8fb2ff]" },
  free: { edge: "bg-success", text: "text-success" },
  closed: { edge: "bg-muted-foreground", text: "text-muted-foreground" },
};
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
  const figures: [Filter, string, string, string][] = [
    ["in", `${t.taken} of ${t.size}`, "In house", "rooms and beds taken"],
    ["out", String(t.out.left), "Still to check out", `of ${t.out.all} today, by ${CHECK_OUT_BY}`],
    [
      "coming",
      String(t.coming.left),
      "Still to arrive",
      `of ${t.coming.all} today, from ${CHECK_IN_FROM}`,
    ],
    ["free", `${t.freeRooms} + ${t.freeBeds}`, "Free tonight", "private rooms + beds"],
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
      <div className="gap-2.5 sm:columns-2 lg:columns-3 2xl:columns-4">
        {shown.map((c) => (
          <article
            key={c.room}
            className="mb-2.5 break-inside-avoid overflow-hidden rounded-xl border border-border bg-card"
          >
            <header className="flex items-baseline gap-2 border-b border-border bg-secondary px-3 py-2">
              <h2 className="shrink-0 text-base font-bold">Room {c.room}</h2>
              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                {typeName(c.type)}
              </span>
              {c.size > 1 ? (
                <span className="shrink-0 text-xs font-semibold tabular-nums">
                  {c.taken} of {c.size} in
                </span>
              ) : null}
            </header>
            <ul className="divide-y divide-border/70">
              {c.lines.map((l) => (
                <li key={l.codes[0]}>
                  <Row line={l} open={open} />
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

function Row({ line: l, open }: { line: Line; open: (booking: number) => void }) {
  const s = l.stay;
  const look = MARK[l.mark];
  const body = (
    <>
      <span aria-hidden="true" className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", look.edge)} />
      {l.beds ? <span className="w-9 shrink-0 text-sm font-bold">{l.beds}</span> : null}
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-sm font-semibold", !s && look.text)}>
          {s ? s.guest : l.mark === "closed" ? "Closed" : "Free"}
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
          <span className="block truncate text-xs text-[#8fb2ff]">Next today: {l.next}</span>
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
