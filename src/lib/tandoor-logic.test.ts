import { describe, expect, it } from "vitest";
import { closePlan, closedDishes, needsTandoor, tandoorCandidates } from "./tandoor-logic";

const dish = (id: string, name: string, category: string, station: string, available = true) => ({ id, name, category, station, available });
const menu = [
  dish("naan", "Naan", "Tandoori", "Tandoor"), dish("tikka", "Chicken Tikka", "Tandoori", "Tandoor"),
  dish("cbm", "Chicken Butter Masala", "Tandoori Gravies", "Indian"), dish("prawn", "Tandoori Prawns", "Tandoori", "Tandoor", false),
  dish("laccha", "Laccha Paratha", "Indian", "Tandoor"), dish("tawa", "Tawa Roti", "Hot Tandoori Breads", "Tandoor"),
  dish("dal", "Dal Tadka", "Indian", "Indian"),
];

describe("tandoor closed", () => {
  it("offers tandoor sections and the tandoor station, nothing else", () => expect(tandoorCandidates(menu).map((m) => m.id)).toEqual(["naan", "tikka", "cbm", "prawn", "laccha", "tawa"]));
  it("ticks tandoor sections (gravies too) but not tawa breads or dishes in other sections", () =>
    expect(tandoorCandidates(menu).filter((m) => needsTandoor(m, menu)).map((m) => m.id)).toEqual(["naan", "tikka", "cbm", "prawn"]));
  it("remembers the admin's own ticks", () => {
    expect(needsTandoor(menu[4]!, menu, { laccha: true })).toBe(true);
    expect(needsTandoor(menu[0]!, menu, { naan: false })).toBe(false);
  });
  it("goes by the kitchen station when the menu has no tandoor section", () => {
    const plain = [dish("n", "Naan", "Breads", "Tandoor"), dish("r", "Rice", "Breads", "Kitchen")];
    expect(plain.map((m) => needsTandoor(m, plain))).toEqual([true, false]);
  });
  it("leaves a dish that was already off alone, so opening doesn't switch it on", () => {
    const plan = closePlan(menu, new Set(["naan", "prawn", "cbm"]));
    expect(plan.ids).toEqual(["naan", "cbm"]);
    expect(plan.picks).toMatchObject({ naan: true, tikka: false, laccha: false });
    expect(plan.picks).not.toHaveProperty("dal");
  });
  it("counts only dishes still off, and is open when there are none", () => {
    const settings = { tandoorClosed: { at: 1, by: "Owner", ids: ["naan", "cbm", "gone"] } };
    const now = menu.map((m) => (m.id === "naan" ? { ...m, available: false } : m));
    expect(closedDishes(now, settings).map((m) => m.id)).toEqual(["naan"]);
    expect(closedDishes(menu, settings)).toEqual([]);
    expect(closedDishes(now, {})).toEqual([]);
  });
});
