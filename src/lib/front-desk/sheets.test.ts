import { describe, expect, it } from "vitest";
import { dayLists, parseBoard, type Board } from "./board";
import { listTables, sheetHtml, type Cell } from "./sheets";

const raw = {
  house: {
    hotel: "Test Hostel",
    read_at: "2030-01-01T06:50+05:30",
    types: [
      { id: 1, name: "King Room", sold: "room", rooms: ["1", "2"] },
      { id: 2, name: "Bed in 6 Bed Dormitory", sold: "bed", rooms: ["4A", "4B", "4C", "5A"] },
    ],
  },
  stays: [
    [1, "Asha Rao", ["4A"], "2029-12-31", "2030-01-01", "in", "Agoda", 0],
    [2, "Bimal Sen", ["4C", "4B"], "2029-12-30", "2030-01-04", "in", "Reception", 0],
    [3, "Chitra Devi", ["1"], "2030-01-01", "2030-01-02", "due", "Reception", 700],
    [4, "Dev Nair", ["5A"], "2030-01-01", "2030-01-03", "due", "Goibibo", 0],
    [5, "Esha Bora", ["2"], "2029-12-31", "2030-01-01", "in", "Website", 0],
    [6, "Esha Bora", ["2"], "2030-01-01", "2030-01-02", "due", "Website", 0],
    [7, "Farid Ali", ["5A"], "2029-12-28", "2030-01-02", "out", "Airbnb", 0],
  ],
};
const board = parseBoard(raw, "2030-01-01") as Board;
const say = (c: Cell | undefined) => (typeof c === "string" ? c : (c?.bold ?? c?.text ?? "☐"));

