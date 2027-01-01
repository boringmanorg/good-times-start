import { tm } from "@/lib/tm";
import { createFileRoute } from "@tanstack/react-router";
import { BlogCard } from "@/components/site/BlogCard";
import { ContextLinks } from "@/components/site/ContextLinks";
import { ShareBar } from "@/components/site/SpreadBlocks";
import { ClosingCta, SiteShell } from "@/components/site/SiteChrome";
import { BLOG_LINKS, BLOG_TOPICS, DIRECT_STEPS } from "@/lib/blog-links";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";
import { lastModified, updatedText } from "@/lib/sitemap-data";

/* Outside reading on selling direct (owner, 25 Dec 2026). Links only; tone rules are in blog-links.ts. */
const TITLE = "Selling direct, without relying on Swiggy and Zomato";

export const Route = createFileRoute("/blogs/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => pageHead({ path: "/blogs", title: TITLE, description: "Reading for restaurant owners in India: taking orders direct, keeping regular guests, what a Swiggy or Zomato order costs, and the apps' own side.", type: "Article", modified: lastModified("/blogs") }),
  component: Blogs,
});

function Blogs() {
  return (
    <SiteShell>
      <div className="mx-auto max-w-6xl px-4 py-12 md:py-16">
        <p className="xt-eyebrow text-primary">Blogs</p>
        <h1 className="mt-1 max-w-[18ch] text-[2.3rem] leading-[1.06] md:text-6xl">Sell direct. Rely less on Swiggy and Zomato.</h1>
        <p className="mt-5 max-w-[60ch] text-lg text-muted-foreground">{BLOG_LINKS.length} articles for restaurant owners, from newspapers, trade magazines and independent writers. Whether you use the apps or not, orders on your own name are yours to keep.</p>
        <p className="mt-3 text-sm text-muted-foreground">Updated {updatedText("/blogs")} · Picked by the XTSY POS team</p>
        <nav aria-label="Topics" className="mt-8 flex flex-wrap gap-2">
          {BLOG_TOPICS.map((t) => <a key={t.id} href={`#${t.id}`} className="inline-flex min-h-11 items-center rounded-full bg-white px-4 text-sm font-bold ring-1 ring-[#14151F]/15 hover:text-primary">{t.title}</a>)}
        </nav>
        <section aria-labelledby="start" className="mt-12 rounded-3xl bg-[#14151F] p-6 text-[#F7F1E3] md:p-8">
          <h2 id="start" className="text-3xl leading-none md:text-4xl">Start selling direct in four steps</h2>
          <ol className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {DIRECT_STEPS.map((s, i) => (
              <li key={s.title}><span className="font-brand text-4xl leading-none text-[#D8AE55]" aria-hidden="true">{i + 1}</span><p className="mt-2 font-extrabold">{s.title}</p><p className="mt-1 text-sm text-[#F7F1E3]/75">{s.text}</p></li>
            ))}
          </ol>
          <a href="/#plans" className="mt-6 inline-flex min-h-11 items-center rounded-full bg-primary px-6 text-sm font-extrabold text-primary-foreground hover:opacity-90">See the Pro plan</a>
        </section>
        {BLOG_TOPICS.map((t) => (
          <section key={t.id} id={t.id} className="scroll-mt-24 pt-14">
            <h2 className="text-3xl leading-[1.1] md:text-4xl">{tm(t.title)}</h2>
            <p className="mt-2 max-w-[60ch] text-muted-foreground">{t.intro}</p>
            <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {BLOG_LINKS.filter((b) => b.topic === t.id).map((b) => <li key={b.url}><BlogCard blog={b} /></li>)}
            </ul>
          </section>
        ))}
        <section aria-labelledby="fair" className="mt-14 rounded-3xl bg-white p-6 text-[#14151F] ring-1 ring-[#14151F]/10 md:p-8">
          <h2 id="fair" className="text-[1.75rem] leading-[1.12]">A fair word on the food apps</h2>
          <div className="mt-4 grid gap-6 text-sm leading-relaxed text-[#14151F]/85 md:grid-cols-2">
            <div>
              <p className="font-bold text-[#14151F]">You don't have to choose one</p>
              <p className="mt-1">Swiggy and Zomato help new guests find you, and they handle delivery. Many restaurants keep them for that and invite regular guests to order direct. You can do the same with XTSY POS: it doesn't connect to the apps, so their orders stay on the app's own tablet while XTSY POS runs the rest.</p>
            </div>
            <div>
              <p className="font-bold text-[#14151F]">How we choose these articles</p>
              <p className="mt-1">The views belong to their writers, not to XTSY, and costs differ from one restaurant to the next. We include the apps' side, and we are not connected with Swiggy, Zomato or these publishers. We do sell our own QR ordering. Seen a mistake? Write to <a href="mailto:admin@xtsy.one" className="text-primary underline underline-offset-4">admin@xtsy.one</a> and we'll correct it.</p>
            </div>
          </div>
        </section>
        <ContextLinks path="/blogs" className="mt-8 ring-1 ring-[#14151F]/10" />
        <div className="mt-8"><ShareBar path="/blogs" text={TITLE} /></div>
      </div>
      <ClosingCta title="Take orders on your own name." text="Pro includes your own QR ordering for dine-in, takeaway and delivery, paid straight to you, with no commission to XTSY." href="/integration-free-restaurant-pos" label="See how it works" />
    </SiteShell>
  );
}
