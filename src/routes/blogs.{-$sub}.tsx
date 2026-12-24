import { createFileRoute } from "@tanstack/react-router";
import { BlogCard } from "@/components/site/BlogCard";
import { ShareBar } from "@/components/site/SpreadBlocks";
import { ClosingCta, SiteShell } from "@/components/site/SiteChrome";
import { BLOG_LINKS, BLOG_TOPICS } from "@/lib/blog-links";
import { pageHead } from "@/lib/site-head";
import { SILENT_PARAMS } from "@/lib/silent-route";
import { lastModified, updatedText } from "@/lib/sitemap-data";

/* Outside reading on selling without Swiggy and Zomato (owner, 25 Dec 2026). Links only. */
const TITLE = "Why restaurants skip Swiggy and Zomato: 30+ articles";

export const Route = createFileRoute("/blogs/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => pageHead({ path: "/blogs", title: TITLE, description: "News and blogs on why Indian restaurants cut back on Swiggy and Zomato: commission, ads, guest data, the competition case, and taking orders direct.", type: "Article", modified: lastModified("/blogs") }),
  component: Blogs,
});

function Blogs() {
  return (
    <SiteShell>
      <div className="mx-auto max-w-6xl px-4 py-12 md:py-16">
        <p className="xt-eyebrow text-primary">Blogs</p>
        <h1 className="mt-1 max-w-[16ch] text-5xl leading-[0.95] md:text-7xl">Why restaurants skip Swiggy and Zomato</h1>
        <p className="mt-5 max-w-[60ch] text-lg text-muted-foreground">{BLOG_LINKS.length} articles from newspapers, trade sites, bloggers and the competition regulator. Each one opens on its publisher's own site.</p>
        <p className="mt-3 text-sm text-muted-foreground">Updated {updatedText("/blogs")} · Picked by the XTSY POS team</p>
        <nav aria-label="Topics" className="mt-8 flex flex-wrap gap-2">
          {BLOG_TOPICS.map((t) => <a key={t.id} href={`#${t.id}`} className="inline-flex min-h-11 items-center rounded-full bg-white px-4 text-sm font-bold ring-1 ring-[#1F2230]/15 hover:text-primary">{t.title}</a>)}
        </nav>
        {BLOG_TOPICS.map((t) => (
          <section key={t.id} id={t.id} className="scroll-mt-24 pt-14">
            <h2 className="text-4xl leading-none md:text-5xl">{t.title}</h2>
            <p className="mt-2 max-w-[60ch] text-muted-foreground">{t.intro}</p>
            <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {BLOG_LINKS.filter((b) => b.topic === t.id).map((b) => <li key={b.url}><BlogCard blog={b} /></li>)}
            </ul>
          </section>
        ))}
        <div className="mt-14 rounded-2xl border-l-4 border-primary bg-white p-5 text-sm leading-relaxed text-[#1F2230]/85">
          <p className="font-bold text-[#1F2230]">Before you decide</p>
          <p className="mt-1 max-w-[75ch]">Many of these report what owners or associations say, and Swiggy and Zomato have disputed some of it. Several also point out that the apps help new guests find you. XTSY has no link with these publishers, and XTSY POS sells its own QR ordering, so read them with that in mind.</p>
        </div>
        <div className="mt-8"><ShareBar path="/blogs" text={TITLE} /></div>
      </div>
      <ClosingCta title="Take orders on your own name." text="Pro includes your own QR ordering for dine-in, takeaway and delivery, paid straight to you, with no commission to XTSY." href="/integration-free-restaurant-pos" label="See how it works" />
    </SiteShell>
  );
}
