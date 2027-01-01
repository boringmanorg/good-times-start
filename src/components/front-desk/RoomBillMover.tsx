import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatINR } from "@/lib/billing";
import { getDb } from "@/lib/db";
import {
  planMoves,
  unpaidAfterCheckout,
  type Move,
  type Target,
} from "@/lib/front-desk/room-moves";
import { runMove } from "@/lib/front-desk/room-moves-run";
import { useRoomGuests } from "@/lib/front-desk/use-room-guests";
import { isAdmin, useModelProfile, useStaff } from "@/lib/staff";

/**
 * Keeps restaurant bills with their in-house guests. Runs on every counter of an outlet with rooms: moves
 * a bill by itself when its guest is in one new room, and asks when there is more than one answer.
 */
export function RoomBillMover() {
  const { user } = useStaff();
  const { rooms } = useModelProfile();
  const on = rooms && (isAdmin(user) || user?.role === "cashier");
  return on && user?.restaurantId ? <Mover restaurantId={user.restaurantId} /> : null;
}

function Mover({ restaurantId }: { restaurantId: string }) {
  const { guests, ready } = useRoomGuests();
  const navigate = useNavigate();
  const client = useQueryClient();
  const floor = useLiveQuery(async () => {
    const db = getDb();
    const [bills, tables] = await Promise.all([
      db.orders.where("status").equals("held").toArray(),
      db.restTables.toArray(),
    ]);
    return { bills, tables };
  }, []);
  const moves = useMemo(
    () => (floor ? planMoves(floor.bills, guests, floor.tables) : []),
    [floor, guests],
  );
  // While a bill waits to move, look again on a clock: nothing else may change on this screen.
  const waiting = moves.some((m) => m.auto);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => tick((n) => n + 1), 10_000);
    return () => window.clearInterval(timer);
  }, [waiting]);
  const working = useRef(false);
  const tried = useRef(new Map<string, number>());
  const [later, setLater] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const go = async (m: Move, to: Target, how: "auto" | "chosen") => {
    const done = await runMove(restaurantId, m, to, how);
    if (!done) return false;
    void client.invalidateQueries({ queryKey: ["front-desk-moves", restaurantId] });
    toast.success(`${m.guest} is now in ${to.label}`, {
      description: `The ${formatINR(m.total, 0)} bill from ${m.fromLabel} ${to.kind === "join" ? "was added to the bill there" : "moved with the guest"}. Tell the kitchen if food is on its way.`,
      duration: 20_000,
    });
    return true;
  };
  useEffect(() => {
    const next = moves.find(
      (m) => m.auto && Date.now() - (tried.current.get(`${m.uid}|${m.auto.room}`) ?? 0) > 25_000,
    );
    if (!next?.auto || working.current || !navigator.onLine) return;
    working.current = true;
    tried.current.set(`${next.uid}|${next.auto.room}`, Date.now());
    // Another counter may be doing it, or the bill may still be on its way to the cloud: the next
    // reading of the rooms, a minute later, tries again.
    void go(next, next.auto, "auto")
      .catch(() => false)
      .finally(() => {
        working.current = false;
      });
  });

  const ask = moves.find((m) => !m.auto && !later.includes(`${m.uid}|${m.rooms.join()}`));
  const left =
    ready && floor
      ? unpaidAfterCheckout(floor.bills, guests, floor.tables).find((b) => !later.includes(b.uid))
      : undefined;
  if (!ask && left)
    return (
      <section
        role="alertdialog"
        aria-label="Food bill not paid"
        className="fixed inset-x-3 bottom-20 z-50 mx-auto max-w-md rounded-2xl border-2 border-gold bg-popover p-4 text-popover-foreground shadow-2xl lg:bottom-6"
      >
        <p className="text-base font-bold">{left.guest} has checked out with a food bill open</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {left.label}'s bill of {formatINR(left.total, 0)} is not paid. It stays open until it is.
          {left.now
            ? ` ${left.now} is in ${left.label} now: settle this one before their first order.`
            : ""}
          {left.phone ? ` Mobile ${left.phone}.` : ""}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            onClick={() => {
              setLater((l) => [...l, left.uid]);
              void navigate({
                to: "/",
                search: left.qr ? { bill: left.uid } : { table: left.tableId },
              });
            }}
          >
            Open the bill
          </Button>
          <Button variant="ghost" onClick={() => setLater((l) => [...l, left.uid])}>
            Later
          </Button>
        </div>
      </section>
    );
  if (!ask) return null;
  return (
    <section
      role="alertdialog"
      aria-label="Guest changed rooms"
      className="fixed inset-x-3 bottom-20 z-50 mx-auto max-w-md rounded-2xl border-2 border-primary bg-popover p-4 text-popover-foreground shadow-2xl lg:bottom-6"
    >
      <p className="text-base font-bold">{ask.guest} changed rooms</p>
      <p className="mt-1 text-sm text-muted-foreground">
        {ask.fromLabel}'s bill of {formatINR(ask.total, 0)} is still open.{" "}
        {ask.blocked
          ? `${ask.blocked}. Settle or move that first; this bill stays safe on ${ask.fromLabel}.`
          : "Where should it go?"}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {ask.options.map((t) => (
          <Button
            key={t.tableId}
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void go(ask, t, "chosen")
                .then((ok) => {
                  if (!ok)
                    toast.info("This bill is being moved or has changed. Look again in a moment.");
                })
                .catch((e: unknown) =>
                  toast.error(e instanceof Error ? e.message : "The bill couldn't be moved."),
                )
                .finally(() => setBusy(false));
            }}
          >
            {t.kind === "join" ? `Add to ${t.label}'s bill` : `Move to ${t.label}`}
          </Button>
        ))}
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => setLater((l) => [...l, `${ask.uid}|${ask.rooms.join()}`])}
        >
          {ask.blocked ? "OK" : `Keep on ${ask.fromLabel}`}
        </Button>
      </div>
    </section>
  );
}
