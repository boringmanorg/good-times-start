import { existsSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEMOS, demoForPath, faqFor } from "./site-content";
import { PUBLIC_FEATURES, PUBLIC_PLANS } from "./plans";
import { OUTLET_TYPES } from "./outlet-pages";
import { homeToWebsite, marketingPath } from "./site-config";

describe("website content", () => {
  it("quotes prices from the plan list it is given, never a stale copy", () => {
    const plans = PUBLIC_PLANS.map((p) => ({ ...p, price: p.price === null ? null : p.price + 1 }));
    const answer = faqFor(plans).find((f) => f.q === "How much does a subscription cost?")!.a;
    for (const p of plans) if (p.price !== null) expect(answer).toContain(`${p.name} ₹${p.price}`);
    expect(answer).not.toMatch(/₹149|₹199|₹499/);
  });
  it("every demo has its recorded video and poster, small enough for a phone", () => {
    for (const d of DEMOS) {
      const mp4 = `src/assets/media/videos/${d.id}.mp4`;
      expect(existsSync(mp4), mp4).toBe(true);
      expect(existsSync(`src/assets/media/videos/${d.id}.jpg`), d.id).toBe(true);
      for (const still of [`${d.id}.webp`, `${d.id}-sm.webp`]) expect(existsSync(`src/assets/media/videos/${still}`), still).toBe(true);
      expect(statSync(mp4).size).toBeLessThan(4_000_000);
    }
  });
  it("has a film for every kind of outlet, on that outlet's page", () => {
    for (const t of OUTLET_TYPES) { const d = demoForPath(t.path); expect(d?.title, t.path).toBe(t.name); expect(d?.app).toBe(`Suits ${t.plan === "pro" ? "Pro" : "Basic"}`); }
  });
  it("never sells a Swiggy or Zomato integration: Restaurant POS is in-house software", () => {
    expect(PUBLIC_FEATURES).toContain("accounting");
    expect(PUBLIC_FEATURES).not.toContain("aggregators");
  });
  it("a website-only domain still serves the policy pages and the videos", () => {
    for (const p of ["/privacy", "/terms", "/refunds", "/trust", "/videos/billing.mp4"]) expect(marketingPath(p)).toBeNull();
    expect(marketingPath("/login")).toBe("/homepage");
  });
});

describe("the home address", () => {
  it("shows the website for shared links, whatever tracking they carry", () => {
    for (const q of ["", "?", "?fbclid=PAZXh0bgNhZW0", "?igshid=abc123", "?utm_source=instagram&utm_medium=story", "?gclid=x&ref=ig"]) {
      expect(homeToWebsite("/", q), q).toBe("/homepage");
    }
  });
  it("keeps bill-screen and installed-screen links in the software", () => {
    for (const q of ["?table=t1", "?bill=abc", "?type=takeaway", "?app=manager", "?fbclid=x&table=t1"]) {
      expect(homeToWebsite("/", q), q).toBeNull();
    }
    expect(homeToWebsite("/tables", "")).toBeNull();
  });
});

describe("no property names in public copy", () => {
  it("never names the pilot hostel or its location", async () => {
    const mod = await import("./site-content");
    const models = await import("./site-models");
    const text = JSON.stringify([models.SITE_MODELS, mod.faqFor([]), mod.SITE_DESCRIPTION]);
    expect(text).not.toMatch(/Travellers Hostel|Experience by XTSY|Shillong|Meghalaya/i);
  });
});
