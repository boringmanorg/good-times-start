import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Building2, ChevronRight, MapPin, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ago, loadAccountPrices, loadPlans, loadRestaurants, type PlanRow, type RestaurantRow } from "@/lib/console-api";
import { clientTerms } from "@/lib/plans";
import { consoleToken } from "@/lib/console-client";
import { platformRestaurantModels } from "@/lib/platform-restaurants.functions";
import { modelLabel } from "@/lib/platform-restaurant-logic";
import { filterMatches, restaurantMatches, SECTIONS, type ConsoleRoute, type ListFilter, type Section } from "@/lib/products";
import { cn } from "@/lib/utils";
import { Failed, Loading, Stat } from "./ConsoleBits";
import { ConsoleOnboard } from "./ConsoleOnboard";
import { ConsoleLogins } from "./ConsoleLogins";
import { ConsoleActivity } from "./ConsoleActivity";
import { DevicesSection, OutletModelCard, RestaurantInfo, SeatsSummary, SubscriptionSection } from "./ConsoleRestaurants";

/**
 * Console → Outlets: every Restaurant POS outlet, then one outlet with its sections (Overview,
 * Plan & billing, Users with "Sign in as", Devices, Activity). Addressed by the hash
 * (products.ts), so every level can be bookmarked and Back works.
 */
type Go = (r: ConsoleRoute) => void;

export function ConsoleOutlets({ route, go }: { route: ConsoleRoute; go: Go }) {
  const rows = useQuery({ queryKey: ["console", "restaurants"], queryFn: loadRestaurants, refetchInterval: 60_000 });
  const plans = useQuery({ queryKey: ["console", "plans"], queryFn: loadPlans });
  const meta = useQuery({ queryKey: ["console", "models"], queryFn: async () => platformRestaurantModels({ data: { token: await consoleToken() } }) });
  if (rows.isLoading || plans.isLoading) return <Loading what="outlets" />;
  if (rows.error || !rows.data) return <Failed error={rows.error} />;
  const all = rows.data;
  const planList = plans.data ?? [];
  if (route.restaurant) {
    const r = all.find((x) => x.id === route.restaurant);
    if (!r) return <><Crumbs go={go} /><Failed error={new Error("That outlet isn't in the list. It may have been removed.")} /></>;
    return <RestaurantDetail r={r} plans={planList} model={meta.data?.[r.id]?.model ?? ""} route={route} go={go} />;
  }
  return <Outlets rows={all} plans={planList} models={meta.data ?? {}} go={go} />;
}

function Crumbs({ go, name }: { go: Go; name?: string }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-3 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
      <button type="button" onClick={() => go({ tab: "outlets" })} className="font-medium hover:text-foreground hover:underline">Outlets</button>
      {name ? <><ChevronRight className="size-3.5" /><span className="font-semibold text-foreground">{name}</span></> : null}
    </nav>
  );
}

const FILTERS: { v: ListFilter; l: string }[] = [{ v: "all", l: "All" }, { v: "live", l: "Live" }, { v: "stopped", l: "Stopped" }, { v: "trial", l: "Trial" }, { v: "due", l: "Payment due" }];

