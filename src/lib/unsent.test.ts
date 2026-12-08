import { describe, expect, it } from "vitest";
import { unsentWarning } from "./unsent";

describe("signing out with unsent changes", () => {
  it("says nothing when everything has reached the cloud", () => { expect(unsentWarning(0)).toBeNull(); });
  it("warns before signing out while changes are still waiting", () => {
    expect(unsentWarning(1)).toMatch(/^1 change on this device hasn't reached the cloud yet/);
    expect(unsentWarning(3)).toMatch(/^3 changes on this device haven't reached the cloud yet/);
  });
});
