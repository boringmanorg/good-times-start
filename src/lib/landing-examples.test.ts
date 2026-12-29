import { describe, expect, it } from "vitest";
import { LANDING_EXAMPLES } from "./landing-examples";
import { RELATED_GROUPS, relatedFor } from "./related-pages";
import { landingFor } from "./landing-pages";
import { OUTLET_PAGES } from "./outlet-pages";
import { SITEMAP } from "./sitemap-data";

const n = (s: string) => Number(s.replace(/\(.*/, "").replace(/[^0-9.]/g, "")) * (s.startsWith("−") ? -1 : 1);

describe("worked examples", () => {
  it("cover every outlet page and only real pages", () => {
    for (const path of Object.keys(LANDING_EXAMPLES)) expect(landingFor(path).path).toBe(path);
    for (const p of OUTLET_PAGES) expect(LANDING_EXAMPLES[p.path], p.path).toBeDefined();
  });
  it("add up", () => {
    const e = (p: string) => LANDING_EXAMPLES[p]!;
    const v = (p: string) => e(p).rows.map((r) => n(r[1]));
    const [a, b, d, tax, c, s, r] = v("/restaurant-billing-software") as number[];
    expect(a! + b! + d!).toBe(tax);
    expect(tax! + c! + s! + r!).toBeCloseTo(n(e("/restaurant-billing-software").total[1]));
    for (const p of ["/cafe-pos", "/pos/bar", "/pos/hotel-restaurant"]) expect(v(p).reduce((x, y) => x + y, 0), p).toBe(n(e(p).total[1]));
    const sm = v("/pos/small-restaurant"); expect(sm).toEqual([480, 380, 400].map((x) => Math.round(x * 1.05))); expect(sm.reduce((x, y) => x + y, 0)).toBe(1323);
    const bk = v("/pos/bakery"); expect(bk[0]! + bk[1]! + bk[2]! + bk[3]!).toBe(bk[4]); expect(bk[5]! - bk[4]!).toBe(480); expect(bk[4]! / bk[5]!).toBe(0.36);
    { const p = "/pos/hostel-cafe", x = v(p); expect(x[0]! + x[1]!).toBe(x[2]); expect(x[2]! - x[3]!).toBe(n(e(p).total[1])); }
    { const p = "/pos/street-food", x = v(p); expect(x[0]! - x[1]!).toBe(n(e(p).total[1])); }
    const m = v("/pos/multi-outlet"); expect(m[0]! - m[1]!).toBe(m[2]); expect(m[3]! - m[4]!).toBe(m[5]); expect(m[2]! + m[5]!).toBe(459000);
  });
});

describe("related pages", () => {
  it("are all in the sitemap and leave out the page being read", () => {
    const all = RELATED_GROUPS.flatMap((g) => g.links.map(([h]) => h));
    expect(new Set(all).size).toBe(all.length);
    for (const h of all) expect(SITEMAP.some((s) => s.path === h), h).toBe(true);
    expect(relatedFor("/cafe-pos").flatMap((g) => g.links).some(([h]) => h === "/cafe-pos")).toBe(false);
  });
});
