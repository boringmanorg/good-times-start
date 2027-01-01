import { tm } from "@/lib/tm";
import { faqNode, graph, organizationNode, softwareNode, webPageNode, websiteNode } from "@/lib/site-schema";
import { lastModified } from "@/lib/sitemap-data";
import { DEMOS } from "@/lib/site-content";
import { demoPosterUrl } from "@/lib/site-media";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Check } from "lucide-react";
import { DecoCounter, DecoPicture, artForPath } from "@/components/site/DecoArt";
import { DemoTheatre } from "@/components/site/DemoTheatre";
import { PlanBuilder } from "@/components/site/PlanBuilder";
import { BlogCard } from "@/components/site/BlogCard";
import { Faq } from "@/components/site/SiteBlocks";
import { ClosingCta, SiteSection, SiteShell, Ticker } from "@/components/site/SiteChrome";
import { ReferralOffer, ShareBar } from "@/components/site/SpreadBlocks";
import { BLOG_LINKS, BLOG_PICKS } from "@/lib/blog-links";
import { PUBLIC_PLANS } from "@/lib/plans";
import { STATIC_CATALOGUE, plansByModelFrom, priceRange, publicPlansFrom } from "@/lib/public-plans";
import { SITE_DESCRIPTION, SITE_TITLE, faqFor } from "@/lib/site-content";
import { siteUrl } from "@/lib/site-config";
import { SITE_MODELS } from "@/lib/site-models";
import { SEGMENTS, homeHeadline } from "@/lib/landing-pages";
import { OUTLET_TYPES, PLAN_FIT_NAME } from "@/lib/outlet-pages";
import { RENEW_GUIDE_PATH, SWITCH_FREE_MONTHS, SWITCH_OFFER, SWITCH_PAGES } from "@/lib/switch-pages";

/*
 * The XTSY POS home page: Restaurant POS first (the only model launched), in the Art Deco look.
 * Showcase only: no sign-in, no payments, no database writes. Models not yet launched are listed
 * once, in the small coming-up note above the footer (SiteChrome ComingUp).
 */
export const Route = createFileRoute("/homepage")({
  // Paid-search ads can land on "/?kw=cafe-pos" etc. to match the ad's words (allow-listed in
  // landing-pages.ts HOME_HEADLINES). The canonical stays "/", so search engines index one page.
  validateSearch: (search: Record<string, unknown>): { kw?: string } => (typeof search["kw"] === "string" ? { kw: search["kw"] } : {}),
  // Prices come from the plans catalogue, so a price changed in the console shows here at once.
  loader: () => ({ rows: STATIC_CATALOGUE }),
  head: ({ loaderData }) => {
    const url = siteUrl();
    const restaurant = loaderData?.rows?.length ? publicPlansFrom(loaderData.rows) : PUBLIC_PLANS;
    const jsonLd = graph(organizationNode(), websiteNode(), softwareNode(restaurant, DEMOS.map((d) => demoPosterUrl(d.id))),
      webPageNode({ path: "/", title: SITE_TITLE, description: SITE_DESCRIPTION, modified: lastModified("/") }),
      { "@type": "ItemList", name: "XTSY POS pages by outlet type", itemListElement: OUTLET_TYPES.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.name, url: `${url.replace(/\/$/, "")}${t.path}` })) },
      faqNode(faqFor(restaurant)));
    return {
      meta: [
        { title: SITE_TITLE },
        { name: "description", content: SITE_DESCRIPTION },
        { name: "robots", content: "index, follow" },
        { property: "og:title", content: SITE_TITLE },
        { property: "og:description", content: SITE_DESCRIPTION },
        { property: "og:type", content: "website" },
        { property: "og:url", content: url },
        { property: "og:image", content: `${url.replace(/\/$/, "")}/og-xtsy-pos.png?v=4` },
        { property: "og:site_name", content: "XTSY POS" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "theme-color", content: "#14151F" },
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [{ type: "application/ld+json", children: jsonLd }],
    };
  },
  component: HomePage,
});

const INCLUDED = [
  ["Billing that continues offline", "Bills and KOTs keep running without internet and sync once the connection returns."],
  ["Every screen in step", "Counter, waiter handhelds and the owner's reports update together, live."],
  ["GST-ready from the first bill", "Your GSTIN on every invoice, tax reports and exports for your accountant."],
  ["Your records remain yours", "Export sales, purchases and guests to Excel at any time."],
  ["Support seven days a week", "The XTSY team answers on WhatsApp every day, except national holidays."],
  ["Your price stays the same", "When list prices change, outlets already subscribed keep the price they joined at for as long as they stay on that plan."],
] as const;

