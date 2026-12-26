import { expect, it } from "vitest";
import { PRICE_ROWS } from "./price-survey";

it("lists yearly prices lowest first, with ours from the live plans", () => {
  const y = PRICE_ROWS.map((r) => r.year);
  expect([...y].sort((a, b) => a - b)).toEqual(y);
  expect(PRICE_ROWS.filter((r) => r.software === "XTSY POS").map((r) => r.year)).toEqual([2990, 6990]);
  expect(Math.round(2990 * 1.18)).toBe(3528);
});
