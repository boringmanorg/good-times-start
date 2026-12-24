import { zoneOf } from "./site-boundary";
import { applySignals, canTrack, onConsentChange } from "./consent";

export const GTM_CONTAINER_ID = "GTM-NRMG4NHM";
export const GA4_MEASUREMENT_ID = "G-LM9XMYZ4LH";
const SCRIPT_ID = "xtsy-website-gtm";

export function gtmAllowed(pathname: string, search = ""): boolean {
  return zoneOf(pathname, search) === "website";
}

/** Website only: no staff identity, orders, customer fields or custom events are sent here. */
export function installWebsiteGtm(): void {
  if (!gtmAllowed(window.location.pathname, window.location.search)) return;
  if (document.getElementById(SCRIPT_ID)) return;
  const target = window as Window & { dataLayer?: unknown[] };
  target.dataLayer ??= [];
  // Fallback for tests or pages without the pre-hydration defaults script.
  const consentWindow = window as Window & { gtag?: (...args: unknown[]) => void };
  function consentDefault(..._args: unknown[]) {
    target.dataLayer!.push(arguments);
  }
  if (!consentWindow.gtag) {
    consentWindow.gtag = consentDefault;
    consentDefault("consent", "default", {
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
  }
  target.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
  // GTM supplies the Google tag runtime; this config adds the GA4 destination without a second tag script.
  consentWindow.gtag?.("js", new Date());
  consentWindow.gtag?.("config", GA4_MEASUREMENT_ID);
  const script = document.createElement("script");
  script.id = SCRIPT_ID;
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtm.js?id=${GTM_CONTAINER_ID}`;
  document.head.appendChild(script);
}

/** Runs once the page has loaded and the browser is idle (3 s at most), so Google's 145 KB tag never competes with the page itself. */
export function afterPageLoad(run: () => void): () => void {
  let cancelled = false;
  const go = () => { if (!cancelled) run(); };
  const idle = () => {
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(go, { timeout: 3000 });
    else window.setTimeout(go, 1500);
  };
  if (document.readyState === "complete") idle();
  else window.addEventListener("load", idle, { once: true });
  return () => { cancelled = true; window.removeEventListener("load", idle); };
}

/** Restore each purpose independently, including region defaults and browser privacy signals. */
export function startWebsiteConsent(): () => void {
  let stopped = false;
  const refresh = async () => {
    for (const purpose of ["analytics", "advertising"] as const) {
      const allowed = await canTrack(purpose);
      if (stopped || !gtmAllowed(window.location.pathname, window.location.search)) return;
      applySignals(purpose, allowed ? "granted" : "denied");
    }
  };
  void refresh();
  const unsubscribe = onConsentChange(() => { void refresh(); });
  return () => { stopped = true; unsubscribe(); };
}