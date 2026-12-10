/**
 * Dish costing: what each dish (and each portion) costs to make from its recipe, what it earns,
 * and how it sells. Feeds the Brand screen's "Dish costing" tool (owner, 10 Dec 2026).
 *
 * Costs come from purchase bills: the latest approved price paid for each purchase item, or the
 * quantity-weighted average over a window. Items never bought fall back to the item's saved cost.
 * Menu engineering follows Kasavana & Smith: popularity above 70% of an even share of the mix and
 * margin above the average margin. Pure; tested.
 */
import { approvalStatus } from "./purchase-logic";
import { parseLineId } from "./menu-logic";
import type { Material, MenuItem, Order, StockEntry } from "./types";

export type CostBasis = "latest" | "average";
export type Quadrant = "star" | "plowhorse" | "puzzle" | "dog" | "unsold";

export const QUADRANTS: Record<Quadrant, { label: string; advice: string }> = {
  star: { label: "Star", advice: "Sells well and earns well. Keep it, keep it visible." },
  plowhorse: { label: "Workhorse", advice: "Sells well, earns little. Trim the recipe cost or raise the price a little." },
  puzzle: { label: "Puzzle", advice: "Earns well, sells little. Promote it: menu position, waiter suggestion, QR highlight." },
  dog: { label: "Rethink", advice: "Sells little and earns little. Rework or drop it." },
  unsold: { label: "Not sold", advice: "No sales in this period." },
};

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface MaterialPrice {
  /** Cost per unit used for costing. */
  cost: number;
  /** The price paid on the purchase before the latest one, for "what changed". */
  previous: number | null;
  lastAt: number | null;
  /** Where the number came from. */
  source: "purchase" | "saved" | "none";
}

/** Purchase lines that count: approved purchases (not returns), with a unit price. */
function pricedLines(entries: StockEntry[]): { materialId: string; qty: number; unitCost: number; at: number }[] {
  return entries
    .filter((e) => e.type === "purchase" && !e.purchaseId && approvalStatus(e) === "approved")
    .flatMap((e) => e.items.filter((i) => (i.unitCost ?? 0) > 0 && i.qty > 0).map((i) => ({ materialId: i.materialId, qty: i.qty, unitCost: i.unitCost as number, at: e.at })));
}

/** The price of every purchase item on the chosen basis. */
export function materialPrices(materials: Material[], entries: StockEntry[], basis: CostBasis, now = Date.now(), averageDays = 90): Map<string, MaterialPrice> {
  const lines = pricedLines(entries).sort((a, b) => b.at - a.at);
  const byMaterial = new Map<string, typeof lines>();
  for (const l of lines) byMaterial.set(l.materialId, [...(byMaterial.get(l.materialId) ?? []), l]);
  const out = new Map<string, MaterialPrice>();
  for (const m of materials) {
    const own = byMaterial.get(m.id) ?? [];
    if (!own.length) {
      const saved = m.costPerUnit ?? 0;
      out.set(m.id, { cost: saved, previous: null, lastAt: null, source: saved > 0 ? "saved" : "none" });
      continue;
    }
    const latest = own[0]!;
    // "Previous" is the last price that differs in time from the latest bill.
    const before = own.find((l) => l.at < latest.at);
    let cost = latest.unitCost;
    if (basis === "average") {
      const since = now - averageDays * 86_400_000;
      const window = own.filter((l) => l.at >= since);
      const qty = window.reduce((s, l) => s + l.qty, 0);
      if (qty > 0) cost = window.reduce((s, l) => s + l.qty * l.unitCost, 0) / qty;
    }
    out.set(m.id, { cost: Math.round(cost * 10000) / 10000, previous: before ? before.unitCost : null, lastAt: latest.at, source: "purchase" });
  }
  return out;
}

export interface IngredientCost {
  materialId: string;
  name: string;
  unit: string;
  qty: number;
  unitCost: number;
  cost: number;
  /** Share of the dish's cost (0–1). */
  share: number;
  /** Cost change since the previous purchase price, for this line (₹). */
  change: number;
  missingPrice: boolean;
}

export interface DishCost {
  /** item id, or item id + ":" + portion id. */
  key: string;
  itemId: string;
  variantId?: string;
  name: string;
  category: string;
  veg: boolean;
  /** Selling price (dine-in) as on the menu. */
  price: number;
  /** Price without GST when menu prices include GST. */
  netPrice: number;
  hasRecipe: boolean;
  cost: number;
  /** cost / netPrice (0–1). */
  foodCost: number;
  margin: number;
  /** Cost change from ingredient price moves since the previous purchase (₹ per portion). */
  costChange: number;
  /** Price that brings food cost down to the target, rounded up to the next ₹5. */
  priceForTarget: number | null;
  ingredients: IngredientCost[];
  /** Ingredients with no price yet: the cost is understated. */
  missingPrices: number;
  sold: number;
  revenue: number;
  /** margin × sold */
  marginEarned: number;
  quadrant: Quadrant;
}

