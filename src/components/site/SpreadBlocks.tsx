import { useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { Copy, Gift, MessageCircle, Share } from "lucide-react";
import { DEMOS } from "@/lib/site-content";
import { demoStillUrl } from "@/lib/site-media";
import { glimpsesFor, referralLink, REFERRAL, shareLinks } from "@/lib/site-share";

/** "Share this page": WhatsApp first (where restaurant owners talk), then the phone's own share sheet. */
export function ShareBar({ path, text }: { path?: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const here = useRouterState({ select: (s) => s.location.pathname });
  const links = shareLinks(path ?? here, text);
  const url = decodeURIComponent(links.linkedin.split("url=")[1] ?? "");
  const native = async () => {
    try {
      if (navigator.share) await navigator.share({ title: text, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      }
    } catch {
      /* closed */
    }
  };
  const btn =
    "inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold ring-1 ring-[#1F2230]/15 hover:bg-white";
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Share this page">
      <span className="mr-1 text-sm font-bold">Share with a restaurant owner:</span>
      <a
        href={links.whatsapp}
        target="_blank"
        rel="noopener noreferrer"
        className={`${btn} bg-[#0f7a40] text-white ring-0 hover:bg-[#0c6635]`}
      >
        <MessageCircle className="size-4" />
        WhatsApp
      </a>
      <a href={links.linkedin} target="_blank" rel="noopener noreferrer" className={btn}>
        LinkedIn
      </a>
      <a href={links.facebook} target="_blank" rel="noopener noreferrer" className={btn}>
        Facebook
      </a>
      <a href={links.x} target="_blank" rel="noopener noreferrer" className={btn}>
        X
      </a>
      <button type="button" onClick={() => void native()} className={btn}>
        {copied ? <Copy className="size-4" /> : <Share className="size-4" />}
        {copied ? "Link copied" : "More"}
      </button>
    </div>
  );
}

/** Stills from the recorded demos of the live software, chosen for the page. */
export function ScreenGlimpses({ path }: { path: string }) {
  const shots = glimpsesFor(path)
    .map((id) => DEMOS.find((d) => d.id === id))
    .filter((d) => d !== undefined);
  return (
    <div>
      <h2 className="font-sans text-2xl font-extrabold normal-case">A glimpse of the screens</h2>
      <p className="mt-1 text-sm text-[#1F2230]/70">
        Stills from recordings of the live software. Owner screens show sample figures.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shots.map((d) => (
          <figure
            key={d.id}
            className="overflow-hidden rounded-2xl bg-white ring-1 ring-[#1F2230]/10"
          >
            <img
              src={demoStillUrl(d.id, true)}
              width={640}
              height={360}
              alt={`${d.app}: ${d.title}`}
              loading="lazy"
              decoding="async"
              className="aspect-video w-full bg-[#1F2230]/5 object-cover object-top"
            />
            <figcaption className="p-3 text-sm">
              <span className="font-bold">{d.title}</span>
              <span className="block text-xs text-[#1F2230]/65">{d.app}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      <p className="mt-3 text-sm">
        <a
          href="/restaurant-pos#demos"
          className="font-bold text-primary underline underline-offset-4"
        >
          Watch the demos
        </a>
      </p>
    </div>
  );
}

/** Refer an outlet: both get a month free (honoured by hand by the XTSY team). */
export function ReferralOffer() {
  return (
    <div className="grid gap-6 rounded-2xl bg-white p-6 text-[#1F2230] md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
      <div>
        <p className="flex items-center gap-2 text-sm font-bold text-primary">
          <Gift className="size-4" />
          Refer an outlet
        </p>
        <p className="mt-1 text-2xl font-extrabold">
          You both get {REFERRAL.freeMonths} month free
        </p>
        <ul className="mt-3 space-y-1.5 text-sm text-[#1F2230]/80">
          {REFERRAL.terms.map((t) => (
            <li key={t}>· {t}</li>
          ))}
        </ul>
      </div>
      <a
        href={referralLink()}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-6 font-extrabold text-primary-foreground hover:opacity-90"
      >
        <MessageCircle className="size-4" />
        Refer on WhatsApp
      </a>
    </div>
  );
}
