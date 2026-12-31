import { describe, expect, it } from "vitest";
import { asSectionRules, dishClosed, nextOpening, openFirst, sectionState, windowsProblem, windowsText, withSections, type SectionRules } from "./section-hours";

const at = (hhmm: string, day = "2027-01-01") => Date.parse(`${day}T${hhmm}:00+05:30`);
const breakfast = [{ from: "08:45", to: "11:15" }], evening = [{ from: "16:30", to: "22:30" }];
const rules: SectionRules = { sectionHours: { Breakfast: breakfast, Tandoori: evening, Drinks: [...breakfast, ...evening] } };

describe("section timings", () => {
  it("opens and closes on the minute", () => {
    expect(["08:44", "08:45", "11:14", "11:15"].map((t) => sectionState("Breakfast", rules, at(t)).open)).toEqual([false, true, true, false]);
    expect(["11:14", "11:15", "16:29", "16:30", "22:30"].map((t) => sectionState("Drinks", rules, at(t)).open)).toEqual([true, false, false, true, false]);
  });
  it("says when it opens next, today or tomorrow", () => {
    expect(sectionState("Tandoori", rules, at("14:00")).note).toBe("Opens at 4:30 pm");
    expect(sectionState("Breakfast", rules, at("12:00")).note).toBe("Opens tomorrow at 8:45 am");
    expect(sectionState("Drinks", rules, at("12:00")).note).toBe("Opens at 4:30 pm");
  });
  it("a section with no timings is always open", () => expect(sectionState("Thali", rules, at("03:00"))).toEqual({ open: true, byHand: false, note: "" }));
  it("closed by hand, it stays closed until its next opening, then opens by itself", () => {
    const r = { ...rules, sectionOverride: withSections(rules, ["Tandoori"], false, "Owner", at("19:00")) };
    expect(sectionState("Tandoori", r, at("22:00"))).toMatchObject({ open: false, byHand: true, note: "Opens tomorrow at 4:30 pm" });
    expect(sectionState("Tandoori", r, at("16:29", "2027-01-02")).open).toBe(false);
    expect(sectionState("Tandoori", r, at("16:30", "2027-01-02")).open).toBe(true);
  });
  it("opened by hand early, it follows its timings again from the next opening and still closes at night", () => {
    const r = { ...rules, sectionOverride: withSections(rules, ["Tandoori"], true, "Owner", at("13:00")) };
    expect(["13:01", "16:29", "17:00", "22:31"].map((t) => sectionState("Tandoori", r, at(t)).open)).toEqual([true, true, true, false]);
  });
  it("with no timings, a hand change lasts until it is changed back", () => {
    const closed = { sectionOverride: withSections({}, ["Soups"], false, "Owner", at("19:00")) };
    expect(sectionState("Soups", closed, at("19:00", "2027-02-01"))).toMatchObject({ open: false, note: "Closed" });
    expect(withSections(closed, ["Soups"], true, "Owner", at("20:00"))).toEqual({});
  });
  it("closes and reopens every section at once, leaving nothing behind", () => {
    const all = ["Breakfast", "Tandoori", "Drinks", "Soups"], now = at("19:00");
    const closed = { ...rules, sectionOverride: withSections(rules, all, false, "Owner", now) };
    expect(all.some((c) => sectionState(c, closed, now).open)).toBe(false);
    const opened = { ...rules, sectionOverride: withSections(closed, all, true, "Owner", now) };
    expect(all.every((c) => sectionState(c, opened, now).open)).toBe(true);
    expect(Object.keys(opened.sectionOverride)).toEqual(["Breakfast"]);
  });
  it("section timings replace a dish's own serving time; without them the dish's time still counts", () => {
    const dish = { category: "Tandoori", hours: { from: "18:00", to: "20:00" } };
    expect(dishClosed(dish, rules, at("16:45"))).toBeNull();
    expect(dishClosed({ ...dish, category: "Thali" }, rules, new Date(2027, 0, 1, 16, 45).getTime())?.note).toBe("Served 6 pm–8 pm");
  });
  it("lists open sections first, in the menu's order", () => expect(openFirst(["Breakfast", "Drinks", "Tandoori", "Thali"], rules, at("19:00"))).toEqual(["Drinks", "Tandoori", "Thali", "Breakfast"]));
  it("handles a timing past midnight", () => {
    const late = { sectionHours: { Bar: [{ from: "18:00", to: "01:00" }] } };
    expect(["17:59", "23:30", "00:59", "01:00"].map((t) => sectionState("Bar", late, at(t)).open)).toEqual([false, true, true, false]);
  });
  it("next opening is always later than now, even at the opening minute", () => expect(nextOpening(evening, at("16:30"))).toBe(at("16:30", "2027-01-02")));
  it("explains wrong timings and describes good ones", () => {
    expect(windowsProblem([{ from: "", to: "22:30" }])).toContain("Timing 1");
    expect(windowsProblem([{ from: "10:00", to: "10:00" }])).toContain("can't be the same");
    expect(windowsProblem([])).toBeNull();
    expect(windowsText(rules.sectionHours!['Drinks'])).toBe("8:45 am–11:15 am, 4:30 pm–10:30 pm");
  });
  it("ignores malformed rules from the cloud", () => expect(asSectionRules({ hours: { A: "x", B: breakfast }, override: { C: null, D: { state: "maybe" } } })).toEqual({ sectionHours: { B: breakfast }, sectionOverride: {} }));
});
