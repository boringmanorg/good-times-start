import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ rpc: vi.fn() }));
const card = { id: "card", code: "GC1", balance: 100, initial_amount: 100, status: "active", expires_on: null, guest_name: "Sample guest", issued_restaurant_id: "outlet" };
vi.mock("@/lib/supabase-app", () => ({ supabase: {
  rpc: m.rpc,
  from: (table: string) => {
    const q = { select: () => q, eq: () => q, order: () => q, limit: async () => ({ data: table === "gift_cards" ? [card] : [], error: null }) };
    return q;
  },
} }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { GiftCards } from "./GiftCards";
beforeEach(() => { m.rpc.mockReset(); });
it("retains a standalone spend reference when the response is lost", async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><GiftCards accountId="account" outlets={[]} mine="outlet" me="staff" admin={false} enabled /></QueryClientProvider>);
  await screen.findByText("GC1");
  fireEvent.change(screen.getByLabelText("Gift card code"), { target: { value: "GC1" } });
  fireEvent.click(screen.getByRole("button", { name: /^Find$/ }));
  fireEvent.change(screen.getByLabelText("Amount to take"), { target: { value: "40" } });
  m.rpc.mockResolvedValueOnce({ data: null, error: { message: "Lost response" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Take from card$/ })); });
  await waitFor(() => expect(m.rpc).toHaveBeenCalledTimes(1));
  const reference = m.rpc.mock.calls[0]?.[1]?._bill_no;
  expect(reference).toMatch(/^SPEND\/[0-9a-f-]{36}$/);
  m.rpc.mockResolvedValueOnce({ data: { ...card, balance: 60 }, error: null });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Take from card$/ })); });
  await waitFor(() => expect(m.rpc).toHaveBeenCalledTimes(2));
  expect(m.rpc.mock.calls[1]?.[1]?._bill_no).toBe(reference);
  await waitFor(() => expect((screen.getByLabelText("Amount to take") as HTMLInputElement).value).toBe(""));
  fireEvent.change(screen.getByLabelText("Amount to take"), { target: { value: "20" } });
  m.rpc.mockResolvedValueOnce({ data: { ...card, balance: 40 }, error: null });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Take from card$/ })); });
  await waitFor(() => expect(m.rpc).toHaveBeenCalledTimes(3));
  expect(m.rpc.mock.calls[2]?.[1]?._bill_no).not.toBe(reference);
  qc.clear();
});
