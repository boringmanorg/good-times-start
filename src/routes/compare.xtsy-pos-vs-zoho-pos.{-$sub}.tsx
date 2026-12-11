import { createFileRoute } from "@tanstack/react-router";
import { ComparePage } from "@/components/site/ComparePage";
import { PUBLIC_PLANS } from "@/lib/plans";
import { loadCatalogue, publicPlansFrom } from "@/lib/public-plans";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";

/* XTSY POS vs Zoho POS (ComparePage): published facts only, both sides' strengths. */
const FAQ = [
  { q: "Is XTSY POS a good Zoho POS alternative?", a: "For restaurants and cafés that want waiter ordering on the entry plan, owner-approved purchases and setup done for them, yes. For an outlet billing under ₹12 lakh a year, Zoho POS for Restaurants is free." },
  { q: "Is Zoho POS free for restaurants?", a: "Zoho POS for Restaurants has a free plan for businesses billing up to ₹12 lakh a year, with 1 register and 1 management user." },
  { q: "Does Zoho POS have waiter ordering?", a: "Yes, from its Signature plan (10 waiter devices) and Elite (unlimited). XTSY POS includes 2 waiter devices on Basic and unlimited on Pro." },
];

export const Route = createFileRoute("/compare/xtsy-pos-vs-zoho-pos/{-$sub}")({
  params: SILENT_PARAMS,
  loader: async () => ({ rows: await loadCatalogue() }),
  head: () => pageHead({ path: "/compare/xtsy-pos-vs-zoho-pos", title: "XTSY POS vs Zoho POS: restaurant POS compared (2026)", description: "XTSY POS and Zoho POS compared on published prices, waiter ordering, offline billing, Swiggy and Zomato, and setup, with when each is the better pick.", type: "Article", modified: "2026-12-11", faq: FAQ }),
  component: VsZoho,
});

function VsZoho() {
  const { rows } = Route.useLoaderData();
  return <ComparePage which="zoho" plans={rows?.length ? publicPlansFrom(rows) : PUBLIC_PLANS} faq={FAQ} />;
}
