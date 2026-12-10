import { describe, expect, it } from "vitest";
import { cleanMeta, deviceOf, hostCounts, isBot, pathCounts, referrerHost, siteReport, type SiteHitRow } from "./site-analytics-logic";

describe("website analytics counts the website only", () => {
  it("counts website pages and nothing of the software", () => {
    for (const p of ["/", "/restaurant-pos", "/privacy", "/tab-bistro", "/tab-bistro/menu"]) expect(pathCounts(p)).toBe(true);
    for (const p of ["/restaurantpos", "/login", "/restaurant/tables", "/tables", "/dashboard", "/stock", "/brand", "/console", "/order/tab-bistro-qr", "/book/tab-bistro-qr", "/api/x", "/assets/a.js", "/set-password"]) expect(pathCounts(p)).toBe(false);
  });
  it("only the live domain counts, never the preview or local", () => {
    expect(hostCounts("www.posbyxtsy.club")).toBe(true);
    expect(hostCounts("posbyxtsy.club")).toBe(true);
    expect(hostCounts("id-preview--1af0545d.lovable.app")).toBe(false);
    expect(hostCounts("my-app.lovable.app")).toBe(false);
    expect(hostCounts("localhost")).toBe(false);
  });
  it("drops bots and link previews", () => {
    expect(isBot("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(isBot("WhatsApp/2.23")).toBe(true);
    expect(isBot("")).toBe(true);
    expect(isBot("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1")).toBe(false);
  });
  it("reads device, source and event details", () => {
    expect(deviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Mobile Safari")).toBe("mobile");
    expect(deviceOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131")).toBe("desktop");
    expect(referrerHost("https://www.google.com/search?q=pos")).toBe("google.com");
    expect(referrerHost("https://www.posbyxtsy.club/restaurant-pos")).toBe("");
    expect(referrerHost("not a url")).toBe("");
    expect(cleanMeta({ plan: "Pro", billing: "yearly", Bad: "x", n: 2, o: { a: 1 } })).toEqual({ plan: "Pro", billing: "yearly", n: 2 });
  });
  it("adds up visitors per day, pages, sources and events", () => {
    const row = (at: string, visitor: string, path = "/", extra: Partial<SiteHitRow> = {}): SiteHitRow => ({ at, path, event: "pageview", visitor, referrer_host: "", device: "mobile", country: "IN", ...extra });
    const rows = [
      row("2026-12-10T04:00:00Z", "a", "/", { referrer_host: "google.com" }), row("2026-12-10T04:01:00Z", "a", "/restaurant-pos"), row("2026-12-10T05:00:00Z", "b"),
      row("2026-12-11T04:00:00Z", "a"),
      row("2026-12-10T06:00:00Z", "b", "/", { event: "choose_plan", meta: { plan: "Pro", billing: "yearly" } }),
    ];
    const r = siteReport(rows, "2026-12-10", "2026-12-11");
    expect(r.days).toEqual([{ day: "2026-12-10", visitors: 2, pageviews: 3 }, { day: "2026-12-11", visitors: 1, pageviews: 1 }]);
    expect(r.visitors).toBe(3);
    expect(r.pages[0]).toEqual({ label: "/", value: 3 });
    expect(r.sources).toEqual([{ label: "Direct", value: 2 }, { label: "google.com", value: 1 }]);
    expect(r.events).toEqual([{ label: "choose_plan · Pro yearly", value: 1 }]);
  });
});
