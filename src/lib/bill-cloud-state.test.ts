import { describe, expect, it } from "vitest";
import { billCloudState, OUTBOX_STUCK_MS, parseHeldReasons } from "./bill-cloud-state";

const base = { uid: "b1", held: [], reasons: {}, conflictKeys: [], outboxAt: undefined, online: true, now: 1_000_000 };

describe("billCloudState: a running bill that only this device has", () => {
  it("says nothing for a synced bill", () => {
    expect(billCloudState(base)).toBeNull();
  });
  it("names the cloud's reason for a refused bill", () => {
    const s = billCloudState({ ...base, held: [["order", "b1"]], reasons: { "order:b1": "NC (complimentary) is switched off for this role." } });
    expect(s?.kind).toBe("refused");
    expect(s?.text).toContain("NC (complimentary) is switched off");
    expect(s?.text).toContain("admin can't see it");
  });
  it("keeps saying why while a refused bill is offered again", () => {
    expect(billCloudState({ ...base, reasons: { "order:b1": "no" }, outboxAt: base.now - 1000 })?.kind).toBe("refused");
    // Accepted since: reason cleared, nothing waiting.
    expect(billCloudState({ ...base, reasons: { "order:b1": "no" } })).toBeNull();
  });
  it("ignores other bills' refusals", () => {
    expect(billCloudState({ ...base, held: [["order", "b2"], ["kot", "b1"]] })).toBeNull();
  });
  it("flags a conflict", () => {
    expect(billCloudState({ ...base, conflictKeys: ["order:b1"] })?.kind).toBe("conflict");
  });
  it("flags an upload waiting too long, only when online", () => {
    const old = base.now - OUTBOX_STUCK_MS - 60_000;
    expect(billCloudState({ ...base, outboxAt: old })?.kind).toBe("stuck");
    expect(billCloudState({ ...base, outboxAt: old, online: false })).toBeNull();
    expect(billCloudState({ ...base, outboxAt: base.now - 10_000 })).toBeNull();
  });
  it("reads saved reasons defensively", () => {
    expect(parseHeldReasons('{"order:a":"no","x":3}')).toEqual({ "order:a": "no" });
    expect(parseHeldReasons("not json")).toEqual({});
    expect(parseHeldReasons(undefined)).toEqual({});
  });
});
