import { describe, expect, it } from "vitest";
import { parseBoard } from "./board";
import { categories, houseTotals, inCategory, roomCards, shows } from "./house";
import { withLive, NO_LIVE } from "./live";

const day = "2030-01-02";
const board = withLive(
  parseBoard(
    {
      house: {
        hotel: "Test",
        read_at: "2030-01-02T04:00:00Z",
        types: [
          { id: 1, name: "Deluxe Room", sold: "room", rooms: ["1", "2"] },
          { id: 2, name: "Bed in 4 Bed Dormitory", sold: "bed", rooms: ["4A", "4B", "4C", "4D"] },
        ],
        closed: { "2": "2030-01-05" },
        states: { "4D": "needs cleaning" },
      },
      stays: [
        [1, "Asha Rao", ["1"], "2030-01-01", day, "in", "Airbnb", 500],
        [2, "Ben Roy", ["1"], day, "2030-01-04", "due", "Agoda", 900],
        [3, "Cara Das", ["4A", "4B"], "2030-01-01", "2030-01-03", "in", "Reception", 0],
        [4, "Dev Sen", ["4C"], day, "2030-01-03", "due", "Agoda", 100],
      ],
    },
    day,
  )!,
  NO_LIVE,
);

describe("the hotel today", () => {
  const cards = roomCards(board, new Map([["4B", 420]]));
  it("puts one guest's beds on one line, with who comes next and what is open", () => {
    expect(cards.map((c) => [c.room, c.taken, c.size])).toEqual([
      ["1", 1, 1],
      ["2", 0, 1],
      ["4", 2, 4],
    ]);
    expect(cards[0]!.lines).toMatchObject([{ mark: "leaving", next: "Ben Roy" }]);
    expect(cards[1]!.lines).toMatchObject([{ mark: "closed", closedUntil: "2030-01-05" }]);
    expect(cards[2]!.lines).toMatchObject([
      { beds: "A, B", mark: "in", bill: 420 },
      { beds: "C", mark: "coming" },
      { beds: "D", mark: "free", note: "needs cleaning" },
    ]);
  });
  it("counts what the desk asks for", () => {
    expect(houseTotals(board, cards)).toEqual({
      taken: 3,
      size: 6,
      out: { all: 1, left: 1 },
      coming: { all: 2, left: 2 },
      freeRooms: 0,
      freeBeds: 1,
      money: 1500,
      owing: 3,
      bills: 420,
    });
  });
  it("one category shows its own rooms and figures", () => {
    const t = (id: number, name: string, sold: "room" | "bed", rooms: string[]) => ({
      id,
      name,
      sold,
      rooms,
      free: [],
    });
    const b = {
      ...board,
      types: [
        ...board.types.slice(0, 1),
        t(3, "Suite", "room", ["9"]),
        t(4, "Bed in 8 Bed Mixed Dormitory", "bed", ["8A", "8B"]),
        t(5, "Bed in 6 Bed Standard Dormitory", "bed", ["3A"]),
        t(6, "Bed in 4 Bed Female Dormitory", "bed", ["7A"]),
      ],
      closed: { "7A": "2030-02-01" },
      stays: [
        { ...board.stays[0]!, rooms: ["1", "8A"], state: "in" as const, leaves: "2030-01-09" },
      ],
    };
    expect(categories(b).map((c) => c.value)).toEqual(["all", "private", "mixed", "standard"]);
    expect(categories({ ...b, closed: {} }).at(-1)?.value).toBe("other");
    const private_ = inCategory(b, "private"),
      mixed = inCategory(b, "mixed");
    expect([private_, mixed].map((x) => roomCards(x).map((c) => c.room))).toEqual([
      ["1", "2", "9"],
      ["8"],
    ]);
    expect(mixed.stays[0]?.rooms).toEqual(["8A"]);
    expect(houseTotals(mixed, roomCards(mixed))).toMatchObject({ taken: 1, size: 2 });
    expect(inCategory(b, "standard").stays).toEqual([]);
  });
  it("a figure shows only its rooms", () => {
    const all = cards.flatMap((c) => c.lines);
    const n = (f: Parameters<typeof shows>[1]) => all.filter((l) => shows(l, f)).length;
    expect([n("all"), n("in"), n("out"), n("coming"), n("free"), n("money"), n("bills")]).toEqual([
      5, 2, 1, 2, 1, 2, 1,
    ]);
  });
});
