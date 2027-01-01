import { describe, expect, it } from "vitest";
import type { Board } from "./board";
import {
  bookings,
  dayGuests,
  deskChanges,
  isLive,
  NO_LIVE,
  roomsNow,
  takenOn,
  withLive,
  type Live,
  type LiveBooking,
} from "./live";

// Invented guests only: this repository is public.
const T = "2030-01-01";
const board: Board = {
  hotel: "Test Hostel",
  day: T,
  made: "2030-01-01T07:00+05:30",
  nights: [T, "2030-01-02", "2030-01-03"],
  types: [
    {
      id: 1,
      name: "King Room",
      sold: "room",
      rooms: ["1", "6"],
      free: [0, 1, 2],
    },
    {
      id: 2,
      name: "Bed in 4 Bed Dormitory",
      sold: "bed",
      rooms: ["4A", "4B", "4C", "4D"],
      free: [1, 3, 4],
    },
  ],
  states: {},
  closed: { "4D": "2030-01-02" },
  stays: [
    {
      booking: 10,
      guest: "Asha Rao",
      rooms: ["1"],
      arrives: "2029-12-31",
      leaves: "2030-01-02",
      state: "in",
      via: "Agoda",
      balance: 0,
    },
    {
      booking: 11,
      guest: "Bimal Sen",
      rooms: ["6"],
      arrives: T,
      leaves: "2030-01-03",
      state: "due",
      via: "Reception",
      balance: 900,
    },
    {
      booking: 12,
      guest: "Chitra Devi",
      rooms: ["4A"],
      arrives: "2029-12-31",
      leaves: T,
      state: "out",
      via: "Goibibo",
      balance: 0,
    },
    {
      booking: 13,
      guest: "Dev Nair",
      rooms: ["4B", "4C"],
      arrives: T,
      leaves: "2030-01-02",
      state: "due",
      via: "Website",
      balance: 0,
    },
  ],
};
const b = (o: Partial<LiveBooking>): LiveBooking => ({
  id: 20,
  guest: "Esha Bora",
  via: "Booking.com",
  arrives: "2030-01-02",
  leaves: "2030-01-03",
  rooms: [[2, "2030-01-02", "2030-01-03"]],
  state: "due",
  balance: 500,
  total: 500,
  bookedAt: "2030-01-01T04:00:00Z",
  changedAt: "2030-01-01T04:00:00Z",
  ...o,
});
const live = (o: Partial<Live>): Live => ({ ...NO_LIVE, ...o });
const names = (x: Board) =>
  x.stays.map((s) => `${s.guest}:${s.rooms.join("+")}:${s.arrives.slice(8)}-${s.leaves.slice(8)}`);

describe("live bookings over the board", () => {
  it("adds a new booking under its type with no bed yet, one place per bed", () => {
    const x = withLive(
      board,
      live({
        bookings: [
          b({
            rooms: [
              [2, "2030-01-02", "2030-01-03"],
              [2, "2030-01-02", "2030-01-03"],
            ],
          }),
        ],
      }),
    );
    expect(names(x)).toContain("Esha Bora:?Bed in 4 Bed Dormitory+?Bed in 4 Bed Dormitory:02-03");
    expect(takenOn(x, board.types[1]!, "2030-01-02")).toBe(2);
  });
  it("leaves alone what the full board already knew", () => {
    const old = b({ id: 10, state: "gone", changedAt: "2030-01-01T01:29:00Z" });
    expect(
      withLive(board, live({ bookings: [old, b({ changedAt: "2030-01-01T01:00:00Z" })] })).stays,
    ).toHaveLength(4);
  });
  it("takes off a cancelled booking, also when it is known by another number", () => {
    const gone = (o: Partial<LiveBooking>) =>
      withLive(board, live({ bookings: [b({ state: "gone", rooms: [], ...o })] }));
    expect(names(gone({ id: 10 })).join()).not.toContain("Asha");
    expect(
      names(
        gone({ id: 99, guest: "asha  rao", arrives: "2029-12-31", leaves: "2030-01-02" }),
      ).join(),
    ).not.toContain("Asha");
    // never a booking made at Reception on a name alone
    expect(
      names(gone({ id: 99, guest: "Bimal Sen", arrives: T, leaves: "2030-01-03" })).join(),
    ).toContain("Bimal");
  });
  it("keeps the bed when only the dates change, and drops it when the number of beds does", () => {
    const longer = b({
      id: 13,
      guest: "Dev Nair",
      arrives: T,
      leaves: "2030-01-03",
      rooms: [
        [2, T, "2030-01-03"],
        [2, T, "2030-01-03"],
      ],
    });
    expect(names(withLive(board, live({ bookings: [longer] })))).toContain("Dev Nair:4B+4C:01-03");
    const fewer = { ...longer, rooms: longer.rooms.slice(1) };
    expect(names(withLive(board, live({ bookings: [fewer] })))).toContain(
      "Dev Nair:?Bed in 4 Bed Dormitory:01-03",
    );
  });
  it("shows the live free rooms", () => {
    const x = withLive(board, live({ free: { 2: { [T]: 0, "2030-01-02": 2 } } }));
    expect(x.types[1]!.free).toEqual([0, 2, 4]);
    // no live count for the rooms: what the stays leave
    expect(x.types[0]!.free).toEqual([0, 1, 2]);
  });
});

