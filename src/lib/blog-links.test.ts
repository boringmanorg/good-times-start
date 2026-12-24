import { describe, expect, it } from "vitest";
import { BLOG_LINKS, BLOG_PICKS, BLOG_TOPICS } from "./blog-links";

describe("blogs page", () => {
  it("lists at least 25 different outside articles, all https", () => {
    expect(BLOG_LINKS.length).toBeGreaterThanOrEqual(25);
    expect(new Set(BLOG_LINKS.map((b) => b.url)).size).toBe(BLOG_LINKS.length);
    for (const b of BLOG_LINKS) {
      expect(new URL(b.url).protocol).toBe("https:");
      expect(b.url).not.toMatch(/posbyxtsy|xtsy\.one/);
    }
  });
  it("sends no one to a rival POS maker", () => {
    expect(BLOG_LINKS.map((b) => b.url).join(" ")).not.toMatch(/petpooja|vyapar|restroworks|gofrugal|zoho|dineopen|restrofi|zillout/i);
  });
  it("stays fair: no accusing headlines, and the apps' side is always there", () => {
    const words = BLOG_LINKS.map((b) => `${b.title} ${b.line}`).join(" ");
    expect(words).not.toMatch(/\b(loot|scam|fraud|cheat|slam|zero payout|without consent|breached|violating|mercy)/i);
    expect(BLOG_LINKS.filter((b) => b.topic === "sides").length).toBeGreaterThanOrEqual(4);
    expect(BLOG_TOPICS[0]!.id).toBe("direct");
  });
  it("gives every article a source, a date and a short line of our own", () => {
    for (const b of BLOG_LINKS) {
      expect(b.source).not.toBe("");
      expect(b.date).toMatch(/^([A-Z][a-z]{2} )?20\d\d$/);
      expect(b.line.length).toBeLessThan(130);
    }
    for (const t of BLOG_TOPICS) expect(BLOG_LINKS.some((b) => b.topic === t.id)).toBe(true);
    expect(BLOG_PICKS.every(Boolean)).toBe(true);
    expect(BLOG_PICKS).toHaveLength(3);
  });
});
