import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { dayLabel, nightsBetween, rupees, type Board, type Stay } from "@/lib/front-desk/board";
import { roomText, STATE, type StayFacts } from "@/lib/front-desk/look";
import { cn } from "@/lib/utils";

/** One stay's details. Read-only: changes are made in the hotel's own system. */
export function StayDialog({
  board,
  stay,
  close,
}: {
  board: Board;
  stay: StayFacts | null;
  close: () => void;
}) {
  return (
    <Dialog
      open={!!stay}
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <DialogContent className="max-w-sm">
        {stay ? (
          <>
            <DialogTitle>{stay.guest}</DialogTitle>
            <dl className="space-y-2 text-sm">
              {(
                [
                  ["Room", roomText(board, stay.rooms)],
                  ["Check-in", dayLabel(stay.arrives)],
                  ["Check-out", dayLabel(stay.leaves)],
                  ["Nights", String(nightsBetween(stay.arrives, stay.leaves))],
                  ["Booked through", stay.via],
                  ["Status", STATE[stay.state].label],
                  ["Balance", rupees(stay.balance)],
                ] as const
              ).map(([k, v]) => (
                <div
                  key={k}
                  className="flex justify-between gap-4 border-b border-border/60 pb-2 last:border-0"
                >
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd
                    className={cn(
                      "text-right font-semibold",
                      k === "Balance" && stay.balance > 0 && "text-gold",
                    )}
                  >
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
