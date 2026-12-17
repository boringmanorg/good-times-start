import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Download, Search, ChefHat, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/Segmented";
import { Dropdown } from "@/components/Dropdown";
import { VegMark } from "@/components/VegMark";
import { getDb } from "@/lib/db";
import { formatINR } from "@/lib/billing";
import { downloadXlsx } from "@/lib/xlsx";
import { useRestaurantSettings } from "@/lib/use-settings";
import { atPrice, fullyCosted, costingSummary, dishCosts, ingredientImpact, materialPrices, QUADRANTS, withSales, type CostBasis, type DishCost, type Quadrant } from "@/lib/costing-logic";
import { cn } from "@/lib/utils";
import { needsPin } from "@/lib/permissions";
import { currentScreenApproval } from "@/lib/pin-gate";
import { loadProtectedRecords } from "@/lib/protected-records";
import { useStaff } from "@/lib/staff";

/*
 * Dish costing (Brand, Pro): what every dish and portion costs to make from its recipe at what
 * the outlet actually pays its vendors, what it earns, how it sells, and which dishes to fix.
 * Reads this device's menu, purchase items, purchase bills and settled bills; changes nothing.
 */

type View = "dishes" | "engineering" | "ingredients";
type Filter = "all" | "over" | "rising" | "missing" | "norecipe";
type Sort = "foodcost" | "margin" | "earned" | "sold" | "name";
const PERIODS = [7, 30, 90] as const;
const TARGET_KEY = "xtsy-food-cost-target";

const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;
const readTarget = () => { try { const v = Number(window.localStorage.getItem(TARGET_KEY)); return v >= 10 && v <= 80 ? v : 35; } catch { return 35; } };

const QUAD_TONE: Record<Quadrant, string> = {
  star: "bg-success/15 text-success",
  plowhorse: "bg-gold/15 text-warning",
  puzzle: "bg-primary/10 text-primary",
  dog: "bg-destructive/10 text-destructive",
  unsold: "bg-secondary text-muted-foreground",
};

