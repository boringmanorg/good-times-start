import { tm } from "@/lib/tm";
import type { ReactNode } from "react";
import { DecoRule } from "./DecoArt";
import { SiteShell } from "./SiteChrome";

/** The frame for XTSY POS's policy pages: a plain reading page inside the website's Art Deco look. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <SiteShell>
      <div className="mx-auto max-w-3xl px-4 py-12">
        <p className="xt-eyebrow text-primary">Policies</p>
        <h1 className="mt-1 text-[2.3rem] leading-[1.08] md:text-5xl">{tm(title)}</h1>
        <DecoRule className="mt-5" />
        <p className="mt-3 text-sm text-muted-foreground">Last updated {updated}. XTSY Ventures Private Limited.</p>
        <div className="legal mt-10 max-w-[68ch] space-y-4 leading-relaxed text-[#14151F]/85 [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mt-10 [&_h2]:text-2xl [&_h2]:leading-[1.15] [&_h2]:text-foreground [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-2">
          {children}
        </div>
        <p className="mt-14 border-t border-[#14151F]/10 pt-6 text-sm text-muted-foreground">Questions about this page: <a href="mailto:admin@xtsy.one" className="font-semibold text-primary underline underline-offset-4">admin@xtsy.one</a></p>
      </div>
    </SiteShell>
  );
}
