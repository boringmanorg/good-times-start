import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { homeLinkFor, refusedFromOutside, retiredPage, securityHeaders, zoneHeaders, zoneOf } from "./site-boundary";

const arrive = (pathname: string, fetchSite: string | null, extra: Partial<Parameters<typeof refusedFromOutside>[0]> = {}) =>
  refusedFromOutside({ hostname: "www.posbyxtsy.club", pathname, search: "", fetchSite, fetchMode: "navigate", ...extra });

describe("retired model pages", () => {
  it("send old hostel, hotel, resort and tourism links home, and nothing else", () => {
    for (const p of ["/hostel-pos", "/hotel-pos", "/resort-pos/", "/tourism-pos", "/tools/qr-code-menu-card-maker"]) expect(retiredPage(p), p).toBe("/");
    for (const p of ["/restaurant-pos", "/", "/pos/bar", "/hostel-pos/x"]) expect(retiredPage(p), p).toBeNull();
  });
});

describe("zones", () => {
  it("puts every address in one zone", () => {
    for (const p of ["/", "/homepage", "/restaurant-pos", "/privacy", "/terms", "/refunds", "/trust", "/tab-bistro", "/tab-bistro/menu", "/pos/bar", "/compare/petpooja-alternative"]) expect(zoneOf(p), p).toBe("website");
    for (const p of ["/order/tab-bistro", "/book/tab-bistro", "/set-password"]) expect(zoneOf(p), p).toBe("guest");
    for (const p of ["/restaurantpos", "/login", "/restaurant/login", "/console"]) expect(zoneOf(p), p).toBe("door");
    for (const p of ["/restaurant/tables", "/restaurant/bill", "/tables", "/dashboard", "/settings", "/waiter", "/support", "/anything-else"]) expect(zoneOf(p), p).toBe("software");
    for (const p of ["/assets/index-abc.js", "/favicon.png", "/sw.js", "/robots.txt", "/_serverFn/abc", "/manifest-pos.webmanifest"]) expect(zoneOf(p), p).toBe("file");
  });
  it("treats the home address with a bill query as the software", () => {
    expect(zoneOf("/", "?table=t1")).toBe("software");
    expect(zoneOf("/", "?app=pos")).toBe("software");
    expect(zoneOf("/", "?utm_source=instagram")).toBe("website");
  });
});

describe("entering the software from outside", () => {
  it("refuses a link, redirect or frame on another site that opens a software screen", () => {
    for (const p of ["/restaurant/tables", "/restaurant/dashboard", "/tables", "/settings", "/support", "/waiter"]) expect(arrive(p, "cross-site"), p).toBe(true);
    expect(arrive("/", "cross-site", { search: "?table=t1" })).toBe(true);
  });
  it("lets outside links reach the website, guest pages and the sign-in pages", () => {
    for (const p of ["/", "/restaurant-pos", "/privacy", "/order/tab-bistro", "/book/tab-bistro", "/set-password", "/restaurantpos", "/login", "/console"]) expect(arrive(p, "cross-site"), p).toBe(false);
  });
  it("never refuses typed addresses, bookmarks, the installed software or its own links", () => {
    for (const site of ["none", "same-origin", "same-site", null]) expect(arrive("/restaurant/tables", site), String(site)).toBe(false);
  });
  it("never refuses scripts, images or server calls", () => {
    expect(arrive("/assets/index-abc.js", "cross-site")).toBe(false);
    expect(arrive("/restaurant/tables", "cross-site", { fetchMode: "cors" })).toBe(false);
    expect(arrive("/_serverFn/abc", "cross-site", { fetchMode: "cors" })).toBe(false);
  });
  it("leaves Lovable's preview alone", () => {
    expect(arrive("/restaurant/tables", "cross-site", { hostname: "id-preview--1af0545d.lovable.app" })).toBe(false);
    expect(arrive("/restaurant/tables", "cross-site", { hostname: "localhost" })).toBe(false);
    expect(arrive("/restaurant/tables", "cross-site", { hostname: "good-times-start.lovable.app" })).toBe(true);
  });
  it("keeps software addresses out of search engines and referrers", () => {
    expect(zoneHeaders("software")["x-robots-tag"]).toContain("noindex");
    expect(zoneHeaders("door")["referrer-policy"]).toBe("no-referrer");
    expect(zoneHeaders("website")).toEqual({});
    expect(zoneHeaders("guest")).toEqual({});
  });
});

describe("no links between the website and the software", () => {
  const SOFTWARE_ADDRESS = /["'`(]\/(restaurantpos|login|auth|console|support|restaurant\/[a-z]|tables|dashboard|menu|stock|customers|reports|accounts|brand|kitchen|marketing|settings|waiter|setup|manager)\b/;
  const websiteFiles = [
    ...readdirSync("src/components/site").filter((f) => !f.includes(".test.")).map((f) => `src/components/site/${f}`),
    "src/routes/homepage.tsx", "src/routes/restaurant-pos.tsx", "src/routes/privacy.{-$sub}.tsx", "src/routes/terms.{-$sub}.tsx", "src/routes/refunds.{-$sub}.tsx",
    "src/lib/site-content.ts", "src/lib/site-models.ts",
  ];
  it("the website never names a sign-in page or a software screen", () => {
    for (const file of websiteFiles) expect(readFileSync(file, "utf8"), file).not.toMatch(SOFTWARE_ADDRESS);
  });
  it("only a website page offers a way home", () => {
    expect(homeLinkFor("website")).toEqual({ href: "/", label: "Go home" });
    for (const z of ["software", "door", "guest", "file"] as const) expect(homeLinkFor(z)).toBeNull();
  });
  it("the software's frame and sign-in never link to the website", () => {
    for (const file of ["src/components/AppShell.tsx", "src/components/SignInScreen.tsx", "src/components/StaffLayer.tsx"]) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/href="\/"|["'`]\/(homepage|restaurant-pos|privacy|terms|refunds)\b/);
    }
  });

  it("no other site can frame the website or the software; Lovable's preview still can (22 Dec 2026)", () => {
    const h = securityHeaders("www.posbyxtsy.club");
    expect(h["x-frame-options"]).toBe("SAMEORIGIN");
    expect(h["content-security-policy"]).toContain("frame-ancestors 'self'");
    expect(h["permissions-policy"]).toContain("camera=()");
    expect(h["permissions-policy"]).toContain("geolocation=(self)");
    expect(securityHeaders("id-preview--1af0545d-85c8-432a-9d4a-b2302a6aa07d.lovable.app")).toEqual({});
  });
});
