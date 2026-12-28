/**
 * Structured data shared by every website page (SEO/AEO, 12 Dec 2026). One company, one website and
 * one software entity with stable @ids, so search and answer engines (Google, ChatGPT, Perplexity,
 * Claude, Gemini) tie every page to the same facts: who makes XTSY POS, what it costs per plan, and
 * when each page was last checked. Pure; tested in site-schema.test.ts.
 */
import { SUPPORT_LANGUAGES } from "./site-content";
import { APP_ORIGIN } from "./site-config";
import { yearlyPrice, type PublicPlan } from "./plans";

/** The POS website stands on its own: no link to or from xtsy.one, hidden data included (owner, 28 Dec 2026). */
export const ORG_ID = `${APP_ORIGIN}/#organization`;
export const INSTAGRAM_URL = "https://www.instagram.com/posbyxtsy/";
export const SITE_ID = `${APP_ORIGIN}/#website`;
export const SOFTWARE_ID = `${APP_ORIGIN}/#software`;
const LOGO = `${APP_ORIGIN}/brand/xtsy-logo.png`;
const SHARE_IMAGE = `${APP_ORIGIN}/og-xtsy-pos.png?v=2`;

/** The company. Only public, already-published facts (website footer, policy pages, WhatsApp link). */
export function organizationNode() {
  return {
    "@type": "Organization", "@id": ORG_ID,
    name: "XTSY Ventures Private Limited", alternateName: "XTSY", url: `${APP_ORIGIN}/`,
    logo: { "@type": "ImageObject", url: LOGO },
    description: "Company based in Coimbatore, Tamil Nadu, that makes XTSY POS, restaurant billing and management software for India.",
    address: { "@type": "PostalAddress", addressLocality: "Coimbatore", addressRegion: "Tamil Nadu", addressCountry: "IN" },
    email: "admin@xtsy.one",
    areaServed: { "@type": "Country", name: "India" },
    contactPoint: [{ "@type": "ContactPoint", contactType: "sales and support", email: "admin@xtsy.one", telephone: "+91-88373-17070", areaServed: "IN", availableLanguage: SUPPORT_LANGUAGES.map((l) => ({ "@type": "Language", name: l.name, alternateName: l.code })) }],
    sameAs: [INSTAGRAM_URL],
  };
}

export function websiteNode() {
  return { "@type": "WebSite", "@id": SITE_ID, url: `${APP_ORIGIN}/`, name: "XTSY POS", alternateName: "POS by XTSY", publisher: { "@id": ORG_ID }, inLanguage: "en-IN" };
}

/** One Offer per plan, monthly and yearly, per outlet, before GST, so answers can quote exact prices. */
export function planOffers(plans: PublicPlan[]) {
  return plans.filter((p) => p.price !== null).flatMap((p) => {
    const monthly = p.price as number;
    const base = { "@type": "Offer", priceCurrency: "INR", availability: "https://schema.org/InStock", areaServed: "IN", seller: { "@id": ORG_ID }, url: `${APP_ORIGIN}/#plans` };
    return [
      { ...base, name: `${p.name} · monthly`, price: monthly, description: `${p.name}: ₹${monthly} a month per outlet, before GST.`,
        priceSpecification: { "@type": "UnitPriceSpecification", price: monthly, priceCurrency: "INR", unitText: "per outlet per month", billingDuration: "P1M", valueAddedTaxIncluded: false } },
      { ...base, name: `${p.name} · yearly`, price: yearlyPrice(monthly), description: `${p.name}: ₹${yearlyPrice(monthly)} a year per outlet (12 months for the price of 10), before GST.`,
        priceSpecification: { "@type": "UnitPriceSpecification", price: yearlyPrice(monthly), priceCurrency: "INR", unitText: "per outlet per year", billingDuration: "P1Y", valueAddedTaxIncluded: false } },
    ];
  });
}

export const FEATURE_LIST = [
  "Table, counter, takeaway and delivery billing", "Kitchen order tickets (KOT) to each station", "GST invoices and GSTR-1 export",
  "UPI, card, cash and split payments", "Billing continues without internet on the billing counter", "Waiter ordering on Android phones (Waiter Pro)",
  "Guest QR ordering for dine-in, rooms, takeaway and delivery", "Purchases with owner approval and Pay later", "Recipe and dish costing",
  "Accounts: profit and loss, expenses, day book", "Several outlets under one brand", "Liquor billed under state VAT apart from food GST",
];

export function softwareNode(plans: PublicPlan[], screenshots: string[] = []) {
  const offers = planOffers(plans);
  return {
    "@type": "SoftwareApplication", "@id": SOFTWARE_ID,
    name: "XTSY POS", alternateName: ["POS by XTSY", "XTSY Restaurant POS"],
    applicationCategory: "BusinessApplication", applicationSubCategory: "Restaurant POS and management software",
    operatingSystem: "Web, Windows, macOS, Android, iOS", url: `${APP_ORIGIN}/`,
    description: "Restaurant billing and management software for India: billing and KOTs, GST invoices, waiters on phones, purchases, dish costing, accounts and the restaurant's own QR ordering. Billing keeps running without internet.",
    publisher: { "@id": ORG_ID }, creator: { "@id": ORG_ID }, areaServed: "IN", inLanguage: "en-IN",
    featureList: FEATURE_LIST,
    image: SHARE_IMAGE,
    ...(screenshots.length ? { screenshot: screenshots.map((u) => (u.startsWith("http") ? u : `${APP_ORIGIN}${u}`)) } : {}),
    ...(offers.length ? { offers } : {}),
  };
}

/** The page itself: freshness (dateModified), what it is about, and where it sits in the site. */
export function webPageNode(o: { path: string; title: string; description: string; modified: string; type?: "WebPage" | "AboutPage" | "CollectionPage"; aboutSoftware?: boolean }) {
  const url = `${APP_ORIGIN}${o.path}`;
  return {
    "@type": o.type ?? "WebPage", "@id": `${url}#webpage`, url, name: o.title, description: o.description,
    isPartOf: { "@id": SITE_ID }, publisher: { "@id": ORG_ID }, inLanguage: "en-IN",
    dateModified: o.modified, primaryImageOfPage: { "@type": "ImageObject", url: SHARE_IMAGE },
    ...(o.aboutSoftware === false ? {} : { about: { "@id": SOFTWARE_ID } }),
  };
}

export function breadcrumbNode(path: string, title: string) {
  if (path === "/") return null;
  return { "@type": "BreadcrumbList", itemListElement: [
    { "@type": "ListItem", position: 1, name: "XTSY POS", item: `${APP_ORIGIN}/` },
    { "@type": "ListItem", position: 2, name: title, item: `${APP_ORIGIN}${path}` },
  ] };
}

export function faqNode(faq: { q: string; a: string }[] | undefined) {
  if (!faq?.length) return null;
  return { "@type": "FAQPage", mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) };
}

/** Author of guides and comparisons: the team, linked to the company and the About page. */
export const AUTHOR = { "@type": "Organization", name: "XTSY POS team", url: `${APP_ORIGIN}/about`, parentOrganization: { "@id": ORG_ID } };

export function graph(...nodes: (Record<string, unknown> | null)[]) {
  return JSON.stringify({ "@context": "https://schema.org", "@graph": nodes.filter(Boolean) });
}
