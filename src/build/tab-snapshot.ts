/*
 * TAB Bistro's website pages are static (owner, 11 Dec 2026): visitors never reach the database.
 * The public menu is read once, when the site is built for publishing, and baked into the pages
 * as `virtual:tab-website`. A menu change shows on the website after the next publish; the guest
 * QR menu (an app page) always reads it live. If the read fails, the pages show no dishes and
 * point guests to the QR menu.
 */
import type { Plugin } from "vite";
import { CLOUD_PUBLISHABLE_KEY, CLOUD_URL } from "../lib/cloud-config";

const ID = "virtual:tab-website";
const RESOLVED = `\0${ID}`;

async function readStorefront(): Promise<unknown> {
  try {
    const res = await fetch(`${CLOUD_URL}/rest/v1/rpc/public_storefront`, {
      method: "POST",
      headers: { apikey: CLOUD_PUBLISHABLE_KEY, "content-type": "application/json" },
      body: JSON.stringify({ _slug: "tab-bistro-qr" }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const s = (await res.json()) as Record<string, unknown> | null;
    if (!s || typeof s !== "object") return null;
    // Only the restaurant's identity and public dishes; never tables, rooms or payment settings.
    return {
      name: s["name"], slug: s["slug"], address: s["address"], phone: s["phone"],
      branding: s["branding"] ?? {}, menu: s["menu"] ?? [], categoryOrder: s["categoryOrder"],
      pricesIncludeGst: s["pricesIncludeGst"], online: !!(s["online"] && s["live"] && !s["paused"]),
    };
  } catch {
    return null;
  }
}

export function tabSnapshot(): Plugin {
  let data: Promise<unknown> | null = null;
  return {
    name: "xtsy-tab-snapshot",
    resolveId(id) { return id === ID ? RESOLVED : null; },
    async load(id) {
      if (id !== RESOLVED) return null;
      // Tests and type checks never reach out; the build and the dev server read the menu once.
      if (process.env["VITEST"]) return "export const TAB_WEBSITE = null;";
      data ??= readStorefront();
      return `export const TAB_WEBSITE = ${JSON.stringify(await data)};`;
    },
  };
}
