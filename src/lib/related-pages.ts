/* One list of the website's pages for the "Related" block, so every page links to every other from its body (owner, 25 Dec 2026: ranking work). */
import { OUTLET_TYPES } from "./outlet-pages";

export const RELATED_GROUPS: { name: string; links: [href: string, label: string][] }[] = [
  { name: "The software", links: [
    ["/restaurant-pos", "Restaurant POS: features, demos and plans"],
    ["/restaurant-billing-software", "Restaurant billing software"],
    ["/restaurant-billing-app", "Restaurant billing app"],
    ["/restaurant-management-software", "Restaurant management software"],
    ["/integration-free-restaurant-pos", "Integration-free restaurant POS"],
  ] },
  { name: "By outlet", links: OUTLET_TYPES.map((t): [string, string] => [t.path, `POS for ${t.name.charAt(0).toLowerCase()}${t.name.slice(1)}`]) },
  { name: "Compare", links: [
    ["/compare/xtsy-pos-vs-petpooja", "XTSY POS vs Petpooja"],
    ["/compare/xtsy-pos-vs-zoho-pos", "XTSY POS vs Zoho POS"],
    ["/compare/petpooja-alternative", "Petpooja alternative"],
    ["/compare/zoho-pos-alternative", "Zoho POS alternative"],
    ["/compare/vyapar-alternative", "Vyapar alternative"],
    ["/compare/gofrugal-alternative", "GoFrugal alternative"],
    ["/compare/restroworks-alternative", "Restroworks alternative"],
  ] },
  { name: "Guides and tools", links: [
    ["/guides/best-restaurant-pos-india", "Best restaurant billing software in India: compared"],
    ["/guides/restaurant-billing-software-price-india", "Restaurant billing software prices in India"],
    ["/guides/what-is-a-kot", "What is a KOT?"],
    ["/guides/before-you-renew-your-pos", "Before you renew your POS: a checklist"],
    ["/guides/gst-on-restaurant-bills", "GST on restaurant bills"],
    ["/guides/restaurant-billing-machine", "Billing machine for a restaurant: types and price"],
    ["/tools/restaurant-bill-maker", "Free restaurant bill generator with GST"],
    ["/tools/hotel-bill-format", "Hotel bill format in Word, Excel and PDF"],
    ["/tools/restaurant-inventory-sheet", "Free restaurant stock sheet in Excel"],
    ["/tools/kot-format", "Free KOT format and KOT maker"],
    ["/tools/food-cost-calculator", "Free food cost calculator"],
    ["/blogs", "Blogs: sell direct, keep your regulars"],
  ] },
];

/** The groups without the page being read. */
export function relatedFor(path: string) {
  return RELATED_GROUPS.map((g) => ({ ...g, links: g.links.filter(([href]) => href !== path) }));
}
