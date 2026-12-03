import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { loadPlans, savePlan, type PlanRow } from "@/lib/console-api";
import { FEATURES, featureName, seatAppsFor, STARTER_FEATURES, type Feature } from "@/lib/plans";
import { newPlanId, planProduct } from "@/lib/products";
import { cn } from "@/lib/utils";
import { Failed, Loading, Panel, field } from "./ConsoleBits";
import { CatalogueDriftBanner } from "./ConsoleActivity";

/**
 * Console → Plans: the Restaurant POS price list. Price, device seats and features apply to every
 * outlet on the plan at once, show on the website straight away, and are recorded in Activity.
 * Clients already on a plan keep the price they pay when it changes (plans_keep_customer_prices).
 */
export function ConsolePlans() {
  const q = useQuery({ queryKey: ["console", "plans"], queryFn: loadPlans });
  if (q.isLoading) return <Loading what="plans" />;
  if (q.error || !q.data) return <Failed error={q.error} />;
  const restaurant = q.data.filter((p) => planProduct(p.id) === "restaurant_pos");
  const live = restaurant.filter((p) => p.active);
  const old = restaurant.filter((p) => !p.active);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-brand text-3xl">Plans</h1>
        <p className="text-sm text-muted-foreground">Restaurant POS plans. Changes apply to every outlet on the plan, show on the website at once and are recorded in Activity. Clients already on a plan keep what they pay.</p>
      </div>
      <CatalogueDriftBanner />
      <div className="grid gap-5 xl:grid-cols-2">{live.map((p) => <PlanEditor key={p.id} p={p} />)}</div>
      <AddPlan taken={q.data.map((p) => p.id)} />
      {old.length ? <p className="text-xs text-muted-foreground">Retired plans kept for history: {old.map((p) => p.name).join(", ")}.</p> : null}
    </div>
  );
}

function AddPlan({ taken }: { taken: string[] }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [quote, setQuote] = useState(false);
  const [busy, setBusy] = useState(false);
  const id = name.trim() ? newPlanId("restaurant_pos", name) : "";
  const problem = !name.trim() ? "" : !/^[a-z0-9_]{2,24}$/.test(id) ? "Use letters and digits in the name." : taken.includes(id) ? "A plan with this name already exists." : (!quote && !price) ? "Enter a price or tick Call for quote." : "";
  const add = async () => {
    setBusy(true);
    try {
      await savePlan({ id, name: name.trim(), monthly: Number(price) || 0, billdesk: null, waiter: 0, admin: 1, active: true, quote, tagline: "",
        features: Object.fromEntries(STARTER_FEATURES.map((f) => [f, true])) });
      toast.success(`${name.trim()} added`);
      setName(""); setPrice(""); setQuote(false);
      await queryClient.invalidateQueries({ queryKey: ["console"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't add the plan"); }
    finally { setBusy(false); }
  };
  return (
    <Panel title="Add a plan">
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
        <label className="text-sm font-medium">Plan name<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Starter" className={field} /></label>
        <label className="text-sm font-medium">Price per month (₹)<input inputMode="numeric" value={price} disabled={quote} onChange={(e) => setPrice(e.target.value.replace(/\D/g, "").slice(0, 6))} className={field} /></label>
        <label className="flex items-center gap-2 pb-2.5 text-sm font-medium"><input type="checkbox" checked={quote} onChange={(e) => setQuote(e.target.checked)} className="size-4 accent-[var(--color-primary)]" />Call for quote</label>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{id ? <>Plan id <span className="font-mono">{id}</span>. </> : null}It starts with the core features; switch the rest on once added. Seats start at 1 admin, no limit on counters.</p>
      {problem ? <p className="mt-2 text-sm text-destructive">{problem}</p> : null}
      <Button className="mt-3" disabled={busy || !id || !!problem} onClick={() => void add()}><Plus />{busy ? "Adding…" : "Add plan"}</Button>
    </Panel>
  );
}

function PlanEditor({ p }: { p: PlanRow }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(p.name);
  const [price, setPrice] = useState(String(p.monthly_price));
  const [quote, setQuote] = useState(p.quote);
  const [tagline, setTagline] = useState(p.tagline);
  const [seats, setSeats] = useState({ pos: p.billdesk_seats === null ? "" : String(p.billdesk_seats), waiter: p.waiter_seats === null ? "" : String(p.waiter_seats), manager: p.admin_seats === null ? "" : String(p.admin_seats) });
  const [features, setFeatures] = useState<Partial<Record<Feature, boolean>>>(p.features);
  const [busy, setBusy] = useState(false);
  const num = (s: string) => (s === "" ? null : Number(s));
  const save = async () => {
    setBusy(true);
    try {
      if ((Number(price) || 0) !== p.monthly_price && !window.confirm(`New clients will see the new ${name} price. Clients already on ${name} keep the price they have now; change any of them under the client's Plan & billing. Save?`)) return;
      await savePlan({ id: p.id, name: name.trim() || p.name, monthly: Number(price) || 0, billdesk: num(seats.pos), waiter: num(seats.waiter), admin: num(seats.manager), features, active: true, quote, tagline });
      toast.success(`${name} saved`);
      await queryClient.invalidateQueries({ queryKey: ["console"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't save the plan"); }
    finally { setBusy(false); }
  };
  return (
    <Panel title={`${p.name} · ${p.id}`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">Name<input value={name} onChange={(e) => setName(e.target.value)} className={field} /></label>
        <label className="text-sm font-medium">Price per month (₹)<input inputMode="numeric" value={price} disabled={quote} onChange={(e) => setPrice(e.target.value.replace(/\D/g, "").slice(0, 6))} className={field} /></label>
        <label className="text-sm font-medium sm:col-span-2">Tagline<input value={tagline} maxLength={120} onChange={(e) => setTagline(e.target.value)} className={field} /></label>
        <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={quote} onChange={(e) => setQuote(e.target.checked)} className="size-4 accent-[var(--color-primary)]" />Call for quote</label>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">A new price applies to new clients. Clients already on this plan keep what they pay now.</p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {seatAppsFor().map(([k, l]) => (
          <label key={k} className="text-xs text-muted-foreground">{l} seats<input inputMode="numeric" placeholder="any" value={seats[k]} onChange={(e) => setSeats((s) => ({ ...s, [k]: e.target.value.replace(/\D/g, "").slice(0, 4) }))} className={field} /></label>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {FEATURES.map((f) => (
          <button key={f} type="button" aria-pressed={!!features[f]} onClick={() => setFeatures((c) => ({ ...c, [f]: !c[f] }))}
            className={cn("rounded-full px-3 py-1 text-xs font-semibold ring-1", features[f] ? "bg-primary text-primary-foreground ring-primary" : "text-muted-foreground ring-border hover:text-foreground")}>{featureName(f)}</button>
        ))}
      </div>
      <Button className="mt-4" disabled={busy} onClick={() => void save()}><Save />{busy ? "Saving…" : "Save plan"}</Button>
    </Panel>
  );
}
