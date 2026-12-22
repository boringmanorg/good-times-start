import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { zoneOf } from "./site-boundary";

/*
 * The website is static (owner, 11 Dec 2026): its pages, buttons and links never read or write the
 * database or call a server function. Only the apps (and the guest QR pages) use the cloud.
 */
const routes = readdirSync("src/routes").filter((f) => /\.tsx?$/.test(f));
const pathOf = (file: string) => "/" + file.replace(/\.tsx?$/, "").replace(/\.\{-\$sub\}$/, "").replace(/^_bistro\./, "").replace(/\./g, "/").replace(/^homepage$/, "");
const websiteRoutes = routes.filter((f) => !f.startsWith("_bistro.tsx") && !f.includes("[") && zoneOf(pathOf(f).replace(/^\/$/, "/")) === "website");
const files = [
  ...websiteRoutes.map((f) => join("src/routes", f)),
  "src/routes/_bistro.tsx",
  ...readdirSync("src/components/site").map((f) => join("src/components/site", f)),
  "src/lib/tab-website.ts", "src/lib/landing-pages.ts", "src/lib/site-head.ts", "src/lib/site-content.ts",
];
// Naming the database provider in page text (privacy, trust) is fine; importing or calling it is not.
const CLOUD = [/from ["'][^"']*supabase[^"']*["']/i, /import\([^)]*supabase/i, /\bsupabase\./, /\.functions["']/, /createServerFn/, /\bloadCatalogue\b/, /\bloadPublicPlans\b/, /\brpc\(/, /\bfrom\("[a-z_]+"\)/];

describe("static website", () => {
  it("covers the website's pages", () => {
    for (const f of ["homepage.tsx", "restaurant-pos.tsx", "cafe-pos.{-$sub}.tsx", "guides.best-restaurant-pos-india.{-$sub}.tsx", "_bistro.tab-bistro.menu.{-$sub}.tsx", "privacy.{-$sub}.tsx"]) {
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
