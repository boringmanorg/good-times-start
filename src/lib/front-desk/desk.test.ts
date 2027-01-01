import { describe, expect, it } from "vitest";
import { deskList, minutesOld, nextSteps, paymentProblem, toDo } from "./desk";
import type { GuestLine } from "./live";

const T = "2030-01-05";
const g = (booking: number, o: Partial<GuestLine>): GuestLine => ({
  booking,
  guest: `Guest ${booking}`,
  via: "Reception",
  rooms: ["1"],
  arrives: T,
  leaves: "2030-01-06",
  nights: 1,
  balance: 0,
  state: "due",
  ...o,
});
const all = [
  g(1, { state: "in" }),
  g(2, { balance: 500 }),
  g(3, { arrives: "2030-01-03", leaves: T, state: "out" }),
  g(4, { arrives: "2030-01-03", leaves: T, state: "in", balance: 200 }),
  g(5, { arrives: "2030-01-07", leaves: "2030-01-08" }),
  g(6, { arrives: "2030-01-04" }),
];
const ids = (l: "arrivals" | "house" | "departures") => deskList(all, l, T).map((x) => x.booking);

describe("the front desk's day", () => {
  it("puts each booking on its lists, with the work first and late arrivals kept", () => {
    expect([ids("arrivals"), ids("house"), ids("departures")]).toEqual([
      [2, 6, 1],
      [1, 4],
      [4, 3],
    ]);
    expect([toDo(all, "arrivals", T), toDo(all, "departures", T)]).toEqual([2, 1]);
  });
  it("offers only what can be done: no check-out with money owing, nothing once gone or before the day", () => {
    expect(all.map((x) => nextSteps(x, T))).toEqual([
      ["check_out"],
      ["check_in", "collect"],
      [],
      ["collect"],
      [],
      ["check_in"],
    ]);
  });
  it("stops a wrong payment", () => {
    expect(paymentProblem(500, 500, "cash", "")).toBeNull();
    expect(paymentProblem(551.25, 551.25, "upi", "ABC1")).toBeNull();
    expect(paymentProblem(500, 501, "cash", "")).toMatch("₹500");
    expect(paymentProblem(500, 0, "cash", "")).toMatch("amount");
    expect(paymentProblem(500, 500, "upi", " ")).toMatch("transaction");
  });
  it("knows how old the reading is", () => {
    expect(minutesOld("2030-01-05T10:00+05:30", Date.parse("2030-01-05T10:25+05:30"))).toBe(25);
  });
});
