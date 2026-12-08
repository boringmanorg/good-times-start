import { describe, expect, it } from "vitest";
import { HELPDESK_EMAIL, indiaDay, isLiveOrder, lookupDays, lookupPhone, lookupProblem } from "./guest-lookup-logic";

const now = Date.UTC(2026, 11, 8, 21, 30); // 9 Dec 2026, 3:00 am in India

describe("Find my order", () => {
  it("takes the mobile number however it is typed", () => {
    expect(lookupPhone("98765 43210")).toBe("9876543210");
    expect(lookupPhone("+91 98765-43210")).toBe("9876543210");
    expect(lookupPhone("09876543210")).toBe("9876543210");
    expect(lookupPhone("98765")).toBeNull();
    expect(lookupPhone("1234567890123")).toBeNull();
  });
  it("uses the restaurant's day in India", () => { expect(indiaDay(now)).toBe("2026-12-09"); });
  it("offers today and the 7 days before it, nothing older", () => {
    const days = lookupDays(now);
    expect(days).toHaveLength(8);
    expect(days[0]).toEqual({ value: "2026-12-09", label: "Today" });
    expect(days[1]?.label).toBe("Yesterday");
    expect(days[7]?.value).toBe("2026-12-02");
  });
  it("sends bills older than 7 days to the helpdesk", () => {
    expect(lookupProblem("9876543210", "2026-12-02", now)).toBeNull();
    expect(lookupProblem("9876543210", "2026-12-01", now)).toContain(HELPDESK_EMAIL);
    expect(HELPDESK_EMAIL).toBe("admin@xtsy.one");
  });
  it("needs a full mobile number", () => { expect(lookupProblem("98765", "2026-12-09", now)).toMatch(/10-digit/); });
  it("knows which orders are still live", () => {
    expect(isLiveOrder("accepted")).toBe(true);
    expect(isLiveOrder("completed")).toBe(false);
    expect(isLiveOrder("cancelled")).toBe(false);
  });
});
