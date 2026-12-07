import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Check } from "lucide-react";
import { DemoVideo } from "@/components/site/DemoVideo";
import { PlanBuilder } from "@/components/site/PlanBuilder";
import { Faq, StatusBoard } from "@/components/site/SiteBlocks";
import { ClosingCta, SiteSection, SiteShell, Ticker } from "@/components/site/SiteChrome";
import { PUBLIC_PLANS } from "@/lib/plans";
import { loadCatalogue, plansByModelFrom, priceRange, publicPlansFrom } from "@/lib/public-plans";
import { SITE_DESCRIPTION, SITE_TITLE, faqFor } from "@/lib/site-content";
import { siteUrl } from "@/lib/site-config";
import { SITE_MODELS, STATUS_LABEL } from "@/lib/site-models";
import { cn } from "@/lib/utils";

/*
 * The XTSY POS home page: Restaurant POS first (the only model launched), in the xtsy.one look.
 * Showcase only: no sign-in, no payments, no database writes. Models not yet launched are listed
 * once, near the end, with their status.
 */
export const Route = createFileRoute("/homepage")({
  // Prices come from the plans catalogue, so a price changed in the console shows here at once.
  loader: async () => ({ rows: await loadCatalogue() }),
  head: ({ loaderData }) => {
    const url = siteUrl();
    const restaurant = loaderData?.rows?.length ? publicPlansFrom(loaderData.rows) : PUBLIC_PLANS;
    const range = priceRange(restaurant);
    const jsonLd = {
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "Organization", name: "XTSY Ventures Private Limited", alternateName: "XTSY", url: "https://xtsy.one", logo: `${url.replace(/\/$/, "")}/brand/xtsy-logo.png`,
          address: { "@type": "PostalAddress", addressLocality: "Coimbatore", addressRegion: "Tamil Nadu", addressCountry: "IN" } },
        { "@type": "SoftwareApplication", name: "XTSY POS", alternateName: "POS by XTSY", applicationCategory: "BusinessApplication",
          operatingSystem: "Web, Windows, macOS, Android, iOS", description: SITE_DESCRIPTION, url,
          offers: { "@type": "AggregateOffer", priceCurrency: "INR", lowPrice: range.low, highPrice: range.high, offerCount: range.count } },
        { "@type": "ItemList", name: "XTSY POS models", itemListElement: SITE_MODELS.map((m, i) => ({ "@type": "ListItem", position: i + 1, name: m.name, url: `${url.replace(/\/$/, "")}${m.path}` })) },
        { "@type": "FAQPage", mainEntity: faqFor(restaurant).map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
      ],
    };
    return {
      meta: [
        { title: SITE_TITLE },
        { name: "description", content: SITE_DESCRIPTION },
        { name: "robots", content: "index, follow" },
        { property: "og:title", content: SITE_TITLE },
        { property: "og:description", content: SITE_DESCRIPTION },
        { property: "og:type", content: "website" },
        { property: "og:url", content: url },
        { property: "og:image", content: `${url.replace(/\/$/, "")}/og-xtsy-pos.png` },
        { property: "og:site_name", content: "XTSY POS" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "theme-color", content: "#1F2230" },
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [{ type: "application/ld+json", children: JSON.stringify(jsonLd) }],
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
  ["Change plans on request", "Move between Basic and Pro when your outlet needs it; every device follows at once."],
] as const;

const RESTAURANT_FOR = [
  ["Restaurants", "Tables and sections, running bills, and KOTs routed to each kitchen station."],
  ["Cafés", "A fast counter, a compact menu, UPI at the till and the day's sales on your phone."],
  ["Cloud kitchens", "Takeaway and delivery bills, kitchen tickets and purchase costs in one place."],
  ["Food stalls", "Bill in seconds on a laptop or tablet, with or without internet."],
] as const;

const RESTAURANT_FEATURES = [
  ["Billing and KOTs", "Dine-in, takeaway and delivery bills. KOTs print at each kitchen station. Split bills, part payments and round-off are handled at the counter."],
  ["GST invoices and payments", "Your GSTIN on every invoice, UPI QR, cash and card, and a GSTR-1 export for your accountant."],
  ["Tables and floor", "Sections, table status and running bills at a glance, with table changes and waiter orders from the floor."],
  ["Purchases with approval", "Supplier bills entered at the counter, verified and approved by the owner, with Pay later and supplier returns."],
  ["Sales reports", "Today's sales live, then by day, item and payment mode, with cancellations and discounts shown plainly."],
  ["Owner controls", "Staff roles, approved devices, a 30-second admin code for sensitive actions and an audit log of changes."],
] as const;

const STEPS = [
  ["Choose Basic or Pro", "Basic covers everyday billing and service. Pro includes every feature."],
  ["XTSY sets up your outlet", "Your menu, tables, logins and devices are prepared with you before the first service."],
  ["Pay monthly or yearly", "By UPI or bank transfer, on details shared by the XTSY team. Pay for a year and two months are free."],
] as const;

const PROOF = [
  ["In daily service", "Restaurant POS runs every day at TAB Bistro by XTSY, from breakfast to the late-night close."],
  ["Proven at the counter", "Each screen is used in live service before it is offered to another restaurant."],
  ["Stated plainly", "Live means in use today. Anything in pilot or in development is labelled as such."],
] as const;

function HomePage() {
  const { rows } = Route.useLoaderData();
  const plansByModel = plansByModelFrom(rows);
  const restaurant = plansByModel["Restaurant POS"] ?? PUBLIC_PLANS;
  const range = priceRange(restaurant);
  const upcoming = SITE_MODELS.filter((m) => m.status !== "live");
  return (
    <SiteShell>
      <section className="px-4 pb-14 pt-10 md:pb-20 md:pt-16">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-start gap-10 lg:grid-cols-[1.05fr_1fr] lg:gap-14">
          <div className="lg:pt-6">
            <p className="xt-eyebrow text-primary">Restaurant POS by XTSY™ · Live</p>
            <h1 className="mt-2 text-[3.3rem] leading-[0.9] sm:text-7xl lg:text-[5.6rem]">Restaurant billing software, built for service.</h1>
            <p className="mt-6 max-w-[36rem] text-lg leading-relaxed text-muted-foreground">
              Table and counter billing, kitchen order tickets, GST invoices, UPI and card payments, supplier purchases and daily sales reports, in one cloud-based installable software for restaurants, cafés, cloud kitchens and food stalls. Billing continues when the internet does not.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#plans" className="inline-flex min-h-12 items-center rounded-full bg-primary px-6 font-extrabold text-primary-foreground hover:opacity-90">Plans from ₹{range.low} a month</a>
              <a href="/restaurant-pos" className="inline-flex min-h-12 items-center gap-2 rounded-full px-6 font-extrabold ring-1 ring-[#1F2230]/20 hover:bg-white">Explore Restaurant POS<ArrowRight className="size-4" /></a>
            </div>
            <ul className="mt-8 grid max-w-[36rem] gap-2 text-sm sm:grid-cols-2">
              {["Set up for you by the XTSY team", "GST invoices, UPI, card and cash", "Counter, waiter and owner screens in sync", "Support seven days a week"].map((t) => (
                <li key={t} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{t}</li>
              ))}
            </ul>
          </div>
          <div id="plans" className="scroll-mt-24"><PlanBuilder plans={restaurant} /></div>
        </div>
      </section>

      <Ticker words={["Table billing", "KOTs to every station", "GST invoices", "UPI, card and cash", "Split bills", "Waiter orders", "Guest QR ordering", "Purchases and Pay later", "Sales reports", "Works offline"]} />

      <SiteSection id="restaurant" eyebrow="Restaurant POS · Live" title="One system for the counter, the kitchen and the owner" intro="Start with a single billing counter and add waiters, guest QR ordering, purchases and accounts as your outlet needs them.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {RESTAURANT_FOR.map(([t, d]) => (
            <div key={t} className="rounded-3xl bg-[#1F2230] p-6 text-[#FAF7F2]">
              <h3 className="text-3xl leading-none" style={{ fontFamily: "var(--font-brand)" }}>{t}</h3>
              <p className="mt-3 text-sm text-[#FAF7F2]/75">{d}</p>
            </div>
          ))}
        </div>
        <div className="mt-10 grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
          {RESTAURANT_FEATURES.map(([t, d]) => (
            <div key={t} className="border-t border-[#1F2230]/15 pt-4">
              <p className="flex items-center gap-2 text-lg font-extrabold"><Check className="size-4 shrink-0 text-primary" />{t}</p>
              <p className="mt-1 text-sm text-muted-foreground">{d}</p>
            </div>
          ))}
        </div>
        <a href="/restaurant-pos" className="mt-8 inline-flex items-center gap-1 font-extrabold text-primary hover:underline">See every Restaurant POS feature and demo<ArrowRight className="size-4" /></a>
      </SiteSection>

      <SiteSection eyebrow="Recorded on the live software" title="See a table billed" tone="sand" intro="POS Billdesk opens a table, sends the KOT to the kitchen and takes a UPI payment. Further demos are on the Restaurant POS page.">
        <div className="grid items-center gap-8 lg:grid-cols-[1.3fr_1fr]">
          <div className="rounded-3xl bg-[#1F2230] p-3 sm:p-4"><DemoVideo id="billing" title="Bill a table on POS Billdesk" /></div>
          <div>
            <ul className="space-y-4">
              {PROOF.map(([t, d]) => (
                <li key={t} className="border-l-2 border-primary pl-4"><p className="font-extrabold">{t}</p><p className="mt-0.5 text-sm text-muted-foreground">{d}</p></li>
              ))}
            </ul>
            <a href="/restaurant-pos" className="mt-6 inline-flex items-center gap-1 font-extrabold text-primary hover:underline">Watch all the demos<ArrowRight className="size-4" /></a>
          </div>
        </div>
      </SiteSection>

      <SiteSection eyebrow="Getting started" title="From subscription to first bill">
        <ol className="grid gap-6 md:grid-cols-3">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="rounded-3xl bg-white p-6 ring-1 ring-[#1F2230]/10">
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
            <div key={t} className="border-t border-[#FAF7F2]/20 pt-4"><p className="text-lg font-extrabold">{t}</p><p className="mt-1 text-sm text-[#FAF7F2]/70">{d}</p></div>
          ))}
        </div>
      </SiteSection>

      <SiteSection id="status" eyebrow="Updated December 2026" title="What is live today" intro="Live means restaurants use it in service now. Nothing is offered before it works.">
        <StatusBoard />
      </SiteSection>

      <SiteSection id="models" eyebrow="Not launched yet" title="Also in development at XTSY" tone="sand" intro="Restaurant POS is the only model available today. The models below are being built and are not open for subscription.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {upcoming.map((m) => (
            <a key={m.id} href={m.path} className="group flex flex-col rounded-3xl bg-white p-5 ring-1 ring-[#1F2230]/10 transition-colors hover:ring-[#1F2230]/40">
              <span className={cn("self-start rounded-full px-2.5 py-0.5 text-[11px] font-bold", m.status === "pilot" ? "bg-primary text-primary-foreground" : "bg-[#1F2230]/10")}>{STATUS_LABEL[m.status]}</span>
              <h3 className="mt-3 text-3xl leading-none" style={{ fontFamily: "var(--font-brand)" }}>{m.name}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{m.for}</p>
              <span className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-bold group-hover:underline">{m.status === "pilot" ? "About the pilot" : "What is planned"}<ArrowRight className="size-4" /></span>
            </a>
          ))}
        </div>
      </SiteSection>

      <SiteSection eyebrow="Questions" title="Before you subscribe"><Faq items={faqFor(restaurant)} /></SiteSection>

      <ClosingCta title="Ready for your next service." text={`Restaurant POS is live: Basic at ₹${restaurant[0]?.price ?? 299} and Pro at ₹${restaurant[1]?.price ?? 699} a month per outlet, with two months free on yearly payment. The XTSY team sets up your outlet.`} href="#plans" label="See the plans" />
    </SiteShell>
  );
}
