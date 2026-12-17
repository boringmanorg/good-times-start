import { describe, expect, it } from "vitest";
import { launchElapsed, launchPlaysOn, shouldPlayLaunch } from "./launch-logic";

describe("launch splash", () => {
  it("plays once per window", () => {
    expect(shouldPlayLaunch(null)).toBe(true);
    expect(shouldPlayLaunch("1764100000000")).toBe(false);
  });
  it("skips the whole session when it starts on Tables, but plays from other staff screens", () => {
    expect(launchPlaysOn("/tables")).toBe(false);
    expect(launchPlaysOn("/")).toBe(true);
    expect(launchPlaysOn("/dashboard")).toBe(true);
  });
  it("carries on from where the loading screen left it", () => {
    expect(launchElapsed(1000, 1000)).toBe(0);
    expect(launchElapsed(1000, 2200)).toBe(1200);
    expect(launchElapsed(1000, 1000 + 3200)).toBeNull();
    expect(launchElapsed(-Infinity, 5000)).toBeNull();
  });
});
