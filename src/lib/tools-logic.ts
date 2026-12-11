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

/** Why a link can't go on a QR card, or "" when it can. Only http(s) links; nothing else is encoded. */
export function cardLinkProblem(link: string): string {
  const s = link.trim();
  if (!s) return "Paste the link the QR should open.";
  if (s.length > 600) return "That link is too long for a clear QR code. Use a shorter link.";
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "Use a web link that starts with https://";
    if (!u.hostname.includes(".")) return "That doesn't look like a web address.";
    return "";
  } catch {
    return "Use a full web link that starts with https://";
  }
}

/** One line to share a free tool on WhatsApp. */
export function shareText(tool: "qr-card" | "food-cost"): string {
  return tool === "qr-card"
    ? "Free QR menu card maker for restaurants: name and address on top, print-ready sizes, no sign-up."
    : "Free food cost calculator for restaurants: cost per plate, food cost % and the right menu price.";
}
