import { describe, expect, it } from "vitest";
import { QR_CARD_SIZES, inFinder, logoHole, qrCardFileName, qrCardLayout, wrapText } from "./qr-card";

const measure = (s: string) => s.length * 10;

describe("designer QR card layout", () => {
  for (const size of QR_CARD_SIZES) {
    for (const text of [{ address: "Mawdiangdiang, New Shillong Township, Shillong, Meghalaya, 793018", label: "Room 10A", subline: "Scan · Order · Pay" }, { subline: "Book · We confirm" }, {}]) {
      it(`${size.id} ${Object.keys(text).join("+") || "plain"}: header, QR, label and strap stack without overlap`, () => {
        const L = qrCardLayout(size.id, text);
        expect(L.headlineY - L.headlineSize).toBeGreaterThanOrEqual(L.header.h);
        expect(L.tile.y).toBeGreaterThan(L.headlineY);
        expect(L.tile.x).toBeGreaterThanOrEqual(L.pad * 0.9);
        expect(L.tile.x + L.tile.w).toBeLessThanOrEqual(L.width - L.pad * 0.9);
        if ("label" in text) expect(L.labelY - L.labelSize).toBeGreaterThan(L.tile.y + L.tile.h);
        expect(L.tile.y + L.tile.h).toBeLessThan(L.strap.y);
        if ("subline" in text) expect(L.sublineY).toBeLessThan(L.strap.y);
        expect(L.strap.y + L.strap.h).toBe(L.height);
        // The QR takes a good share of the card, so it scans from a seat.
        expect(L.qr.w).toBeGreaterThanOrEqual(Math.min(L.width, L.height) * 0.38);
      });
    }
  }
  it("the body is centred: no dead space under it", () => {
    const L = qrCardLayout("a5", { subline: "x" });
    const above = L.headlineY - L.headlineSize - L.header.h;
    const below = L.strap.y - L.sublineY;
    expect(Math.abs(above - below)).toBeLessThan(L.pad * 1.5);
  });
});

describe("QR drawing helpers", () => {
  it("knows the three finder patterns", () => {
    expect(inFinder(25, 0, 0)).toBe(true);
    expect(inFinder(25, 6, 24)).toBe(true);
    expect(inFinder(25, 24, 6)).toBe(true);
    expect(inFinder(25, 24, 24)).toBe(false);
    expect(inFinder(25, 12, 12)).toBe(false);
  });
  it("keeps the logo hole small and centred (error correction H allows 30%)", () => {
    for (const n of [25, 33, 41, 57]) {
      const h = logoHole(n);
      const side = h.to - h.from + 1;
      expect(side % 2).toBe(1);
      expect(h.from + h.to).toBe(n - 1);
      expect((side * side) / (n * n)).toBeLessThan(0.09);
    }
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
