import { describe, expect, it } from "vitest";
import { HOME_HEADLINES, LANDING_PAGES, headProblems, homeHeadline, landingFor } from "./landing-pages";
import { zoneOf } from "./site-boundary";
import { isPublicPath } from "./public-paths";
import { cacheHeaderFor } from "./cache-policy";
import { marketingPath } from "./site-config";
import { SITEMAP } from "@/routes/sitemap[.]xml";
import { LLMS_TXT } from "@/routes/llms[.]txt";
import { websiteRobots } from "@/routes/robots[.]txt";

const NEW_PAGES = [...LANDING_PAGES.map((p) => p.path), "/guides/best-restaurant-pos-india", "/compare/xtsy-pos-vs-petpooja", "/compare/xtsy-pos-vs-zoho-pos"];

describe("keyword landing pages", () => {
  it("each has one H1 in the searcher's words and heads search engines show in full", () => {
    for (const p of LANDING_PAGES) {
      expect(headProblems(p)).toEqual([]);
      const words = p.h1.toLowerCase();
      expect(p.keywords.some((k) => k.split(" ").filter((w) => w.length > 3 && w !== "best" && w !== "india").every((w) => words.includes(w.replace("cafe", "caf"))))).toBe(true);
      expect(p.faq.length).toBeGreaterThan(1);
    }
  });

  it("never claims to be the best in its own H1, title or answer", () => {
    for (const p of LANDING_PAGES) for (const t of [p.h1, p.title, p.answer]) expect(t.toLowerCase()).not.toMatch(/\bbest\b|\bno\.? ?1\b|#1|number one/);
  });

  it("are website pages everywhere the site decides it", () => {
    for (const path of NEW_PAGES) {
      expect(zoneOf(path), path).toBe("website");
      expect(isPublicPath(path), path).toBe(true);
      expect(cacheHeaderFor("GET", path, 200, false), path).not.toBeNull();
      expect(marketingPath(path), path).toBeNull();
      expect(SITEMAP.some((s) => s.path === path), path).toBe(true);
      expect(LLMS_TXT("https://x").includes(path), path).toBe(true);
    }
    const robots = websiteRobots("https://x");
    for (const allow of ["Allow: /compare/", "Allow: /guides/", "Allow: /cafe-pos$", "Allow: /restaurant-billing-software$", "Allow: /restaurant-billing-app$"]) expect(robots).toContain(allow);
  });

  it("landingFor refuses an unknown page", () => {
    expect(() => landingFor("/nope")).toThrow();
  });
});

describe("home page headline", () => {
  it("only shows allow-listed headlines, so a link can't put any words on the page", () => {
    expect(homeHeadline(undefined)).toBe(HOME_HEADLINES.default);
    expect(homeHeadline("cafe-pos")).toBe(HOME_HEADLINES["cafe-pos"]);
    expect(homeHeadline("<script>")).toBe(HOME_HEADLINES.default);
    expect(homeHeadline("toString")).toBe(HOME_HEADLINES.default);
    expect(homeHeadline(["cafe-pos"])).toBe(HOME_HEADLINES.default);
  });
});
