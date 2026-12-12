import { updatedText } from "@/lib/sitemap-data";
import { ArrowRight, Check } from "lucide-react";
import type { PublicPlan } from "@/lib/plans";
import type { LandingPage as Landing } from "@/lib/landing-pages";
import { PLAN_FIT_NAME, type PlanFit } from "@/lib/outlet-pages";
import { PlanBuilder } from "./PlanBuilder";
import { Faq } from "./SiteBlocks";
import { SiteShell } from "./SiteChrome";
import { ReferralOffer, ScreenGlimpses, ShareBar } from "./SpreadBlocks";

/*
 * One page per search phrase (landing-pages.ts): the H1 in the searcher's words, the short answer
 * first (what answer engines quote), the facts, the plans and the FAQ. xtsy.one look.
 */
export function LandingPage({ page, plans }: { page: Landing & { plan?: PlanFit }; plans: PublicPlan[] }) {
  return (
    <SiteShell>
      <section className="px-4 pb-12 pt-10 md:pt-16">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-start gap-10 lg:grid-cols-[1.05fr_1fr] lg:gap-14">
          <div>
            <p className="xt-eyebrow text-primary">{page.eyebrow}</p>
            <h1 className="mt-2 text-[3rem] leading-[0.92] sm:text-6xl lg:text-7xl">{page.h1}</h1>
            <p className="mt-3 text-xs text-[#1F2230]/60">Updated {updatedText(page.path)} · By the <a href="/about" className="underline underline-offset-2">XTSY POS team</a>, who run billing at TAB Bistro by XTSY every day</p>
            <p className="mt-6 max-w-[38rem] text-lg leading-relaxed text-[#1F2230]/85">{page.answer}</p>
            {page.plan ? <p className="mt-5 inline-flex rounded-full bg-white px-4 py-2 text-sm font-bold ring-1 ring-[#1F2230]/15">Suggested plan: <span className="ml-1 text-primary">{PLAN_FIT_NAME[page.plan]}</span></p> : null}
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#plans" className="inline-flex min-h-12 items-center rounded-full bg-primary px-6 font-extrabold text-primary-foreground hover:opacity-90">See the plans</a>
              <a href="/guides/best-restaurant-pos-india" className="inline-flex min-h-12 items-center gap-2 rounded-full px-6 font-extrabold ring-1 ring-[#1F2230]/20 hover:bg-white">Compare with others<ArrowRight className="size-4" /></a>
            </div>
          </div>
          <div id="plans" className="scroll-mt-24"><PlanBuilder plans={plans} initial={page.plan ?? ""} /></div>
        </div>
      </section>
      <section className="px-4 pb-16">
        <div className="mx-auto max-w-6xl space-y-12">
          <div className="grid gap-6 md:grid-cols-2">
            {page.sections.map((s) => (
              <div key={s.h2} className="rounded-2xl bg-white p-6 text-[#1F2230]">
                <h2 className="font-sans text-2xl font-extrabold normal-case">{s.h2}</h2>
                <ul className="mt-4 space-y-2.5">
                  {s.body.map((b) => <li key={b} className="flex gap-2 leading-relaxed"><Check className="mt-1 size-4 shrink-0 text-primary" />{b}</li>)}
                </ul>
              </div>
            ))}
          </div>
          <ScreenGlimpses path={page.path} />
          {page.facts?.length ? (
            <div className="rounded-2xl bg-[#1F2230] p-6 text-[#FAF7F2]">
              <h2 className="font-sans text-2xl font-extrabold normal-case">The numbers</h2>
              <ul className="mt-4 space-y-3">
                {page.facts.map((f) => (
                  <li key={f.text} className="border-l-2 border-[#e8b4c0] pl-3 leading-relaxed">{f.text} <a href={f.source.href} rel="noopener" className="text-sm text-[#FAF7F2]/70 underline underline-offset-4">{f.source.label}</a></li>
                ))}
              </ul>
            </div>
          ) : null}
          <div>
            <h2 className="font-sans text-2xl font-extrabold normal-case">Questions</h2>
            <div className="mt-4"><Faq items={page.faq} /></div>
          </div>
          <ReferralOffer />
          <ShareBar path={page.path} text={page.h1} />
          <nav aria-label="Related" className="rounded-2xl bg-white p-5 text-sm">
            <p className="font-bold">Related</p>
            <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {[["/restaurant-pos", "Restaurant POS: features, demos and plans"], ["/restaurant-management-software", "Restaurant management software"], ["/integration-free-restaurant-pos", "Integration-free restaurant POS"], ["/guides/best-restaurant-pos-india", "Best restaurant billing software in India: compared"], ["/guides/before-you-renew-your-pos", "Before you renew your POS: a checklist"], ["/compare/xtsy-pos-vs-petpooja", "XTSY POS vs Petpooja"], ["/compare/xtsy-pos-vs-zoho-pos", "XTSY POS vs Zoho POS"], ["/tools/food-cost-calculator", "Free food cost calculator"], ["/guides/gst-on-restaurant-bills", "GST on restaurant bills"]]
                .map(([href, label]) => <li key={href}><a href={href} className="text-primary underline underline-offset-4">{label}</a></li>)}
            </ul>
          </nav>
        </div>
      </section>
    </SiteShell>
  );
}
