import { createFileRoute } from "@tanstack/react-router";
import { LandingPage } from "@/components/site/LandingPage";
import { landingFor } from "@/lib/landing-pages";
import { PUBLIC_PLANS } from "@/lib/plans";
import { STATIC_CATALOGUE, publicPlansFrom } from "@/lib/public-plans";
import { landingHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";

/* Keyword page (landing-pages.ts): its own H1 for "integration free restaurant pos" searches. Prices from the live catalogue. */
const PAGE = landingFor("/integration-free-restaurant-pos");

export const Route = createFileRoute("/integration-free-restaurant-pos/{-$sub}")({
  params: SILENT_PARAMS,
  loader: () => ({ rows: STATIC_CATALOGUE }),
  head: ({ loaderData }) => landingHead(PAGE, loaderData?.rows?.length ? publicPlansFrom(loaderData.rows) : PUBLIC_PLANS),
  component: IntegrationFreePage,
});

function IntegrationFreePage() {
  const { rows } = Route.useLoaderData();
  return <LandingPage page={PAGE} plans={rows?.length ? publicPlansFrom(rows) : PUBLIC_PLANS} />;
}
