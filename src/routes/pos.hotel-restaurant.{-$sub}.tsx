import { createFileRoute } from "@tanstack/react-router";
import { LandingPage } from "@/components/site/LandingPage";
import { landingFor } from "@/lib/landing-pages";
import { PUBLIC_PLANS } from "@/lib/plans";
import { STATIC_CATALOGUE, publicPlansFrom } from "@/lib/public-plans";
import { landingHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";

/* Outlet-type page (outlet-pages.ts, the website's "POS model" menu). Static: no cloud call. */
const PAGE = landingFor("/pos/hotel-restaurant");

export const Route = createFileRoute("/pos/hotel-restaurant/{-$sub}")({
  params: SILENT_PARAMS,
  loader: () => ({ rows: STATIC_CATALOGUE }),
  head: ({ loaderData }) => landingHead(PAGE, loaderData?.rows?.length ? publicPlansFrom(loaderData.rows) : PUBLIC_PLANS),
  component: PosHotelRestaurantPage,
});

function PosHotelRestaurantPage() {
  const { rows } = Route.useLoaderData();
  return <LandingPage page={PAGE} plans={rows?.length ? publicPlansFrom(rows) : PUBLIC_PLANS} />;
}