/** Who it's for: each outlet type, its suggested plan and its own page (outlet-pages.ts). */
const RESTAURANT_FOR = OUTLET_TYPES.map((t) => ({ ...t, text: SEGMENTS.find(([n]) => n === t.name)?.[1] ?? t.line }));

const RESTAURANT_FEATURES = [
  ["Billing and KOTs", "Dine-in, takeaway and delivery bills. KOTs print at each kitchen station. Split bills, part payments and round-off are handled at the counter."],
  ["GST invoices and payments", "Your GSTIN on every invoice, UPI QR, cash and card, and a GSTR-1 export for your accountant."],
  ["Tables and floor", "Sections, table status and running bills at a glance, with table changes and waiter orders from the floor."],
  ["Purchases with approval", "Supplier bills entered at the counter, verified and approved by the owner, with Pay later and supplier returns."],
  ["Sales reports", "Today's sales live, then by day, item and order type, with cancellations and discounts shown plainly."],
  ["Owner controls", "Staff roles, approved devices and a 30-second admin code for sensitive actions. Pro adds an audit log of every change."],
  ["Dish costing (Pro)", "Recipes priced from your own purchase bills: food cost, margin and menu engineering for every dish, with a \u201ctry a price\u201d check."],
  ["Accounts (Pro)", "Profit and loss, expenses, total money in and out, vendor dues and a day book, with an Excel export for your accountant."],
  ["Several outlets (Pro)", "Sales together, menus pushed from one outlet to the others, and stock moved between outlets."],
] as const;

/** Owner, 11 Dec 2026: a restaurant does not need the food apps to sell or to build its brand. Pro features. */
const OWN_BRAND = [
  ["Your own ordering menu", "Guests scan your QR code to order dine-in, takeaway or delivery, with a Google Maps pin, from a menu in your name and colours."],
  ["The money comes straight to you", "Guests pay at your counter or to your own UPI. XTSY takes no commission on any order; you pay only the plan."],
  ["Your guests stay yours", "Every guest's name, mobile and visits stay in your guest book, with loyalty points, standing discounts and gift cards."],
  ["Bring them back", "WhatsApp offers to guests who agreed to hear from you, feedback after each QR order, and printed QR cards for every table."],
] as const;

const STEPS = [
  ["Choose Basic or Pro", "Basic covers everyday billing and service. Pro includes every feature."],
  ["XTSY sets up your outlet", "Anywhere in India, remotely: your menu, tables, logins and devices are prepared with you over WhatsApp, phone or video before the first service."],
  ["Pay monthly or yearly", "By UPI or bank transfer, on details shared by the XTSY team. Pay for a year and two months are free."],
] as const;

const PROOF = [
  ["Works without internet", "The billing counter keeps billing when the connection drops, and sends every bill to the cloud when it returns."],
  ["Proven at the counter", "Each screen is used in live service before it is offered to another restaurant."],
  ["Stated plainly", "This website describes only what works today."],
] as const;

