import { describe, expect, it } from "vitest";
import { SUGGESTED_WINDOWS, asOrderingHours, clockText, hoursProblem, hoursText, indiaMinutes, isOrderingOpen, nextOpeningText } from "./ordering-hours";

/** A moment at the given India time (UTC+5:30) on 12 Dec 2026. */
const ist = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 12, h, m) - 330 * 60_000);
const TAB = { on: true, windows: SUGGESTED_WINDOWS };

describe("QR ordering hours (owner, 12 Dec 2026)", () => {
  it("reads India time whatever the device's zone", () => {
    expect(indiaMinutes(ist(16, 0))).toBe(960);
    expect(indiaMinutes(ist(0, 15))).toBe(15);
  });
  it("TAB Bistro: breakfast 8:45 am–12 pm, dinner 4–11 pm", () => {
    expect(isOrderingOpen(TAB, ist(8, 44))).toBe(false);
    expect(isOrderingOpen(TAB, ist(8, 45))).toBe(true);
    expect(isOrderingOpen(TAB, ist(11, 59))).toBe(true);
    expect(isOrderingOpen(TAB, ist(12, 0))).toBe(false);
    expect(isOrderingOpen(TAB, ist(15, 59))).toBe(false);
    expect(isOrderingOpen(TAB, ist(16, 0))).toBe(true);
    expect(isOrderingOpen(TAB, ist(22, 59))).toBe(true);
    expect(isOrderingOpen(TAB, ist(23, 0))).toBe(false);
  });
  it("a window may cross midnight", () => {
    const late = { on: true, windows: [{ label: "Late", from: "18:00", to: "01:00" }] };
    expect(isOrderingOpen(late, ist(23, 30))).toBe(true);
    expect(isOrderingOpen(late, ist(0, 30))).toBe(true);
    expect(isOrderingOpen(late, ist(1, 0))).toBe(false);
  });
  it("no hours, or hours off, means always open", () => {
    expect(isOrderingOpen(null, ist(3))).toBe(true);
    expect(isOrderingOpen({ on: false, windows: SUGGESTED_WINDOWS }, ist(3))).toBe(true);
    expect(isOrderingOpen({ on: true, windows: [] }, ist(3))).toBe(true);
  });
  it("tells the guest when ordering opens next", () => {
    expect(nextOpeningText(TAB, ist(13))).toBe("Ordering opens at 4 pm (Dinner)");
    expect(nextOpeningText(TAB, ist(23, 30))).toBe("Ordering opens tomorrow at 8:45 am (Breakfast)");
    expect(nextOpeningText(TAB, ist(17))).toBeNull();
    expect(hoursText(TAB)).toBe("Breakfast 8:45 am–12 pm · Dinner 4 pm–11 pm");
    expect(clockText("12:00")).toBe("12 pm");
  });
  it("checks what the admin types", () => {
    expect(hoursProblem(TAB)).toBeNull();
    expect(hoursProblem({ on: true, windows: [] })).toMatch(/at least one/);
    expect(hoursProblem({ on: true, windows: [{ label: "x", from: "25:00", to: "10:00" }] })).toMatch(/08:45/);
    expect(hoursProblem({ on: true, windows: [{ label: "x", from: "10:00", to: "10:00" }] })).toMatch(/same/);
    expect(asOrderingHours({ on: true, windows: [{ from: "08:45", to: "12:00" }, "junk"] })).toEqual({ on: true, windows: [{ label: "", from: "08:45", to: "12:00" }] });
  });
});
