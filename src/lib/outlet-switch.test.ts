import { describe, expect, it } from "vitest";
import { COMPETITORS, headProblems } from "./landing-pages";
import { OUTLET_PAGES, OUTLET_TYPES, bestFor } from "./outlet-pages";
import { RENEW_GUIDE_PATH, SWITCH_FREE_MONTHS, SWITCH_OFFER, SWITCH_PAGES, switchPrice, switchSaving } from "./switch-pages";
import { zoneOf } from "./site-boundary";
import { isPublicPath } from "./public-paths";
import { cacheHeaderFor } from "./cache-policy";
import { marketingPath } from "./site-config";
import { SITEMAP } from "@/routes/sitemap[.]xml";
import { LLMS_TXT } from "@/routes/llms[.]txt";
import { websiteRobots } from "@/routes/robots[.]txt";

const PAGES = [...OUTLET_PAGES.map((p) => p.path), ...SWITCH_PAGES.map((p) => p.path), RENEW_GUIDE_PATH];

describe("POS model menu (outlet types)", () => {
  it("puts the owner's four outlet types on Basic and four on Pro", () => {
    expect(OUTLET_TYPES.filter((t) => t.plan === "basic").map((t) => t.name)).toEqual(["Cafés and coffee shops", "Small restaurants", "Cake shops and bakeries", "Street food and stalls"]);
    expect(OUTLET_TYPES.filter((t) => t.plan === "pro").map((t) => t.name)).toEqual(["Pubs and bars", "Hotels with a restaurant", "Hostels with a café", "Brands with several outlets"]);
    expect(bestFor("basic")).toBe("Cafés and coffee shops, small restaurants, cake shops and bakeries and street food and stalls");
    expect(bestFor("enterprise")).toBe("");
  });
  it("every type opens a page that exists, with its plan matching the menu", () => {
    for (const t of OUTLET_TYPES) {
      if (t.path === "/cafe-pos") continue;
      const page = OUTLET_PAGES.find((p) => p.path === t.path);
      expect(page, t.path).toBeDefined();
      expect(page!.plan).toBe(t.plan);
    }
  });
  it("pages have full heads, an H1 in the searcher's words and never call themselves the best", () => {
    for (const p of OUTLET_PAGES) {
      expect(headProblems(p), p.path).toEqual([]);
      const h1 = p.h1.toLowerCase();
      expect(p.keywords.some((k) => k.split(" ").filter((w) => w.length > 3).every((w) => h1.includes(w.replace("cafe", "caf")))), p.path).toBe(true);
      for (const t of [p.h1, p.title, p.answer]) expect(t.toLowerCase()).not.toMatch(/\bbest\b|\bno\.? ?1\b|#1|number one/);
    }
  });
  it("offer hotels and hostels the restaurant only, never a room or front-desk system", () => {
    const text = JSON.stringify(OUTLET_PAGES).toLowerCase();
    expect(text).not.toMatch(/\bpms\b|channel manager|booking engine|coming soon|hostel pos|hotel pos/);
  });
});

describe("switch at renewal", () => {
  it("is 15 months for the price of 10: 3 extra months on top of the yearly 2", () => {
    expect(SWITCH_OFFER.monthsOfService).toBe(15);
    expect(SWITCH_OFFER.monthsPaid).toBe(10);
    expect(SWITCH_FREE_MONTHS).toBe(5);
    expect(SWITCH_OFFER.endsWithinMonths).toBe(3);
    expect(switchPrice(299)).toBe(2990);
    expect(switchSaving(299)).toBe(299 * 15 - 2990);
  });
  it("has one page per ranking competitor, each with a dated source and a reason to stay with them", () => {
    expect(SWITCH_PAGES.map((p) => p.competitor).sort()).toEqual(["gofrugal", "petpooja", "restroworks", "vyapar", "zoho"]);
    for (const p of SWITCH_PAGES) {
      const c = COMPETITORS[p.competitor];
      expect(c.source.href).toMatch(/^https:\/\//);
      expect(c.checked).toMatch(/2026/);
      expect(p.stayIf.length).toBeGreaterThan(0);
      expect(headProblems(p), p.path).toEqual([]);
      expect(p.path).toMatch(/^\/compare\/[a-z0-9-]+-alternative$/);
      for (const t of [p.h1, p.title]) expect(t.toLowerCase()).not.toMatch(/\bbest\b|#1|number one/);
    }
  });
});

describe("new website pages are registered everywhere", () => {
  it("are website pages, cached, public, in the sitemap, llms.txt and robots", () => {
    for (const path of PAGES) {
      expect(zoneOf(path), path).toBe("website");
      expect(isPublicPath(path), path).toBe(true);
      expect(cacheHeaderFor("GET", path, 200, false), path).not.toBeNull();
      expect(marketingPath(path), path).toBeNull();
      expect(SITEMAP.some((s) => s.path === path), path).toBe(true);
      expect(LLMS_TXT("https://x").includes(path), path).toBe(true);
    }
    expect(websiteRobots("https://x")).toContain("Allow: /pos/");
  });
  it("names no removed model in the sitemap or llms.txt", () => {
    const all = JSON.stringify(SITEMAP) + LLMS_TXT("https://x");
    expect(all).not.toMatch(/hostel-pos|hotel-pos|resort-pos|tourism-pos/);
  });
});
