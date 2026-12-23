import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ load: vi.fn(), set: vi.fn() }));
vi.mock("@/lib/counter-print", () => ({ COUNTER_CHANGED_EVENT: "x", loadCounterState: m.load, setCounter: m.set }));
import { CounterSetupPrompt } from "./CounterSetupPrompt";
const show = async (state: object) => {
  m.load.mockResolvedValue(state);
  vi.useFakeTimers();
  render(<CounterSetupPrompt restaurantId="r" />);
  await act(async () => { await vi.advanceTimersByTimeAsync(3_100); });
  vi.useRealTimers();
};
beforeEach(() => { vi.clearAllMocks(); window.localStorage.clear(); });
it("offers main when none is set, and goes once accepted", async () => {
  await show({ main: null, isMain: false, counterNo: null });
  m.set.mockResolvedValue({ main: "Reception", isMain: true, counterNo: null });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Make this the main counter" })); });
  expect(m.set).toHaveBeenCalledWith("r", "main");
  expect(screen.queryByLabelText("Set up this counter")).toBeNull();
});
it("offers only extra when a main counter works, so main isn't taken by accident", async () => {
  await show({ main: "Reception", isMain: false, counterNo: null });
  expect(screen.queryByRole("button", { name: "Make this the main counter" })).toBeNull();
  expect(screen.getByRole("button", { name: "Extra counter" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Not now" }));
  expect(screen.queryByLabelText("Set up this counter")).toBeNull();
});
it("stays away on a device already set up", async () => {
  await show({ main: "Reception", isMain: false, counterNo: 2 });
  expect(screen.queryByLabelText("Set up this counter")).toBeNull();
});
