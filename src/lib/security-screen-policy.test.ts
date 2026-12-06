import { afterEach, describe, expect, it } from "vitest";
import { can, needsPin, setRolePolicy } from "./permissions";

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
});