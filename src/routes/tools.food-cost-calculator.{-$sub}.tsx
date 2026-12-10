import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { GuidePage } from "@/components/site/GuidePage";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";
import { foodCost, type ToolIngredient } from "@/lib/tools-logic";
import { trackSiteEvent } from "@/lib/site-track";

/* Free tool (SEO/AEO plan): food cost per plate, food cost %, margin and the price that hits a target. Nothing leaves the browser. */
const FAQ = [
  { q: "How do you calculate food cost percentage?", a: "Add up what the ingredients in one plate cost you, divide by the selling price without GST, and multiply by 100. A dish whose ingredients cost ₹84 and that sells for ₹300 before GST has a food cost of 28%." },
  { q: "What is a good food cost percentage for a restaurant?", a: "Many restaurants aim for roughly 28% to 35% across the menu, but it varies by cuisine and dish: drinks and breads usually run lower, meat and seafood higher. Set your own target and watch the dishes that sell most." },
  { q: "Should food cost be worked on the price with or without GST?", a: "Without GST. GST is collected for the government, so if your menu prices include 5% GST, divide the price by 1.05 first." },
];

export const Route = createFileRoute("/tools/food-cost-calculator/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => pageHead({ path: "/tools/food-cost-calculator", title: "Food cost calculator for restaurants (free, with GST)", description: "Work out a dish's cost per plate, food cost % and margin, and the menu price that hits your target food cost. Free, with 5% GST.", type: "WebApplication", modified: "2026-12-10", faq: FAQ }),
  component: FoodCostTool,
});

const START: ToolIngredient[] = [
  { name: "Paneer (kg)", qty: 0.15, unitPrice: 380 },
  { name: "Butter (kg)", qty: 0.03, unitPrice: 520 },
  { name: "Fresh cream (litre)", qty: 0.05, unitPrice: 240 },
  { name: "Tomato, onion and spices", qty: 1, unitPrice: 18 },
];
const inr = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const field = "w-full rounded-lg border border-[#958a78] bg-white px-2.5 py-2 text-sm tabular-nums";

