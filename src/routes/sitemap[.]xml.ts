import { createFileRoute } from "@tanstack/react-router";
import { isMarketingHost } from "@/lib/site-config";

export { SITEMAP } from "@/lib/sitemap-data";
import { SITEMAP } from "@/lib/sitemap-data";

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
