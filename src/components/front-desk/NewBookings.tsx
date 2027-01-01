import { dayLabel, rupees, typeName, type Board } from "@/lib/front-desk/board";
import { bookedToday, deskChanges, type Live } from "@/lib/front-desk/live";
import { cn } from "@/lib/utils";

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
  });

/** What came in today, newest first, and the rooms taken at ZimmerStack's own desk. */
export function NewBookings({ board, live, today }: { board: Board; live: Live; today: string }) {
  const rows = bookedToday(live, today);
  const desk = deskChanges(board, live, today);
  return (
    <div className="space-y-4">
      {desk.length ? (
        <section className="rounded-xl border border-gold/60 bg-card p-4">
          <h2 className="text-sm font-bold text-warning">Taken at the ZimmerStack desk</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {desk.map((c) => (
              <li key={`${c.type.id}-${c.from}`}>
                <strong>
                  {c.count}{" "}
                  {c.type.sold === "bed"
                    ? c.count === 1
                      ? "bed"
                      : "beds"
                    : c.count === 1
                      ? "room"
                      : "rooms"}
                </strong>{" "}
                in {typeName(c.type)}, {dayLabel(c.from)} to {dayLabel(c.to)}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            Booked or closed there since the last full update. The guest's name and bed come with
            the next one.
          </p>
        </section>
      ) : null}
      {rows.length ? (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {rows.map((b) => {
            const types = board.types
              .map((t) => [t, b.rooms.filter((r) => r[0] === t.id).length] as const)
              .filter(([, n]) => n);
            return (
              <li
                key={b.id}
                className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 px-4 py-3 text-sm md:grid-cols-[6rem_1.4fr_1.4fr_1.6fr_7rem] md:items-center"
              >
                <span className="order-2 text-right text-muted-foreground md:order-none md:text-left">
                  {time(b.bookedAt)}
                </span>
                <span className="min-w-0">
                  <span
                    className={cn(
                      "block truncate font-semibold",
                      b.state === "gone" && "line-through",
                    )}
                  >
                    {b.guest}
                  </span>
                  <span className="text-xs text-muted-foreground">{b.via}</span>
                </span>
                <span className="order-3 col-span-2 md:order-none md:col-span-1">
                  {dayLabel(b.arrives)} to {dayLabel(b.leaves)}
                </span>
                <span className="order-4 col-span-2 text-muted-foreground md:order-none md:col-span-1">
                  {types.map(([t, n]) => `${n > 1 ? `${n} × ` : ""}${typeName(t)}`).join(", ")}
                </span>
                <span
                  className={cn(
                    "order-5 font-bold md:order-none md:text-right",
                    b.state === "gone" ? "text-destructive" : "tabular-nums",
                  )}
                >
                  {b.state === "gone" ? "Cancelled" : b.total === null ? "" : rupees(b.total)}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {live.checkedAt
            ? "No booking site or website bookings yet today."
            : "New bookings show here the moment they come in, once live sync is connected."}
        </p>
      )}
    </div>
  );
}
