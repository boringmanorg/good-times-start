import { type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLiveQuery } from "dexie-react-hooks";
import { needsPin, type Action } from "@/lib/permissions";
import { currentScreenApproval } from "@/lib/pin-gate";
import { loadProtectedRecords } from "@/lib/protected-records";
import { reportOrders } from "@/lib/report-orders";
import { businessDayBounds, businessDayKey } from "@/lib/business-day";
import type { Range } from "@/lib/report-logic";
import type { Order } from "@/lib/types";
import { useStaff } from "@/lib/staff";
import { getDb } from "@/lib/db";

/** Mount only inside AdminCodeGate: approved reports never read the local receipt mirror. */
export function ReportRecords({ range, action, children }: { range: Range; action: Action; children: (orders: Order[]) => ReactNode }) {
  const { user } = useStaff();
  const protectedRead = needsPin(user, action);
  const approval = currentScreenApproval(action);
  const [todayFrom, todayTo] = businessDayBounds(businessDayKey(Date.now()));
  const from = Math.min(range.from, todayFrom);
  const to = Math.max(range.to + 1, todayTo);
  const cloud = useQuery({
    queryKey: ["approved-reports", user?.id, user?.restaurantId, approval, from, to],
    enabled: protectedRead && !!approval,
    retry: false,
    queryFn: () => loadProtectedRecords(approval!, from, to),
  });
  const local = useLiveQuery(async () => {
    if (protectedRead) return [] as Order[];
    const [reported, running] = await Promise.all([
      reportOrders({ from, to: to - 1 }),
      getDb().orders.where("status").equals("held").toArray(),
    ]);
    return [...new Map([...reported, ...running].map((order) => [order.uid ?? order.id ?? order.billNo, order])).values()];
  }, [protectedRead, from, to]);
  if (protectedRead && !approval) return <p role="alert">Enter a fresh admin code to load these reports.</p>;
  if (protectedRead && cloud.error) return <p role="alert">Reports could not be loaded. Check your connection and enter a fresh admin code.</p>;
  const orders = protectedRead ? cloud.data?.orders : local;
  if (!orders) return <p role="status">Loading reports…</p>;
  return <>{children(orders)}</>;
}