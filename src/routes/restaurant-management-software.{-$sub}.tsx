import { createFileRoute } from "@tanstack/react-router";
import { LandingPage } from "@/components/site/LandingPage";
import { landingFor } from "@/lib/landing-pages";
import { PUBLIC_PLANS } from "@/lib/plans";
import { loadCatalogue, publicPlansFrom } from "@/lib/public-plans";
import { landingHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";

/* Keyword page (landing-pages.ts): its own H1 for "restaurant management software" searches. Prices from the live catalogue. */
const PAGE = landingFor("/restaurant-management-software");

export const Route = createFileRoute("/restaurant-management-software/{-$sub}")({
  params: SILENT_PARAMS,
  loader: async () => ({ rows: await loadCatalogue() }),
  head: ({ loaderData }) => landingHead(PAGE, loaderData?.rows?.length ? publicPlansFrom(loaderData.rows) : PUBLIC_PLANS),
  component: RestaurantManagementSoftwarePage,
});

function RestaurantManagementSoftwarePage() {
  const { rows } = Route.useLoaderData();
  return <LandingPage page={PAGE} plans={rows?.length ? publicPlansFrom(rows) : PUBLIC_PLANS} />;
}
