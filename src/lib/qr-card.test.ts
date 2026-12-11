import { describe, expect, it } from "vitest";
import { QR_CARD_SIZES, qrCardFileName, qrCardLayout, wrapText } from "./qr-card";

const measure = (s: string) => s.length * 10;

describe("designer QR card layout", () => {
  for (const size of QR_CARD_SIZES) {
    it(`${size.id}: name and address above the QR, everything inside the card`, () => {
      const L = qrCardLayout(size.id, {
        address: "Mawdiangdiang Road, New Shillong Township, Meghalaya",
        label: "Room 10A",
      });
      expect(L.header.h).toBeGreaterThan(L.nameSize);
      expect(L.qr.y).toBeGreaterThan(L.header.h);
      expect(L.qr.x).toBeGreaterThanOrEqual(L.pad);
      expect(L.qr.x + L.qr.w).toBeLessThanOrEqual(L.width - L.pad);
      expect(L.labelY).toBeGreaterThan(L.qr.y + L.qr.h);
      expect(L.sublineY).toBeLessThan(L.footerY - L.footerSize);
      expect(L.footerY).toBeLessThanOrEqual(L.height);
      expect(L.qr.w).toBeGreaterThanOrEqual(Math.min(L.width, L.height) * 0.25);
    });
  }
  it("a card with no address keeps a smaller header", () => {
    expect(qrCardLayout("tent", {}).header.h).toBeLessThan(
      qrCardLayout("tent", { address: "x" }).header.h,
    );
  });
});

describe("wrapText", () => {
  it("wraps and cuts with an ellipsis", () => {
    expect(wrapText(measure, "one two three", 100, 2)).toEqual(["one two", "three"]);
    const cut = wrapText(measure, "aaaa bbbb cccc dddd eeee", 90, 2);
    expect(cut).toHaveLength(2);
    expect(cut[1]!.endsWith("…")).toBe(true);
  });
});

describe("qrCardFileName", () => {
  it("is safe and names the size", () => {
    expect(qrCardFileName("tab-bistro-qr", "Table 4", "tent")).toBe("tab-bistro-qr-table-4-a6.png");
    expect(qrCardFileName("tab", undefined, "social")).toBe("tab-social.png");
  });
});

import { cardLinkProblem } from "./tools-logic";
describe("cardLinkProblem", () => {
  it("accepts web links only", () => {
    expect(cardLinkProblem("https://example.com/menu.pdf")).toBe("");
    expect(cardLinkProblem("")).not.toBe("");
    expect(cardLinkProblem("javascript:alert(1)")).not.toBe("");
    expect(cardLinkProblem("upi://pay?pa=x")).not.toBe("");
    expect(cardLinkProblem("menu")).not.toBe("");
  });
});
