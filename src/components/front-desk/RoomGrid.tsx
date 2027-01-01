import { useState } from "react";
import { Segmented } from "@/components/Segmented";
import {
  dayLabel,
  placeText,
  places,
  rupees,
  typeName,
  type Board,
  type Stay,
} from "@/lib/front-desk/board";
import { roomCards, type RoomNow } from "@/lib/front-desk/live";
import { cn } from "@/lib/utils";
import { StayDialog } from "./StayDialog";

const LOOK: Record<RoomNow, { label: string; chip: string; edge: string }> = {
  occupied: {
    label: "Occupied",
    chip: "bg-primary text-primary-foreground",
    edge: "border-l-primary",
  },
  arriving: { label: "Arriving", chip: "bg-gold text-gold-foreground", edge: "border-l-gold" },
  free: { label: "Free", chip: "border border-success text-success", edge: "border-l-success" },
  closed: { label: "Closed", chip: "bg-secondary text-muted-foreground", edge: "border-l-border" },
};

/** Every room and bed as it stands now, by room type. */
export function RoomGrid({ board, today }: { board: Board; today: string }) {
  const [show, setShow] = useState<RoomNow | "all">("all");
  const [open, setOpen] = useState<Stay | null>(null);
  const cards = roomCards(board, today);
  const count = (k: RoomNow) => cards.filter((c) => c.now === k).length;
  return (
    <>
      <div className="mb-4">
        <Segmented<RoomNow | "all">
          ariaLabel="Rooms shown"
          size="sm"
          value={show}
          onChange={setShow}
          options={[
            { value: "all", label: `All ${cards.length}` },
            ...(["occupied", "arriving", "free", "closed"] as const).map((k) => ({
              value: k,
              label: `${LOOK[k].label} ${count(k)}`,
            })),
          ]}
        />
      </div>
      {board.types.map((t) => {
        const mine = cards.filter((c) => c.type === t && (show === "all" || c.now === show));
        return mine.length ? (
          <section key={t.id} className="mb-5">
            <h2 className="mb-2 text-sm font-bold text-primary">{typeName(t)}</h2>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {mine.map((c) => (
                <li key={c.code}>
                  <button
                    type="button"
                    disabled={!c.stay}
                    onClick={() => setOpen(c.stay)}
                    className={cn(
                      "flex h-full min-h-24 w-full flex-col rounded-xl border border-l-4 border-border bg-card p-3 text-left",
                      LOOK[c.now].edge,
                      c.stay && "hover:bg-raised",
                    )}
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="text-sm font-bold">
                        {places(board, [c.code]).map(placeText).join("")}
                      </span>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                          LOOK[c.now].chip,
                        )}
                      >
                        {LOOK[c.now].label}
                      </span>
                    </span>
                    {c.stay ? (
                      <>
                        <span className="mt-2 w-full truncate text-sm">{c.stay.guest}</span>
                        <span className="text-xs text-muted-foreground">
                          until {dayLabel(c.stay.leaves)}
                        </span>
                        {c.stay.balance > 0 ? (
                          <span className="mt-auto pt-1 text-xs font-semibold text-gold">
                            {rupees(c.stay.balance)} due on the booking
                          </span>
                        ) : null}
                      </>
                    ) : null}
                    {c.leftToday ? (
                      <span className="mt-auto pt-1 text-xs font-semibold text-warning">
                        Guest left today: clean it
                      </span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null;
      })}
      {show !== "all" && !count(show) ? (
        <p className="py-8 text-center text-sm text-muted-foreground">No rooms or beds here now.</p>
      ) : null}
      <StayDialog board={board} stay={open} close={() => setOpen(null)} />
    </>
  );
}
