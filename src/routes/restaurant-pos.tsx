import { createFileRoute } from "@tanstack/react-router";
import { ModelPage } from "@/components/site/ModelPage";
import { STATIC_CATALOGUE, plansByModelFrom, plansForModel } from "@/lib/public-plans";
import { modelHead } from "@/lib/site-head";
import { modelById } from "@/lib/site-models";

const model = modelById("restaurant_pos");

export const Route = createFileRoute("/restaurant-pos")({
  loader: () => ({ rows: STATIC_CATALOGUE }),
  head: ({ loaderData }) => modelHead(model, plansForModel(loaderData?.rows ?? [], model.id)),
  component: Page,
});

function Page() {
  const { rows } = Route.useLoaderData();
  return <ModelPage model={model} plansByModel={plansByModelFrom(rows)} />;
}
