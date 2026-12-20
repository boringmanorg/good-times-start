import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { AdminCodeGate } from "./AdminCodeGate";
import { ReportRecords } from "./ReportRecords";
import { setRolePolicy } from "@/lib/permissions";
import { currentPinRequest } from "@/lib/pin-gate";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(async () => ({ data: "reports-approval", error: null })),
  local: vi.fn(async () => []),
  approved: vi.fn(async () => ({ orders: [{ total: 1234 }], kots: [], stock: [], menu: [], materials: [] })),
}));
vi.mock("@/lib/supabase-app", () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock("@/lib/staff", () => ({ ROLE_LABELS: { cashier: "Cashier" }, useStaff: () => ({ user: { role: "cashier", id: "staff", restaurantId: "outlet" } }) }));
vi.mock("@/lib/report-orders", () => ({ reportOrders: mocks.local }));
vi.mock("@/lib/protected-records", () => ({ loadProtectedRecords: mocks.approved }));
vi.mock("@/lib/db", () => ({ getDb: () => ({ orders: { where: () => ({ equals: () => ({ toArray: async () => [] }) }) } }) }));
vi.mock("dexie-react-hooks", async () => {
  const { useEffect, useState } = await import("react");
  return { useLiveQuery: (read: () => Promise<unknown>, deps: unknown[]) => {
    const [value, setValue] = useState<unknown>();
    useEffect(() => { let active = true; void read().then((result) => { if (active) setValue(result); }); return () => { active = false; }; }, deps);
    return value;
  } };
});

afterEach(() => { cleanup(); setRolePolicy(undefined, undefined); vi.clearAllMocks(); });

it("does not read any report before approval and never uses local receipts for approved sales", async () => {
  setRolePolicy({ cashier: { actions: { salesSummary: "pin" } } }, undefined);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>
    <AdminCodeGate user={{ role: "cashier", id: "staff", restaurantId: "outlet" }} action="reports.summary" label="Sales reports">
      <ReportRecords range={{ from: Date.now() - 86400000, to: Date.now() }} action="reports.summary">
        {(orders) => <p>Sales {orders[0]?.total}</p>}
      </ReportRecords>
    </AdminCodeGate>
  </QueryClientProvider>);
  expect(mocks.local).not.toHaveBeenCalled();
  expect(mocks.approved).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Enter admin code" })); });
  const request = currentPinRequest()!;
  await act(async () => { request.resolve(await request.verify!("123456")); });
  await waitFor(() => expect(screen.getByText("Sales 1234")).toBeInTheDocument());
  expect(mocks.rpc).toHaveBeenCalledWith("approve_admin_action", expect.objectContaining({ _purpose: "reports" }));
  expect(mocks.approved).toHaveBeenCalledWith("reports-approval", expect.any(Number), expect.any(Number));
  expect(mocks.local).not.toHaveBeenCalled();
  client.clear();
});

it("keeps operational receipts on the local offline path", async () => {
  const client = new QueryClient();
  render(<QueryClientProvider client={client}>
    <ReportRecords range={{ from: Date.now() - 86400000, to: Date.now() }} action="bill.create">
      {() => <p>Operational receipts</p>}
    </ReportRecords>
  </QueryClientProvider>);
  await waitFor(() => expect(screen.getByText("Operational receipts")).toBeInTheDocument());
  expect(mocks.local).toHaveBeenCalled();
  expect(mocks.approved).not.toHaveBeenCalled();
  client.clear();
});