export function DishCosting({ enabled }: { enabled: boolean }) {
  const { user } = useStaff();
  const protectedRead = needsPin(user, "costing.view");
  const approval = currentScreenApproval("costing.view");
  const cloudRange = useMemo(() => { const now = Date.now(); return { from: now - 365 * 86_400_000, to: now + 86_400_000 }; }, []);
  const cloud = useQuery({
    queryKey: ["approved-costing", approval, cloudRange.from, cloudRange.to],
    enabled: enabled && protectedRead && !!approval,
    retry: false,
    queryFn: () => loadProtectedRecords(approval!, cloudRange.from, cloudRange.to),
  });
  const settings = useRestaurantSettings();
  const inclusive = settings.pricesIncludeGst !== false && settings.gstMode !== "unregistered";
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30);
  const [basis, setBasis] = useState<CostBasis>("latest");
  const [target, setTargetPct] = useState<number>(() => (typeof window === "undefined" ? 35 : readTarget()));
  const [view, setView] = useState<View>("dishes");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("all");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("foodcost");
  const [open, setOpen] = useState<string | null>(null);

  const localMenu = useLiveQuery(() => protectedRead ? [] : getDb().menu.toArray(), [protectedRead], []);
  const localMaterials = useLiveQuery(() => protectedRead ? [] : getDb().materials.toArray(), [protectedRead], []);
  const localEntries = useLiveQuery(() => protectedRead ? [] : getDb().stockEntries.where("type").equals("purchase").toArray(), [protectedRead], []);
  const since = useMemo(() => Date.now() - days * 86_400_000, [days]);
  const localOrders = useLiveQuery(async () => protectedRead ? [] : (await getDb().orders.where("status").equals("settled").toArray()).filter((o) => (o.settledAt ?? o.createdAt) >= since), [protectedRead, since], []);
  const menu = protectedRead ? cloud.data?.menu ?? [] : localMenu;
  const materials = protectedRead ? cloud.data?.materials ?? [] : localMaterials;
  const entries = protectedRead ? (cloud.data?.stock ?? []).filter((e) => e.type === "purchase") : localEntries;
  const orders = protectedRead ? (cloud.data?.orders ?? []).filter((o) => o.status === "settled" && (o.settledAt ?? o.createdAt) >= since) : localOrders;

  const rows = useMemo(() => {
    const prices = materialPrices(materials, entries, basis);
    return withSales(dishCosts(menu, materials, prices, { target: target / 100, inclusive }), orders, menu);
  }, [menu, materials, entries, orders, basis, target, inclusive]);
  const summary = useMemo(() => costingSummary(rows, target / 100), [rows, target]);
  const impact = useMemo(() => ingredientImpact(rows.filter((r) => r.hasRecipe)), [rows]);
  const categories = useMemo(() => [...new Set(menu.map((m) => m.category))].sort(), [menu]);

  const setTarget = (v: number) => {
    const n = Math.min(80, Math.max(10, Math.round(v) || 35));
    setTargetPct(n);
    try { window.localStorage.setItem(TARGET_KEY, String(n)); } catch { /* storage unavailable */ }
  };

  const shown = rows
    .filter((r) => category === "all" || r.category === category)
    .filter((r) => !q.trim() || r.name.toLowerCase().includes(q.trim().toLowerCase()))
    .filter((r) => filter === "all" ? r.hasRecipe
      : filter === "over" ? fullyCosted(r) && r.foodCost > target / 100
      : filter === "rising" ? r.hasRecipe && r.costChange > 0.5
      : filter === "missing" ? r.missingPrices > 0
      : !r.hasRecipe)
    .sort((a, b) => sort === "name" ? a.name.localeCompare(b.name)
      : sort === "margin" ? b.margin - a.margin
      : sort === "earned" ? b.marginEarned - a.marginEarned
      : sort === "sold" ? b.sold - a.sold
      : b.foodCost - a.foodCost);

  const exportExcel = () => {
    const costed = rows.filter((r) => r.hasRecipe);
    downloadXlsx(`dish-costing-${new Date().toISOString().slice(0, 10)}`, [
      { name: "Dishes", title: `${settings.name} — Dish costing`, subtitle: `${basis === "latest" ? "Latest purchase prices" : "90-day average prices"} · sales of the last ${days} days · target ${target}%`,
        columns: [{ header: "Dish" }, { header: "Category" }, { header: "Price", format: "inr" }, { header: "Price without GST", format: "inr" }, { header: "Ingredient cost", format: "inr" }, { header: "Food cost %" }, { header: "Margin", format: "inr" }, { header: "Sold", format: "qty", total: true }, { header: "Margin earned", format: "inr", total: true }, { header: "Menu class" }, { header: "Cost change", format: "inr" }, { header: "Price for target", format: "inr" }],
        rows: costed.map((r) => [r.name, r.category, r.price, r.netPrice, r.cost, pct(r.foodCost), r.margin, r.sold, r.marginEarned, QUADRANTS[r.quadrant].label, r.costChange, r.priceForTarget]) },
      { name: "Recipes", title: "Ingredient cost per portion",
        columns: [{ header: "Dish" }, { header: "Ingredient" }, { header: "Quantity", format: "qty" }, { header: "Unit" }, { header: "Unit cost", format: "inr" }, { header: "Cost", format: "inr" }, { header: "Share of dish" }],
        rows: costed.flatMap((r) => r.ingredients.map((i) => [r.name, i.name, i.qty, i.unit, i.unitCost, i.cost, pct(i.share)])) },
      { name: "Ingredients", title: "What drives food cost",
        columns: [{ header: "Ingredient" }, { header: "Unit" }, { header: "Cost in period", format: "inr" }, { header: "Share" }, { header: "Dishes" }, { header: "Price change effect", format: "inr" }],
        rows: impact.map((i) => [i.name, i.unit, i.cost, pct(i.share), i.dishes, i.change]) },
    ], { title: "Dish costing" });
  };

  if (protectedRead && enabled && (cloud.isLoading || cloud.error)) {
    return (
      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="flex items-center gap-2 font-semibold"><ChefHat className="size-4 text-primary" />Dish costing</h2>
        <p role={cloud.error ? "alert" : undefined} className="mt-1 text-sm text-muted-foreground">
          {cloud.error ? "Couldn't load the approved costing figures. Connect to the internet and enter a fresh admin code." : "Loading the approved costing figures…"}
        </p>
      </section>
    );
  }

  if (!enabled) {
    return (
      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="flex items-center gap-2 font-semibold"><ChefHat className="size-4 text-primary" />Dish costing</h2>
        <p className="mt-1 text-sm text-muted-foreground">Dish costing works from recipe management, which comes with the Pro plan. Contact XTSY to upgrade.</p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-5" aria-labelledby="dish-costing">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="dish-costing" className="flex items-center gap-2 font-semibold"><ChefHat className="size-4 text-primary" />Dish costing</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">What each dish costs to make from its recipe, at the prices on your purchase bills, and what it earns.</p>
        </div>
        <Button variant="outline" size="sm" onClick={exportExcel} disabled={!summary.withRecipe}><Download />Excel</Button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Segmented ariaLabel="Sales period" size="sm" value={days} onChange={setDays} options={PERIODS.map((d) => ({ value: d, label: `${d} days` }))} />
        <Segmented ariaLabel="Cost basis" size="sm" value={basis} onChange={setBasis} options={[{ value: "latest", label: "Latest price" }, { value: "average", label: "90-day average" }]} />
        <label className="flex items-center gap-2 text-sm">Target food cost
          <input type="number" min={10} max={80} inputMode="numeric" aria-label="Target food cost percent" value={target} onChange={(e) => setTarget(Number(e.target.value))} className="w-16 rounded-lg border border-input bg-card px-2 py-1 text-right tabular-nums" />%
        </label>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        <Tile label="Dishes costed" value={`${summary.withRecipe} of ${summary.dishes}`} note={summary.dishes - summary.withRecipe ? `${summary.dishes - summary.withRecipe} without a recipe` : "Every dish has a recipe"} />
        <Tile label="Food cost on sales" value={summary.revenue ? pct(summary.theoreticalFoodCost) : "—"} note={`What recipes say, last ${days} days`} tone={summary.theoreticalFoodCost > target / 100 ? "warn" : undefined} />
        <Tile label="Margin earned" value={formatINR(summary.marginEarned, 0)} note={`On ${formatINR(summary.revenue, 0)} costed sales`} />
        <Tile label="Above target" value={String(summary.overTarget)} note={`Food cost over ${target}%`} tone={summary.overTarget ? "warn" : undefined} />
        <Tile label="Cost rising" value={String(summary.costRising)} note="Ingredient prices went up" tone={summary.costRising ? "warn" : undefined} />
        <Tile label="Missing prices" value={String(summary.missingPrices)} note={summary.missingPrices ? "Those dishes get no food cost until priced" : "Every ingredient priced"} tone={summary.missingPrices ? "warn" : undefined} />
      </div>

      <Segmented className="mt-5" ariaLabel="Costing view" stretch value={view} onChange={setView} options={[{ value: "dishes", label: "Dishes" }, { value: "engineering", label: "Menu engineering" }, { value: "ingredients", label: "Ingredients" }]} />

      {view === "dishes" ? (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-0 flex-1 basis-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input aria-label="Find a dish" placeholder="Find a dish" value={q} onChange={(e) => setQ(e.target.value)} className="w-full rounded-lg border border-input bg-card py-2 pl-9 pr-3 text-sm" />
            </label>
            <Dropdown<string> ariaLabel="Category" size="sm" className="w-full sm:w-52" value={category} onChange={setCategory} options={[{ value: "all", label: "All categories" }, ...categories.map((c) => ({ value: c, label: c }))]} />
            <Dropdown<Sort> ariaLabel="Sort" size="sm" className="w-full sm:w-48" value={sort} onChange={setSort} options={[{ value: "foodcost", label: "Highest food cost" }, { value: "margin", label: "Highest margin" }, { value: "earned", label: "Most margin earned" }, { value: "sold", label: "Most sold" }, { value: "name", label: "A–Z" }]} />
          </div>
          <div className="flex max-w-full gap-1.5 overflow-x-auto">
            {([["all", "Costed"], ["over", "Above target"], ["rising", "Cost rising"], ["missing", "Missing prices"], ["norecipe", "No recipe"]] as [Filter, string][]).map(([v, l]) => (
              <Button key={v} size="sm" variant={filter === v ? "default" : "secondary"} className="shrink-0" onClick={() => setFilter(v)}>{l}</Button>
            ))}
          </div>

          {filter === "norecipe" ? (
            <div className="rounded-xl border border-dashed border-border p-4 text-sm">
              <p className="text-muted-foreground">These dishes have no recipe, so they can't be costed. Add one in Menu → open the dish → Recipe (per portion).</p>
              <ul className="mt-2 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">{shown.map((r) => <li key={r.key} className="flex items-center gap-2"><VegMark veg={r.veg} />{r.name}<span className="text-xs text-muted-foreground">· {r.category}</span></li>)}</ul>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border">
              <div className="hidden grid-cols-[minmax(0,2.2fr)_repeat(6,minmax(0,1fr))] gap-2 bg-secondary/60 px-3 py-2 text-xs font-semibold text-muted-foreground md:grid">
                <span>Dish</span><span className="text-right">Price</span><span className="text-right">Cost</span><span className="text-right">Food cost</span><span className="text-right">Margin</span><span className="text-right">Sold</span><span className="text-right">Earned</span>
              </div>
              <div className="divide-y divide-border">
                {shown.map((r) => <DishRow key={r.key} row={r} target={target / 100} inclusive={inclusive} gstRate={menu.find((m) => m.id === r.itemId)?.gstRate ?? 0} open={open === r.key} onToggle={() => setOpen(open === r.key ? null : r.key)} />)}
              </div>
              {!shown.length ? <p className="p-6 text-center text-sm text-muted-foreground">{summary.withRecipe ? "No dish matches" : "No dish has a recipe yet. Add recipes in Menu → open a dish → Recipe (per portion)."}</p> : null}
            </div>
          )}
        </div>
      ) : null}

      {view === "engineering" ? (
        <div className="mt-4">
          <p className="text-sm text-muted-foreground">Dishes sold in the last {days} days, placed by how well they sell (against an even share of the menu) and how much each plate earns (against the menu's average margin).</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {(["star", "plowhorse", "puzzle", "dog"] as Quadrant[]).map((k) => {
              const list = rows.filter((r) => r.quadrant === k).sort((a, b) => b.marginEarned - a.marginEarned);
              return (
                <div key={k} className="rounded-xl border border-border p-4">
                  <div className="flex items-center justify-between gap-2"><span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", QUAD_TONE[k])}>{QUADRANTS[k].label}</span><span className="text-xs text-muted-foreground">{list.length} {list.length === 1 ? "dish" : "dishes"}</span></div>
                  <p className="mt-2 text-xs text-muted-foreground">{QUADRANTS[k].advice}</p>
                  <ul className="mt-2 space-y-1 text-sm">
                    {list.slice(0, 8).map((r) => <li key={r.key} className="flex justify-between gap-2"><span className="min-w-0 truncate">{r.name}</span><span className="shrink-0 tabular-nums text-muted-foreground">{r.sold} sold · {formatINR(r.margin, 0)}/plate</span></li>)}
                    {list.length > 8 ? <li className="text-xs text-muted-foreground">and {list.length - 8} more</li> : null}
                    {!list.length ? <li className="text-xs text-muted-foreground">None</li> : null}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {view === "ingredients" ? (
        <div className="mt-4 overflow-hidden rounded-xl border border-border">
          <p className="border-b border-border px-3 py-2 text-xs text-muted-foreground">{rows.some((r) => r.sold > 0) ? `What the dishes sold in the last ${days} days used, by cost.` : "No sales in this period: one portion of every dish is counted."} "Price effect" is what the latest price move added (or saved) across those plates.</p>
          <div className="divide-y divide-border">
            {impact.map((i) => (
              <div key={i.materialId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_auto_auto]">
                <div className="min-w-0"><p className="truncate font-medium">{i.name}</p><p className="text-xs text-muted-foreground">in {i.dishes} {i.dishes === 1 ? "dish" : "dishes"}</p></div>
                <div className="hidden sm:block"><div className="h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(2, i.share * 100)}%` }} /></div><p className="mt-1 text-xs text-muted-foreground">{pct(i.share)} of food cost</p></div>
                <span className={cn("hidden text-right text-xs tabular-nums sm:block", i.change > 0 ? "text-destructive" : i.change < 0 ? "text-success" : "text-muted-foreground")}>{i.change ? `${i.change > 0 ? "+" : "−"}${formatINR(Math.abs(i.change), 0)}` : "—"}</span>
                <span className="text-right font-semibold tabular-nums">{formatINR(i.cost, 0)}</span>
              </div>
            ))}
            {!impact.length ? <p className="p-6 text-center text-sm text-muted-foreground">No recipes yet.</p> : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}

function Tile({ label, value, note, tone }: { label: string; value: string; note: string; tone?: "warn" | undefined }) {
  return (
    <div className={cn("rounded-xl border border-border p-3", tone === "warn" && "border-gold/60 bg-gold/10")}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-bold tabular-nums">{value}</p>
      <p className={cn("text-xs", tone === "warn" ? "text-warning" : "text-muted-foreground")}>{note}</p>
    </div>
  );
}

function DishRow({ row: r, target, inclusive, gstRate, open, onToggle }: { row: DishCost; target: number; inclusive: boolean; gstRate: number; open: boolean; onToggle: () => void }) {
  const [tryPrice, setTryPrice] = useState("");
  const priced = fullyCosted(r);
  const over = priced && r.foodCost > target;
  const fc = priced ? pct(r.foodCost) : "—";
  const trial = Number(tryPrice) > 0 ? atPrice(r, Number(tryPrice), inclusive, gstRate) : null;
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={onToggle} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-2.5 text-left hover:bg-secondary/40 md:grid-cols-[minmax(0,2.2fr)_repeat(6,minmax(0,1fr))]">
        <span className="flex min-w-0 items-center gap-2">
          <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
          <VegMark veg={r.veg} />
          <span className="min-w-0">
            <span className="block truncate font-medium">{r.name}</span>
            <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              {r.category}
              {r.quadrant !== "unsold" ? <span className={cn("rounded-full px-1.5 font-semibold", QUAD_TONE[r.quadrant])}>{QUADRANTS[r.quadrant].label}</span> : null}
              {r.costChange > 0.5 ? <span className="inline-flex items-center gap-0.5 text-destructive"><TrendingUp className="size-3" />+{formatINR(r.costChange)}</span> : r.costChange < -0.5 ? <span className="inline-flex items-center gap-0.5 text-success"><TrendingDown className="size-3" />−{formatINR(-r.costChange)}</span> : null}
              {r.missingPrices ? <span className="text-warning">{r.missingPrices} {r.missingPrices === 1 ? "ingredient" : "ingredients"} without a price</span> : null}
            </span>
          </span>
        </span>
        <span className="text-right md:hidden"><span className={cn("block font-bold tabular-nums", over && "text-warning")}>{fc}</span><span className="block text-xs tabular-nums text-muted-foreground">{formatINR(r.cost)} of {formatINR(r.price, 0)}</span></span>
        <span className="hidden text-right tabular-nums md:block">{formatINR(r.price, 0)}</span>
        <span className="hidden text-right tabular-nums md:block">{formatINR(r.cost)}</span>
        <span className={cn("hidden text-right font-semibold tabular-nums md:block", over && "text-warning")}>{fc}</span>
        <span className="hidden text-right tabular-nums md:block">{priced ? formatINR(r.margin, 0) : "—"}</span>
        <span className="hidden text-right tabular-nums md:block">{r.sold || "—"}</span>
        <span className="hidden text-right tabular-nums md:block">{priced && r.marginEarned ? formatINR(r.marginEarned, 0) : "—"}</span>
      </button>
      {open ? (
        <div className="grid gap-4 border-t border-border bg-secondary/20 px-3 py-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div>
            <p className="text-xs font-semibold text-muted-foreground">Recipe, one portion</p>
            <table className="mt-1 w-full text-sm">
              <tbody className="divide-y divide-border/60">
                {r.ingredients.map((i) => (
                  <tr key={i.materialId}>
                    <td className="py-1.5 pr-2">{i.name}{i.missingPrice ? <span className="ml-1 text-xs text-warning">no price</span> : null}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums text-muted-foreground">{i.qty} {i.unit} × {formatINR(i.unitCost)}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{formatINR(i.cost)}</td>
                    <td className="hidden w-24 py-1.5 sm:table-cell"><div className="h-1.5 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(2, i.share * 100)}%` }} /></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {r.missingPrices ? <p className="mt-2 text-xs text-warning">Some ingredients have no price yet, so this dish has no food cost or menu class. Record a purchase of them, or set a standard price in Purchase → Items.</p> : null}
            <p className="mt-2 text-xs text-muted-foreground">{inclusive ? `Menu price includes ${gstRate}% GST: food cost is worked on ${formatINR(r.netPrice)}.` : "Food cost is worked on the menu price."} Revenue counts bill discounts.</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-3 text-sm">
            <p className="text-xs font-semibold text-muted-foreground">Try a price</p>
            <div className="mt-1 flex items-center gap-2">
              <span>₹</span>
              <input inputMode="decimal" aria-label={`Try a price for ${r.name}`} placeholder={String(r.price)} value={tryPrice} onChange={(e) => setTryPrice(e.target.value.replace(/[^\d.]/g, ""))} className="w-24 rounded-lg border border-input bg-card px-2 py-1 text-right tabular-nums" />
              {r.priceForTarget ? <Button size="sm" variant="secondary" onClick={() => setTryPrice(String(r.priceForTarget))}>₹{r.priceForTarget} hits {Math.round(target * 100)}%</Button> : null}
            </div>
            {trial ? (
              <dl className="mt-2 grid grid-cols-2 gap-1 tabular-nums">
                <dt className="text-muted-foreground">Food cost</dt><dd className={cn("text-right font-semibold", trial.foodCost > target && "text-warning")}>{pct(trial.foodCost)}</dd>
                <dt className="text-muted-foreground">Margin a plate</dt><dd className="text-right">{formatINR(trial.margin)}</dd>
                <dt className="text-muted-foreground">At this period's sales</dt><dd className="text-right">{formatINR(trial.marginEarned, 0)} <span className={cn("text-xs", trial.marginEarned >= r.marginEarned ? "text-success" : "text-destructive")}>({trial.marginEarned >= r.marginEarned ? "+" : "−"}{formatINR(Math.abs(trial.marginEarned - r.marginEarned), 0)})</span></dd>
              </dl>
            ) : <p className="mt-2 text-xs text-muted-foreground">See food cost and margin at a new price before changing the menu. Nothing is saved.</p>}
          </div>
        </div>
      ) : null}
    </div>
  );
}
