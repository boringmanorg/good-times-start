import type { ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { BedDouble, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { FrontDesk } from "@/components/front-desk/FrontDesk";
import { Button } from "@/components/ui/button";
import { useFrontDeskBoard } from "@/lib/front-desk/use-board";
import { isAdmin, useModelProfile, useStaff } from "@/lib/staff";
import { SILENT_PARAMS } from "@/lib/silent-route";

/**
 * Front Desk (owner, 1 Jan 2027): the rooms side of an outlet that also runs a hostel or hotel. The
 * calendar, rooms, guests, free rooms and the day's printed lists. The full board comes from the 7 am job;
 * booking site and website bookings are laid over it live (front-desk-sync). Read-only: bookings,
 * check-ins and payments stay in the hotel's own system.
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
  const query = useFrontDeskBoard(allowed && rooms ? user?.restaurantId : null);
  return (
    <AppShell>
      <div className="mx-auto max-w-[100rem] p-4 lg:p-6">
        {!allowed || !rooms ? (
          <Empty
            title="Front Desk is for outlets with rooms"
            text="The owner, managers and Reception of a hotel or hostel outlet can open it."
          />
        ) : query.isPending ? (
          <p className="p-6 text-sm text-muted-foreground">Opening the room calendar…</p>
        ) : query.data ? (
          <FrontDesk
            board={query.data.board}
            live={query.data.live}
            refresh={() => void query.refetch()}
            busy={query.isFetching}
          />
        ) : (
          <Empty
            title={query.isError ? "The room calendar couldn't be opened" : "No room calendar yet"}
            text={
              query.isError
                ? "Check the internet connection and try again."
                : "It arrives every morning at 7 am, once your hotel's system is connected."
            }
            action={
              <Button variant="secondary" onClick={() => void query.refetch()}>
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
