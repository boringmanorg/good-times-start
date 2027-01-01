import { tm } from "@/lib/tm";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useHydrated, useRouterState } from "@tanstack/react-router";
import { needsAnswer, onConsentChange, readChoice, saveChoices, type Purpose } from "@/lib/consent";

const PURPOSES: Purpose[] = ["analytics", "advertising"];
const BUTTON = "rounded-full border border-input px-5 py-3 text-sm font-bold focus-visible:outline-2 focus-visible:outline-primary";

export default function WebsiteConsent() {
  const hydrated = useHydrated();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [advertising, setAdvertising] = useState(false);
  const [gpc, setGpc] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const policy = pathname === "/privacy";

  useEffect(() => {
    let active = true;
    setAnalytics(readChoice("analytics") === "granted");
    setAdvertising(readChoice("advertising") === "granted");
    setGpc((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true);
    void needsAnswer(PURPOSES).then((needed) => { if (active && needed) setOpen(true); });
    const unsubscribe = onConsentChange(() => {
      setAnalytics(readChoice("analytics") === "granted");
      setAdvertising(readChoice("advertising") === "granted");
    });
    return () => { active = false; unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!open || !panel.current) return;
    const node = panel.current;
    if (policy) {
      const previous = document.body.style.paddingBottom;
      const resize = () => { document.body.style.paddingBottom = `${node.getBoundingClientRect().height + 24}px`; };
      const observer = new ResizeObserver(resize); observer.observe(node); resize();
      return () => { observer.disconnect(); document.body.style.paddingBottom = previous; };
    }
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    const siblings = Array.from(document.body.children).filter((el) => el !== node.parentElement && el instanceof HTMLElement) as HTMLElement[];
    const oldInert = siblings.map((el) => el.inert);
    siblings.forEach((el) => { el.inert = true; });
    document.body.style.overflow = "hidden";
    node.querySelector<HTMLElement>("button")?.focus();
    const keys = (event: KeyboardEvent) => {
      if (event.key === "Escape") event.preventDefault();
      if (event.key !== "Tab") return;
      const items = Array.from(node.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled])'));
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", keys);
    return () => {
      siblings.forEach((el, i) => { el.inert = oldInert[i] ?? false; });
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", keys);
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, [open, policy, settings]);

  const save = (a: boolean, ad: boolean) => {
    saveChoices({ analytics: a ? "granted" : "denied", advertising: ad ? "granted" : "denied" });
    setOpen(false); setSettings(false);
  };
  if (!hydrated) return null;
  if (!open) return <button type="button" className="theme-xtsy site-deco block w-full bg-[#14151F] py-3 text-sm text-[#F7F1E3]/75 underline" onClick={() => {
    setGpc((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true);
    setAnalytics(readChoice("analytics") === "granted"); setAdvertising(readChoice("advertising") === "granted");
    setSettings(true); setOpen(true);
  }}>Cookie settings</button>;
  return createPortal(
    <div className={policy ? "theme-xtsy site-deco fixed inset-x-0 bottom-0 z-[100] px-3 pb-3" : "theme-xtsy site-deco fixed inset-0 z-[100] flex items-center justify-center bg-foreground/60 p-3"}>
      <div ref={panel} role={policy ? "region" : "dialog"} aria-modal={policy ? undefined : true} aria-labelledby="website-consent-title" className="mx-auto max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-2xl border-2 border-[#D8AE55] bg-background p-6 text-foreground shadow-xl">
        <h2 id="website-consent-title" className="font-brand text-3xl">{tm(settings ? "Cookie settings" : "Your privacy choices")}</h2>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">We count visits without identifying you. If you accept, we also measure clicks. Optional analytics and advertising cookies help us understand website use and measure our advertising. This helps us improve the site and measure our advertising.</p>
        <a href="/privacy" className="mt-2 inline-block text-sm font-semibold text-primary underline">Read our privacy policy</a>
        {settings ? <div className="mt-5 space-y-4 text-sm">
          <div><strong>Necessary</strong><p className="text-muted-foreground">Always on for site operation and remembering your choices.</p></div>
          <label className="flex items-start justify-between gap-4"><span><strong>Analytics</strong><span className="block text-muted-foreground">Provided by Lovable and Google.</span></span><input type="checkbox" role="switch" aria-label="Analytics" checked={analytics} disabled={gpc} onChange={(e) => setAnalytics(e.target.checked)} className="mt-1 size-5 accent-primary" /></label>
          <label className="flex items-start justify-between gap-4"><span><strong>Advertising</strong><span className="block text-muted-foreground">Provided by Google.</span></span><input type="checkbox" role="switch" aria-label="Advertising" checked={advertising} disabled={gpc} onChange={(e) => setAdvertising(e.target.checked)} className="mt-1 size-5 accent-primary" /></label>
          {gpc ? <p>Your browser’s privacy signal applies. Optional tracking stays off.</p> : null}
          <button className={`${BUTTON} w-full`} onClick={() => save(analytics, advertising)}>Save choices</button>
        </div> : <>
          <div className="mt-5 grid grid-cols-2 gap-3"><button className={BUTTON} onClick={() => save(false, false)}>Reject all</button><button className={BUTTON} onClick={() => save(true, true)}>Accept all</button></div>
          <button className="mt-3 w-full py-2 text-sm font-semibold underline" onClick={() => setSettings(true)}>Cookie settings</button>
        </>}
      </div>
    </div>, document.body,
  );
}