import { createFileRoute } from "@tanstack/react-router";
import { ComparePage } from "@/components/site/ComparePage";
import { PUBLIC_PLANS } from "@/lib/plans";
import { STATIC_CATALOGUE, publicPlansFrom } from "@/lib/public-plans";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";

/* XTSY POS vs Petpooja (ComparePage): published facts only, both sides' strengths. */
const FAQ = [
  { q: "Is XTSY POS a good Petpooja alternative?", a: "For independent restaurants and cafés, yes: XTSY POS costs ₹2,990 a year per outlet on Basic with 2 waiter phones, and the XTSY team sets it up. Petpooja is the stronger pick for chains that need many marketplace integrations." },
  { q: "How much does Petpooja cost?", a: "Petpooja's India pricing page lists ₹12,000 for the Base plan, and ₹20,000 (Growth) or ₹30,000 (Scale) for plans that add the captain app, QR ordering and kitchen display, before tax. Read on 26 December 2026; the page does not say what period the price covers." },
  { q: "Can I move my menu from Petpooja to XTSY POS?", a: "Yes. The XTSY team sets up your menu, tables and logins with you before your first service; a menu list or export from your current system makes it quicker." },
];

export const Route = createFileRoute("/compare/xtsy-pos-vs-petpooja/{-$sub}")({
  params: SILENT_PARAMS,
  loader: () => ({ rows: STATIC_CATALOGUE }),
  head: () => pageHead({ path: "/compare/xtsy-pos-vs-petpooja", title: "XTSY POS vs Petpooja: restaurant POS compared (2026)", description: "XTSY POS and Petpooja compared on published prices, waiter ordering, offline billing, Swiggy and Zomato, and setup, with when each is the better pick.", type: "Article", modified: "2026-12-26", faq: FAQ }),
  component: VsPetpooja,
});

function VsPetpooja() {
  const { rows } = Route.useLoaderData();
  return <ComparePage which="petpooja" plans={rows?.length ? publicPlansFrom(rows) : PUBLIC_PLANS} faq={FAQ} />;
}