function Outlets({ rows, plans, models, go }: { rows: RestaurantRow[]; plans: PlanRow[]; models: Record<string, { model: string }>; go: Go }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ListFilter>("all");
  const [onboarding, setOnboarding] = useState(false);
  const planName = (id: string | undefined) => plans.find((x) => x.id === id)?.name ?? id ?? "No plan";
  const shown = rows.filter((r) => restaurantMatches({ ...r, planName: planName(r.account?.planId) }, query) && filterMatches({ live: !!r.account?.live, status: r.account?.status ?? null }, filter));
  // Monthly revenue at what each client actually pays (own price or list), once per account: a Group plan covers several properties.
  const prices = useQuery({ queryKey: ["console", "account-prices"], queryFn: loadAccountPrices });
  const billed = new Map<string, number>();
  for (const r of rows) {
    const a = r.account; const plan = plans.find((x) => x.id === a?.planId);
    if (a && plan && a.live && !a.complimentary) billed.set(a.id, clientTerms(plan, prices.data?.[a.id]).price);
  }
  const mrr = [...billed.values()].reduce((s, v) => s + v, 0);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="font-brand text-3xl">Outlets</h1><p className="text-sm text-muted-foreground">Every Restaurant POS outlet: plan, users, devices and activity.</p></div>
        <Button onClick={() => setOnboarding((v) => !v)} variant={onboarding ? "outline" : "default"}>{onboarding ? <><X />Close</> : <><Plus />Onboard an outlet</>}</Button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Outlets" value={rows.length} />
        <Stat label="Live now" value={rows.filter((r) => r.account?.live).length} tone="good" />
        <Stat label="Stopped" value={rows.filter((r) => !r.account?.live).length} tone={rows.some((r) => !r.account?.live) ? "bad" : undefined} />
        <Stat label="Billed monthly" value={`₹${mrr.toLocaleString("en-IN")}`} note="live, not complimentary" />
      </div>
      {onboarding ? <ConsoleOnboard plans={plans} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[14rem] flex-1"><span className="sr-only">Search outlets</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, QR address, city or plan" className="h-10 w-full rounded-xl border border-input bg-card pl-9 pr-3 text-sm" />
        </label>
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => <button key={f.v} type="button" onClick={() => setFilter(f.v)} aria-pressed={filter === f.v}
            className={cn("rounded-full px-3 py-1.5 text-xs font-semibold", filter === f.v ? "bg-primary text-primary-foreground" : "bg-secondary hover:bg-secondary/70")}>{f.l}</button>)}
        </div>
      </div>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {shown.map((r) => {
          const active = r.devices.filter((d) => d.status === "active").length;
          const waiting = r.devices.filter((d) => d.status === "pending" || d.status === "over_plan").length;
          return (
            <li key={r.id}>
              <button type="button" onClick={() => go({ tab: "outlets", restaurant: r.id, section: "overview" })} className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-left hover:bg-secondary/60">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary font-bold">{r.name.slice(0, 1).toUpperCase()}</span>
                <span className="min-w-0 flex-1 basis-[calc(100%-3.5rem)] sm:basis-0">
                  <span className="block truncate font-semibold">{r.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[modelLabel(models[r.id]?.model), r.city, r.slug ? `/${r.slug}` : ""].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold">{planName(r.account?.planId)}{r.account?.complimentary ? " · comp" : ""}</span>
                <span className="text-xs text-muted-foreground sm:w-28">{active} device{active === 1 ? "" : "s"}{waiting ? <span className="block text-warning">{waiting} waiting</span> : null}</span>
                <span className="hidden w-28 text-xs text-muted-foreground md:block">active {ago(r.lastActivity)}</span>
                <span className={cn("rounded-full px-2.5 py-1 text-xs font-bold", r.account?.live ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive")}>{r.account?.live ? "Live" : "Stopped"}</span>
                <ChevronRight className="ml-auto size-4 text-muted-foreground sm:ml-0" />
              </button>
            </li>
          );
        })}
        {!shown.length ? <li className="p-6 text-center text-sm text-muted-foreground">{rows.length ? "No outlet matches." : "No outlets yet."}</li> : null}
      </ul>
    </div>
  );
}

function RestaurantDetail({ r, plans, model, route, go }: { r: RestaurantRow; plans: PlanRow[]; model: string; route: ConsoleRoute; go: Go }) {
  const section: Section = route.section ?? "overview";
  const plan = plans.find((p) => p.id === r.account?.planId);
  const pick = (s: Section) => go({ ...route, section: s });
  return (
    <div>
      <Crumbs go={go} name={r.name} />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary text-xl font-bold text-primary-foreground">{r.name.slice(0, 1).toUpperCase()}</span>
          <div className="min-w-0">
            <h1 className="font-brand truncate text-3xl leading-tight">{r.name}</h1>
            <p className="text-xs text-muted-foreground">{modelLabel(model) ? `${modelLabel(model)} · ` : ""}{r.city ? <><MapPin className="mr-0.5 inline size-3" />{r.city} · </> : null}{plan?.name ?? "No plan"} · joined {new Date(r.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</p>
          </div>
        </div>
        <span className={cn("rounded-full px-3 py-1 text-sm font-bold", r.account?.live ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive")}>{r.account?.live ? "Live" : "Stopped"}</span>
      </header>
      <nav className="no-scrollbar mt-4 flex gap-1 overflow-x-auto border-b border-border" aria-label="Restaurant">
        {SECTIONS.map((s) => (
          <button key={s.v} type="button" onClick={() => pick(s.v)} aria-current={section === s.v ? "page" : undefined}
            className={cn("relative shrink-0 px-3 py-2.5 text-sm font-semibold", section === s.v ? "text-primary" : "text-muted-foreground hover:text-foreground")}>
            {s.l}{section === s.v ? <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-t bg-primary" aria-hidden="true" /> : null}
          </button>
        ))}
      </nav>
      <div className="mt-5">
        {section === "overview" ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Last activity" value={ago(r.lastActivity)} />
              <Stat label="Bill changes · 30 days" value={r.bills30d} />
              <Stat label="QR orders · 7 days" value={r.guestOrders7d} />
              <Stat label="Paid until" value={r.account?.complimentary ? "Complimentary" : r.account?.paidUntil ? new Date(r.account.paidUntil).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "No end"} tone={r.account?.live ? undefined : "bad"} />
            </div>
            <SeatsSummary r={r} />
            <RestaurantInfo key={r.id} r={r} />
            <OutletModelCard key={`${r.id}:${model}`} r={r} model={model} />
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => pick("users")}><Building2 />Users and Sign in as</Button>
            </div>
          </div>
        ) : null}
        {section === "subscription" ? <SubscriptionSection key={r.id} r={r} plans={plans} /> : null}
        {section === "users" ? <ConsoleLogins restaurantId={r.id} restaurantName={r.name} /> : null}
        {section === "devices" ? <DevicesSection r={r} /> : null}
        {section === "activity" ? <ConsoleActivity restaurantId={r.id} /> : null}
      </div>
    </div>
  );
}
