import { describe, expect, it } from "vitest";
import { mergeStay, mergeUnitType } from "./merge";
import type { Stay, UnitType } from "./types";

const stay = (over: Partial<Stay> = {}): Stay => ({
  id: "s1",
  reference: "STY-1",
  source: "walk_in",
  status: "booked",
  checkIn: "2026-12-01",
  checkOut: "2026-12-03",
  guest: { name: "Asha", phone: "9876543210" },
  lines: [{ typeId: "t", units: 1, guests: 1, rate: 400, unitIds: [] }],
  charges: [],
  payments: [],
  createdAt: 1,
  createdBy: "a",
  ...over,
});
const pay = (id: string, at: number) => ({
  id,
  kind: "payment" as const,
  amount: 100,
  mode: "cash" as const,
  at,
  by: "x",
});

describe("merging a stay changed on two devices", () => {
  it("keeps both devices' payments, the cloud's first", () => {
    const base = stay({ payments: [pay("p0", 1)] });
    const local = stay({ payments: [pay("p0", 1), pay("mine", 3)] });
    const remote = stay({ payments: [pay("p0", 1), pay("theirs", 2)] });
    expect(mergeStay(base, local, remote).payments.map((p) => p.id)).toEqual([
      "p0",
      "theirs",
      "mine",
    ]);
  });
  it("never undoes a check-in made elsewhere, and keeps this device's note", () => {
    const base = stay();
    const local = stay({ notes: "Late arrival" });
    const remote = stay({ status: "checked_in", checkedInAt: 5 });
    const m = mergeStay(base, local, remote);
    expect(m.status).toBe("checked_in");
    expect(m.checkedInAt).toBe(5);
    expect(m.notes).toBe("Late arrival");
  });
  it("takes this device's new dates but the cloud's guest change", () => {
    const base = stay();
    const local = stay({ checkOut: "2026-12-04" });
    const remote = stay({ guest: { name: "Asha Rao", phone: "9876543210" } });
    const m = mergeStay(base, local, remote);
    expect(m.checkOut).toBe("2026-12-04");
    expect(m.guest.name).toBe("Asha Rao");
  });
});

const type = (over: Partial<UnitType> = {}): UnitType => ({
  id: "t",
  name: "Dorm",
  soldAs: "bed",
  rate: 400,
  maxGuests: 1,
  femaleOnly: false,
  gst: "auto",
  order: 1,
  ...over,
});

describe("merging a room type changed on two devices", () => {
  it("keeps a rate set here and nights sold elsewhere pulled there", () => {
    const base = type({ calendar: { "2026-12-01": { held: 1 } } });
    const local = type({ calendar: { "2026-12-01": { held: 1, rate: 450 } } });
    const remote = type({ calendar: { "2026-12-01": { held: 3 }, "2026-12-02": { held: 2 } } });
    expect(mergeUnitType(base, local, remote).calendar).toEqual({
      "2026-12-01": { held: 3, rate: 450 },
      "2026-12-02": { held: 2 },
    });
  });
  it("takes the engine's new name while keeping this device's rate plans", () => {
    const plans = [
      {
        id: "bf",
        name: "With breakfast",
        meal: "breakfast" as const,
        refundable: true,
        active: true,
      },
    ];
    const m = mergeUnitType(
      type(),
      type({ plans }),
      type({ name: "Bed in 8 Bed Mixed Dormitory" }),
    );
    expect(m.name).toBe("Bed in 8 Bed Mixed Dormitory");
    expect(m.plans).toEqual(plans);
  });
  it("lets this device remove a night's rate", () => {
    const base = type({ calendar: { "2026-12-01": { rate: 450 } } });
    expect(
      mergeUnitType(base, type(), type({ calendar: { "2026-12-01": { rate: 450 } } })).calendar,
    ).toBeUndefined();
  });
});