describe("bookings made at ZimmerStack's desk", () => {
  const base = { 2: { [T]: 1, "2030-01-02": 3, "2030-01-03": 4 } };
  it("shows rooms gone with no live booking to explain them", () => {
    const l = live({ base, free: { 2: { [T]: 1, "2030-01-02": 1, "2030-01-03": 2 } } });
    expect(deskChanges(board, l, T).map((c) => [c.type.id, c.count, c.from, c.to])).toEqual([
      [2, 2, "2030-01-02", "2030-01-04"],
    ]);
  });
  it("does not count a live booking twice, and says nothing without a base", () => {
    const free = { 2: { [T]: 1, "2030-01-02": 2, "2030-01-03": 4 } };
    expect(deskChanges(board, live({ base, free, bookings: [b({})] }), T)).toEqual([]);
    expect(deskChanges(board, live({ free }), T)).toEqual([]);
  });
});

describe("the other views", () => {
  it("counts free rooms from the stays when there is no live count, closed ones out", () => {
    expect(withLive(board, NO_LIVE).types.map((t) => t.free)).toEqual([
      [0, 1, 2],
      [1, 4, 4],
    ]);
  });
  it("knows each room as it stands today", () => {
    expect([...roomsNow(board)].map((r) => r.join(" "))).toEqual([
      "1 occupied",
      "6 arriving",
      "4A free",
      "4B arriving",
      "4C arriving",
      "4D closed",
    ]);
  });
  it("lists a day's check-outs and check-ins, a room change being neither", () => {
    const moved: Board = {
      ...board,
      stays: [
        ...board.stays,
        {
          booking: 30,
          guest: "Gita Das",
          rooms: ["4D"],
          arrives: "2029-12-30",
          leaves: T,
          state: "out",
          via: "Reception",
          balance: 0,
        },
        {
          booking: 30,
          guest: "Gita Das",
          rooms: ["4A"],
          arrives: T,
          leaves: "2030-01-02",
          state: "in",
          via: "Reception",
          balance: 0,
        },
      ],
    };
    const g = dayGuests(moved, T);
    expect([g.out.map((b) => b.booking), g.in.map((b) => b.booking)]).toEqual([[12], [11, 13]]);
    expect(bookings(moved.stays.filter((s) => s.booking === 30))).toMatchObject([
      {
        arrives: "2029-12-30",
        leaves: "2030-01-02",
        nights: 3,
        state: "in",
        parts: [{ rooms: ["4D"] }, { rooms: ["4A"] }],
      },
    ]);
  });
  it("knows when the line is quiet", () => {
    const at = Date.parse("2030-01-01T04:00:00Z");
    expect([
      isLive(live({ checkedAt: "2030-01-01T03:58:00Z" }), at),
      isLive(live({ checkedAt: "2030-01-01T03:50:00Z" }), at),
      isLive(NO_LIVE, at),
    ]).toEqual([true, false, false]);
  });
});
