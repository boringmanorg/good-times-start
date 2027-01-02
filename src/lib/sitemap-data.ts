/** Each listed page and the day its content last changed. Add a page here when it is published. */
export const SITEMAP: { path: string; modified: string }[] = [
  { path: "/", modified: "2026-12-29" },
  { path: "/restaurant-pos", modified: "2026-12-28" },
  { path: "/integration-free-restaurant-pos", modified: "2026-12-28" },
  { path: "/restaurant-management-software", modified: "2026-12-28" },
  { path: "/restaurant-billing-software", modified: "2027-01-02" },
  { path: "/restaurant-billing-app", modified: "2027-01-02" },
  { path: "/cafe-pos", modified: "2026-12-28" },
  { path: "/guides/best-restaurant-pos-india", modified: "2026-12-28" },
  { path: "/compare/xtsy-pos-vs-petpooja", modified: "2026-12-28" },
  { path: "/compare/xtsy-pos-vs-zoho-pos", modified: "2026-12-28" },
  { path: "/guides/restaurant-billing-software-price-india", modified: "2026-12-28" },
  { path: "/guides/what-is-a-kot", modified: "2026-12-28" },
  { path: "/guides/before-you-renew-your-pos", modified: "2026-12-28" },
  { path: "/compare/petpooja-alternative", modified: "2026-12-28" },
  { path: "/compare/vyapar-alternative", modified: "2026-12-28" },
  { path: "/compare/restroworks-alternative", modified: "2026-12-28" },
  { path: "/compare/gofrugal-alternative", modified: "2026-12-28" },
  { path: "/compare/zoho-pos-alternative", modified: "2026-12-28" },
  { path: "/pos/small-restaurant", modified: "2026-12-29" },
  { path: "/pos/bakery", modified: "2026-12-29" },
  { path: "/pos/street-food", modified: "2026-12-29" },
  { path: "/pos/bar", modified: "2026-12-29" },
  { path: "/pos/hotel-restaurant", modified: "2026-12-28" },
  { path: "/pos/hostel-cafe", modified: "2026-12-29" },
  { path: "/pos/multi-outlet", modified: "2026-12-28" },
  { path: "/tools/restaurant-bill-maker", modified: "2027-01-02" },
  { path: "/tools/hotel-bill-format", modified: "2027-01-02" },
  { path: "/tools/restaurant-inventory-sheet", modified: "2027-01-02" },
  { path: "/guides/restaurant-billing-machine", modified: "2027-01-02" },
  { path: "/tools/kot-format", modified: "2027-01-01" },
  { path: "/tools/food-cost-calculator", modified: "2026-12-28" },
  { path: "/guides/gst-on-restaurant-bills", modified: "2026-12-28" },
  { path: "/blogs", modified: "2026-12-28" },
  { path: "/about", modified: "2026-12-28" },
  { path: "/privacy", modified: "2026-12-25" },
  { path: "/terms", modified: "2026-12-25" },
  { path: "/refunds", modified: "2026-11-26" },
  { path: "/trust", modified: "2026-12-25" },
];

/** The day a page's content last changed (the sitemap's date), for its structured data and "Updated" line. */
export function lastModified(path: string): string {
  return SITEMAP.find((s) => s.path === path)?.modified ?? SITEMAP[0]!.modified;
}

/** "11 Dec 2026" for a page's visible "Updated" line. */
export function updatedText(path: string): string {
  const [y, m, d] = lastModified(path).split("-").map(Number);
  return new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1)).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
