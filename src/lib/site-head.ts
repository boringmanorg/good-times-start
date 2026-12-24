/** Page heads for the website's model pages: title, description, canonical and structured data. */
import { APP_ORIGIN } from "./site-config";
import type { PublicPlan } from "./plans";
import type { SiteModel } from "./site-models";
import { AUTHOR, ORG_ID, breadcrumbNode, faqNode, graph, organizationNode, softwareNode, webPageNode, websiteNode } from "./site-schema";
import { lastModified } from "./sitemap-data";
import { DEMOS } from "./site-content";
import { demoPosterUrl } from "./site-media";

/** Stills from the recorded demos of the live software, as the software's screenshots. */
const SCREENSHOTS = () => DEMOS.map((d) => demoPosterUrl(d.id));

export function modelHead(model: SiteModel, plans: PublicPlan[]) {
  const url = `${APP_ORIGIN}${model.path}`;
  const ld = graph(organizationNode(), websiteNode(), softwareNode(plans, SCREENSHOTS()),
    webPageNode({ path: model.path, title: model.seo.title, description: model.seo.description, modified: lastModified(model.path) }),
    breadcrumbNode(model.path, model.name), faqNode(model.faq));
  return {
    meta: [
      { title: model.seo.title },
      { name: "description", content: model.seo.description },
      { name: "robots", content: model.status === "live" ? "index, follow" : "noindex, follow" },
      { property: "og:title", content: model.seo.title },
      { property: "og:description", content: model.seo.description },
      { property: "og:type", content: "website" },
      { property: "og:url", content: url },
      { property: "og:image", content: `${APP_ORIGIN}/og-xtsy-pos.png?v=2` },
      { property: "og:site_name", content: "XTSY POS" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "theme-color", content: "#1F2230" },
    ],
    links: [{ rel: "canonical", href: url }],
    scripts: [{ type: "application/ld+json", children: ld }],
  };
}

/** Head for a guide, tool or about page: title, description, canonical and Article/WebApplication data. */
export function pageHead(o: { path: string; title: string; description: string; type: "Article" | "WebApplication" | "AboutPage"; modified: string; faq?: { q: string; a: string }[] }) {
  const url = `${APP_ORIGIN}${o.path}`;
  const page = webPageNode({ path: o.path, title: o.title, description: o.description, modified: o.modified, type: o.type === "AboutPage" ? "AboutPage" : "WebPage", aboutSoftware: o.type !== "AboutPage" });
  const main: Record<string, unknown> | null = o.type === "Article"
    ? { "@type": "Article", "@id": `${url}#article`, headline: o.title, description: o.description, url, mainEntityOfPage: { "@id": `${url}#webpage` }, dateModified: o.modified, author: AUTHOR, publisher: { "@id": ORG_ID }, image: `${APP_ORIGIN}/og-xtsy-pos.png?v=2`, inLanguage: "en-IN" }
    : o.type === "WebApplication"
      ? { "@type": "WebApplication", name: o.title, description: o.description, url, applicationCategory: "BusinessApplication", operatingSystem: "Any", isAccessibleForFree: true, offers: { "@type": "Offer", price: 0, priceCurrency: "INR" }, publisher: { "@id": ORG_ID } }
      : null;
  const ld = graph(organizationNode(), websiteNode(), page, o.type === "AboutPage" ? { "@id": ORG_ID, "@type": "Organization", mainEntityOfPage: { "@id": `${url}#webpage` } } : main, breadcrumbNode(o.path, o.title), faqNode(o.faq));
  return {
    meta: [
      { title: o.title },
      { name: "description", content: o.description },
      { name: "robots", content: "index, follow, max-snippet:-1" },
      { property: "og:title", content: o.title },
      { property: "og:description", content: o.description },
      { property: "og:type", content: o.type === "Article" ? "article" : "website" },
      { property: "og:url", content: url },
      { property: "og:image", content: `${APP_ORIGIN}/og-xtsy-pos.png?v=2` },
      { property: "og:site_name", content: "XTSY POS" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: url }],
    scripts: [{ type: "application/ld+json", children: ld }],
  };
}

/** Head for a keyword landing page: SoftwareApplication with the live price range, breadcrumbs and FAQ. */
export function landingHead(p: { path: string; title: string; description: string; faq: { q: string; a: string }[] }, plans: PublicPlan[]) {
  const head = pageHead({ path: p.path, title: p.title, description: p.description, type: "Article", modified: lastModified(p.path), faq: p.faq });
  const ld = graph(organizationNode(), websiteNode(), softwareNode(plans, SCREENSHOTS()),
    webPageNode({ path: p.path, title: p.title, description: p.description, modified: lastModified(p.path) }),
    breadcrumbNode(p.path, p.title), faqNode(p.faq));
  return { ...head, meta: head.meta.map((m) => ("property" in m && m.property === "og:type" ? { ...m, content: "website" } : m)), scripts: [{ type: "application/ld+json", children: ld }] };
}

/** Head for a policy page (privacy, terms, refunds): canonical, share card and the page tied to the company. */
export function legalHead(path: string, title: string, description: string) {
  const url = `${APP_ORIGIN}${path}`;
  return {
    meta: [
      { title }, { name: "description", content: description }, { name: "robots", content: "index, follow" },
      { property: "og:title", content: title }, { property: "og:description", content: description },
      { property: "og:type", content: "website" }, { property: "og:url", content: url },
      { property: "og:image", content: `${APP_ORIGIN}/og-xtsy-pos.png?v=2` }, { property: "og:site_name", content: "XTSY POS" },
    ],
    links: [{ rel: "canonical", href: url }],
    scripts: [{ type: "application/ld+json", children: graph(organizationNode(), websiteNode(), webPageNode({ path, title, description, modified: lastModified(path), aboutSoftware: false }), breadcrumbNode(path, title)) }],
  };
}
