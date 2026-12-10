import { createFileRoute } from "@tanstack/react-router";

/** A plain-text map of the website for answer engines (ChatGPT, Perplexity, Claude, Gemini). Website pages only — never app screens. */
export const LLMS_TXT = (origin: string) => `# XTSY POS

> Restaurant billing (POS) software from XTSY Ventures Private Limited, India. Built and used daily at TAB Bistro by XTSY, New Shillong, Meghalaya. Works on web, Windows, macOS, Android and iOS, with GST bills, KOT, tables, QR menu ordering, stock and purchases, staff roles and reports. Monthly and yearly plans; yearly plans include 2 months free.

## Product
- [Restaurant POS](${origin}/restaurant-pos): features, plans and prices (before GST), FAQ
- [About XTSY POS](${origin}/about): who makes it and where it is used

## Free tools and guides
- [Food cost calculator](${origin}/tools/food-cost-calculator): dish cost, food cost % and suggested menu price
- [GST on restaurant bills](${origin}/guides/gst-on-restaurant-bills): 5% vs 18%, specified premises, Swiggy/Zomato section 9(5), composition scheme

## Policies
- [Privacy](${origin}/privacy)
- [Terms of service](${origin}/terms)
- [Refunds and cancellation](${origin}/refunds)

## Contact
- admin@xtsy.one
`;

export const Route = createFileRoute("/llms.txt")({
  server: {
    handlers: {
      GET: () => new Response(LLMS_TXT("https://www.posbyxtsy.club"), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } }),
    },
  },
});
