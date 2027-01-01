import { describe, expect, it } from "vitest";
import { billChecks, billHtml, billTotals, kotHtml, nextNumber, type BillInput } from "./slip-maker";

const bill: BillInput = { name: "Spice Route", address: "12 Market Road\nPune", phone: "", gstin: "27AAAAA0000A1Z5", fssai: "12345678901234", billNo: "0009", date: "1 Jan 2027", table: "Table 6", lines: [{ name: "Paneer butter masala", qty: 2, rate: 240 }, { name: "Butter naan", qty: 4, rate: 40 }], discountPct: 10, gst: "5", inclusive: false, note: "" };

describe("free bill maker", () => {
  it("takes the discount first, then GST, then rounds to the rupee", () => {
    expect(billTotals(bill)).toEqual({ subtotal: 640, discount: 64, taxable: 576, pct: 5, cgst: 14.4, sgst: 14.4, roundOff: 0.2, total: 605 });
  });
  it("works GST out from inside the price, as in the GST guide", () => {
    expect(billTotals({ lines: [{ name: "Meal", qty: 1, rate: 1000 }], discountPct: 0, gst: "5", inclusive: true })).toMatchObject({ taxable: 952.38, cgst: 23.81, sgst: 23.81, roundOff: 0, total: 1000 });
  });
  it("adds no tax for a composition or unregistered outlet, and names the document rightly", () => {
    for (const gst of ["composition", "none"] as const) expect(billTotals({ ...bill, gst })).toMatchObject({ cgst: 0, total: 576 });
    expect(billHtml(bill, "80")).toContain("TAX INVOICE");
    const supply = billHtml({ ...bill, gst: "composition" }, "80");
    expect(supply).toContain("BILL OF SUPPLY");
    expect(supply).toContain("not eligible to collect tax on supplies");
    expect(supply).not.toContain("CGST");
    expect(billHtml({ ...bill, gst: "none" }, "80")).not.toContain("GSTIN");
  });
  it("ignores blank, negative and broken numbers", () => {
    expect(billTotals({ lines: [{ name: "", qty: Number.NaN, rate: 10 }, { name: "x", qty: -2, rate: 10 }], discountPct: 400, gst: "5", inclusive: false }).total).toBe(0);
  });
  it("flags what a food bill is missing", () => {
    expect(billChecks(bill)).toEqual([]);
    expect(billChecks({ ...bill, gstin: "", fssai: "12", billNo: "this number is far too long" })).toHaveLength(3);
  });
  it("never lets typed text become code, and says where the slip was made", () => {
    const html = billHtml({ ...bill, name: "<script>alert(1)</script>" }, "58");
    expect(html).not.toContain("<script>");
    expect(html).toContain("posbyxtsy.club");
  });
  it("moves to the next number and keeps its zeros", () => {
    expect([nextNumber("0009"), nextNumber("TAB/0099"), nextNumber("A-9/B"), nextNumber("X")]).toEqual(["0010", "TAB/0100", "A-10/B", "X"]);
  });
});

describe("free KOT maker", () => {
  it("prints dishes, quantities and notes, never a price", () => {
    const html = kotHtml({ outlet: "", station: "Tandoor", kotNo: "41", date: "", table: "Table 6", waiter: "Asha", lines: [{ name: "Paneer tikka", qty: 2, note: "less spicy" }, { name: "", qty: 1, note: "" }] }, "80");
    expect(html).toContain("KOT 41");
    expect(html).toContain("Note: less spicy");
    expect(html).toContain("Dishes: 2");
    expect(html).not.toMatch(/Rs\.|₹|GST/);
  });
});
