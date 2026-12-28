import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { retiredPage, zoneOf } from "./site-boundary";

/*
 * The website is static (owner, 11 Dec 2026): its pages, buttons and links never read or write the
 * database or call a server function. Only the apps (and the guest QR pages) use the cloud.
 */
const routes = readdirSync("src/routes").filter((f) => /\.tsx?$/.test(f));
const pathOf = (file: string) => "/" + file.replace(/\.tsx?$/, "").replace(/\.\{-\$sub\}$/, "").replace(/\./g, "/").replace(/^homepage$/, "");
const websiteRoutes = routes.filter((f) => !f.includes("[") && zoneOf(pathOf(f).replace(/^\/$/, "/")) === "website");
const files = [
  ...websiteRoutes.map((f) => join("src/routes", f)),
  ...readdirSync("src/components/site").map((f) => join("src/components/site", f)),
  "src/lib/landing-pages.ts", "src/lib/site-head.ts", "src/lib/site-content.ts",
];
// Naming the database provider in page text (privacy, trust) is fine; importing or calling it is not.
const CLOUD = [/from ["'][^"']*supabase[^"']*["']/i, /import\([^)]*supabase/i, /\bsupabase\./, /\.functions["']/, /createServerFn/, /\bloadCatalogue\b/, /\bloadPublicPlans\b/, /\brpc\(/, /\bfrom\("[a-z_]+"\)/];

describe("static website", () => {
  it("names no restaurant, property or place it is developed (owner, 28 Dec 2026); demo recordings may show TAB Bistro", () => {
    const extra = ["src/lib/context-links.ts", "src/lib/site-schema.ts", "src/lib/related-pages.ts", "src/routes/llms[.]txt.ts", "src/routes/robots[.]txt.ts", "src/lib/sitemap-data.ts"];
    const NAMES = /TAB Bistro|tab-bistro|Travellers Hostel|New Shillong|Coimbatore|https?:\/\/(www\.)?xtsy\.one/i;
    const found = [...files, ...extra].flatMap((f) => readFileSync(f, "utf8").split("\n").filter((l) => NAMES.test(l) && !/^\s*(\/\/|\/?\*)/.test(l)).map((l) => `${f}: ${l.trim().slice(0, 90)}`));
    // The courts named in the terms are part of the contract, not a description of the company.
    expect(found.filter((l) => !(l.includes("terms.{-$sub}.tsx") && l.includes("Disputes are subject to")))).toEqual([]);
  });
  it("sends the withdrawn TAB Bistro pages home and keeps its guest pages", () => {
    for (const p of ["/tab-bistro", "/tab-bistro/menu", "/tab-bistro/visit", "/tab-bistro/gift-cards"]) expect(retiredPage(p), p).toBe("/");
    for (const p of ["/order/tab-bistro-qr", "/book/tab-bistro-qr"]) { expect(retiredPage(p), p).toBeNull(); expect(zoneOf(p), p).toBe("guest"); }
  });
  it("covers the website's pages", () => {
    for (const f of ["homepage.tsx", "restaurant-pos.tsx", "cafe-pos.{-$sub}.tsx", "guides.best-restaurant-pos-india.{-$sub}.tsx", "privacy.{-$sub}.tsx"]) {
      expect(websiteRoutes, f).toContain(f);
    }
  });
  it("never imports the database, a server function or the live price catalogue", () => {
    const offenders = files.flatMap((f) => {
      const text = readFileSync(f, "utf8");
      return CLOUD.filter((re) => re.test(text)).map((re) => `${f}: ${re}`);
    });
    expect(offenders).toEqual([]);
  });
});
