import { createFileRoute } from "@tanstack/react-router";
import { isMarketingHost } from "@/lib/site-config";

/** The website's pages and their files; everything else (staff apps, guest pages, sign-in, console) stays out. */
const ALLOW = ["/$", "/about$", "/blogs$", "/guides/", "/tools/", "/compare/", "/pos/", "/restaurant-billing-software$", "/restaurant-billing-app$", "/cafe-pos$", "/restaurant-management-software$", "/integration-free-restaurant-pos$", "/restaurant-pos$", "/privacy$", "/terms$", "/refunds$", "/trust$", "/tab-bistro$", "/tab-bistro/", "/llms.txt$", "/sitemap.xml$", "/robots.txt$", "/videos/", "/site/", "/assets/", "/brand/", "/og-xtsy-pos.png", "/og-tab-bistro.jpg", "/9c74440ef634a1ebdf80793e309ad83e.txt$"];
/** Answer engines named one by one, so a later rule can never shut them out by accident (SEO/AEO plan). */
// Including the fetchers that open a page while answering someone's question (ChatGPT-User,
// Perplexity-User, Claude-User, DuckAssistBot…), so live answers can cite the site.
const AGENTS = ["*", "Googlebot", "Bingbot", "Google-Extended", "GPTBot", "OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Perplexity-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "Applebot", "Applebot-Extended", "DuckAssistBot", "Amazonbot", "meta-externalagent", "MistralAI-User"];

export function websiteRobots(origin: string): string {
  const rules = `${ALLOW.map((a) => `Allow: ${a}`).join("\n")}\nDisallow: /\n`;
  return `${AGENTS.map((a) => `User-agent: ${a}\n${rules}`).join("\n")}\nSitemap: ${origin}/sitemap.xml\n`;
}

/** Search engines may crawl the website; staff apps, guest pages and the console stay out of search. */
export const Route = createFileRoute("/robots.txt")({
  server: {
    handlers: {
      GET: ({ request }) => {
        const url = new URL(request.url);
        const body = isMarketingHost(url.hostname)
          ? `User-agent: *\nAllow: /\n\nSitemap: https://${url.host}/sitemap.xml\n`
          : websiteRobots(url.origin);
        return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
      },
    },
  },
});