export interface CostingOptions {
  /** Target food cost (0–1), e.g. 0.35. */
  target: number;
  /** Menu prices include GST (Settings → tax). */
  inclusive: boolean;
}

const roundUpTo5 = (n: number) => Math.ceil(n / 5) * 5;

/** One row per dish, or per portion for dishes with portions. */
export function dishCosts(menu: MenuItem[], materials: Material[], prices: Map<string, MaterialPrice>, opts: CostingOptions): DishCost[] {
  const mat = new Map(materials.map((m) => [m.id, m]));
  const rows: DishCost[] = [];
  for (const item of menu) {
    const portions = item.variants?.length ? item.variants.map((v) => ({ id: v.id as string | undefined, label: `${item.name} (${v.name})`, price: v.price, parts: [...(item.recipe ?? []), ...(v.recipe ?? [])] }))
      : [{ id: undefined as string | undefined, label: item.name, price: item.price, parts: item.recipe ?? [] }];
    for (const p of portions) {
      // Merge repeated ingredients (dish recipe + portion recipe).
      const merged = new Map<string, number>();
      for (const part of p.parts) if (part.materialId && part.qty > 0) merged.set(part.materialId, (merged.get(part.materialId) ?? 0) + part.qty);
      const ingredients: IngredientCost[] = [...merged].map(([materialId, qty]) => {
        const m = mat.get(materialId);
        const price = prices.get(materialId);
        const unitCost = price?.cost ?? m?.costPerUnit ?? 0;
        const change = price?.previous != null ? (price.cost - price.previous) * qty : 0;
        return { materialId, name: m?.name ?? "Removed item", unit: m?.unit ?? "", qty, unitCost, cost: r2(qty * unitCost), share: 0, change: r2(change), missingPrice: !(unitCost > 0) };
      });
      const cost = r2(ingredients.reduce((s, i) => s + i.cost, 0));
      for (const i of ingredients) i.share = cost > 0 ? Math.round((i.cost / cost) * 1000) / 1000 : 0;
      ingredients.sort((a, b) => b.cost - a.cost);
      const gst = item.gstRate / 100;
      const netPrice = r2(opts.inclusive && gst > 0 ? p.price / (1 + gst) : p.price);
      const hasRecipe = ingredients.length > 0;
      const priceForTarget = hasRecipe && opts.target > 0 && cost > 0 ? roundUpTo5((cost / opts.target) * (opts.inclusive ? 1 + gst : 1)) : null;
      rows.push({
        key: p.id ? `${item.id}:${p.id}` : item.id,
        itemId: item.id,
        ...(p.id ? { variantId: p.id } : {}),
        name: p.label,
        category: item.category,
        veg: item.veg,
        price: p.price,
        netPrice,
        hasRecipe,
        cost,
        foodCost: netPrice > 0 && hasRecipe ? Math.round((cost / netPrice) * 1000) / 1000 : 0,
        margin: r2(netPrice - cost),
        costChange: r2(ingredients.reduce((s, i) => s + i.change, 0)),
        priceForTarget: priceForTarget !== null && priceForTarget > p.price ? priceForTarget : null,
        ingredients,
        missingPrices: ingredients.filter((i) => i.missingPrice).length,
        sold: 0,
        revenue: 0,
        marginEarned: 0,
        quadrant: "unsold",
      });
    }
  }
  return rows;
}

/** Add what each dish sold in these orders (settled only, after bill discounts, without GST when inclusive). */
export function withSales(rows: DishCost[], orders: Order[], menu: MenuItem[]): DishCost[] {
  const byKey = new Map(rows.map((r) => [r.key, { ...r, sold: 0, revenue: 0 }]));
  const menuById = new Map(menu.map((m) => [m.id, m]));
  for (const o of orders) {
    if (o.status !== "settled") continue;
    const factor = 1 - Math.min(Math.max(o.discountPct ?? 0, 0), 100) / 100;
    for (const l of o.lines) {
      const parsed = parseLineId(l.itemId);
      const itemId = l.menuItemId ?? parsed.menuItemId;
      const { variantId } = parsed;
      const item = menuById.get(itemId);
      const key = item?.variants?.length ? `${itemId}:${variantId ?? item.variants[0]!.id}` : itemId;
      const row = byKey.get(key);
      if (!row) continue;
      const gross = l.price * l.qty * factor;
      const net = o.tax?.inclusive && !o.tax?.exempt && l.gstRate > 0 ? gross / (1 + l.gstRate / 100) : gross;
      row.sold += l.qty;
      row.revenue = r2(row.revenue + net);
    }
  }
  return classify([...byKey.values()].map((r) => ({ ...r, marginEarned: r2(r.margin * r.sold) })));
}

