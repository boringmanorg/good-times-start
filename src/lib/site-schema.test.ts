import { describe, expect, it } from "vitest";
import { PUBLIC_PLANS } from "./plans";
import { ORG_ID, SOFTWARE_ID, graph, organizationNode, planOffers, softwareNode, webPageNode } from "./site-schema";
import { SITEMAP, lastModified, updatedText } from "./sitemap-data";

describe("structured data for search and answer engines (12 Dec 2026)", () => {
  it("quotes each plan's exact monthly and yearly price per outlet, before GST", () => {
    const offers = planOffers(PUBLIC_PLANS) as { name: string; price: number; priceSpecification: { billingDuration: string; valueAddedTaxIncluded: boolean } }[];
    for (const p of PUBLIC_PLANS.filter((x) => x.price !== null)) {
      const m = offers.find((o) => o.name === `${p.name} · monthly`)!;
      const y = offers.find((o) => o.name === `${p.name} · yearly`)!;
      expect(m.price).toBe(p.price);
      expect(y.price).toBe((p.price as number) * 10);
      expect([m.priceSpecification.billingDuration, y.priceSpecification.billingDuration]).toEqual(["P1M", "P1Y"]);
      expect(m.priceSpecification.valueAddedTaxIncluded).toBe(false);
    }
  });
  it("ties every page to one company and one software by @id", () => {
    const sw = softwareNode(PUBLIC_PLANS, ["/assets/a.jpg"]) as Record<string, unknown>;
    expect(sw["@id"]).toBe(SOFTWARE_ID);
    expect(sw["publisher"]).toEqual({ "@id": ORG_ID });
    expect(sw["screenshot"]).toEqual(["https://www.posbyxtsy.club/assets/a.jpg"]);
    const org = organizationNode() as Record<string, unknown>;
    expect(org["@id"]).toBe(ORG_ID);
    const page = webPageNode({ path: "/cafe-pos", title: "t", description: "d", modified: lastModified("/cafe-pos") }) as Record<string, unknown>;
    expect(page["dateModified"]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(page["about"]).toEqual({ "@id": SOFTWARE_ID });
    expect(JSON.parse(graph(org, null, page))["@graph"]).toHaveLength(2);
  });
  it("points to the POS website and its own Instagram, never to xtsy.one (owner, 28 Dec 2026)", () => {
    const org = organizationNode();
    expect(org.sameAs).toEqual(["https://www.instagram.com/posbyxtsy/"]);
    expect(JSON.stringify([org, softwareNode(PUBLIC_PLANS)])).not.toMatch(/https?:\/\/(www\.)?xtsy\.one/);
  });
  it("every sitemap page has a real date and a readable Updated line", () => {
    for (const s of SITEMAP) {
      expect(Number.isNaN(Date.parse(s.modified)), s.path).toBe(false);
      expect(updatedText(s.path)).toMatch(/^\d{1,2} [A-Z][a-z]{2} 20\d\d$/);
    }
  });
});
