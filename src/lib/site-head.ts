/** Page heads for the website's model pages: title, description, canonical and structured data. */
import { APP_ORIGIN } from "./site-config";
import type { PublicPlan } from "./plans";
import type { SiteModel } from "./site-models";

export function modelHead(model: SiteModel, plans: PublicPlan[]) {
  const url = `${APP_ORIGIN}${model.path}`;
  const prices = plans.map((p) => p.price).filter((p): p is number => p !== null);
  const app: Record<string, unknown> = {
    "@type": "SoftwareApplication", name: `${model.name} by XTSY`, applicationCategory: "BusinessApplication",
    operatingSystem: "Web, Windows, macOS, Android, iOS", description: model.seo.description, url,
    publisher: { "@type": "Organization", name: "XTSY Ventures Private Limited", url: "https://xtsy.one" },
  };
  if (prices.length) app["offers"] = { "@type": "AggregateOffer", priceCurrency: "INR", lowPrice: Math.min(...prices), highPrice: Math.max(...prices), offerCount: plans.length };
  const jsonLd = { "@context": "https://schema.org", "@graph": [app, { "@type": "FAQPage", mainEntity: model.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }] };
  return {
    meta: [
      { title: model.seo.title },
      { name: "description", content: model.seo.description },
      { name: "robots", content: model.status === "live" ? "index, follow" : "noindex, follow" },
      { property: "og:title", content: model.seo.title },
      { property: "og:description", content: model.seo.description },
      { property: "og:type", content: "website" },
      { property: "og:url", content: url },
      { property: "og:image", content: `${APP_ORIGIN}/og-xtsy-pos.png` },
      { property: "og:site_name", content: "XTSY POS" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "theme-color", content: "#1F2230" },
    ],
    links: [{ rel: "canonical", href: url }],
    scripts: [{ type: "application/ld+json", children: JSON.stringify(jsonLd) }],
  };
}

/** Head for a guide, tool or about page: title, description, canonical and Article/WebApplication data. */
export function pageHead(o: { path: string; title: string; description: string; type: "Article" | "WebApplication" | "AboutPage"; modified: string; faq?: { q: string; a: string }[] }) {
  const url = `${APP_ORIGIN}${o.path}`;
  const publisher = { "@type": "Organization", name: "XTSY Ventures Private Limited", alternateName: "XTSY", url: "https://xtsy.one" };
  const main: Record<string, unknown> = o.type === "Article"
    ? { "@type": "Article", headline: o.title, description: o.description, url, dateModified: o.modified, author: { "@type": "Organization", name: "XTSY POS team" }, publisher, inLanguage: "en-IN" }
    : o.type === "WebApplication"
      ? { "@type": "WebApplication", name: o.title, description: o.description, url, applicationCategory: "BusinessApplication", operatingSystem: "Any", offers: { "@type": "Offer", price: 0, priceCurrency: "INR" }, publisher }
      : { "@type": "AboutPage", name: o.title, description: o.description, url, about: publisher };
  const graph: Record<string, unknown>[] = [main, { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "XTSY POS", item: `${APP_ORIGIN}/` }, { "@type": "ListItem", position: 2, name: o.title, item: url }] }];
  if (o.faq?.length) graph.push({ "@type": "FAQPage", mainEntity: o.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) });
  return {
    meta: [
      { title: o.title },
      { name: "description", content: o.description },
      { name: "robots", content: "index, follow, max-snippet:-1" },
      { property: "og:title", content: o.title },
      { property: "og:description", content: o.description },
      { property: "og:type", content: o.type === "Article" ? "article" : "website" },
      { property: "og:url", content: url },
      { property: "og:image", content: `${APP_ORIGIN}/og-xtsy-pos.png` },
      { property: "og:site_name", content: "XTSY POS" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: url }],
    scripts: [{ type: "application/ld+json", children: JSON.stringify({ "@context": "https://schema.org", "@graph": graph }) }],
  };
}

/** Head for a keyword landing page: SoftwareApplication with the live price range, breadcrumbs and FAQ. */
export function landingHead(p: { path: string; title: string; description: string; faq: { q: string; a: string }[] }, plans: PublicPlan[]) {
  const head = pageHead({ path: p.path, title: p.title, description: p.description, type: "Article", modified: "2026-12-11", faq: p.faq });
  const url = `${APP_ORIGIN}${p.path}`;
  const prices = plans.map((x) => x.price).filter((x): x is number => x !== null);
  const app: Record<string, unknown> = {
    "@type": "SoftwareApplication", name: "XTSY POS", alternateName: "POS by XTSY", applicationCategory: "BusinessApplication",
    operatingSystem: "Web, Windows, macOS, Android, iOS", description: p.description, url,
    publisher: { "@type": "Organization", name: "XTSY Ventures Private Limited", url: "https://xtsy.one" },
  };
  if (prices.length) app["offers"] = { "@type": "AggregateOffer", priceCurrency: "INR", lowPrice: Math.min(...prices), highPrice: Math.max(...prices), offerCount: prices.length };
  const graph = [app, { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "XTSY POS", item: `${APP_ORIGIN}/` }, { "@type": "ListItem", position: 2, name: p.title, item: url }] },
    { "@type": "FAQPage", mainEntity: p.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }];
  return { ...head, meta: head.meta.map((m) => ("property" in m && m.property === "og:type" ? { ...m, content: "website" } : m)), scripts: [{ type: "application/ld+json", children: JSON.stringify({ "@context": "https://schema.org", "@graph": graph }) }] };
}
