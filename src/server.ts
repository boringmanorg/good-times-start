import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { cacheHeaderFor } from "./lib/cache-policy";
import { outsideEntryPage, refusedFromOutside, retiredPage, securityHeaders, zoneHeaders, zoneOf } from "./lib/site-boundary";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

function withCacheHeaders(request: Request, response: Response): Response {
  const header = cacheHeaderFor(
    request.method,
    new URL(request.url).pathname,
    response.status,
    response.headers.has("set-cookie"),
  );
  if (!header) return response;
  const out = new Response(response.body, response);
  out.headers.set("cache-control", header);
  // Edge-only twins: honoured by the CDN even if the host rewrites Cache-Control for HTML.
  if (header.includes("s-maxage")) {
    const edge = header.replace(/max-age=0, s-maxage=/, "max-age=");
    out.headers.set("cdn-cache-control", edge);
    out.headers.set("cloudflare-cdn-cache-control", edge);
  }
  return out;
}

/*
 * The website and the software are kept apart (site-boundary.ts, owner 10 Dec 2026). A software
 * screen opened by a link on another site gets a plain "open XTSY POS directly" page with no link
 * and no redirect. Typed addresses, bookmarks, the installed apps and QR scans open as usual.
 */
function outsideArrival(request: Request): Response | null {
  const url = new URL(request.url);
  const refused = refusedFromOutside({
    hostname: url.hostname,
    pathname: url.pathname,
    search: url.search,
    fetchSite: request.headers.get("sec-fetch-site"),
    fetchMode: request.headers.get("sec-fetch-mode"),
  });
  if (!refused) return null;
  // No redirect either way (owner, 10 Dec 2026): a plain page with no link, so neither side
  // ever sends a visitor to the other.
  return new Response(outsideEntryPage(), {
    status: 403,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...securityHeaders(url.hostname), ...zoneHeaders("software") },
  });
}

function withZoneHeaders(request: Request, response: Response): Response {
  const url = new URL(request.url);
  const extra = { ...securityHeaders(url.hostname), ...zoneHeaders(zoneOf(url.pathname, url.search)) };
  if (!Object.keys(extra).length) return response;
  const out = new Response(response.body, response);
  for (const [k, v] of Object.entries(extra)) out.headers.set(k, v);
  return out;
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const retired = retiredPage(new URL(request.url).pathname);
      if (retired) return new Response(null, { status: 301, headers: { location: retired, "cache-control": "public, max-age=86400" } });
      const outside = outsideArrival(request);
      if (outside) return outside;
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return withZoneHeaders(request, withCacheHeaders(request, await normalizeCatastrophicSsrResponse(response)));
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
