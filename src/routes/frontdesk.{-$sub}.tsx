import { useMemo, useState, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { BedDouble, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { MoveLog } from "@/components/front-desk/MoveLog";
import { FrontDesk } from "@/components/front-desk/FrontDesk";
import { Button } from "@/components/ui/button";
import { getDb } from "@/lib/db";
import { unpaidAfterCheckout } from "@/lib/front-desk/room-moves";
import { deviceFloor } from "@/lib/floor-data";
import { can } from "@/lib/permissions";
import { isRoomSection } from "@/lib/room-logic";
import { roomCode } from "@/lib/front-desk/room-guests";
import { useRoomGuests } from "@/lib/front-desk/use-room-guests";
import { useFrontDeskBoard } from "@/lib/front-desk/use-board";
import { isAdmin, useModelProfile, useStaff } from "@/lib/staff";
import { SILENT_PARAMS } from "@/lib/silent-route";

/**
 * Front Desk (owner, 1 Jan 2027): the rooms side of an outlet that also runs a hostel or hotel. View
 * only: bookings, check-ins, check-outs and payments stay in ZimmerStack, and nothing is sent to it.
 */
export const Route = createFileRoute("/frontdesk/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => ({
    meta: [{ title: "Front Desk — XTSY POS" }, { name: "robots", content: "noindex" }],
  }),
  component: FrontDeskPage,
});

function FrontDeskPage() {
  const { user } = useStaff();
  const { rooms } = useModelProfile();
  const allowed = isAdmin(user) || user?.role === "cashier";
  const [past, setPast] = useState(false);
  const desk = useFrontDeskBoard(allowed && rooms ? user?.restaurantId : null, past);
  const navigate = useNavigate();
  const { guests, ready } = useRoomGuests();
  const held = useLiveQuery(
    async () => ({
      bills: await getDb().orders.where("status").equals("held").toArray(),
      tables: await getDb().restTables.toArray(),
    }),
    [],
  );
  const left = useMemo(
    () => (ready && held ? unpaidAfterCheckout(held.bills, guests, held.tables) : []),
    [ready, held, guests],
  );
  const floor = useLiveQuery(deviceFloor, []);
  const { bills, tables } = useMemo(() => {
    const bills = new Map<string, number>(),
      tables = new Map<string, string>();
    for (const t of floor ?? []) {
      const code = isRoomSection(t.section) ? roomCode(t.label) : null;
      if (!code) continue;
      tables.set(code, t.id);
      // A bill of somebody who left is listed by name, never under the room's next guest.
      const gone = left.filter((b) => b.tableId === t.id).reduce((n, b) => n + b.total, 0);
      const sum = (t.status === "free" ? 0 : t.runningTotal) + (t.qrTotal ?? 0) - gone;
      if (sum > 0) bills.set(code, sum);
    }
    return { bills, tables };
  }, [floor, left]);
  const order = (code: string) => {
    const table = tables.get(code);
    if (table) void navigate({ to: "/", search: { table } });
    else toast.error(`Room ${code} isn't on the restaurant's floor plan. Add it under Tables.`);
  };
  return (
    <AppShell>
      <div className="mx-auto max-w-[100rem] p-4 lg:p-6">
        {!allowed || !rooms ? (
          <Empty
            title="Front Desk is for outlets with rooms"
            text="The owner, managers and Reception of a hotel or hostel outlet can open it."
          />
        ) : desk.opening ? (
          <p className="p-6 text-sm text-muted-foreground">Opening the room calendar…</p>
        ) : desk.board ? (
          <FrontDesk
            board={desk.board}
            live={desk.live}
            refresh={(quiet) => void desk.sync(quiet)}
            busy={desk.syncing}
            bills={bills}
            left={left}
            openLeft={(b) =>
              void navigate({ to: "/", search: b.qr ? { bill: b.uid } : { table: b.tableId } })
            }
            phoneOf={(b) => guests.find((g) => g.booking === b)?.phone ?? null}
            log={user?.restaurantId ? <MoveLog restaurantId={user.restaurantId} /> : null}
            order={can(user, "bill.create") ? order : undefined}
            past={{
              ask: () => setPast(true),
              opening: desk.pastOpening,
              failed: desk.pastFailed,
            }}
          />
        ) : (
          <Empty
            title={desk.failed ? "The room calendar couldn't be opened" : "No room calendar yet"}
            text={
              desk.failed
                ? "Check the internet connection and try again."
                : "It arrives with the first update from your hotel's system."
            }
            action={
              <Button variant="secondary" onClick={() => void desk.refetch()}>
                <RefreshCw className="size-4" />
                Try again
              </Button>
            }
          />
        )}
      </div>
    </AppShell>
  );
}

function Empty({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="mx-auto mt-10 max-w-md text-center">
      <BedDouble className="mx-auto size-8 text-primary" />
      <h1 className="mt-3 text-lg font-semibold">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