describe("the printed sheets", () => {
  it("keeps every table to the width of the paper", () => {
    for (const kind of ["housekeeping", "arrivals"] as const)
      for (const t of listTables(kind, board, "2030-01-01")) {
        expect(t.widths.reduce((a, b) => a + b, 0)).toBe(523);
        expect(t.widths).toHaveLength(t.head.length);
        for (const r of t.rows)
          expect(r.reduce((n, c) => n + (typeof c === "string" ? 1 : (c.span ?? 1)), 0)).toBe(
            t.head.length,
          );
      }
  });
  it("lists the guests staying on below the check-outs, with room for the check out time", () => {
    const [out, house] = listTables("housekeeping", board, "2030-01-01");
    expect(out?.head).toContain("Check out time");
    expect(out?.head).not.toContain("Cleaned");
    expect(out?.rows.map((r) => r.map(say))).toEqual([
      ["1", "Room 4", "Bed A", "Asha Rao", "", "☐"],
    ]);
    // Same bed under a new booking stays on; a guest who left early isn't in the house.
    expect(house?.rows.map((r) => r.map(say))).toEqual([
      ["Room 2", "Esha Bora", "Wed, 2 Jan", "Room 4, Beds B, C", "Bimal Sen", "Fri, 4 Jan"],
    ]);
  });
  it("counts another day's in-house guests by the nights around it", () => {
    expect(dayLists(board, "2030-01-02").inHouse.map((g) => g.guest)).toEqual([
      "Bimal Sen",
      "Dev Nair",
    ]);
  });
  it("says where each arrival was booked, and Direct for the desk", () => {
    const t = listTables("arrivals", board, "2030-01-01")[0];
    const at = t?.head.indexOf("Source") ?? -1;
    expect(t?.rows.slice(0, -1).map((r) => [say(r[0]), say(r[at])])).toEqual([
      ["Chitra Devi", "Direct"],
      ["Dev Nair", "Goibibo"],
    ]);
  });
  it("says Paid for a guest who is in or booked through a site, and Nil for a desk booking still to come", () => {
    const one = (state: string, via: string, due: number) => {
      const b = parseBoard(
        { ...raw, stays: [[1, "Asha Rao", ["1"], "2030-01-01", "2030-01-02", state, via, due]] },
        "2030-01-01",
      ) as Board;
      return say(listTables("arrivals", b, "2030-01-01")[0]?.rows[0]?.at(-1));
    };
    expect(one("in", "Reception", 0)).toBe("Paid");
    expect(one("due", "Booking.com", 0)).toBe("Paid");
    expect(one("due", "Website", 0)).toBe("Paid");
    expect(one("due", "Reception", 0)).toBe("Nil");
    expect(one("in", "Agoda", 350)).toBe("₹350");
  });
  it("puts the number of guests beside each name: a bed is one, a private room what the PMS says", () => {
    const b = parseBoard(
      {
        ...raw,
        stays: [
          [
            1,
            "Asha Rao",
            ["1", "2"],
            "2030-01-01",
            "2030-01-02",
            "due",
            "Agoda",
            0,
            null,
            null,
            { 1: 2, 2: 3 },
          ],
          [2, "Bimal Sen", ["4A", "4B"], "2030-01-01", "2030-01-02", "due", "Reception", 0],
          [3, "Chitra Devi", ["5A"], "2029-12-31", "2030-01-01", "in", "Reception", 0],
          [4, "Dev Nair", ["4C"], "2029-12-31", "2030-01-03", "in", "Reception", 0],
        ],
      },
      "2030-01-01",
    ) as Board;
    const small = (c: Cell | undefined) => (typeof c === "object" ? c.small : undefined);
    const arrivals = listTables("arrivals", b, "2030-01-01")[0]!;
    expect(arrivals.heading).toBe("Checking in today [7 guests]");
    expect(arrivals.rows.slice(0, 2).map((r) => small(r[0]))).toEqual(["[5 guests]", "[2 guests]"]);
    const [out, house] = listTables("housekeeping", b, "2030-01-01");
    expect(small(out?.rows[0]?.[3])).toBe("[1 guest]");
    expect(house?.heading).toBe("In-house guests, staying on [1 guest]");
  });
  it("gives no number, and no total, while a private room's guests aren't known", () => {
    const t = listTables("arrivals", board, "2030-01-01")[0]!;
    expect(t.heading).toBe("Checking in today");
    expect(t.rows[0]?.[0]).toEqual({ bold: "Chitra Devi" });
  });
  it("is signed by XTSY POS only", () => {
    for (const kind of ["housekeeping", "arrivals"] as const) {
      const html = sheetHtml(kind, board, "2030-01-01", "");
      expect(html).toContain("XTSY™ POS");
      expect(html).not.toMatch(/zimmer|reception/i);
    }
  });
  it("gives the real check-in and check-out times once the PMS has them, and leaves the rest to write in", () => {
    const b = parseBoard(
      {
        ...raw,
        stays: [
          [
            1,
            "Asha Rao",
            ["4A"],
            "2029-12-31",
            "2030-01-01",
            "out",
            "Agoda",
            0,
            null,
            "2030-01-01T04:20:00+00:00",
          ],
          [
            2,
            "Bimal Sen",
            ["4B"],
            "2029-12-31",
            "2030-01-01",
            "in",
            "Agoda",
            0,
            "2029-12-31T08:00:00+00:00",
            null,
          ],
          [
            3,
            "Chitra Devi",
            ["1"],
            "2030-01-01",
            "2030-01-02",
            "in",
            "Website",
            0,
            "2030-01-01T06:23:31+00:00",
            null,
          ],
          [4, "Dev Nair", ["5A"], "2030-01-01", "2030-01-03", "due", "Goibibo", 300, null, null],
          [5, "Esha Bora", ["2"], "2030-01-01", "2030-01-02", "in", "Reception", 0, null, null],
        ],
      },
      "2030-01-01",
    ) as Board;
    const col = (kind: "housekeeping" | "arrivals", name: string) => {
      const t = listTables(kind, b, "2030-01-01")[0]!;
      return t.rows.map((r) => [say(r[t.head.indexOf("Guest")]), say(r[t.head.indexOf(name)])]);
    };
    expect(col("arrivals", "Checked in").slice(0, -1)).toEqual([
      ["Chitra Devi", "11:53 AM"],
      ["Esha Bora", "Yes"],
      ["Dev Nair", ""],
    ]);
    expect(col("housekeeping", "Check out time")).toEqual([
      ["Asha Rao", "9:50 AM"],
      ["Bimal Sen", ""],
    ]);
  });
});
