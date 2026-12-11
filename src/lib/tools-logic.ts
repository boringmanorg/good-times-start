/** Maths for the website's free tools (food cost calculator). Pure; tested. */

export interface ToolIngredient { name: string; qty: number; unitPrice: number }

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface FoodCostResult {
  cost: number;
  /** Selling price without GST. */
  netPrice: number;
  /** 0–1, or null when there is no price. */
  foodCost: number | null;
  margin: number;
  /** Menu price (as the guest pays it) that brings food cost to the target, rounded up to ₹5. */
  priceForTarget: number | null;
}

/** Cost of one plate from its ingredients, and how it sits against the menu price and a target. */
export function foodCost(lines: ToolIngredient[], menuPrice: number, opts: { gstPct: number; inclusive: boolean; targetPct: number }): FoodCostResult {
  const cost = r2(lines.reduce((s, l) => s + (Number.isFinite(l.qty) && Number.isFinite(l.unitPrice) && l.qty > 0 && l.unitPrice > 0 ? l.qty * l.unitPrice : 0), 0));
  const gst = Math.max(0, opts.gstPct) / 100;
  const netPrice = r2(menuPrice > 0 ? (opts.inclusive ? menuPrice / (1 + gst) : menuPrice) : 0);
  const target = opts.targetPct / 100;
  const priceForTarget = cost > 0 && target > 0 && target < 1 ? Math.ceil(((cost / target) * (opts.inclusive ? 1 + gst : 1)) / 5) * 5 : null;
  return { cost, netPrice, foodCost: netPrice > 0 ? Math.round((cost / netPrice) * 1000) / 1000 : null, margin: r2(netPrice - cost), priceForTarget };
}

