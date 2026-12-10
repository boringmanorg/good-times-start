/**
 * Server only: writes and reads first-party website analytics (site_visits). The page and host are
 * checked here, on the server, so the software, guest pages and the editor preview are never counted
 * even if a browser sends them. See site-analytics-logic.ts for the rules.
 */
import { supabaseAdmin, cloudSecretKey } from "@/lib/cloud-admin.server";
import { cleanMeta, deviceOf, hostCounts, isBot, istDay, pathCounts, referrerHost, siteReport, type SiteEvent, type SiteHitRow, type SiteReport } from "./site-analytics-logic";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = { from: (t: string) => any; rpc: (f: string, a?: Record<string, unknown>) => any };
const db = () => supabaseAdmin as unknown as Loose;

async function sha256(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Repeat hits from the same visitor on the same page within 15 s count once (reloads, double fires). */
const recent = new Map<string, number>();
function duplicate(key: string, now: number): boolean {
  const last = recent.get(key);
  recent.set(key, now);
  if (recent.size > 5000) for (const [k, t] of recent) if (now - t > 60_000) recent.delete(k);
  return last !== undefined && now - last < 15_000;
}

export interface HitInput { path: string; referrer: string; event: SiteEvent; meta?: unknown }

export async function recordHit(request: Request, input: HitInput): Promise<boolean> {
  const url = new URL(request.url);
  const h = request.headers;
  const ua = (h.get("user-agent") ?? "").slice(0, 400);
  if (!hostCounts(url.hostname) || !pathCounts(input.path) || isBot(ua)) return false;
  if (h.get("dnt") === "1" || h.get("sec-gpc") === "1") return false; // the visitor asked not to be tracked
  const ip = (h.get("cf-connecting-ip") || h.get("x-forwarded-for")?.split(",")[0] || "").trim();
  const now = Date.now();
  const day = istDay(new Date(now).toISOString());
  const visitor = (await sha256(`${day}|${ip}|${ua}|${cloudSecretKey().slice(-24)}`)).slice(0, 32);
  if (input.event === "pageview" && duplicate(`${visitor}|${input.path}`, now)) return false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cf = (request as any).cf as { country?: string } | undefined;
  const { error } = await db().from("site_visits").insert({
    path: input.path,
    event: input.event,
    visitor,
    referrer_host: input.event === "pageview" ? referrerHost(input.referrer) : "",
    device: deviceOf(ua),
    country: (cf?.country || h.get("cf-ipcountry") || "").slice(0, 8),
    meta: input.event === "pageview" ? null : cleanMeta(input.meta),
  });
  return !error;
}

/** The console's report for the last `days` days (India time), newest data included. */
export async function readReport(days: number): Promise<SiteReport & { from: string; to: string }> {
  const to = istDay(new Date().toISOString());
  const fromDate = new Date(`${to}T00:00:00Z`);
  fromDate.setUTCDate(fromDate.getUTCDate() - (days - 1));
  const from = fromDate.toISOString().slice(0, 10);
  const since = new Date(Date.parse(`${from}T00:00:00Z`) - 330 * 60_000).toISOString();
  const rows: SiteHitRow[] = [];
  for (let page = 0; page < 50; page++) {
    const { data, error } = await db().from("site_visits").select("at,path,event,visitor,referrer_host,device,country,meta")
      .gte("at", since).order("at", { ascending: true }).range(page * 1000, page * 1000 + 999);
    if (error) throw new Error("Website analytics isn't set up in the cloud yet.");
    rows.push(...((data ?? []) as SiteHitRow[]));
    if (!data || data.length < 1000) break;
  }
  void db().rpc("prune_site_visits");
  return { ...siteReport(rows, from, to), from, to };
}
