import { describe, expect, it } from "vitest";
import { computeTotals } from "./billing";
import { CANCEL_WAIT_MS, cancelledKitchenLines, withCancelsRestored } from "./kitchen-order";
import type { CartLine } from "./types";

const line = (itemId: string, price: number, qty: number) => ({ key: itemId, itemId, name: itemId, price, qty, gstRate: 5, station: "Kitchen" }) as unknown as CartLine;

describe("items picked for cancellation stay on the bill until approved (owner, 11 Dec 2026)", () => {
  // The kitchen has 2 biryani and 3 naan; the cashier takes off 1 biryani and all the naan.
  const sent = { biryani: 2, naan: 3 };
  const known = [line("biryani", 280, 2), line("naan", 60, 3)];
  const picked = [line("biryani", 280, 1)];
  const cancels = cancelledKitchenLines(picked, sent, known);

  it("the bill's amount is unchanged while the cancel waits for the code", () => {
    const before = computeTotals(known, 0, 0, {}).total;
    const shown = computeTotals(withCancelsRestored(picked, cancels), 0, 0, {}).total;
    expect(shown).toBe(before);
  });

  it("putting the items back restores every line, including ones taken off completely", () => {
    const back = withCancelsRestored(picked, cancels);
    expect(back.map((l) => [l.itemId, l.qty]).sort()).toEqual([["biryani", 2], ["naan", 3]]);
    expect(cancelledKitchenLines(back, sent, known)).toEqual([]);
    expect(picked.map((l) => l.qty)).toEqual([1]); // the input is never changed
  });

  it("waits 15 minutes for the code", () => {
    expect(CANCEL_WAIT_MS).toBe(15 * 60_000);
  });
});
