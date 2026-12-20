import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setRolePolicy, type Action } from "@/lib/permissions";
import { currentPinRequest } from "@/lib/pin-gate";
import { AdminCodeGate } from "./AdminCodeGate";

const rpc = vi.hoisted(() => vi.fn(async () => ({ data: "screen-approval", error: null })));
vi.mock("@/lib/supabase-app", () => ({ supabase: { rpc } }));

const START = new Date("2026-12-18T10:00:00Z").getTime();
const FOURTEEN_MINUTES = 14 * 60_000;

async function enterCode() {
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Enter admin code" })); });
  const request = currentPinRequest();
  expect(request).not.toBeNull();
  await act(async () => {
    const ok = await request!.verify!("123456");
    request!.resolve(ok);
  });
}

afterEach(() => {
  currentPinRequest()?.resolve(false);
  cleanup();
  vi.useRealTimers();
  rpc.mockClear();
  setRolePolicy(undefined, undefined);
});

describe("AdminCodeGate protected screen expiry", () => {
  it.each([
    ["dashboard.view", "dashboard"],
    ["costing.view", "dishCosting"],
    ["reports.summary", "salesSummary"],
  ] as const)("asks for a fresh code instead of leaving %s blank after 14 minutes", async (action: Action, policyAction) => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    setRolePolicy({ cashier: { actions: { [policyAction]: "pin" } } }, undefined);
    render(
      <AdminCodeGate user={{ role: "cashier", id: "cashier-1", restaurantId: "restaurant-1" }} action={action} label="Opening protected figures">
        <p>Approved figures</p>
      </AdminCodeGate>,
    );

    expect(screen.queryByText("Approved figures")).not.toBeInTheDocument();
    await enterCode();
    expect(screen.getByText("Approved figures")).toBeInTheDocument();

    await act(async () => { await vi.advanceTimersByTimeAsync(FOURTEEN_MINUTES - 1); });
    expect(screen.getByText("Approved figures")).toBeInTheDocument();

    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(screen.queryByText("Approved figures")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enter admin code" })).toBeInTheDocument();

    await enterCode();
    expect(screen.getByText("Approved figures")).toBeInTheDocument();
  });

  it("does not lock a role that needs no admin code", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    render(
      <AdminCodeGate user={{ role: "owner", id: "owner-1", restaurantId: "restaurant-1" }} action="dashboard.view" label="Opening the dashboard">
        <p>Approved figures</p>
      </AdminCodeGate>,
    );
    expect(screen.getByText("Approved figures")).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(FOURTEEN_MINUTES + 1); });
    expect(screen.getByText("Approved figures")).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();
  });
});
