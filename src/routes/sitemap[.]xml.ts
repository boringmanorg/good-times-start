import { createFileRoute } from "@tanstack/react-router";
import { isMarketingHost } from "@/lib/site-config";

/** Each listed page and the day its content last changed. Add a page here when it is published. */
export const SITEMAP: { path: string; modified: string }[] = [
  { path: "/", modified: "2026-12-11" },
  { path: "/restaurant-pos", modified: "2026-12-10" },
  { path: "/integration-free-restaurant-pos", modified: "2026-12-11" },
  { path: "/restaurant-management-software", modified: "2026-12-11" },
  { path: "/restaurant-billing-software", modified: "2026-12-11" },
  { path: "/restaurant-billing-app", modified: "2026-12-11" },
  { path: "/cafe-pos", modified: "2026-12-11" },
  { path: "/guides/best-restaurant-pos-india", modified: "2026-12-11" },
  { path: "/compare/xtsy-pos-vs-petpooja", modified: "2026-12-11" },
  { path: "/compare/xtsy-pos-vs-zoho-pos", modified: "2026-12-11" },
  { path: "/guides/before-you-renew-your-pos", modified: "2026-12-11" },
  { path: "/compare/petpooja-alternative", modified: "2026-12-11" },
  { path: "/compare/vyapar-alternative", modified: "2026-12-11" },
  { path: "/compare/restroworks-alternative", modified: "2026-12-11" },
  { path: "/compare/gofrugal-alternative", modified: "2026-12-11" },
  { path: "/compare/zoho-pos-alternative", modified: "2026-12-11" },
  { path: "/pos/small-restaurant", modified: "2026-12-11" },
  { path: "/pos/bakery", modified: "2026-12-11" },
  { path: "/pos/street-food", modified: "2026-12-11" },
  { path: "/pos/bar", modified: "2026-12-11" },
  { path: "/pos/hotel-restaurant", modified: "2026-12-11" },
  { path: "/pos/hostel-cafe", modified: "2026-12-11" },
  { path: "/pos/multi-outlet", modified: "2026-12-11" },
  { path: "/tools/food-cost-calculator", modified: "2026-12-10" },
  { path: "/tools/qr-code-menu-card-maker", modified: "2026-12-11" },
  { path: "/guides/gst-on-restaurant-bills", modified: "2026-12-10" },
  { path: "/about", modified: "2026-12-10" },
  { path: "/privacy", modified: "2026-12-10" },
  { path: "/terms", modified: "2026-11-26" },
  { path: "/refunds", modified: "2026-11-26" },
  { path: "/tab-bistro", modified: "2026-11-26" },
  { path: "/tab-bistro/menu", modified: "2026-11-26" },
  { path: "/tab-bistro/visit", modified: "2026-11-26" },
  { path: "/tab-bistro/gift-cards", modified: "2026-11-26" },
];

/** The website's pages for search engines (only the website: staff screens are never listed). */
export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: ({ request }) => {
        const url = new URL(request.url);
        const origin = isMarketingHost(url.hostname) ? `https://${url.host}` : "https://www.posbyxtsy.club";
        // Real last-changed dates (not "today"), www everywhere; coming-soon model pages stay out until they launch.
        const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${SITEMAP.map((p) => `  <url><loc>${origin}${p.path}</loc><lastmod>${p.modified}</lastmod></url>`).join("\n")}\n</urlset>\n`;
        return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
      },
    },
  },
});
