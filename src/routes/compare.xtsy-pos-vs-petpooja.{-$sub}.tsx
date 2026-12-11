import { createFileRoute } from "@tanstack/react-router";
import { ComparePage } from "@/components/site/ComparePage";
import { PUBLIC_PLANS } from "@/lib/plans";
import { loadCatalogue, publicPlansFrom } from "@/lib/public-plans";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";

/* XTSY POS vs Petpooja (ComparePage): published facts only, both sides' strengths. */
const FAQ = [
  { q: "Is XTSY POS a good Petpooja alternative?", a: "For independent restaurants and cafés, yes: XTSY POS publishes its price per outlet, includes waiter ordering on Basic and is set up by the XTSY team. Petpooja is the stronger pick for chains that need many marketplace integrations." },
  { q: "How much does Petpooja cost?", a: "Petpooja does not publish rupee prices on its pricing page; its Core, Growth and Scale plans are quoted on a demo call." },
  { q: "Can I move my menu from Petpooja to XTSY POS?", a: "Yes. The XTSY team sets up your menu, tables and logins with you before your first service; a menu list or export from your current system makes it quicker." },
];

export const Route = createFileRoute("/compare/xtsy-pos-vs-petpooja/{-$sub}")({
  params: SILENT_PARAMS,
  loader: async () => ({ rows: await loadCatalogue() }),
  head: () => pageHead({ path: "/compare/xtsy-pos-vs-petpooja", title: "XTSY POS vs Petpooja: restaurant POS compared (2026)", description: "XTSY POS and Petpooja compared on published prices, waiter ordering, offline billing, Swiggy and Zomato, and setup, with when each is the better pick.", type: "Article", modified: "2026-12-11", faq: FAQ }),
  component: VsPetpooja,
});

function VsPetpooja() {
  const { rows } = Route.useLoaderData();
  return <ComparePage which="petpooja" plans={rows?.length ? publicPlansFrom(rows) : PUBLIC_PLANS} faq={FAQ} />;
}
