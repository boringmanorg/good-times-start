import { describe, expect, it } from "vitest";
import { payLaterAllowed, paymentStepDone } from "./guest-payment-logic";
import { qrOrderNote } from "./guest-order-logic";
import { kotSlip } from "./slip";
import type { Kot } from "./types";

describe("every QR order waits for payment; staff may choose Pay later (owner, 11 Dec 2026)", () => {
  it("Pay later only for guests on the property", () => {
    expect(payLaterAllowed("table", null)).toBe(true); // room and table QRs
    expect(payLaterAllowed("online", "dine-in")).toBe(true);
    expect(payLaterAllowed("online", "takeaway")).toBe(false);
    expect(payLaterAllowed("online", "delivery")).toBe(false);
  });
  it("the payment step is done when paid, on Pay later, or for an older order with nothing to collect", () => {
    expect(paymentStepDone("awaiting_confirm", false)).toBe(false);
    expect(paymentStepDone("awaiting_payment", false)).toBe(false);
    expect(paymentStepDone("proof_sent", false)).toBe(false);
    expect(paymentStepDone("awaiting_confirm", true)).toBe(true);
    expect(paymentStepDone("paid", false)).toBe(true);
    expect(paymentStepDone("none", false)).toBe(true);
  });
});

describe("the QR number goes on top of the KOT, item notes stay item notes", () => {
  it("order note carries no order code", () => {
    expect(qrOrderNote({ channel: "table", order_type: null, pickup_at: null, note: "Less spicy please", delivery_address: null, delivery_landmark: null })).toBe("Less spicy please");
    expect(qrOrderNote({ channel: "table", order_type: null, pickup_at: null, note: null, delivery_address: null, delivery_landmark: null })).toBe("");
    expect(qrOrderNote({ channel: "online", order_type: "delivery", pickup_at: null, note: "Ring twice", delivery_address: "12 Pine Rd\nMap: https://maps.app.goo.gl/x", delivery_landmark: "NIFT" })).toBe("Delivery to 12 Pine Rd, near NIFT · Ring twice");
  });
  it("prints QR ORDER at the top and leaves the first item's note alone", () => {
    const kot: Kot = { orderId: 1, billNo: "", station: "Kitchen", kind: "order", kotNo: "KOT/0412", qrNo: "QR/0023", orderNote: "Less spicy please", tableLabel: "Room 1", createdAt: Date.UTC(2026, 11, 11, 15, 0), status: "new",
      lines: [{ name: "XTSY Chicken Biryani", qty: 2 }, { name: "Naan", qty: 3, note: "Butter" }] };
    const text = kotSlip([kot], 80).lines.map((l) => l.text);
    const qrAt = text.findIndex((t) => t.includes("QR ORDER: QR/0023"));
    const firstItem = text.findIndex((t) => t.includes("Biryani"));
    expect(qrAt).toBeGreaterThan(-1);
    expect(qrAt).toBeLessThan(firstItem);
    expect(text.findIndex((t) => t.includes("ORDER NOTE: Less spicy please"))).toBeLessThan(firstItem);
    // Only the naan has an item note.
    expect(text.filter((t) => t.includes("NOTE:") && !t.includes("ORDER NOTE")).map((t) => t.trim()).join("|")).toBe("NOTE: Butter");
  });
});
