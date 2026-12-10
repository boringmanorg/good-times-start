import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { consoleToken } from "@/lib/console-client";
import { platformSiteReport } from "@/lib/site-analytics.functions";
import { cn } from "@/lib/utils";
import { Failed, Loading } from "./ConsoleBits";

/*
 * Website analytics, first-party (owner, 10 Dec 2026): only website pages are counted — never the
 * software, its sign-in, the launch splash, guest QR pages or this console. Visitors are counted per
 * day (no cookies), so a weekly total adds each day's visitors.
 */
const RANGES = [7, 30, 90] as const;
const nf = (n: number) => n.toLocaleString("en-IN");
const PAGE_NAMES: Record<string, string> = { "/": "Home", "/restaurant-pos": "Restaurant POS", "/privacy": "Privacy", "/terms": "Terms", "/refunds": "Refunds", "/tab-bistro": "TAB Bistro" };
const EVENT_NAMES: Record<string, string> = { choose_plan: "Choose plan", whatsapp: "WhatsApp opened", tool_used: "Tool used" };
const eventLabel = (l: string) => { const [e, ...rest] = l.split(" · "); return [EVENT_NAMES[e ?? ""] ?? e, ...rest].join(" · "); };

export function ConsoleWebsite() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const q = useQuery({ queryKey: ["console", "website", days], queryFn: async () => platformSiteReport({ data: { token: await consoleToken(), days } }), staleTime: 60_000 });
  const r = q.data;
  const peak = r ? Math.max(1, ...r.days.map((d) => d.pageviews)) : 1;
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-brand text-3xl">Website</h1>
          <p className="text-sm text-muted-foreground">Visits to posbyxtsy.club website pages only. The POS apps, sign-in, guest QR pages and this console are never counted.</p>
        </div>
        <div className="flex gap-1.5" role="radiogroup" aria-label="Period">
          {RANGES.map((d) => <button key={d} type="button" role="radio" aria-checked={days === d} onClick={() => setDays(d)}
            className={cn("rounded-full border px-3 py-1.5 text-sm font-semibold", days === d ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground")}>{d} days</button>)}
        </div>
      </div>
      {q.isLoading ? <Loading what="website visits" /> : q.error ? <Failed error={q.error} /> : r ? <>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="Visitors" value={nf(r.visitors)} note="Counted per day" />
          <Tile label="Page views" value={nf(r.pageviews)} note={r.visitors ? `${(r.pageviews / r.visitors).toFixed(1)} a visitor` : "—"} />
          <Tile label="Choose plan clicks" value={nf(r.events.filter((e) => e.label.startsWith("choose_plan")).reduce((n, e) => n + e.value, 0))} note="Opens WhatsApp to XTSY" />
          <Tile label="From search and AI" value={nf(r.sources.filter((s) => /google|bing|duckduckgo|yahoo|chatgpt|openai|perplexity|gemini|copilot|claude/.test(s.label)).reduce((n, s) => n + s.value, 0))} note="Google, Bing, ChatGPT, Perplexity…" />
        </div>
        <section className="rounded-2xl border border-border bg-card p-4">
          <h2 className="text-sm font-semibold">Page views a day · {r.from} to {r.to}</h2>
          <div className="mt-3 flex h-40 items-end gap-[2px]" role="img" aria-label="Page views a day">
            {r.days.map((d) => <div key={d.day} className="flex-1 rounded-t bg-primary/80" style={{ height: `${Math.max(d.pageviews ? 3 : 0, (d.pageviews / peak) * 100)}%` }} title={`${d.day}: ${d.pageviews} page views, ${d.visitors} visitors`} />)}
          </div>
        </section>
        <div className="grid gap-4 md:grid-cols-2">
          <List title="Pages" rows={r.pages.map((p) => ({ label: PAGE_NAMES[p.label] ? `${PAGE_NAMES[p.label]} (${p.label})` : p.label, value: p.value }))} />
          <List title="Where visitors came from" rows={r.sources} />
          <List title="Devices" rows={r.devices} />
          <List title="Countries" rows={r.countries} />
          <List title="Actions" rows={r.events.map((e) => ({ label: eventLabel(e.label), value: e.value }))} empty="No plan clicks yet" />
        </div>
      </> : null}
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return <div className="rounded-2xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums">{value}</p><p className="text-xs text-muted-foreground">{note}</p></div>;
}

function List({ title, rows, empty = "No visits yet" }: { title: string; rows: { label: string; value: number }[]; empty?: string }) {
  const total = rows.reduce((n, r) => n + r.value, 0) || 1;
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card">
      <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">{title}</h2>
      <ul className="divide-y divide-border">
        {rows.map((r) => <li key={r.label} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
          <span className="min-w-0 truncate">{r.label}</span>
          <span className="shrink-0 tabular-nums"><strong>{nf(r.value)}</strong><span className="ml-1.5 text-xs text-muted-foreground">{Math.round((r.value / total) * 100)}%</span></span>
        </li>)}
        {!rows.length ? <li className="px-4 py-6 text-center text-sm text-muted-foreground">{empty}</li> : null}
      </ul>
    </section>
  );
}
