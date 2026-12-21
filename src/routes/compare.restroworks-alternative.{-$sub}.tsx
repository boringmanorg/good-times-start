import { createFileRoute } from "@tanstack/react-router";
import { SwitchPage } from "@/components/site/SwitchPage";
import { PUBLIC_PLANS } from "@/lib/plans";
import { STATIC_CATALOGUE, publicPlansFrom } from "@/lib/public-plans";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";
import { switchFor } from "@/lib/switch-pages";
import { lastModified } from "@/lib/sitemap-data";

/* Switch-at-renewal page (switch-pages.ts): published facts only, the renewal offer. Static. */
const PAGE = switchFor("/compare/restroworks-alternative");

export const Route = createFileRoute("/compare/restroworks-alternative/{-$sub}")({
  params: SILENT_PARAMS,
  loader: () => ({ rows: STATIC_CATALOGUE }),
  head: () => pageHead({ path: PAGE.path, title: PAGE.title, description: PAGE.description, type: "Article", modified: lastModified(PAGE.path), faq: PAGE.faq }),
  component: RestroworksAlternative,
});

function RestroworksAlternative() {
  const { rows } = Route.useLoaderData();
  return <SwitchPage page={PAGE} plans={rows?.length ? publicPlansFrom(rows) : PUBLIC_PLANS} />;
}
