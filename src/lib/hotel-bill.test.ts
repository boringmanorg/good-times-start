import { describe, expect, it } from "vitest";
import { roomGst, stayChecks, stayHtml, stayTotals, type StayInput } from "./hotel-bill";

const stay: StayInput = {
  name: "Hill View", address: "Station Road", phone: "", gstin: "27AAAAA0000A1Z5", fssai: "12345678901234", registered: true,
  billNo: "0001", date: "2 Jan 2027", guest: "A. Guest", guestGstin: "", room: "101", checkIn: "31 Dec", checkOut: "2 Jan",
  lines: [{ kind: "room", name: "Double room, 2 nights", qty: 2, rate: 2500 }, { kind: "food", name: "Dinner", qty: 1, rate: 640 }, { kind: "other", name: "Laundry", qty: 1, rate: 200 }],
  discountPct: 0, foodGst: 5, otherGst: 18, advance: 2000, note: "",
};

describe("free hotel bill maker", () => {
  it("taxes each charge at its own rate", () => {
    // 5,640 at 5% = 141 + 141; 200 at 18% = 18 + 18; 5,840 + 318 = 6,158.
    expect(stayTotals(stay)).toEqual({ subtotal: 5840, discount: 0, taxable: 5840, taxes: [{ pct: 5, taxable: 5640, half: 141 }, { pct: 18, taxable: 200, half: 18 }], roundOff: 0, total: 6158, advance: 2000, balance: 4158 });
  });
  it("uses 5% up to ₹7,500 a night and 18% above it, on the price after discount", () => {
    expect([roomGst(7500), roomGst(7500.01)]).toEqual([5, 18]);
    const room = { ...stay, lines: [{ kind: "room" as const, name: "Suite", qty: 1, rate: 8000 }], advance: 0 };
    expect(stayTotals(room).taxes[0]!.pct).toBe(18);
    expect(stayTotals({ ...room, discountPct: 10 })).toMatchObject({ discount: 800, taxable: 7200, total: 7560, taxes: [{ pct: 5 }] });
  });
  it("adds no tax when the hotel isn't registered", () => {
    expect(stayTotals({ ...stay, registered: false }).total).toBe(5840);
    const html = stayHtml({ ...stay, registered: false }, "a5");
    expect(html).not.toContain("CGST");
    expect(html).not.toContain("GSTIN");
  });
  it("says when money goes back to the guest", () => {
    expect(stayHtml({ ...stay, advance: 7000 }, "a4")).toContain("To return to guest");
  });
  it("flags what is missing and never lets typed text become code", () => {
    expect(stayChecks(stay)).toEqual([]);
    expect(stayChecks({ ...stay, gstin: "", guest: "", fssai: "" })).toHaveLength(3);
    expect(stayHtml({ ...stay, guest: "<script>x</script>" }, "a4")).not.toContain("<script>");
  });
  it("ignores broken numbers", () => {
    expect(stayTotals({ ...stay, lines: [{ kind: "food", name: "", qty: Number.NaN, rate: 5 }], advance: -5 })).toMatchObject({ total: 0, advance: 0, taxes: [] });
  });
});
