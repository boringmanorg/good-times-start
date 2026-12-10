/**
 * First-party website analytics (owner, 10 Dec 2026): only the public website is counted — home,
 * Restaurant POS, guides, tools, policies, TAB Bistro's pages. The software (sign-in, staff screens,
 * the launch splash), guest QR pages and the console are never counted, and Lovable's editor preview
 * and local development are ignored. No cookies: a visitor is a daily hash of address and browser,
 * so the same person is one visitor per day and cannot be followed across days. Pure; tested.
 */
import { zoneOf } from "./site-boundary";

export const SITE_EVENTS = ["pageview", "choose_plan", "whatsapp", "tool_used"] as const;
export type SiteEvent = (typeof SITE_EVENTS)[number];

/** Hosts whose visits count: the live domain only. */
const COUNTED_HOSTS = new Set(["www.posbyxtsy.club", "posbyxtsy.club"]);

export function hostCounts(hostname: string): boolean {
  return COUNTED_HOSTS.has(hostname.toLowerCase());
}

/** A website page, never the software, a door, a guest page or a file. */
export function pathCounts(pathname: string): boolean {
  if (!pathname.startsWith("/") || pathname.length > 200) return false;
  return zoneOf(pathname, "") === "website";
}

const BOT = /bot|crawl|spider|slurp|preview|fetch|monitor|headless|lighthouse|pagespeed|curl|wget|python|axios|node-fetch|go-http|java\/|facebookexternalhit|whatsapp|telegram|discord|skype|embedly|vercel|uptime/i;

export function isBot(userAgent: string): boolean {
  return !userAgent || BOT.test(userAgent);
}

export function deviceOf(userAgent: string): "mobile" | "tablet" | "desktop" {
  if (/ipad|tablet|(android(?!.*mobile))/i.test(userAgent)) return "tablet";
  if (/mobi|iphone|android/i.test(userAgent)) return "mobile";
  return "desktop";
}

/** The site a visitor came from, without the path ("google.com"); empty for direct and for our own pages. */
export function referrerHost(referrer: string): string {
  try {
    const h = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    if (!h || h === "posbyxtsy.club") return "";
    return h.slice(0, 100);
  } catch {
    return "";
  }
}

/** Small, flat event details only (plan names, billing cycle, tool names). */
export function cleanMeta(meta: unknown): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  if (!meta || typeof meta !== "object") return out;
  for (const [k, v] of Object.entries(meta as Record<string, unknown>).slice(0, 6)) {
    if (!/^[a-z_]{1,24}$/.test(k)) continue;
    if (typeof v === "string") out[k] = v.slice(0, 60);
    else if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
  }
  return out;
}

export interface SiteHitRow { at: string; path: string; event: string; visitor: string; referrer_host: string; device: string; country: string; meta?: Record<string, string | number> | null }

export interface SiteReport {
  days: { day: string; visitors: number; pageviews: number }[];
  visitors: number;
  pageviews: number;
  pages: { label: string; value: number }[];
  sources: { label: string; value: number }[];
  devices: { label: string; value: number }[];
  countries: { label: string; value: number }[];
  events: { label: string; value: number }[];
}

const top = (m: Map<string, number>, n = 10) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([label, value]) => ({ label, value }));
const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);

/** India-time calendar day of a stored timestamp. */
export function istDay(iso: string): string {
  return new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 10);
}

/** Totals for the console: unique visitors are counted per day and summed (no cross-day tracking). */
export function siteReport(rows: SiteHitRow[], fromDay: string, toDay: string): SiteReport {
  const days = new Map<string, { visitors: Set<string>; pageviews: number }>();
  for (let d = new Date(`${fromDay}T00:00:00Z`); d.toISOString().slice(0, 10) <= toDay; d.setUTCDate(d.getUTCDate() + 1)) days.set(d.toISOString().slice(0, 10), { visitors: new Set(), pageviews: 0 });
  const pages = new Map<string, number>(), sources = new Map<string, number>(), devices = new Map<string, number>(), countries = new Map<string, number>(), events = new Map<string, number>();
  const firstHit = new Set<string>();
  for (const r of rows) {
    const day = istDay(r.at);
    const slot = days.get(day);
    if (!slot) continue;
    if (r.event !== "pageview") {
      const m = r.meta ?? {};
      const detail = r.event === "choose_plan" ? ` · ${m["plan"] ?? "?"} ${m["billing"] ?? ""}`.trimEnd() : r.event === "tool_used" ? ` · ${m["tool"] ?? "?"}` : "";
      bump(events, `${r.event}${detail}`);
      continue;
    }
    slot.pageviews += 1;
    slot.visitors.add(r.visitor);
    bump(pages, r.path);
    const key = `${day}|${r.visitor}`;
    if (!firstHit.has(key)) {
      firstHit.add(key);
      bump(sources, r.referrer_host || "Direct");
      bump(devices, r.device || "unknown");
      bump(countries, r.country || "unknown");
    }
  }
  const list = [...days.entries()].map(([day, v]) => ({ day, visitors: v.visitors.size, pageviews: v.pageviews }));
  return {
    days: list,
    visitors: list.reduce((n, d) => n + d.visitors, 0),
    pageviews: list.reduce((n, d) => n + d.pageviews, 0),
    pages: top(pages), sources: top(sources), devices: top(devices), countries: top(countries), events: top(events, 12),
  };
}
