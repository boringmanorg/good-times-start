import { INSTAGRAM_URL } from "@/lib/site-schema";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Menu, X } from "lucide-react";
import { OUTLET_TYPES, PLAN_FIT_NAME, type PlanFit } from "@/lib/outlet-pages";
import { RENEW_GUIDE_PATH } from "@/lib/switch-pages";

/*
 * Restaurant POS is the only product on the website (owner, 11 Dec 2026). The header's "POS model"
 * menu lists it by outlet type, grouped by the plan that suits each; no other model is named
 * anywhere, coming-soon notes included.
 */
const SITE_LINKS = [
  { href: "/restaurant-pos", label: "Restaurant POS" },
  { href: "/#plans", label: "Pricing" },
  { href: RENEW_GUIDE_PATH, label: "Switching POS?" },
  { href: "/blogs", label: "Blogs" },
];
const NAV_LINKS = SITE_LINKS.slice(1);
const GROUPS: PlanFit[] = ["basic", "pro"];
import { cn } from "@/lib/utils";
import { PUBLIC_PLANS } from "@/lib/plans";

/** Lowest Restaurant POS price, from the standby copy of the catalogue (kept in step by plans.test). */
const FROM_PRICE = Math.min(...PUBLIC_PLANS.map((p) => p.price ?? Infinity));
import logo from "@/assets/logo-mark.png";

/*
 * The website's frame in the xtsy.one look: ink announcement bar, cream sticky header, a ticker,
 * an ink closing band and a link-cluster footer. Colours come from .theme-xtsy (cream #FAF7F2,
 * ink #1F2230, crimson #A12444); headings are Staatliches, body Manrope.
 */

export function SiteShell({ children, enquireHref = "/#plans" }: { children: ReactNode; enquireHref?: string }) {
  return (
    <div className="theme-xtsy min-h-screen bg-background text-foreground">
      <AnnouncementBar />
      <SiteHeader enquireHref={enquireHref} />
      <main id="top">{children}</main>
      <SiteFooter />
    </div>
  );
}

function AnnouncementBar() {
  return (
    <div className="bg-[#1F2230] px-4 py-2 text-center text-xs font-semibold text-[#FAF7F2] sm:text-[13px]">
      <span>Restaurant POS from ₹{FROM_PRICE.toLocaleString("en-IN")} a month</span><span className="mx-2 hidden opacity-50 sm:inline" aria-hidden="true">·</span>
      <span className="hidden sm:inline">Support 7 days a week</span>
    </div>
  );
}

function SiteHeader({ enquireHref }: { enquireHref: string }) {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-30 border-b border-[#1F2230]/10 bg-[#FAF7F2]/95 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <Link to="/" className="flex items-center gap-2.5">
          <img src={logo} alt="" width={34} height={34} className="rounded-[9px]" />
          <span><span className="font-brand block text-[24px] leading-none">XTSY POS</span><span className="block text-[10.5px] font-bold text-primary">POS by XTSY™</span></span>
        </Link>
        <nav className="hidden items-center gap-6 text-sm font-semibold lg:flex" aria-label="Website">
          <ModelMenu />
          {NAV_LINKS.map((l) => <a key={l.href} href={l.href} className="hover:text-primary">{l.label}</a>)}
        </nav>
        <div className="flex items-center gap-2">
          <a href={enquireHref} className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-full bg-primary px-4 text-xs font-extrabold leading-none text-primary-foreground hover:opacity-90 sm:text-sm"><span className="sm:hidden">Plans</span><span className="hidden sm:inline">See the plans</span></a>
          <button type="button" className="grid size-10 place-items-center rounded-full ring-1 ring-[#1F2230]/15 lg:hidden" aria-expanded={open} aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen((v) => !v)}>
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>
      {open ? (
        <nav className="max-h-[calc(100dvh-8rem)] overflow-y-auto border-t border-[#1F2230]/10 px-4 pb-4 lg:hidden" aria-label="Website">
          <details className="group border-b border-[#1F2230]/10">
            <summary className="flex cursor-pointer list-none items-center justify-between py-3 font-semibold">POS model<ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" /></summary>
            <div className="pb-3">
              <a href="/restaurant-pos" className="block py-2 font-bold text-primary" onClick={() => setOpen(false)}>Restaurant POS: every feature</a>
              {GROUPS.map((g) => (
                <div key={g} className="mt-2">
                  <p className="xt-eyebrow text-[11px] text-muted-foreground">{PLAN_FIT_NAME[g]} plan suits</p>
                  {OUTLET_TYPES.filter((t) => t.plan === g).map((t) => <a key={t.path} href={t.path} className="block py-2 pl-2" onClick={() => setOpen(false)}>{t.name}</a>)}
                </div>
              ))}
            </div>
          </details>
          {NAV_LINKS.map((l) => <a key={l.href} href={l.href} className="block border-b border-[#1F2230]/10 py-3 font-semibold last:border-b-0" onClick={() => setOpen(false)}>{l.label}</a>)}
        </nav>
      ) : null}
    </header>
  );
}

