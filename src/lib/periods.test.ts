import { describe, expect, it } from "vitest";
import { inPeriod, monthPeriod } from "./periods";

const at = (y: number, m: number, d: number, h = 0) => new Date(y, m - 1, d, h).getTime();

describe("month periods", () => {
  it("this month runs from the 1st to the 1st of next month", () => {
    const p = monthPeriod("this", at(2026, 12, 9, 3));
    expect(p).toEqual({ from: at(2026, 12, 1), to: at(2027, 1, 1) });
  });
  it("last month is the whole month before, across a new year too", () => {
    expect(monthPeriod("last", at(2026, 12, 9))).toEqual({ from: at(2026, 11, 1), to: at(2026, 12, 1) });
    expect(monthPeriod("last", at(2027, 1, 15))).toEqual({ from: at(2026, 12, 1), to: at(2027, 1, 1) });
  });
  it("includes the first moment and leaves out the first moment of the next month", () => {
    const p = monthPeriod("last", at(2026, 12, 9));
    expect(inPeriod(at(2026, 11, 1), p)).toBe(true);
    expect(inPeriod(at(2026, 11, 30, 23), p)).toBe(true);
    expect(inPeriod(at(2026, 12, 1), p)).toBe(false);
    expect(inPeriod(null, p)).toBe(false);
  });
});
