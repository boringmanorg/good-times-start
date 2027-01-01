import { tm } from "@/lib/tm";
import type { ReactNode } from "react";
import { useLocation } from "@tanstack/react-router";
import { ContextLinks } from "./ContextLinks";
import { DecoRule } from "./DecoArt";
import { SiteShell } from "./SiteChrome";
import { ShareBar } from "./SpreadBlocks";

/*
 * The frame for the website's guides and tools (SEO/AEO plan, 10 Dec 2026): eyebrow, one H1, who
 * wrote it and when it was last checked, a short answer first (what answer engines lift), the body,
 * related links and sources. Plain reading page in the Art Deco look.
 */
export function GuidePage({ eyebrow, title, checked, answer, children, related, sources, note = "This page explains the rules in plain words; it is not tax advice. Check your own case with your CA.", byline = "By the XTSY POS team" }: {
  eyebrow: string;
  title: string;
  /** "10 December 2026" */
  checked: string;
  answer: ReactNode;
  children: ReactNode;
  related?: { href: string; label: string }[];
  sources?: { href: string; label: string }[];
  /** Closing line under the sources. */
  note?: string;
  byline?: string;
}) {
  const path = useLocation({ select: (l) => l.pathname.replace(/\/$/, "") });
  return (
    <SiteShell>
      <article className="mx-auto max-w-3xl px-4 py-12">
        <p className="xt-eyebrow text-primary">{eyebrow}</p>
        <h1 className="mt-1 text-[2.3rem] leading-[1.08] md:text-5xl">{tm(title)}</h1>
        <DecoRule className="mt-5" />
        <p className="mt-3 text-sm text-muted-foreground">{byline} · Last checked {checked}</p>
        <div className="mt-8 rounded-2xl border-l-4 border-primary bg-white p-5 text-lg leading-relaxed text-[#14151F]">{answer}</div>
        <div className="guide mt-10 max-w-[68ch] space-y-4 leading-relaxed text-[#14151F]/85 [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mt-10 [&_h2]:text-[1.75rem] [&_h2]:leading-[1.12] [&_h2]:text-foreground [&_h3]:mt-6 [&_h3]:font-bold [&_h3]:text-foreground [&_li]:ml-5 [&_li]:list-disc [&_ol>li]:list-decimal [&_ul]:space-y-2 [&_table]:w-full [&_table]:text-sm [&_td]:border-b [&_td]:border-[#14151F]/10 [&_td]:py-2 [&_td]:pr-3 [&_th]:border-b-2 [&_th]:border-[#14151F]/20 [&_th]:py-2 [&_th]:pr-3 [&_th]:text-left">
          {children}
        </div>
        <ContextLinks path={path} className="mt-10" />
        <div className="mt-10"><ShareBar text={title} /></div>
        {related?.length ? (
          <nav aria-label="Related" className="mt-12 rounded-2xl bg-white p-5">
            <p className="text-sm font-bold">Related</p>
            <ul className="mt-2 space-y-1.5 text-sm">{related.map((r) => <li key={r.href}><a href={r.href} className="text-primary underline underline-offset-4">{r.label}</a></li>)}</ul>
          </nav>
        ) : null}
        {sources?.length ? (
          <section className="mt-8 text-sm text-muted-foreground">
            <p className="font-bold text-foreground">Sources</p>
            <ul className="mt-2 space-y-1">{sources.map((s) => <li key={s.href}><a href={s.href} rel="noopener" className="underline underline-offset-4">{s.label}</a></li>)}</ul>
            <p className="mt-3">{note}</p>
          </section>
        ) : null}
      </article>
    </SiteShell>
  );
}