function FoodCostTool() {
  const [lines, setLines] = useState<ToolIngredient[]>(START);
  const [price, setPrice] = useState(300);
  const [inclusive, setInclusive] = useState(true);
  const [target, setTarget] = useState(30);
  const r = foodCost(lines, price, { gstPct: 5, inclusive, targetPct: target });
  const touched = useRef(false);
  const counted = useRef(false);
  useEffect(() => {
    if (!touched.current || counted.current) return;
    counted.current = true;
    trackSiteEvent("tool_used", { tool: "food_cost" });
  }, [lines, price, inclusive, target]);
  const edit = (fn: () => void) => { touched.current = true; fn(); };
  const set = (i: number, patch: Partial<ToolIngredient>) => edit(() => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l))));

  return (
    <GuidePage
      eyebrow="Free tool"
      title="Food cost calculator"
      checked="10 December 2026"
      answer={<><strong>Food cost % = ingredient cost of one plate ÷ selling price without GST × 100.</strong> Enter each ingredient with the quantity one plate uses and the price you pay per unit. The calculator shows the plate's cost, its food cost and margin, and the menu price that would hit your target.</>}
      related={[{ href: "/guides/gst-on-restaurant-bills", label: "GST on restaurant bills: 5% or 18%?" }, { href: "/restaurant-pos", label: "Restaurant POS: recipe costing from your own purchase bills (Pro)" }]}
    >
      <section aria-label="Calculator" className="not-prose rounded-2xl border border-[#1F2230]/10 bg-white p-4 text-[#1F2230] sm:p-5">
        <div className="hidden grid-cols-[minmax(0,1fr)_6.5rem_7rem_6rem_2.5rem] gap-2 text-xs font-semibold text-[#1F2230]/60 sm:grid">
          <span>Ingredient</span><span>Qty a plate</span><span>Price a unit (₹)</span><span className="text-right">Cost</span><span />
        </div>
        <p className="text-xs font-semibold text-[#1F2230]/60 sm:hidden">Each ingredient: name, quantity one plate uses, price you pay per unit (₹)</p>
        <ul className="mt-2 space-y-3 sm:space-y-2">
          {lines.map((l, i) => (
            <li key={i} className="!ml-0 !list-none grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_6.5rem_7rem_6rem_2.5rem] sm:items-center">
              <input aria-label={`Ingredient ${i + 1}`} className={`${field} col-span-2 sm:col-span-1`} value={l.name} onChange={(e) => set(i, { name: e.target.value })} placeholder="Ingredient" />
              <input aria-label={`Quantity of ${l.name || `ingredient ${i + 1}`}`} inputMode="decimal" placeholder="Qty a plate" className={field} value={Number.isFinite(l.qty) ? l.qty : ""} onChange={(e) => set(i, { qty: Number(e.target.value) })} />
              <input aria-label={`Price a unit of ${l.name || `ingredient ${i + 1}`}`} inputMode="decimal" placeholder="₹ a unit" className={field} value={Number.isFinite(l.unitPrice) ? l.unitPrice : ""} onChange={(e) => set(i, { unitPrice: Number(e.target.value) })} />
              <span className="text-right text-sm font-semibold tabular-nums">{inr((l.qty > 0 && l.unitPrice > 0 ? l.qty * l.unitPrice : 0))}</span>
              <button type="button" aria-label={`Remove ${l.name || `ingredient ${i + 1}`}`} onClick={() => edit(() => setLines((ls) => ls.filter((_, j) => j !== i)))} className="inline-control grid size-9 place-items-center justify-self-end rounded-full text-[#1F2230]/50 hover:bg-[#1F2230]/5 hover:text-[#A12444]"><Trash2 className="size-4" /></button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => edit(() => setLines((ls) => [...ls, { name: "", qty: 0, unitPrice: 0 }]))} className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[#1F2230]/15 px-3 py-1.5 text-sm font-semibold"><Plus className="size-4" />Add ingredient</button>

        <div className="mt-5 grid gap-3 border-t border-[#1F2230]/10 pt-4 sm:grid-cols-3">
          <label className="text-sm font-semibold">Menu price (₹)<input inputMode="decimal" className={`${field} mt-1`} value={price || ""} onChange={(e) => edit(() => setPrice(Number(e.target.value)))} /></label>
          <label className="text-sm font-semibold">Target food cost (%)<input inputMode="numeric" className={`${field} mt-1`} value={target || ""} onChange={(e) => edit(() => setTarget(Number(e.target.value)))} /></label>
          <label className="flex items-center gap-2 self-end pb-2 text-sm font-semibold"><input type="checkbox" checked={inclusive} onChange={(e) => edit(() => setInclusive(e.target.checked))} className="size-4 accent-[#A12444]" />Price includes 5% GST</label>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-live="polite">
          <Out label="Cost of one plate" value={inr(r.cost)} />
          <Out label="Food cost" value={r.foodCost === null ? "—" : `${(r.foodCost * 100).toFixed(1)}%`} warn={r.foodCost !== null && r.foodCost * 100 > target} />
          <Out label="Margin a plate" value={r.netPrice ? inr(r.margin) : "—"} note={inclusive && r.netPrice ? `on ${inr(r.netPrice)} without GST` : undefined} />
          <Out label={`Price for ${target || 0}%`} value={r.priceForTarget ? `₹${r.priceForTarget.toLocaleString("en-IN")}` : "—"} note={inclusive ? "menu price, with GST" : "menu price"} />
        </dl>
        <p className="mt-3 text-xs text-[#1F2230]/60">Everything is worked out on this page; nothing you type is sent anywhere.</p>
      </section>

      <h2>How to use the numbers</h2>
      <ol>
        <li><strong>Price each ingredient at what you paid last.</strong> Use your latest supplier bill, per kg, litre or piece. When prices move, the plate's cost moves with them.</li>
        <li><strong>Measure one plate.</strong> Weigh what actually goes in, including oil, garnish and the portion of sauce, not the recipe's ideal.</li>
        <li><strong>Work on the price without GST.</strong> If menu prices include 5% GST, the restaurant keeps the price divided by 1.05.</li>
        <li><strong>Watch the dishes that sell most.</strong> A popular dish 3 points over target costs more than a slow dish 10 points over.</li>
      </ol>

      <h2>Frequently asked</h2>
      {FAQ.map((f) => <div key={f.q}><h3>{f.q}</h3><p>{f.a}</p></div>)}

      <h2>Do it for the whole menu</h2>
      <p>XTSY POS Pro keeps a recipe for every dish and portion, prices it from your own approved purchase bills, and shows food cost, margin and how each dish sells, with a “try a price” check before you change the menu.</p>
    </GuidePage>
  );
}

function Out({ label, value, note, warn }: { label: string; value: string; note?: string | undefined; warn?: boolean }) {
  return (
    <div className={`rounded-xl border p-3 ${warn ? "border-[#a65a00]/50 bg-[#a65a00]/10" : "border-[#1F2230]/10"}`}>
      <dt className="text-xs text-[#1F2230]/60">{label}</dt>
      <dd className={`mt-0.5 text-xl font-extrabold tabular-nums ${warn ? "text-[#a65a00]" : ""}`}>{value}</dd>
      {note ? <dd className="text-[11px] text-[#1F2230]/60">{note}</dd> : null}
    </div>
  );
}
