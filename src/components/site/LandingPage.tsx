import { tm } from "@/lib/tm";
import { updatedText } from "@/lib/sitemap-data";
import { ArrowRight, Check } from "lucide-react";
import type { PublicPlan } from "@/lib/plans";
import type { LandingPage as Landing } from "@/lib/landing-pages";
import { PLAN_FIT_NAME, type PlanFit } from "@/lib/outlet-pages";
import { DecoPicture, DecoRule, artForPath } from "./DecoArt";
import { ContextLinks } from "./ContextLinks";
import { PlanBuilder } from "./PlanBuilder";
import { Faq } from "./SiteBlocks";
import { PageExampleBlock, RelatedPages } from "./RelatedPages";
import { SiteShell } from "./SiteChrome";
import { demoForPath } from "@/lib/site-content";
import { DemoVideo } from "./DemoVideo";
import { ReferralOffer, ScreenGlimpses, ShareBar } from "./SpreadBlocks";

/*
 * One page per search phrase (landing-pages.ts): the H1 in the searcher's words, the short answer
 * first (what answer engines quote), its drawing, the plans, the facts and the FAQ. Art Deco look.
 */
export function LandingPage({ page, plans }: { page: Landing & { plan?: PlanFit }; plans: PublicPlan[] }) {
  const film = demoForPath(page.path);
  const art = artForPath(page.path);
  return (
    <SiteShell>
      <section className="overflow-hidden bg-[#14151F] text-[#F7F1E3]">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-end gap-6 lg:grid-cols-[1.1fr_1fr] lg:gap-12">
          <div className="px-4 pb-4 pt-10 md:pt-16 lg:pb-16">
            <p className="xt-eyebrow text-[#D8AE55]">{tm(page.eyebrow)}</p>
            <h1 className="mt-3 text-balance text-[2.3rem] leading-[1.06] text-[#F3DDA0] sm:text-5xl lg:text-[3.4rem]">{tm(page.h1)}</h1>
            <DecoRule className="mt-5" />
            <p className="mt-4 text-xs text-[#F7F1E3]/75">Updated {updatedText(page.path)} · By the <a href="/about" className="underline underline-offset-2">XTSY™ POS team</a></p>
            <p className="mt-5 max-w-[38rem] text-lg leading-relaxed text-[#F7F1E3]/90">{page.answer}</p>
            {page.plan ? <p className="mt-5 text-sm font-bold">Suggested plan: <span className="ml-1 text-[#D8AE55]">{PLAN_FIT_NAME[page.plan]}</span></p> : null}
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#plans" className="inline-flex min-h-12 items-center rounded-full bg-primary px-6 font-extrabold text-primary-foreground hover:opacity-90">See the plans</a>
              <a href="/guides/best-restaurant-pos-india" className="inline-flex min-h-12 items-center gap-2 rounded-full px-6 font-extrabold text-[#F3DDA0] ring-1 ring-[#D8AE55] hover:bg-[#D8AE55]/15">Compare with others<ArrowRight className="size-4" /></a>
            </div>
          </div>
          {art ? <DecoPicture kind={art} /> : null}
        </div>
      </section>
      <section className="border-t-2 border-[#D8AE55] px-4 pb-16 pt-12 md:pt-16">
        <div className="mx-auto max-w-6xl space-y-12">
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[1.1fr_1fr]">
            <div className="space-y-6">
              {page.sections.map((s) => (
                <div key={s.h2} className="rounded-2xl border-t-2 border-[#D8AE55] bg-white p-6 text-[#14151F]">
                  <h2 className="text-[1.75rem] leading-[1.12]">{tm(s.h2)}</h2>
                  <ul className="mt-4 space-y-2.5">
                    {s.body.map((b) => <li key={b} className="flex gap-2 leading-relaxed"><Check className="mt-1 size-4 shrink-0 text-primary" />{b}</li>)}
                  </ul>
                </div>
              ))}
            </div>
            <div id="plans" className="scroll-mt-24 lg:sticky lg:top-24"><PlanBuilder plans={plans} initial={page.plan ?? ""} /></div>
          </div>
          {film ? (
            <div>
              <h2 className="text-[1.75rem] leading-[1.12]">Watch it in action</h2>
              <p className="mt-1 max-w-[46rem] text-sm text-[#14151F]/70">{film.text} Real screens; the outlet and figures are made up.</p>
              <div className="mt-4 rounded-3xl bg-[#14151F] p-3 sm:p-5"><DemoVideo id={film.id} title={film.title} /></div>
            </div>
          ) : null}
          <PageExampleBlock path={page.path} />
          <ScreenGlimpses path={page.path} />
          {page.facts?.length ? (
            <div className="rounded-2xl bg-[#14151F] p-6 text-[#F7F1E3]">
              <h2 className="text-[1.75rem] leading-[1.12]">The numbers</h2>
              <ul className="mt-4 space-y-3">
                {page.facts.map((f) => (
                  <li key={f.text} className="border-l-2 border-[#D8AE55] pl-3 leading-relaxed">{f.text} <a href={f.source.href} rel="noopener" className="text-sm text-[#F7F1E3]/70 underline underline-offset-4">{f.source.label}</a></li>
                ))}
              </ul>
            </div>
          ) : null}
          <div>
            <h2 className="text-[1.75rem] leading-[1.12]">Questions</h2>
            <div className="mt-4"><Faq items={page.faq} /></div>
          </div>
          <ContextLinks path={page.path} />
          <ReferralOffer />
          <ShareBar path={page.path} text={page.h1} />
          <RelatedPages path={page.path} />
        </div>
      </section>
    </SiteShell>
  );
}
