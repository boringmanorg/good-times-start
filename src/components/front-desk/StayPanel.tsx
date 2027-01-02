import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { clockTime, dayLabel, rupees, type Board, viaLabel } from "@/lib/front-desk/board";
import type { Booking } from "@/lib/front-desk/live";
import { roomText, STATE } from "@/lib/front-desk/look";
import { cn } from "@/lib/utils";

/** One booking's details. View only (owner): check-in, check-out and payments are done in ZimmerStack. */
export function StayPanel({
  board,
  booking: b,
  close,
  phone,
  order,
}: {
  board: Board;
  booking: Booking | null;
  close: () => void;
  phone: string | null;
  order?: ((code: string) => void) | undefined;
}) {
  const now =
    b?.state === "in"
      ? b.parts.find((p) => p.arrives <= board.day && p.leaves >= board.day)
      : undefined;
  const rooms = now?.rooms.filter((r) => !r.startsWith("?")) ?? [];
  return (
    <Dialog open={!!b} onOpenChange={(v) => !v && close()}>
      <DialogContent className="max-w-md">
        {b ? (
          <>
            <DialogTitle className="pr-6 text-xl">{b.guest}</DialogTitle>
            <DialogDescription className="flex items-center gap-2 text-sm">
              <span className={cn("size-2 rounded-full", STATE[b.state].dot)} />
              {STATE[b.state].label}, booked through {viaLabel(b.via)}
            </DialogDescription>
            <dl className="space-y-2 text-sm">
              {(
                [
                  ...(b.parts.length === 1
                    ? [["Room", roomText(board, b.parts[0]!.rooms)] as const]
                    : b.parts.map(
                        (p) =>
                          [
                            `${dayLabel(p.arrives)} to ${dayLabel(p.leaves)}`,
                            roomText(board, p.rooms),
                          ] as const,
                      )),
                  ["Check-in", dayLabel(b.arrives) + (b.inAt ? `, ${clockTime(b.inAt)}` : "")],
                  [
                    "Check-out",
                    dayLabel(b.leaves) +
                      (b.state === "out" && b.outAt ? `, ${clockTime(b.outAt)}` : ""),
                  ],
                  ["Nights", String(b.nights)],
                  ...(phone ? [["Mobile", phone] as const] : []),
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-6">
                  <dt className="shrink-0 text-muted-foreground">{k}</dt>
                  <dd className="text-right font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="flex items-center justify-between rounded-xl bg-secondary px-4 py-3">
              <span className="text-sm text-muted-foreground">Balance</span>
              <span
                className={cn(
                  "text-xl font-bold tabular-nums",
                  b.balance > 0 ? "text-gold" : "text-success",
                )}
              >
                {b.balance > 0 ? rupees(b.balance) : "Paid"}
              </span>
            </div>
            {order && rooms.length ? (
              <div>
                <p className="mb-1.5 text-sm text-muted-foreground">Restaurant bill for</p>
                <div className="flex flex-wrap gap-2">
                  {rooms.map((r) => (
                    <Button key={r} variant="secondary" size="sm" onClick={() => order(r)}>
                      Room {r}
                    </Button>
                  ))}
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