function HomePage() {
  const { rows } = Route.useLoaderData();
  const { kw } = Route.useSearch();
  const plansByModel = plansByModelFrom(rows);
  const restaurant = plansByModel["Restaurant POS"] ?? PUBLIC_PLANS;
  const range = priceRange(restaurant);
  return (
    <SiteShell>
      <section className="overflow-hidden bg-[#14151F] text-[#F7F1E3]">
        <div className="mx-auto max-w-5xl px-4 pt-12 text-center md:pt-16">
          <p className="xt-eyebrow text-[#D8AE55]">Restaurant POS by XTSY™ · Integration-free restaurant management software</p>
          <h1 className="mt-4 text-balance text-[2.5rem] leading-[1.05] text-[#F3DDA0] sm:text-6xl lg:text-[4.4rem]">{tm(homeHeadline(kw))}</h1>
          <p className="mx-auto mt-5 max-w-[44rem] text-lg leading-relaxed text-[#F7F1E3]/85">
            Not just a POS: restaurant management software. Billing, KOTs and GST invoices, waiters on their phones, purchases, dish costing, accounts and your own QR ordering, in one installable software for restaurants, cafés, cloud kitchens and food stalls. Billing continues when the internet does not.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <a href="#plans" className="inline-flex min-h-12 items-center rounded-full bg-primary px-6 font-extrabold text-primary-foreground hover:opacity-90">Plans from ₹{range.low} a month</a>
            <a href="/restaurant-pos" className="inline-flex min-h-12 items-center gap-2 rounded-full px-6 font-extrabold text-[#F3DDA0] ring-1 ring-[#D8AE55] hover:bg-[#D8AE55]/15">Explore Restaurant POS<ArrowRight className="size-4" /></a>
          </div>
        </div>
        <DecoCounter className="mt-8 h-[260px] sm:h-[340px] lg:h-[420px]" />
      </section>

      <section id="plans" className="scroll-mt-20 px-4 py-16 md:py-24">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-14">
          <div>
            <p className="xt-eyebrow text-primary">Restaurant POS</p>
            <h2 className="mt-1 text-[2rem] leading-[1.08] md:text-5xl">Two plans, priced per outlet</h2>
            <ul className="mt-8 grid gap-4 text-lg">
              {["Set up for you by the XTSY team", "GST invoices, UPI, card and cash", "Counter, waiter and owner screens in sync", "Support seven days a week"].map((t) => (
                <li key={t} className="flex gap-3 border-t border-[#D8AE55] pt-4"><Check className="mt-1 size-5 shrink-0 text-primary" />{t}</li>
              ))}
            </ul>
          </div>
          <PlanBuilder plans={restaurant} />
        </div>
      </section>

      <Ticker words={["Table billing", "KOTs to every station", "GST invoices", "UPI, card and cash", "Split bills", "Waiter orders", "Your own QR ordering", "Purchases and Pay later", "Dish costing", "Accounts", "Sales reports", "Works offline"]} />

      <SiteSection id="restaurant" eyebrow="Who it’s for" title="Restaurant management software, not just a POS" intro="One system for the counter, the kitchen, the stores and the owner. Start with a single billing counter and add waiters, purchases, costing, accounts and your own ordering as your outlet grows.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {RESTAURANT_FOR.map((t) => (
            <a key={t.path} href={t.path} className="group flex flex-col overflow-hidden rounded-3xl bg-[#14151F] text-[#F7F1E3] ring-1 ring-[#D8AE55]/60 transition hover:-translate-y-0.5 hover:ring-2 hover:ring-[#D8AE55] motion-reduce:transition-none">
              {artForPath(t.path) ? <DecoPicture kind={artForPath(t.path)!} /> : null}
              <span className="flex flex-1 flex-col p-5 pt-3">
              <span className="xt-eyebrow text-[11px] text-[#D8AE55]">{PLAN_FIT_NAME[t.plan]} plan</span>
              <h3 className="mt-1 text-[1.6rem] leading-[1.1] text-[#F3DDA0]" style={{ fontFamily: "var(--font-brand)" }}>{tm(t.name)}</h3>
              <p className="mt-3 flex-1 text-sm text-[#F7F1E3]/75">{t.text}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-[#D8AE55]">See how it works<ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></span>
              </span>
            </a>
          ))}
        </div>
        <div className="mt-10 grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
          {RESTAURANT_FEATURES.map(([t, d]) => (
            <div key={t} className="border-t border-[#14151F]/15 pt-4">
              <p className="flex items-center gap-2 text-lg font-extrabold"><Check className="size-4 shrink-0 text-primary" />{t}</p>
              <p className="mt-1 text-sm text-muted-foreground">{d}</p>
            </div>
          ))}
        </div>
        <a href="/restaurant-pos" className="mt-8 inline-flex items-center gap-1 font-extrabold text-primary hover:underline">See every Restaurant POS feature and demo<ArrowRight className="size-4" /></a>
      </SiteSection>

      <SiteSection id="own-brand" eyebrow="Sell your own Brand" title="Start your own restaurant brand" tone="ink" intro="A restaurant does not need a food app to make sales or to build a name: online delivery is about one rupee in nine of India’s food business. Restaurant POS is integration-free, and Pro gives you your own ordering, your own guest list and your own way to bring guests back.">
        <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {OWN_BRAND.map(([t, d]) => (
            <div key={t} className="border-t border-[#F7F1E3]/20 pt-4"><p className="text-lg font-extrabold">{t}</p><p className="mt-1 text-sm text-[#F7F1E3]/75">{d}</p></div>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap gap-3"><a href="#plans" className="inline-flex min-h-12 items-center rounded-full bg-primary px-6 font-extrabold text-primary-foreground hover:opacity-90">See what Pro includes</a><a href="/integration-free-restaurant-pos" className="inline-flex min-h-12 items-center gap-2 rounded-full px-6 font-extrabold ring-1 ring-[#F7F1E3]/30 hover:bg-[#F7F1E3]/10">Why integration-free<ArrowRight className="size-4" /></a></div>
      </SiteSection>

      <SiteSection eyebrow="Recorded on the live software" title="See it in an outlet like yours" tone="sand" intro="A café queue, a busy bar and a hotel room each need something different from a POS. Pick your kind of outlet and watch it work. The outlets and figures are made up; the screens are real.">
        <DemoTheatre />
        <div className="mt-10">
            <ul className="grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
              {PROOF.map(([t, d]) => (
                <li key={t} className="border-l-2 border-primary pl-4"><p className="font-extrabold">{t}</p><p className="mt-0.5 text-sm text-muted-foreground">{d}</p></li>
              ))}
            </ul>
        </div>
      </SiteSection>

      <SiteSection id="switch" eyebrow="Switching from another POS?" title={`${SWITCH_OFFER.monthsOfService} months for the price of ${SWITCH_OFFER.monthsPaid}`} tone="sand" intro={`If your current POS plan ends within ${SWITCH_OFFER.endsWithinMonths} months, take XTSY POS yearly and get ${SWITCH_FREE_MONTHS} months free: the yearly plan's 2 plus 3 more while your old plan runs out. Your menu comes across from one Excel sheet and the XTSY team sets up your outlet.`}>
        <div className="flex flex-wrap gap-3">
          <a href={RENEW_GUIDE_PATH} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-primary px-6 font-extrabold text-primary-foreground hover:opacity-90">Before you renew: the checklist<ArrowRight className="size-4" /></a>
          {SWITCH_PAGES.map((p) => <a key={p.path} href={p.path} className="inline-flex min-h-12 items-center rounded-full px-5 font-bold ring-1 ring-[#14151F]/20 hover:bg-white">From {p.from}</a>)}
        </div>
      </SiteSection>

      <SiteSection id="refer" eyebrow="Refer and save" title="Know another outlet owner?">
        <div className="space-y-6"><ReferralOffer /><ShareBar path="/" text="XTSY POS: restaurant billing and management software, works offline" /></div>
      </SiteSection>

      <SiteSection eyebrow="Getting started" title="From subscription to first bill">
        <ol className="grid gap-6 md:grid-cols-3">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="rounded-3xl bg-white p-6 ring-1 ring-[#14151F]/10">
              <span className="font-brand text-6xl leading-none text-primary">{i + 1}</span>
              <p className="mt-3 text-lg font-extrabold">{t}</p>
              <p className="mt-1 text-sm text-muted-foreground">{d}</p>
            </li>
          ))}
        </ol>
      </SiteSection>

      <SiteSection eyebrow="Included in both plans" title="What every outlet receives" tone="ink">
        <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {INCLUDED.map(([t, d]) => (
            <div key={t} className="border-t border-[#F7F1E3]/20 pt-4"><p className="text-lg font-extrabold">{t}</p><p className="mt-1 text-sm text-[#F7F1E3]/70">{d}</p></div>
          ))}
        </div>
      </SiteSection>

      <SiteSection id="blogs" eyebrow="Blogs" title="Sell direct, keep your regulars" intro="Reading for restaurant owners: taking orders on your own name, bringing guests back, and what an app order costs.">
        <ul className="grid gap-4 md:grid-cols-3">{BLOG_PICKS.map((b) => <li key={b.url}><BlogCard blog={b} /></li>)}</ul>
        <a href="/blogs" className="mt-6 inline-flex min-h-11 items-center gap-2 font-bold text-primary">See all {BLOG_LINKS.length} articles <ArrowRight className="size-4" /></a>
      </SiteSection>

      <SiteSection eyebrow="Questions" title="Before you subscribe"><Faq items={faqFor(restaurant)} /></SiteSection>

      <ClosingCta title="Ready for your next service." text={`Restaurant POS is live: Basic at ₹${restaurant[0]?.price ?? 299} and Pro at ₹${restaurant[1]?.price ?? 699} a month per outlet, with two months free on yearly payment. The XTSY team sets up your outlet.`} href="#plans" label="See the plans" />
    </SiteShell>
  );
}
