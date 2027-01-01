import { describe, expect, it } from "vitest";
import type { Order, RestaurantTable } from "../types";
import type { RoomGuest } from "./room-guests";
import { planMoves, stayFor, unpaidAfterCheckout } from "./room-moves";

const guest = (room: string, booking = 7, state: "in" | "due" = "in"): RoomGuest => ({
  room,
  booking,
  guest: booking === 7 ? "Asha Rao" : "Ben Roy",
  phone: null,
  leaves: "2030-01-09",
  state,
});
const table = (room: string, status: RestaurantTable["status"] = "free"): RestaurantTable => ({
  id: `ROOM-${room}`,
  label: `Room ${room}`,
  section: "Rooms",
  seats: 1,
  status,
  runningTotal: 0,
});
const bill = (uid: string, room: string, rooms: string[], over: Partial<Order> = {}) =>
  ({
    uid,
    billNo: "",
    tableId: `ROOM-${room}`,
    status: "held",
    total: 420,
    createdAt: 1,
    lines: [{ itemId: "x", name: "Tea", price: 30, qty: 1 }],
    stay: { booking: 7, rooms },
    ...over,
  }) as unknown as Order;
const floor = [table("5A", "occupied"), table("5B"), table("5F"), table("1"), table("6")];

describe("bills follow their guest", () => {
  it("ties a bill to the guest checked in to that room, in their own name", () => {
    const g = [guest("5A"), guest("5B")];
    expect(stayFor(g[0]!, { name: "asha rao" }, g)).toEqual({ booking: 7, rooms: ["5A", "5B"] });
    expect(stayFor(g[0]!, { name: "A visitor" }, g)).toBeNull();
    expect(stayFor(guest("5A", 7, "due"), { name: "Asha Rao" }, g)).toBeNull();
  });
  it("moves by itself when there is one new room", () => {
    expect(planMoves([bill("a", "5A", ["5A"])], [guest("1")], floor)).toMatchObject([
      { uid: "a", from: "5A", auto: { room: "1", kind: "free" }, rooms: ["1"] },
    ]);
    // One of three beds changed: the other two were theirs already.
    expect(
      planMoves([bill("a", "5A", ["5A", "5B"])], [guest("5B"), guest("5F")], floor)[0]?.auto?.room,
    ).toBe("5F");
  });
  it("leaves a bill alone while its guest is there, out, still to arrive, or not known", () => {
    const b = bill("a", "5A", ["5A"]);
    expect(planMoves([b], [guest("5A"), guest("1")], floor)).toEqual([]);
    expect(planMoves([b], [], floor)).toEqual([]);
    expect(planMoves([b], [guest("1", 7, "due")], floor)).toEqual([]);
    expect(planMoves([bill("a", "5A", ["5A"], { stay: undefined })], [guest("1")], floor)).toEqual(
      [],
    );
    expect(planMoves([b], [guest("1", 8)], floor)).toEqual([]);
  });
  it("asks when two rooms are possible, and never puts a bill on somebody else's", () => {
    const two = planMoves([bill("a", "5A", ["5A"])], [guest("1"), guest("6")], floor)[0]!;
    expect([two.auto, two.options.map((o) => o.room)]).toEqual([null, ["1", "6"]]);
    const other = bill("z", "1", ["1"], { stay: { booking: 8, rooms: ["1"] } });
    const full = planMoves(
      [bill("a", "5A", ["5A"]), other],
      [guest("1"), guest("1", 8)],
      [table("5A", "occupied"), table("1", "occupied")],
    );
    expect(full).toMatchObject([
      { auto: null, options: [], blocked: "Room 1 has another bill open" },
    ]);
    expect(planMoves([bill("a", "5A", ["5A"])], [guest("2G")], floor)[0]?.blocked).toMatch(
      /2G isn't on the floor plan/,
    );
    // Someone is taking a first order there on another counter.
    expect(
      planMoves(
        [bill("a", "5A", ["5A"])],
        [guest("1")],
        [table("5A", "occupied"), table("1", "occupied")],
      )[0]?.auto,
    ).toBeNull();
  });
  it("two beds going into one room: the first moves, the second may join it", () => {
    const a = bill("a", "5A", ["5A", "5B"]),
      b = bill("b", "5B", ["5A", "5B"], { createdAt: 2 });
    const first = planMoves(
      [a, b],
      [guest("1")],
      [table("5A", "occupied"), table("5B", "occupied"), table("1")],
    );
    expect(first.map((m) => m.auto?.room)).toEqual(["1", undefined].map((x) => x));
    const then = planMoves(
      [{ ...a, tableId: "ROOM-1", stay: { booking: 7, rooms: ["1"] } }, b],
      [guest("1")],
      [table("5B", "occupied"), table("1", "occupied")],
    );
    expect(then).toMatchObject([{ uid: "b", auto: null, options: [{ room: "1", kind: "join" }] }]);
  });
  it("keeps a checked-out guest's bill open and named until it is paid", () => {
    const b = bill("a", "5A", ["5A"], { customer: { name: "Asha Rao", phone: "9876543210" } });
    expect(planMoves([b], [guest("5A", 8)], floor)).toEqual([]);
    expect(unpaidAfterCheckout([b], [guest("5A", 8)], floor)).toMatchObject([
      { uid: "a", label: "Room 5A", guest: "Asha Rao", total: 420, now: "Ben Roy" },
    ]);
    expect(unpaidAfterCheckout([b], [guest("6", 8)], floor)[0]?.now).toBeNull();
    expect(unpaidAfterCheckout([b], [guest("5A")], floor)).toEqual([]);
    // Between two rooms: still a guest of the house.
    expect(unpaidAfterCheckout([b], [guest("1", 7, "due")], floor)).toEqual([]);
    expect(unpaidAfterCheckout([{ ...b, status: "settled" }], [guest("6", 8)], floor)).toEqual([]);
  });
  it("a QR bill moves beside a staff bill, and the staff bill beside a QR one", () => {
    const qr = bill("q", "5A", ["5A"], { source: "qr" } as Partial<Order>),
      staff = bill("s", "5A", ["5A"]);
    expect(planMoves([qr, staff], [guest("1")], floor).map((m) => m.auto?.room)).toEqual([
      "1",
      "1",
    ]);
  });
});
