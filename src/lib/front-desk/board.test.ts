import { describe, expect, it } from "vitest";
import {
  bars,
  closedNights,
  dayLists,
  freeOn,
  indiaToday,
  parseBoard,
  places,
  rupees,
  unplaced,
  type Board,
} from "./board";

// Invented guests only: this repository is public.
const raw = {
  v: 1,
  hotel: "Test Hostel",
  day: "2030-01-01",
  made: "2030-01-01T06:50+05:30",
  nights: ["2030-01-01", "2030-01-02", "2030-01-03"],
  types: [
    { id: 1, name: "Glass House", sold: "room", rooms: ["666"], free: [0, 1, 1], price: [1, 1, 1] },
    {
      id: 2,
      name: "King Room with Mountain View",
      sold: "room",
      rooms: ["1", "6"],
      free: [1, 1, 2],
      price: [1, 1, 1],
    },
    {
      id: 3,
      name: "Bed in 6 Bed Dormitory",
      sold: "bed",
      rooms: ["4A", "4B", "4C", "5A", "5B"],
      free: [2, 3, 5],
      price: [1, 1, 1],
    },
  ],
  closed: { "5B": "2030-01-02" },
  stays: [
    [1, "Asha Rao", ["1"], "2029-12-30", "2030-01-01", "out", "the desk", 0],
    [1, "Asha Rao", ["4A", "4B"], "2030-01-01", "2030-01-02", "in", "the desk", 0],
    [2, "Bimal Sen", ["4B", "4A"], "2029-12-31", "2030-01-01", "out", "Agoda", 200],
    [3, "Chitra Devi", ["4C"], "2029-12-31", "2030-01-01", "out", "Goibibo", 0],
    [4, "Chitra  Devi", ["4C"], "2030-01-01", "2030-01-03", "in", "Goibibo", 0],
    [
      5,
      "Dev Nair",
      ["666", "1"],
      "2030-01-01",
      "2030-01-02",
      "due",
      "the hotel's booking page",
      551.25,
    ],
    [6, "Esha Bora", ["5A"], "2029-12-31", "2030-01-01", "due", "the desk", 0],
    [
      7,
      "Farid Ali",
      ["?Bed in 6 Bed Dormitory"],
      "2030-01-02",
      "2030-01-09",
      "due",
      "the desk",
      700,
    ],
  ],
};
const board = parseBoard(raw) as Board;

describe("front desk board", () => {
  it("refuses what isn't a board", () => {
    expect(parseBoard(null)).toBeNull();
    expect(parseBoard({ v: 2, stays: [], nights: [], types: [] })).toBeNull();
    expect(board.stays).toHaveLength(8);
    expect(board.stays[5]?.via).toBe("Website");
  });
  it("writes rooms the way staff say them", () => {
    expect(places(board, ["4B", "1", "4A", "666"]).map((p) => `${p.name} | ${p.beds}`)).toEqual([
      "Room 1 | Private room",
      "Room 4 | Beds A, B",
      "Glass House | Private room",
    ]);
  });
  it("lists who goes out, room by room, numbered, with room changes after them", () => {
    const l = dayLists(board, "2030-01-01");
    expect(l.out.map((r) => `${r.no} ${r.place.name} ${r.place.beds} ${r.guest}`)).toEqual([
      "1 Room 4 Beds A, B Bimal Sen",
      "2 Room 5 Bed A Esha Bora",
    ]);
    expect(l.changes).toHaveLength(1);
    expect([
      l.changes[0]?.no,
      l.changes[0]?.guest,
      l.changes[0]?.from[0]?.name,
      l.changes[0]?.to[0]?.beds,
    ]).toEqual([3, "Asha Rao", "Room 1", "Beds A, B"]);
    expect(l.stayingOn).toEqual(["Chitra  Devi (Room 4, Bed C)"]);
    expect(l.owing).toEqual([{ guest: "Bimal Sen", balance: 200 }]);
  });
  it("lists arrivals once per booking and adds the balance once", () => {
    const l = dayLists(board, "2030-01-01");
    expect(l.arrivals.map((a) => [a.guest, a.places.length, a.nights, a.balance])).toEqual([
      ["Dev Nair", 2, 1, 551.25],
    ]);
    expect(l.total).toBe(551.25);
    const next = dayLists(board, "2030-01-02");
    expect(next.arrivals[0]?.places[0]?.name).toBe("Not given yet");
  });
  it("accounts for every bed leaving and arriving", () => {
    for (const day of board.nights) {
      const l = dayLists(board, day);
      const beds = (ps: { beds: string }[]) =>
        ps.reduce((n, p) => n + (p.beds.startsWith("Bed") ? p.beds.split(",").length : 1), 0);
      const same = l.stayingOn.length;
      const leaving = board.stays
        .filter((s) => s.leaves === day)
        .reduce((n, s) => n + s.rooms.length, 0);
      const coming = board.stays
        .filter((s) => s.arrives === day)
        .reduce((n, s) => n + s.rooms.length, 0);
      expect(
        beds(l.out.map((o) => o.place)) + l.changes.reduce((n, c) => n + beds(c.from), 0) + same,
      ).toBe(leaving);
      expect(
        l.arrivals.reduce((n, a) => n + beds(a.places), 0) +
          l.changes.reduce((n, c) => n + beds(c.to), 0) +
          same,
      ).toBe(coming);
    }
  });
  it("draws stays from midday to midday and clips them to the days shown", () => {
    expect(bars(board, "1").map((b) => [b.stay.guest, b.start, b.end, b.cutLeft])).toEqual([
      ["Asha Rao", 0, 0.5, true],
      ["Dev Nair", 0.5, 1.5, false],
    ]);
    expect(bars(board, "4C", ["2030-01-04"])).toEqual([]);
    expect(closedNights(board, "5B")).toBe(1);
    expect(closedNights(board, "5A")).toBe(0);
    expect(unplaced(board, board.types[2]!).map((s) => s.guest)).toEqual(["Farid Ali"]);
    expect(freeOn(board, "2030-01-02")).toEqual({ rooms: 2, beds: 3 });
  });
  it("counts days on India's clock and writes rupees plainly", () => {
    expect(indiaToday(Date.parse("2030-01-01T18:45:00Z"))).toBe("2030-01-02");
    expect([rupees(0), rupees(5000), rupees(551.25), rupees(12500.5)]).toEqual([
      "Nil",
      "₹5,000",
      "₹551.25",
      "₹12,500.50",
    ]);
  });
});
