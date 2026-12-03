import { describe, expect, it } from "vitest";
import { consoleHash, filterMatches, parseConsoleHash, productOf, PRODUCTS, restaurantMatches, SECTIONS } from "./products";
import { DEFAULT_OFF, FEATURES, PUBLIC_PLANS, featureName, seatAppsFor } from "./plans";

const RID = "66c66ac4-efce-492b-b709-1c2b38d9cd78";

describe("XTSY products (website)", () => {
  it("only Restaurant POS is live; Hostel POS is a pilot shown on the website", () => {
    expect(PRODUCTS.filter((p) => p.status === "live").map((p) => p.id)).toEqual(["restaurant_pos"]);
    expect(PRODUCTS.find((p) => p.id === "hostel_pos")?.status).toBe("pilot");
  });
  it("outlets without a product are Restaurant POS", () => {
    expect(productOf(undefined)).toBe("restaurant_pos");
    expect(productOf("nonsense")).toBe("restaurant_pos");
  });
});

describe("console address", () => {
  it("round-trips tab → outlet → section", () => {
    const routes = [
      { tab: "plans" as const },
      { tab: "outlets" as const },
      { tab: "outlets" as const, restaurant: RID, section: "users" as const },
      { tab: "outlets" as const, restaurant: RID, section: "overview" as const },
    ];
    for (const r of routes) expect(parseConsoleHash(consoleHash(r))).toEqual(r);
    expect(consoleHash({ tab: "outlets", restaurant: RID, section: "overview" })).toBe(`#outlets/${RID}`);
  });
  it("keeps old links working and ignores junk", () => {
    expect(parseConsoleHash("#restaurants")).toEqual({ tab: "outlets" });
    expect(parseConsoleHash(`#products/restaurant_pos/${RID}/users`)).toEqual({ tab: "outlets", restaurant: RID, section: "users" });
    expect(parseConsoleHash("#infra")).toEqual({ tab: "system" });
    expect(parseConsoleHash("")).toEqual({ tab: "overview" });
    expect(parseConsoleHash("#nope")).toEqual({ tab: "overview" });
    expect(parseConsoleHash("#outlets/not-a-uuid")).toEqual({ tab: "outlets" });
    expect(parseConsoleHash(`#outlets/${RID}/bogus`).section).toBe("overview");
  });
  it("has no hostel, channel, sandbox or Swiggy & Zomato sections", () => {
    const ids: string[] = SECTIONS.map((s) => s.v);
    for (const gone of ["channel", "integrations", "sandbox"]) expect(ids).not.toContain(gone);
    expect(parseConsoleHash(`#outlets/${RID}/integrations`).section).toBe("overview");
  });
  it("searches and filters the list", () => {
    const r = { name: "TAB Bistro by XTSY", slug: "tab-bistro-qr", city: "New Shillong", planName: "Pro" };
    expect(restaurantMatches(r, "bistro")).toBe(true);
    expect(restaurantMatches(r, "shillong")).toBe(true);
    expect(restaurantMatches(r, "pro")).toBe(true);
    expect(restaurantMatches(r, "cafe")).toBe(false);
    expect(filterMatches({ live: true, status: "active" }, "live")).toBe(true);
    expect(filterMatches({ live: false, status: "suspended" }, "stopped")).toBe(true);
    expect(filterMatches({ live: true, status: "trialing" }, "trial")).toBe(true);
    expect(filterMatches({ live: true, status: "active" }, "due")).toBe(false);
  });
});

describe("Restaurant POS features", () => {
  it("has no hostel or aggregator features", () => {
    const ids: string[] = FEATURES;
    for (const gone of ["pms", "channel_manager", "booking_engine", "aggregators", "restaurant_link", "multi_property"]) expect(ids).not.toContain(gone);
    expect(featureName("billing")).toBe("Billing, KOTs and tables");
  });
  it("device seats are POS, Waiter and Manager", () => {
    expect(seatAppsFor().map(([a]) => a)).toEqual(["pos", "waiter", "manager"]);
  });
  it("approved prices: Basic and Pro only", () => {
    expect(PUBLIC_PLANS.map((p) => p.price)).toEqual([299, 699]);
    expect(DEFAULT_OFF).not.toContain("restaurant_link" as never);
  });
});

describe("room pricing helper (kept for client prices)", async () => {
  const { stayPlanTotal, roomPriceText } = await import("./plans");
  const essential = { price: 2299, includedRooms: 8, extraRoomPrice: 300, maxProperties: 1 };
  it("base price covers the included rooms; each room above adds the extra-room price", () => {
    expect(stayPlanTotal(essential, 8)).toBe(2299);
    expect(stayPlanTotal(essential, 10)).toBe(2899);
    expect(roomPriceText(essential)).toBe("Up to 8 rooms · ₹300 a month per extra room");
  });
});

describe("client prices (owner, 27 Nov 2026)", async () => {
  const { clientTerms } = await import("./plans");
  const plan = { monthly_price: 2299, included_rooms: 8, extra_room_price: 300 };
  it("a client without its own price pays the list terms", () => {
    expect(clientTerms(plan, null)).toEqual({ price: 2299, includedRooms: 8, extraRoomPrice: 300, own: false });
    expect(clientTerms(plan, { customPrice: null, includedRooms: null, extraRoomPrice: null })).toMatchObject({ price: 2299, own: false });
  });
  it("an offer or a kept earlier price replaces the list terms", () => {
    expect(clientTerms(plan, { customPrice: 1299, includedRooms: 10, extraRoomPrice: 250 })).toEqual({ price: 1299, includedRooms: 10, extraRoomPrice: 250, own: true });
    expect(clientTerms({ monthly_price: 449 }, { customPrice: 199, includedRooms: null, extraRoomPrice: null })).toEqual({ price: 199, includedRooms: null, extraRoomPrice: null, own: true });
  });
});
