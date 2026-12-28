import { expect, it } from "vitest";
import { CONTEXT_LINKS, contextParts } from "./context-links";
import { SITEMAP } from "./sitemap-data";

const pages = new Set(SITEMAP.map((s) => s.path));
const links = Object.entries(CONTEXT_LINKS).flatMap(([from, t]) => contextParts(t).flatMap((p) => (typeof p === "string" ? [] : [{ from, to: p.href }])));

it("links only to listed pages, never to itself and never twice from one page", () => {
  for (const l of links) { expect(pages.has(l.from), l.from).toBe(true); expect(pages.has(l.to), l.to).toBe(true); expect(l.to).not.toBe(l.from); }
  expect(new Set(links.map((l) => `${l.from} ${l.to}`)).size).toBe(links.length);
});
it("gives every sales page at least 3 links from inside other pages' sentences", () => {
  const sales = [...pages].filter((p) => p.startsWith("/pos/") || ["/cafe-pos", "/restaurant-billing-software", "/restaurant-billing-app", "/restaurant-management-software", "/integration-free-restaurant-pos"].includes(p));
  for (const p of sales) expect(links.filter((l) => l.to === p).length, p).toBeGreaterThanOrEqual(3);
});
