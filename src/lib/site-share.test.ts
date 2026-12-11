import { describe, expect, it } from "vitest";
import { DEMOS } from "./site-content";
import { glimpsesFor, referralLink, REFERRAL, shareLinks } from "./site-share";
import { OUTLET_TYPES } from "./outlet-pages";

describe("website share links", () => {
  it("share only our own pages on www", () => {
    const l = shareLinks("/cafe-pos", "Café POS");
    expect(decodeURIComponent(l.whatsapp)).toContain("https://www.posbyxtsy.club/cafe-pos");
    expect(decodeURIComponent(shareLinks("//evil.com/x", "t").linkedin)).toContain(
      "https://www.posbyxtsy.club/",
    );
    expect(decodeURIComponent(shareLinks("https://evil.com", "t").x)).not.toContain("evil.com");
  });
});

describe("referral", () => {
  it("is one month free each, sent to XTSY on WhatsApp", () => {
    expect(REFERRAL.freeMonths).toBe(1);
    expect(referralLink()).toMatch(/^https:\/\/wa\.me\/\d+\?text=/);
  });
});

describe("glimpses", () => {
  it("every outlet page shows real recorded screens", () => {
    const ids = new Set(DEMOS.map((d) => d.id));
    for (const t of OUTLET_TYPES) {
      const g = glimpsesFor(t.path);
      expect(g.length, t.path).toBeGreaterThanOrEqual(3);
      for (const id of g) expect(ids.has(id), `${t.path} ${id}`).toBe(true);
    }
  });
});
