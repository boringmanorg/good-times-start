import { describe, expect, it } from "vitest";
import { isPublicPath } from "./public-paths";

describe("public pages skip the staff layer", () => {
  it("website, model pages, policies, guest and restaurant pages are public", () => {
    for (const p of ["/homepage", "/restaurant-pos", "/pos/bakery", "/compare/vyapar-alternative", "/guides/before-you-renew-your-pos", "/privacy", "/terms", "/refunds", "/trust", "/blogs", "/order/tab-bistro", "/book/tab-bistro", "/tab-bistro", "/tab-bistro/menu"]) expect(isPublicPath(p), p).toBe(true);
  });
  it("every staff screen, sign-in and the console keep the staff layer", () => {
    for (const p of ["/", "/tables", "/dashboard", "/waiter", "/kitchen", "/stays", "/front-desk", "/login", "/hostel/login", "/console", "/support", "/orders-pos", "/hostel-pos", "/pos", "/tab-bistro-x"]) expect(isPublicPath(p), p).toBe(false);
  });
});
