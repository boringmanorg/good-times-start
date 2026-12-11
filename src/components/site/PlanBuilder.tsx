import { useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { PUBLIC_FEATURES, choosePlanMessage, featureName, periodPrice, periodWord, whatsappLink, yearlySaving, type Billing, type PublicPlan } from "@/lib/plans";
import { BillingToggle } from "./BillingToggle";
import { bestFor } from "@/lib/outlet-pages";
import { cn } from "@/lib/utils";

/**
 * The home page's centrepiece: Restaurant POS's two plans (Basic and Pro) and how many outlets,
 * with the monthly total. Prices come from the live catalogue. Basic covers one outlet.
 */
export function PlanBuilder({ plans, initial = "" }: { plans: PublicPlan[]; initial?: string }) {
  const [planId, setPlanId] = useState<string>(initial);
  const plan = plans.find((p) => p.id === planId) ?? plans.find((p) => p.highlight) ?? plans[0];
  const [outlets, setOutlets] = useState(1);
  const [billing, setBilling] = useState<Billing>("monthly");
  const multi = plan?.features.includes("multi_outlet") ?? false;
  const count = multi ? outlets : 1;
  const total = plan?.price == null ? null : periodPrice(plan.price, billing) * count;
  const before = plan ? plans[plans.indexOf(plan) - 1] : undefined;
  // Every feature the plan adds, none cut off: the card must not show less than the plan gives.
  const adds = plan ? PUBLIC_FEATURES.filter((f) => plan.features.includes(f) && !before?.features.includes(f)) : [];
  return (
    <div className="rounded-[28px] bg-[#1F2230] p-5 text-[#FAF7F2] shadow-[0_40px_80px_-40px_rgba(31,34,48,0.8)] sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="xt-eyebrow text-[#E8B4C0]">Restaurant POS · two plans</p>
        <BillingToggle value={billing} onChange={setBilling} dark />
      </div>
      <div className="mt-4 grid gap-2" role="radiogroup" aria-label="Plan">
        {plans.map((p) => (
          <button key={p.id} type="button" role="radio" aria-checked={p.id === plan?.id} onClick={() => setPlanId(p.id)}
            className={cn("flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left ring-1", p.id === plan?.id ? "bg-[#A12444] ring-[#A12444]" : "ring-[#FAF7F2]/15 hover:ring-[#FAF7F2]/40")}>
            <span className="min-w-0"><span className="font-brand block text-2xl leading-none">{p.name}</span><span className="mt-0.5 block text-xs opacity-75">{p.tagline}</span>{bestFor(p.id) ? <span className="mt-1 block text-[11px] font-semibold opacity-90">Best for: {bestFor(p.id).toLowerCase()}</span> : null}</span>
            <span className="shrink-0 text-right font-bold tabular-nums">{p.price == null ? "Quote" : `₹${periodPrice(p.price, billing).toLocaleString("en-IN")}`}<span className="block text-[11px] font-normal opacity-75">{periodWord(billing)} per outlet</span></span>
          </button>
        ))}
      </div>
      {plan ? (
        <div className="mt-4 text-sm">
          <p className="opacity-75">{before ? `Everything in ${before.name}, plus:` : "Includes:"}</p>
          <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {adds.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-[#E8B4C0]" />{featureName(f)}</li>)}
          </ul>
        </div>
      ) : null}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[#FAF7F2]/15 pt-5">
        {multi ? (
          <div className="flex items-center gap-3">
            <span className="text-sm">Outlets</span>
            <div className="flex items-center rounded-full ring-1 ring-[#FAF7F2]/25">
              <button type="button" aria-label="One fewer" className="grid size-9 place-items-center disabled:opacity-30" disabled={outlets <= 1} onClick={() => setOutlets((n) => Math.max(1, n - 1))}><Minus className="size-4" /></button>
              <span className="w-7 text-center font-bold tabular-nums" aria-live="polite">{outlets}</span>
              <button type="button" aria-label="One more" className="grid size-9 place-items-center disabled:opacity-30" disabled={outlets >= 50} onClick={() => setOutlets((n) => Math.min(50, n + 1))}><Plus className="size-4" /></button>
            </div>
          </div>
        ) : <p className="text-sm opacity-80">One outlet</p>}
        <p className="text-right"><span className="font-brand block text-4xl leading-none tabular-nums">{total == null ? "On quote" : `₹${total.toLocaleString("en-IN")}`}</span><span className="text-xs opacity-75">{total == null ? "the team prices it with you" : <>{periodWord(billing)}, before GST{billing === "yearly" && plan?.price != null ? <span className="block font-semibold text-[#E8B4C0]">2 months free · you save ₹{(yearlySaving(plan.price) * count).toLocaleString("en-IN")}</span> : null}</>}</span></p>
      </div>
      {plan && plan.price != null ? (
        <a href={whatsappLink(choosePlanMessage("Restaurant POS", plan.name, billing, count))} target="_blank" rel="noopener noreferrer"
          className="mt-5 flex h-12 w-full items-center justify-center rounded-full bg-[#A12444] text-sm font-extrabold text-white hover:bg-[#8a1d3a]">
          Choose {plan.name} · {billing === "yearly" ? "yearly" : "monthly"}
        </a>
      ) : null}
      <p className="mt-4 text-xs opacity-70">No payment or sign-up on this website: the XTSY team sets up each outlet.</p>
    </div>
  );
}
