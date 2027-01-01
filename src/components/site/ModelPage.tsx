import { tm } from "@/lib/tm";
import { updatedText } from "@/lib/sitemap-data";
import { Check } from "lucide-react";
import type { PublicPlan } from "@/lib/plans";
import { STATUS_LABEL, type SiteModel } from "@/lib/site-models";
import { cn } from "@/lib/utils";
import { siteImageUrl } from "@/lib/site-media";
import { DemoTheatre } from "./DemoTheatre";
import { DemoVideo } from "./DemoVideo";
import { Faq } from "./SiteBlocks";
import { ClosingCta, SiteSection, SiteShell, Ticker } from "./SiteChrome";
import { RelatedPages } from "./RelatedPages";
import { ReferralOffer, ShareBar } from "./SpreadBlocks";
import { PlanBills, PlanComparison } from "./SitePlans";
import { choosePlanMessage, whatsappLink, type Billing } from "@/lib/plans";
import { useState } from "react";

const STATE_TONE: Record<string, string> = { "Rolling out": "bg-[#C98A1B]/15 text-[#7A520C]", Planned: "bg-[#14151F]/10 text-[#14151F]" };

/** One POS model's page: hero, what it does, how it looks, its prices (Restaurant POS only) and questions. No enquiry form. */
export function ModelPage({ model, plansByModel }: { model: SiteModel; plansByModel: Record<string, PublicPlan[]> }) {
  const plans = plansByModel[model.name] ?? [];
  const low = plans.map((p) => p.price).filter((p): p is number => p !== null).sort((a, b) => a - b)[0];
  return (
    <SiteShell>
      <section className="bg-[#14151F] px-4 pb-14 pt-10 text-[#F7F1E3] md:pb-20 md:pt-16">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-10 lg:grid-cols-[1fr_1.05fr] lg:gap-14">
          <div>
            <p className="xt-eyebrow text-[#D8AE55]">{model.name} · {STATUS_LABEL[model.status]}</p>
            <h1 className="mt-2 text-balance text-[2.4rem] leading-[1.06] text-[#F3DDA0] sm:text-5xl lg:text-6xl">{tm(model.headline)}</h1>
            <p className="mt-3 text-xs text-[#F7F1E3]/75">Updated {updatedText(model.path)} · By the <a href="/about" className="underline underline-offset-2">XTSY™ POS team</a></p>
            <p className="mt-5 max-w-[36rem] text-lg leading-relaxed text-[#F7F1E3]/85">{model.intro}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              {low !== undefined ? <a href="#plans" className="inline-flex min-h-12 items-center rounded-full bg-primary px-6 font-extrabold text-primary-foreground hover:opacity-90">{`Plans from ₹${low.toLocaleString("en-IN")} a month`}</a> : null}
              <a href="#features" className="inline-flex min-h-12 items-center rounded-full px-6 font-extrabold text-[#F3DDA0] ring-1 ring-[#D8AE55] hover:bg-[#D8AE55]/15">{model.status === "soon" ? "See what's coming" : "See what it does"}</a>
            </div>
            <p className="mt-6 text-sm text-[#F7F1E3]/75">For {model.for.toLowerCase()}.</p>
          </div>
          <ModelMedia model={model} />
        </div>
      </section>

      <Ticker words={model.ticker} />

      <SiteSection id="features" eyebrow="What it does" title={model.status === "soon" ? "What it will do" : `Inside ${model.name}`}>
        <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {model.features.map((f) => (
            <div key={f.title} className="border-t-2 border-[#14151F] pt-4">
              <h3 className="flex flex-wrap items-center gap-2 text-lg font-extrabold">{f.title}{f.state ? <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-bold", STATE_TONE[f.state] ?? STATE_TONE["Planned"])}>{f.state}</span> : null}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </div>
      </SiteSection>

      {model.id === "restaurant_pos" ? (
        <SiteSection id="demos" eyebrow="Recorded on the real app" title="See it in an outlet like yours" intro="Every kind of outlet works differently, so each has its own film. The screens are the real software; the outlets, guests and figures are made up." tone="sand">
          <DemoTheatre start="restaurant" />
        </SiteSection>
      ) : null}
      {model.id === "hostel_pos" ? (
        <SiteSection eyebrow="Demo property" title="How it looks" tone="sand">
          <div className="grid gap-5 lg:grid-cols-2">
            {[[siteImageUrl("stays-rates.jpg"), "Rates and availability, with suggested rates"], [siteImageUrl("stays-home.jpg"), "Home: arrivals, occupancy and what's worth a look"]].map(([src, cap]) => (
              <figure key={src} className="overflow-hidden rounded-2xl bg-white ring-1 ring-[#14151F]/10">
                <img src={src} alt={`Hostel POS ${cap!.toLowerCase()}`} width={1440} height={900} loading="lazy" className="block h-auto w-full" />
                <figcaption className="border-t border-[#14151F]/10 px-4 py-2.5 text-xs text-muted-foreground">{cap}. Demo data.</figcaption>
              </figure>
            ))}
          </div>
        </SiteSection>
      ) : null}

      {plans.length ? (
        <SiteSection id="plans" eyebrow="Subscription" title={`${model.name} pricing`} intro="Two plans, priced per outlet. Pay monthly, or yearly with 2 months free. Move between them any time.">
          <ModelPlans model={model} plans={plans} />
          <p className="mt-6 text-sm text-muted-foreground">No payment or sign-up on this website: the XTSY team sets you up and shares the payment details. Support runs every day of the week, except national holidays.</p>
        </SiteSection>
      ) : (
        <SiteSection id="plans" eyebrow="Subscription" title={model.status === "pilot" ? "In its pilot" : "Coming soon"}>
          <p className="max-w-[40rem] text-muted-foreground">{model.status === "pilot" ? `${model.name} runs by invitation at pilot properties. There are no subscription plans for it yet.` : `${model.name} isn't on sale yet, so it has no subscription plans.`}</p>
        </SiteSection>
      )}

      {model.status === "live" ? <SiteSection eyebrow="Spread the word" title="Know another outlet owner?"><div className="space-y-6"><ReferralOffer /><ShareBar text={`${model.name} by XTSY POS`} /></div></SiteSection> : null}

      <SiteSection eyebrow="Questions" title={`About ${model.name}`} tone="sand"><Faq items={model.faq} /></SiteSection>

      {model.id === "restaurant_pos" ? <section className="px-4 py-12"><div className="mx-auto max-w-6xl"><RelatedPages path={model.path} /></div></section> : null}

      {/* No "other POS models" block (owner, 10 Dec 2026): the website is Restaurant POS only; the others are named once in the footer note. */}
      {model.status === "live" ? <ClosingCta title="Your next bill is waiting." text="Two plans: Basic for one outlet, Pro for every feature and several outlets. The XTSY team sets it up and you bill the same week." href="#plans" label="See the plans" /> : <ClosingCta title="Restaurant POS is live today." text="Running a restaurant, café or cloud kitchen? Restaurant POS is ready now." href="/restaurant-pos" label="See Restaurant POS" />}
    </SiteShell>
  );
}

function ModelMedia({ model }: { model: SiteModel }) {
  if (model.id === "restaurant_pos") {
    return <div className="rounded-3xl p-3 ring-2 ring-[#D8AE55] sm:p-4"><DemoVideo id="outlets" title="One POS, eight kinds of outlet" eager /><p className="mt-3 px-1 text-sm text-[#F7F1E3]/75">One POS, eight kinds of outlet. Real screens, sample figures.</p></div>;
  }
  if (model.id === "hostel_pos") {
    return (
      <figure className="overflow-hidden rounded-3xl bg-[#14151F] p-3 sm:p-4">
        <img src={siteImageUrl("stays-rates.jpg")} alt="Hostel POS rates calendar with suggested rates" width={1440} height={900} className="block h-auto w-full rounded-xl" />
        <figcaption className="mt-3 px-1 text-sm text-[#F7F1E3]/75">Rates and availability with suggested rates. Demo property and data.</figcaption>
      </figure>
    );
  }
  return (
    <div className="rounded-3xl bg-[#14151F] p-6 text-[#F7F1E3] sm:p-8">
      <p className="xt-eyebrow text-[#D8AE55]">Coming soon</p>
      <p className="font-brand mt-1 text-4xl leading-none">{model.name}</p>
      <ul className="mt-5 space-y-3">
        {model.features.map((f) => <li key={f.title} className="flex gap-3"><Check className="mt-0.5 size-5 shrink-0 text-[#D8AE55]" /><span><span className="font-bold">{f.title}</span><span className="block text-sm text-[#F7F1E3]/70">{f.text}</span></span></li>)}
      </ul>
    </div>
  );
}

/** Price cards and the comparison table share one Monthly / Yearly choice. "Choose" opens WhatsApp to the XTSY team. */
function ModelPlans({ model, plans }: { model: SiteModel; plans: PublicPlan[] }) {
  const [billing, setBilling] = useState<Billing>("monthly");
  return (
    <>
      <PlanBills model={model} plans={plans} billing={billing} onBilling={setBilling}
        onPick={(plan, b) => { window.open(whatsappLink(choosePlanMessage(model.name, plan, b)), "_blank", "noopener"); }} />
      <PlanComparison model={model} plans={plans} billing={billing} />
    </>
  );
}
