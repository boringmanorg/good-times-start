/**
 * Website analytics from the browser (owner, 10 Dec 2026). Mounted only by the website's own frames
 * (SiteShell, the TAB Bistro layout), never by the software, so app screens, the launch splash and
 * staff activity are not counted. The server checks the page and host again before anything is kept.
 */
import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import type { SiteEvent } from "./site-analytics-logic";

function send(event: SiteEvent, path: string, meta?: Record<string, string | number>) {
  if (typeof window === "undefined") return;
  // An installed XTSY POS app that happens to open a website page is still the software.
  if (window.matchMedia?.("(display-mode: standalone)").matches) return;
  void import("./site-analytics.functions")
    .then(({ recordSiteHit }) => recordSiteHit({ data: { path, referrer: event === "pageview" ? document.referrer : "", event, ...(meta ? { meta } : {}) } }))
    .catch(() => undefined);
}

/** Counts one page view each time the website address changes. */
export function usePageviews(): void {
  const path = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => { send("pageview", path); }, [path]);
}

/** Choose plan clicks, WhatsApp opens and tool uses. */
export function trackSiteEvent(event: Exclude<SiteEvent, "pageview">, meta?: Record<string, string | number>): void {
  send(event, typeof window === "undefined" ? "/" : window.location.pathname, meta);
}
