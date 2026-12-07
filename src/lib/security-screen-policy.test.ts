import { afterEach, describe, expect, it } from "vitest";
import { can, needsPin, setRolePolicy } from "./permissions";
import { reportAction } from "./report-access";

afterEach(() => setRolePolicy(undefined, undefined));

describe("protected sales authority", () => {
  it("refuses sales access when the cashier's report switch is off", () => {
    setRolePolicy({ cashier: { actions: { salesSummary: "off" } } }, undefined);
    expect(can({ role: "cashier" }, "reports.summary")).toBe(false);
  });
  it("requires approval when the cashier's report switch requires a code", () => {
    setRolePolicy({ cashier: { actions: { salesSummary: "pin" } } }, undefined);
    expect(can({ role: "cashier" }, "reports.summary")).toBe(true);
    expect(needsPin({ role: "cashier" }, "reports.summary")).toBe(true);
  });
  it("does not give a signed-out visitor report authority", () => {
    expect(can(null, "reports.summary")).toBe(false);
  });
  it("keeps cashier receipts available when sales reports are off", () => {
    setRolePolicy({ cashier: { actions: { salesSummary: "off" } } }, undefined);
    expect(can({ role: "cashier" }, reportAction("bills"))).toBe(true);
    expect(can({ role: "cashier" }, reportAction("overview"))).toBe(false);
  });
  it("does not require a sales code for receipts while sales remain protected", () => {
    setRolePolicy({ cashier: { actions: { salesSummary: "pin" } } }, undefined);
    expect(needsPin({ role: "cashier" }, reportAction("bills"))).toBe(false);
    for (const tab of ["overview", "summary", "items"]) {
      expect(needsPin({ role: "cashier" }, reportAction(tab))).toBe(true);
    }
  });
});