import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ReceiptLookup } from "./ReceiptLookup";
import { currentPinRequest } from "@/lib/pin-gate";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), user: { id: "cashier", role: "cashier", restaurantId: "outlet" } }));
vi.mock("@/lib/supabase-app", () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock("@/lib/staff", () => ({ ROLE_LABELS: {}, useStaff: () => ({ user: mocks.user }), isAdmin: (user: { role: string }) => user.role === "owner" }));
vi.mock("./Receipt", () => ({ Receipt: ({ order }: { order: { billNo: string } }) => <p>Receipt {order.billNo}</p> }));
vi.mock("./BillPrintButton", () => ({ BillPrintButton: () => <button>Print approved receipt</button> }));
beforeEach(() => { Object.defineProperty(navigator, "onLine", { value: true, configurable: true }); mocks.rpc.mockReset(); });
afterEach(() => { currentPinRequest()?.resolve(false); cleanup(); });
const start = () => {
  render(<ReceiptLookup />);
  fireEvent.change(screen.getByLabelText("Exact bill number"), { target: { value: "POS/0007" } });
  fireEvent.click(screen.getByRole("button", { name: "Open with admin approval" }));
};
it("opens exactly one validated receipt after the code, without broadening history", async () => {
  mocks.rpc.mockResolvedValue({ data: { uid: "bill", billNo: "POS/0007", status: "settled", total: 100, createdAt: 1000, lines: [] }, error: null });
  start();
  expect(mocks.rpc).not.toHaveBeenCalled();
  const request = currentPinRequest()!;
  await act(async () => { request.resolve(await request.verify!("123456")); });
  await waitFor(() => expect(screen.getByText("Receipt POS/0007")).toBeInTheDocument());
  expect(mocks.rpc).toHaveBeenCalledOnce();
  expect(mocks.rpc).toHaveBeenCalledWith("open_receipt_with_code", { _restaurant: "outlet", _bill_no: "POS/0007", _code: "123456" });
  fireEvent.click(screen.getByRole("button", { name: "Close approved receipt" }));
  expect(screen.queryByText("Receipt POS/0007")).not.toBeInTheDocument();
});
it("keeps other-receipt lookup closed offline without attempting a request", () => {
  Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
  start();
  expect(screen.getByRole("alert")).toHaveTextContent("Your own recent receipts and billing still work offline");
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect(currentPinRequest()).toBeNull();
});
it("a wrong code cannot open a receipt", async () => {
  mocks.rpc.mockResolvedValue({ data: null, error: null });
  start();
  const request = currentPinRequest()!;
  await act(async () => { const passed = await request.verify!("bad"); expect(passed).toBe(false); request.resolve(false); });
  expect(screen.queryByText("Receipt POS/0007")).not.toBeInTheDocument();
});
it("changing the requested number cannot display an old approval response", async () => {
  mocks.rpc.mockResolvedValue({ data: { uid: "bill", billNo: "POS/0007", status: "settled", total: 100, createdAt: 1000, lines: [] }, error: null });
  start();
  const request = currentPinRequest()!;
  fireEvent.change(screen.getByLabelText("Exact bill number"), { target: { value: "POS/0008" } });
  await act(async () => { request.resolve(await request.verify!("123456")); });
  expect(screen.queryByText("Receipt POS/0007")).not.toBeInTheDocument();
});