/** A dish whose every ingredient has a price: only these get a food cost and a menu class. */
export const fullyCosted = (r: DishCost): boolean => r.hasRecipe && r.missingPrices === 0;

/** Menu engineering over the fully costed dishes that sold (an unpriced ingredient would fake a high margin). */
export function classify(rows: DishCost[]): DishCost[] {
  const sold = rows.filter((r) => fullyCosted(r) && r.sold > 0);
  const totalQty = sold.reduce((s, r) => s + r.sold, 0);
  if (!sold.length || totalQty <= 0) return rows.map((r) => ({ ...r, quadrant: "unsold" as Quadrant }));
  const popularLine = (1 / sold.length) * 0.7;
  const avgMargin = sold.reduce((s, r) => s + r.margin * r.sold, 0) / totalQty;
  return rows.map((r) => {
    if (!fullyCosted(r) || r.sold <= 0) return { ...r, quadrant: "unsold" as Quadrant };
    const popular = r.sold / totalQty >= popularLine;
    const profitable = r.margin >= avgMargin;
    const quadrant: Quadrant = popular && profitable ? "star" : popular ? "plowhorse" : profitable ? "puzzle" : "dog";
    return { ...r, quadrant };
  });
}

export interface CostingSummary {
  dishes: number;
  withRecipe: number;
  /** Sales-weighted food cost across costed dishes sold (theoretical food cost). */
  theoreticalFoodCost: number;
  /** Plain average food cost across costed dishes. */
  averageFoodCost: number;
  overTarget: number;
  revenue: number;
  ingredientCost: number;
  marginEarned: number;
  missingPrices: number;
  costRising: number;
}

export function costingSummary(rows: DishCost[], target: number): CostingSummary {
  const withRecipe = rows.filter((r) => r.hasRecipe);
  const costed = withRecipe.filter(fullyCosted);
  const sold = costed.filter((r) => r.sold > 0);
  const revenue = r2(sold.reduce((s, r) => s + r.netPrice * r.sold, 0));
  const ingredientCost = r2(sold.reduce((s, r) => s + r.cost * r.sold, 0));
  return {
    dishes: rows.length,
    withRecipe: withRecipe.length,
    theoreticalFoodCost: revenue > 0 ? Math.round((ingredientCost / revenue) * 1000) / 1000 : 0,
    averageFoodCost: costed.length ? Math.round((costed.reduce((s, r) => s + r.foodCost, 0) / costed.length) * 1000) / 1000 : 0,
    overTarget: costed.filter((r) => r.foodCost > target).length,
    revenue,
    ingredientCost,
    marginEarned: r2(sold.reduce((s, r) => s + r.marginEarned, 0)),
    missingPrices: withRecipe.filter((r) => r.missingPrices > 0).length,
    costRising: costed.filter((r) => r.costChange > 0.5).length,
  };
}

/** What-if: the dish's numbers at a new selling price. */
export function atPrice(row: DishCost, price: number, inclusive: boolean, gstRate: number): { netPrice: number; foodCost: number; margin: number; marginEarned: number } {
  const netPrice = r2(inclusive && gstRate > 0 ? price / (1 + gstRate / 100) : price);
  const margin = r2(netPrice - row.cost);
  return { netPrice, foodCost: netPrice > 0 ? Math.round((row.cost / netPrice) * 1000) / 1000 : 0, margin, marginEarned: r2(margin * row.sold) };
}

/** Which purchase items drive cost across the menu, weighted by what sold (or one portion each if nothing sold). */
export function ingredientImpact(rows: DishCost[]): { materialId: string; name: string; unit: string; cost: number; share: number; dishes: number; change: number }[] {
  const out = new Map<string, { materialId: string; name: string; unit: string; cost: number; share: number; dishes: number; change: number }>();
  const anySold = rows.some((r) => r.sold > 0);
  for (const r of rows) {
    const weight = anySold ? r.sold : 1;
    for (const i of r.ingredients) {
      const row = out.get(i.materialId) ?? { materialId: i.materialId, name: i.name, unit: i.unit, cost: 0, share: 0, dishes: 0, change: 0 };
      row.cost = r2(row.cost + i.cost * weight);
      row.change = r2(row.change + i.change * weight);
      row.dishes += 1;
      out.set(i.materialId, row);
    }
  }
  const total = [...out.values()].reduce((s, r) => s + r.cost, 0);
  return [...out.values()].map((r) => ({ ...r, share: total > 0 ? Math.round((r.cost / total) * 1000) / 1000 : 0 })).sort((a, b) => b.cost - a.cost);
}
