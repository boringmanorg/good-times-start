/**
 * The website and the software are two separate things that share one address (owner, 10 Dec 2026).
 * Every address belongs to exactly one zone:
 *   website  – the public pages (home, Restaurant POS, policies)
 *   guest    – pages a restaurant's guest opens from a QR code or a link staff share
 *   door     – the software's sign-in pages: the only way into the software from outside
 *   software – every staff screen behind a sign-in
 *   file     – scripts, images, server calls
 * Rules: the website never links to a door or a software screen, the software never links to the
 * website, and a software screen cannot be opened by a link on another site. Pure; tested.
 */
import { isBillScreenSearch } from "./site-config";
import { isLovablePreview } from "./preview-host";

export type Zone = "website" | "guest" | "door" | "software" | "file";

const WEBSITE = /^\/(about|blogs|integration-free-restaurant-pos|restaurant-management-software|restaurant-billing-software|restaurant-billing-app|cafe-pos|compare\/[a-z0-9-]+|guides\/[a-z0-9-]+|tools\/[a-z0-9-]+|pos\/[a-z0-9-]+|homepage|restaurant-pos|privacy|terms|refunds|trust|xtsy-pos)?\/?$/;
const GUEST = /^\/(order|book)\/|^\/set-password\/?$/;
const DOOR = /^\/(restaurantpos|login|auth|restaurant\/login|console)\/?$/;
const FILE = /^\/(assets|api|_serverFn|_build|@[^/]*|node_modules|src|icons|brand|videos|site)\/|\.[a-z0-9]{2,12}$/i;

/** Which zone an address belongs to ("/" with a bill-screen query is the software's bill screen). */
export function zoneOf(pathname: string, search = ""): Zone {
  if (pathname === "/" && isBillScreenSearch(search)) return "software";
  if (WEBSITE.test(pathname)) return "website";
  if (GUEST.test(pathname)) return "guest";
  if (DOOR.test(pathname)) return "door";
  if (FILE.test(pathname)) return "file";
  return "software";
}

export interface Arrival {
  hostname: string;
  pathname: string;
  search: string;
  /** Sec-Fetch-Site and Sec-Fetch-Mode as the browser sent them; null when it sent none. */
  fetchSite: string | null;
  fetchMode: string | null;
}

/**
 * True when a software screen is being opened by a link, redirect or frame on another site.
 * Typed addresses, bookmarks, the installed software, QR scans and links inside the software
 * itself are never refused, and neither are browsers that do not say where a visit came from.
 * Lovable's preview is exempt: it shows every screen inside the editor's frame.
 */
export function refusedFromOutside(a: Arrival): boolean {
  if (a.fetchMode !== "navigate" || a.fetchSite !== "cross-site") return false;
  if (isLovablePreview(a.hostname)) return false;
  return zoneOf(a.pathname, a.search) === "software";
}

/** Search engines and other sites learn nothing about software addresses. */
export function zoneHeaders(zone: Zone): Record<string, string> {
  return zone === "software" || zone === "door"
    ? { "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer" }
    : {};
}

/**
 * Security headers on every response (compliance check, 22 Dec 2026): no other site may show the
 * website or the software inside a frame (clickjacking), no plugins, and the page may use location
 * (delivery pins on the guest page) but not the camera, microphone or payment request. Lovable's
 * preview is left alone: its editor shows every screen inside a frame.
 */
export function securityHeaders(hostname: string): Record<string, string> {
  if (isLovablePreview(hostname)) return {};
  return {
    "x-frame-options": "SAMEORIGIN",
    "content-security-policy": "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
    "permissions-policy": "camera=(), microphone=(), payment=(), geolocation=(self)",
  };
}

/** Where a "not found" or "didn't load" screen may send someone: only the website links home. */
export function homeLinkFor(zone: Zone): { href: string; label: string } | null {
  return zone === "website" ? { href: "/", label: "Go home" } : null;
}

/** The page a refused outside visit gets. It carries no link: the two sides never point at each other. */
export function outsideEntryPage(): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Open XTSY POS directly</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#FAF7F2;color:#1F2230;font-family:system-ui,sans-serif;padding:24px}div{max-width:30rem;text-align:center}h1{font-size:1.5rem;margin:0 0 .5rem}p{margin:0;color:#5b5e6b;line-height:1.5}</style></head><body><div><h1>This screen opens only from inside XTSY POS</h1><p>Links from other sites cannot open the software. Open your installed XTSY POS, or type your sign-in address, and sign in there.</p></div></body></html>`;
}

/**
 * Website pages removed for good (owner, 11 Dec 2026: Restaurant POS only, no other model or
 * coming-soon note). Old links and search results get a permanent redirect to the home page,
 * website to website, instead of a 404.
 */
// The public QR card maker was withdrawn the day it launched (owner, 11 Dec 2026): designer QR cards are a Pro feature.
// The TAB Bistro pages were withdrawn on 28 Dec 2026 (owner): the website names no restaurant or property.
const RETIRED = /^\/((hostel|hotel|resort|tourism)-pos|tools\/qr-code-menu-card-maker|tab-bistro(\/.*)?)\/?$/;
export function retiredPage(pathname: string): string | null {
  return RETIRED.test(pathname) ? "/" : null;
}
