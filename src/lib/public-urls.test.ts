import { describe, expect, it } from "vitest";
import { internalPath, toInternal, toPublic } from "./public-urls";

describe("each POS model's app lives under its own folder", () => {
  it("restaurant screens", () => {
    expect(toPublic("/tables", "", "restaurant")).toBe("/restaurant/tables");
    expect(toPublic("/dashboard", "?tab=live", "restaurant")).toBe("/restaurant/dashboard");
    expect(toPublic("/stock", "", "restaurant")).toBe("/restaurant/purchase");
    expect(toPublic("/customers", "", "restaurant")).toBe("/restaurant/guests");
    expect(toInternal("/restaurant/purchase", "")).toEqual({ pathname: "/stock", model: "restaurant" });
    expect(toInternal("/restaurant/waiter", "")?.pathname).toBe("/waiter");
  });
  it("the bill screen is /restaurant/bill; the bare home page stays the website", () => {
    expect(toPublic("/", "?table=t1", "restaurant")).toBe("/restaurant/bill");
    expect(toPublic("/", "", "restaurant")).toBeNull();
    expect(toInternal("/restaurant/bill", "?bill=abc")?.pathname).toBe("/");
    expect(toInternal("/restaurant/bill", "")?.pathname).toBe("/tables");
  });
  it("the Front Desk belongs to the hostel; its old address still opens it", () => {
    expect(toPublic("/frontdesk", "")).toBe("/hostel/front-desk");
    expect(toInternal("/hostel/front-desk", "")?.pathname).toBe("/frontdesk");
    expect(internalPath("/restaurant/front-desk")).toBe("/frontdesk");
  });
  it("Hostel POS has no screens any more", () => {
    expect(toInternal("/hostel/dashboard", "")).toBeNull();
    expect(toPublic("/stays", "", "restaurant")).toBeNull();
    expect(toPublic("/settings", "", "restaurant")).toBe("/restaurant/settings");
  });
  it("leaves everything else alone: sign-ins, model pages, guest pages, old login addresses", () => {
    for (const p of ["/restaurantpos", "/hostelpos", "/restaurant-pos", "/order/tab-bistro", "/hostel/login", "/restaurant/login", "/restaurant", "/console", "/privacy", "/homepage"]) {
      expect(toInternal(p, ""), p).toBeNull();
      expect(toPublic(p, "", "restaurant"), p).toBeNull();
    }
    expect(internalPath("/tables")).toBe("/tables");
    expect(internalPath("/restaurant/tables")).toBe("/tables");
  });
});