/** "POS model": Restaurant POS by outlet type, grouped by the plan that suits it. Opens on hover or click; Escape and outside clicks close it. */
function ModelMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const onDown = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); };
  }, [open]);
  const hover = (v: boolean) => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(v), v ? 60 : 160); };
  return (
    <div ref={ref} className="relative" onPointerEnter={(e) => { if (e.pointerType === "mouse") hover(true); }} onPointerLeave={(e) => { if (e.pointerType === "mouse") hover(false); }}>
      <button type="button" aria-expanded={open} aria-controls="pos-model-menu" onClick={() => setOpen((v) => !v)} className="inline-flex items-center gap-1 hover:text-primary">
        POS model<ChevronDown className={cn("size-4 transition-transform duration-200", open && "rotate-180")} aria-hidden="true" />
      </button>
      <div id="pos-model-menu" className={cn("absolute left-1/2 top-full z-40 w-[40rem] -translate-x-1/2 pt-3 transition duration-200 ease-out motion-reduce:transition-none", open ? "visible translate-y-0 opacity-100" : "invisible -translate-y-1 opacity-0")}>
        <div className="rounded-3xl bg-white p-5 text-[#1F2230] shadow-[0_30px_60px_-30px_rgba(31,34,48,0.55)] ring-1 ring-[#1F2230]/10">
          <a href="/restaurant-pos" className="flex items-baseline justify-between rounded-2xl bg-[#F1EBE1] px-4 py-3 hover:bg-[#e9e0d2]" onClick={() => setOpen(false)}>
            <span className="font-brand text-2xl leading-none">Restaurant POS</span><span className="text-xs font-semibold text-primary">Every feature, demos and plans</span>
          </a>
          <div className="mt-4 grid grid-cols-2 gap-5">
            {GROUPS.map((g) => (
              <div key={g}>
                <p className="xt-eyebrow text-[11px] text-primary">{PLAN_FIT_NAME[g]} plan suits</p>
                <ul className="mt-2 space-y-1">
                  {OUTLET_TYPES.filter((t) => t.plan === g).map((t) => (
                    <li key={t.path}><a href={t.path} className="block rounded-xl px-2 py-1.5 hover:bg-[#F1EBE1]" onClick={() => setOpen(false)}>
                      <span className="block font-bold">{t.name}</span><span className="block text-xs font-normal text-muted-foreground">{t.line}</span>
                    </a></li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** A slow strip of short words, as on xtsy.one. Stops for reduced motion. */
export function Ticker({ words }: { words: string[] }) {
  const line = words.join("  ·  ");
  return (
    <div className="overflow-hidden border-y border-[#1F2230]/10 bg-[#F1EBE1] py-3 text-sm font-bold" role="img" aria-label={words.join(", ")}>
      <div className="xt-ticker flex w-max gap-8 whitespace-nowrap motion-reduce:animate-none" aria-hidden="true" data-nosnippet="">
        <span>{line}  ·</span><span>{line}  ·</span>
      </div>
    </div>
  );
}

export function SiteSection({ id, eyebrow, title, intro, children, tone = "plain" }: { id?: string; eyebrow?: string; title: string; intro?: string | undefined; children: ReactNode; tone?: "plain" | "sand" | "ink" }) {
  return (
    <section id={id} className={cn("scroll-mt-24 px-4 py-16 md:py-24", tone === "sand" && "bg-[#F1EBE1]", tone === "ink" && "bg-[#1F2230] text-[#FAF7F2]")}>
      <div className="mx-auto max-w-6xl">
        {eyebrow ? <p className={cn("xt-eyebrow", tone === "ink" ? "text-[#E8B4C0]" : "text-primary")}>{eyebrow}</p> : null}
        <h2 className="mt-1 text-[2.4rem] leading-[0.95] md:text-6xl">{title}</h2>
        {intro ? <p className={cn("mt-4 max-w-[60ch]", tone === "ink" ? "text-[#FAF7F2]/75" : "text-muted-foreground")}>{intro}</p> : null}
        <div className="mt-10">{children}</div>
      </div>
    </section>
  );
}

/** The ink band before the footer. */
export function ClosingCta({ title, text, href, label }: { title: string; text: string; href: string; label: string }) {
  return (
    <section className="bg-[#1F2230] px-4 py-16 text-[#FAF7F2] md:py-20">
      <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="text-[2.6rem] leading-[0.95] md:text-6xl">{title}</h2>
          <p className="mt-3 max-w-[48ch] text-[#FAF7F2]/75">{text}</p>
        </div>
        <a href={href} className="inline-flex min-h-12 shrink-0 items-center rounded-full bg-primary px-7 font-extrabold text-primary-foreground hover:opacity-90">{label}</a>
      </div>
    </section>
  );
}

function SiteFooter() {
  return (
    <footer className="border-t border-[#1F2230]/10 bg-[#FAF7F2]">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 text-sm sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <p className="font-brand text-3xl leading-none">XTSY POS</p>
          <p className="mt-2 font-bold text-primary">Bill. Serve. Repeat.</p>
          <p className="mt-4 text-muted-foreground">XTSY Ventures Private Limited</p>
          <p className="mt-1"><a href="mailto:admin@xtsy.one" className="font-semibold text-primary hover:underline">admin@xtsy.one</a></p>
        </div>
        <div>
          <p className="font-bold">Restaurant POS</p>
          <ul className="mt-3 space-y-2 text-muted-foreground">
            {SITE_LINKS.map((l) => <li key={l.href}><a href={l.href} className="hover:text-foreground">{l.label}</a></li>)}
            <li><a href="/integration-free-restaurant-pos" className="hover:text-foreground">Integration-free restaurant POS</a></li>
            <li><a href="/restaurant-management-software" className="hover:text-foreground">Restaurant management software</a></li>
            <li><a href="/restaurant-billing-software" className="hover:text-foreground">Restaurant billing software</a></li>
            <li><a href="/restaurant-billing-app" className="hover:text-foreground">Restaurant billing app</a></li>
            <li><a href="/cafe-pos" className="hover:text-foreground">Café POS</a></li>
            <li><a href="/guides/best-restaurant-pos-india" className="hover:text-foreground">Best restaurant billing software in India</a></li>
            {OUTLET_TYPES.map((t) => <li key={t.path}><a href={t.path} className="hover:text-foreground">{t.name}</a></li>)}
          </ul>
        </div>
        <div>
          <p className="font-bold">XTSY</p>
          <ul className="mt-3 space-y-2 text-muted-foreground">
            <li><Link to="/about/{-$sub}" className="hover:text-foreground">About XTSY POS</Link></li>
            <li><Link to="/tab-bistro/{-$sub}" className="hover:text-foreground">TAB Bistro by XTSY</Link></li>
            <li><a href={INSTAGRAM_URL} target="_blank" rel="me noreferrer" className="hover:text-foreground">Instagram @posbyxtsy</a></li>
          </ul>
        </div>
        <div>
          <p className="font-bold">Help</p>
          <ul className="mt-3 space-y-2 text-muted-foreground">
            <li><a href="/guides/restaurant-billing-software-price-india" className="hover:text-foreground">Billing software prices in India</a></li>
            <li><a href="/guides/what-is-a-kot" className="hover:text-foreground">What is a KOT?</a></li>
            <li><Link to="/tools/food-cost-calculator/{-$sub}" className="hover:text-foreground">Food cost calculator</Link></li>
            <li><Link to="/guides/gst-on-restaurant-bills/{-$sub}" className="hover:text-foreground">GST on restaurant bills</Link></li>
            <li><a href={RENEW_GUIDE_PATH} className="hover:text-foreground">Before you renew your POS</a></li>
            <li><Link to="/privacy/{-$sub}" className="hover:text-foreground">Privacy</Link></li>
            <li><Link to="/terms/{-$sub}" className="hover:text-foreground">Terms of service</Link></li>
            <li><Link to="/refunds/{-$sub}" className="hover:text-foreground">Refunds and cancellation</Link></li>
            <li><Link to="/trust/{-$sub}" className="hover:text-foreground">Trust and security</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-[#1F2230]/10 px-4 py-5 text-center text-xs text-muted-foreground">© {new Date().getFullYear()} XTSY Ventures Private Limited · Made with <span role="img" aria-label="love" className="text-[#ff375f]">❤️</span> by XTSY</div>
    </footer>
  );
}
