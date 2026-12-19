import { describe, expect, it } from "vitest";
import { cacheHeaderFor, MEDIA_CACHE, PAGE_CACHE } from "@/lib/cache-policy";

describe("cacheHeaderFor", () => {
  it("caches public website pages at the CDN for an hour", () => {
    expect(PAGE_CACHE).toContain("s-maxage=3600");
    for (const p of ["/", "/restaurant-pos", "/privacy", "/tab-bistro/menu"]) expect(cacheHeaderFor("GET", p, 200, false)).toBe(PAGE_CACHE);
  });
  it("caches public media", () => {
    expect(cacheHeaderFor("GET", "/videos/billing.mp4", 200, false)).toBe(MEDIA_CACHE);
  });
  it("never caches staff screens, guest ordering, sign-in, APIs or the worker", () => {
    for (const p of ["/restaurant/tables", "/order/tab", "/restaurantpos", "/api/sandbox/v1/x", "/sw.js", "/console"]) expect(cacheHeaderFor("GET", p, 200, false)).toBeNull();
  });
  it("never caches errors, writes or responses setting cookies", () => {
    expect(cacheHeaderFor("GET", "/", 500, false)).toBeNull();
    expect(cacheHeaderFor("POST", "/", 200, false)).toBeNull();
    expect(cacheHeaderFor("GET", "/", 200, true)).toBeNull();
  });
});
