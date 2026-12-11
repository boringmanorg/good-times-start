import { describe, expect, it } from "vitest";
import { IMAGE_WIDTH, billImageLayout, textOn } from "./bill-image";
import { billSlip } from "./slip";
import { computeTotals } from "./billing";
import type { Order, RestaurantSettings } from "./types";
import { normalisePrintConfig } from "./print-logic";

const lines = [{ itemId: "a", name: "Cappuccino", price: 180, qty: 2, veg: true, gstRate: 5, station: "Bar" }];
const order = { billNo: "POS/0042", orderType: "takeaway", lines, discountPct: 0, payments: [{ mode: "upi", amount: 378 }], status: "settled", createdAt: Date.UTC(2026, 11, 11, 6), synced: true, ...computeTotals(lines) } as unknown as Order;
const slip = billSlip(order, { name: "Bean There", gstMode: "regular" } as RestaurantSettings, { paper: 80, marginMm: 0 });

describe("bill picture for WhatsApp", () => {
  it("puts the brand band on top and every slip line below it", () => {
    const { ops, width, height } = billImageLayout(slip, { name: "Bean There", tagline: "Coffee & cake", color: "#7a1f3d" });
    expect(width).toBe(IMAGE_WIDTH);
    expect(ops[0]).toMatchObject({ kind: "rect", y: 0, color: "#7a1f3d" });
    expect(ops.some((o) => o.kind === "text" && o.text === "Coffee & cake")).toBe(true);
    const texts = ops.filter((o) => o.kind === "text").map((o) => (o as { text: string }).text);
    for (const l of slip.lines.filter((x) => x.text.trim())) expect(texts).toContain(l.text);
    expect(texts.at(-1)).toBe(slip.lines.filter((x) => x.text.trim()).at(-1)?.text);
    expect(height).toBeGreaterThan(400);
  });

  it("falls back to ink for a missing or odd colour, and skips a logo that isn't a picture", () => {
    const { ops } = billImageLayout(slip, { name: "X", color: "red; background:url(x)", logo: "javascript:alert(1)" });
    expect(ops[0]).toMatchObject({ color: "#1f2230" });
    expect(ops.some((o) => o.kind === "image")).toBe(false);
  });

  it("keeps text readable on light and dark brand colours", () => {
    expect(textOn("#ffffff")).toBe("#1f2230");
    expect(textOn("#1f2230")).toBe("#ffffff");
  });

  it("is a printer choice of its own, and stays one after saving", () => {
    expect(normalisePrintConfig({ method: "none" }).method).toBe("none");
    expect(normalisePrintConfig({ method: "fax" }).method).toBe("browser");
  });
});
