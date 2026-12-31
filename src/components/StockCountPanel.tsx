import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronRight, ClipboardList, Pencil, Search, Trash2, AlertTriangle, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { buttonVariants } from "./ui/button-variants";
import { ConfirmButton } from "./ConfirmButton";
import { Segmented } from "./Segmented";
import { formatINR } from "@/lib/billing";
import { getDb } from "@/lib/db";
import { profitAndLoss } from "@/lib/ledger-logic";
import { approvalStatus } from "@/lib/purchase-logic";
import { deleteStockCount, recordStockCount, updateStockCount } from "@/lib/stock-actions";
import { countReport, itemsInUse, stockCounts, type CountLine } from "@/lib/stock-count-logic";
import { formatQty } from "@/lib/stock-logic";
import type { Material, StockEntry } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Purchase → Stock count. Anyone at the counter types what is on the shelf; admins see what was used
 * since the count before (last count + bought − counted now), its cost and its share of sales.
 */
const DRAFT = "xtsy-stock-count-draft";
const when = (at: number) => new Date(at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const day = (at: number) => new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
type Typed = Record<string, string>;
const readDraft = (): Typed => { try { const v: unknown = JSON.parse(localStorage.getItem(DRAFT) ?? "{}"); return v && typeof v === "object" ? (v as Typed) : {}; } catch { return {}; } };
const writeDraft = (v: Typed | null) => { try { if (v && Object.keys(v).length) localStorage.setItem(DRAFT, JSON.stringify(v)); else localStorage.removeItem(DRAFT); } catch { /* private window: the draft just isn't kept */ } };
const bad = (raw: string) => !Number.isFinite(Number(raw)) || Number(raw) < 0;

export function StockCountPanel({ entries, materials, admin, by }: { entries: StockEntry[]; materials: Material[]; admin: boolean; by: string | undefined }) {
  const list = useMemo(() => stockCounts(entries), [entries]);
  const [form, setForm] = useState<"new" | StockEntry | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const latest = list[0];
  const waiting = entries.filter((e) => e.type === "purchase" && approvalStatus(e) === "pending").length;
  const draft = form ? 0 : Object.keys(readDraft()).length;

  if (form) return <CountForm key={form === "new" ? "new" : form.id} entry={form === "new" ? undefined : form} entries={entries} materials={materials} by={by} blind={!admin}
    onDone={(id) => { setForm(null); if (id) setOpen(id); }} />;

  return <div className="mt-4 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4">
      <div className="min-w-0 flex-1 basis-64"><p className="font-semibold">{draft ? `Count in progress · ${draft} ${draft === 1 ? "item" : "items"} typed` : "Count what is on the shelf"}</p>
        <p className="text-sm text-muted-foreground">Enter the day's purchase bills first, then count. Same day and time each week works best.{admin && waiting ? ` ${waiting} ${waiting === 1 ? "purchase is" : "purchases are"} waiting for approval and not included yet.` : ""}</p></div>
      <Button onClick={() => setForm("new")}><ClipboardList />{draft ? "Continue count" : "New stock count"}</Button>
    </div>

    {admin && latest ? <Summary count={latest} entries={entries} materials={materials} /> : null}

    {list.length ? <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">{list.map((c) => {
      const isOpen = open === c.id || (open === null && admin && c.id === latest?.id);
      return <li key={c.id}>
        <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? "" : c.id)} className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-secondary/50 sm:px-4">
          <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-90")} />
          <span className="min-w-0 flex-1"><span className="block font-semibold">{when(c.at)}</span><span className="block text-xs text-muted-foreground">{c.items.length} {c.items.length === 1 ? "item" : "items"}{c.by ? ` · counted by ${c.by}` : ""}</span></span>
        </button>
        {isOpen ? <div className="border-t border-border p-3 sm:p-4">
          {admin ? <ReportTable count={c} entries={entries} materials={materials} />
            : <ul className="grid gap-x-6 text-sm sm:grid-cols-2">{c.items.map((i) => <li key={i.materialId} className="flex justify-between gap-3 border-b border-border/60 py-1.5"><span className="truncate">{i.name ?? "Item"}</span><span className="shrink-0 tabular-nums">{formatQty(i.qty, i.unit ?? "pcs")}</span></li>)}</ul>}
          {admin ? <div className="flex flex-wrap justify-end gap-2 pt-3">
            <Button size="sm" variant="outline" onClick={() => setForm(c)}><Pencil />Correct count</Button>
            <ConfirmButton id={`delete-count-${c.id}`} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-destructive hover:text-destructive")} armedClassName="!bg-destructive !text-destructive-foreground"
              onConfirm={async () => { try { await deleteStockCount(c.id); toast.success("Stock count deleted"); } catch (e) { toast.error(e instanceof Error ? e.message : "Could not delete"); } }} confirm={<><Trash2 />Tap again to delete</>}><Trash2 />Delete</ConfirmButton>
          </div> : null}
        </div> : null}
      </li>;
    })}</ul> : <p className="rounded-2xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">No stock counts yet. The first count is your starting point; from the second one you see what was used.</p>}
  </div>;
}

function Tile({ label, value, note, warn }: { label: string; value: string; note: string; warn?: boolean }) {
  return <div className={cn("rounded-2xl border bg-card p-3 sm:p-4", warn ? "border-gold/60" : "border-border")}><p className="text-xs text-muted-foreground">{label}</p><p className={cn("mt-1 text-xl font-bold tabular-nums", warn && "text-warning")}>{value}</p><p className="text-xs text-muted-foreground">{note}</p></div>;
}

function Summary({ count, entries, materials }: { count: StockEntry; entries: StockEntry[]; materials: Material[] }) {
  const r = useMemo(() => countReport(count, entries, materials), [count, entries, materials]);
  const since = r.since;
  const orders = useLiveQuery(() => (since ? getDb().orders.where("settledAt").between(since, count.at, true, false).toArray() : []), [since, count.at], []);
  const sales = since ? profitAndLoss(orders, [], [], since, count.at).sales : 0;
  return <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
    <Tile label="Stock on the shelf" value={formatINR(r.value, 0)} note={`at the last count, ${day(count.at)}`} />
    <Tile label="Used since the count before" value={since ? formatINR(r.used, 0) : "—"} note={since ? `${day(since)} to ${day(count.at)}` : "Shows from your second count"} />
    <Tile label="Used, as a share of sales" value={since && sales > 0 ? `${Math.round((r.used / sales) * 100)}%` : "—"} note={since ? `of ${formatINR(sales, 0)} sales before GST` : "Shows from your second count"} />
    <Tile label="Needs checking" value={String(r.over.length)} note={r.over.length ? "more on the shelf than the bills allow" : since ? "All items add up" : "Nothing to compare yet"} warn={r.over.length > 0} />
  </div>;
}

function ReportTable({ count, entries, materials }: { count: StockEntry; entries: StockEntry[]; materials: Material[] }) {
  const r = useMemo(() => countReport(count, entries, materials), [count, entries, materials]);
  const first = r.lines.every((l) => l.state === "first");
  const cell = "px-2 py-1.5 text-right tabular-nums";
  const usedText = (l: CountLine) => l.state === "first" ? "First count" : l.state === "over" ? `${formatQty(Math.abs(l.used ?? 0), l.unit)} extra` : formatQty(l.used ?? 0, l.unit);
  return <div className="space-y-3">
    {r.over.length ? <p className="flex gap-2 rounded-xl border border-gold/50 bg-gold/10 p-3 text-sm"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" /><span><strong>{r.over.map((l) => l.name).join(", ")}</strong>: more on the shelf than the last count and the bills allow. A purchase bill is missing, or one of the two counts is wrong.</span></p> : null}
    <div className="overflow-x-auto rounded-xl border border-border"><table className="w-full text-xs sm:text-sm">
      <thead className="bg-secondary/50 text-xs text-muted-foreground"><tr><th className="px-2 py-2 text-left font-medium">Item</th>{first ? null : <><th className={cn(cell, "hidden font-medium sm:table-cell")}>Last count</th><th className={cn(cell, "hidden font-medium sm:table-cell")}>Bought</th></>}<th className={cn(cell, "font-medium")}>Counted</th>{first ? null : <><th className={cn(cell, "font-medium")}>Used</th><th className={cn(cell, "font-medium")}>Used ₹</th></>}<th className={cn(cell, "font-medium", !first && "hidden sm:table-cell")}>Stock ₹</th></tr></thead>
      <tbody>{r.lines.map((l) => <tr key={l.materialId} className="border-t border-border/60">
        <td className="px-2 py-1.5">{l.name}{l.before ? <span className="block text-[11px] text-muted-foreground sm:hidden">{formatQty(l.before.qty, l.unit)} + {formatQty(l.bought, l.unit)}</span> : null}{l.before && l.before.at !== r.since ? <span className="block text-[11px] text-muted-foreground">last counted {day(l.before.at)}</span> : null}</td>
        {first ? null : <><td className={cn(cell, "hidden sm:table-cell")}>{l.before ? formatQty(l.before.qty, l.unit) : "—"}</td><td className={cn(cell, "hidden sm:table-cell")}>{l.before ? formatQty(l.bought, l.unit) : "—"}</td></>}
        <td className={cell}>{formatQty(l.counted, l.unit)}</td>
        {first ? null : <><td className={cn(cell, l.state === "over" && "font-semibold text-warning", l.state === "first" && "text-muted-foreground")}>{usedText(l)}</td><td className={cn(cell, "font-semibold")}>{l.state === "ok" ? formatINR(l.usedValue ?? 0, 0) : "—"}</td></>}
        <td className={cn(cell, !first && "hidden sm:table-cell")}>{formatINR(l.value, 0)}</td>
      </tr>)}</tbody>
    </table></div>
    <p className="text-xs text-muted-foreground">{first ? "Your starting point. " : "Used = last count + bought − counted now; it includes waste and anything missing. "}Values use each item's latest bill price.{r.missed.length ? ` Not counted this time: ${r.missed.slice(0, 8).join(", ")}${r.missed.length > 8 ? ` and ${r.missed.length - 8} more` : ""}.` : ""}</p>
  </div>;
}

function CountForm({ entry, entries, materials, by, blind, onDone }: { entry: StockEntry | undefined; entries: StockEntry[]; materials: Material[]; by: string | undefined; blind: boolean; onDone: (id?: string) => void }) {
  const [typed, setTyped] = useState<Typed>(() => (entry ? Object.fromEntries(entry.items.map((i) => [i.materialId, String(i.qty)])) : readDraft()));
  const used = useMemo(() => itemsInUse(entries), [entries]);
  // The bill desk only holds a few days of bills, so it can't tell which items are in use.
  const canNarrow = !blind && used.size > 0;
  const [show, setShow] = useState<"use" | "all" | "left">(canNarrow ? "use" : "all");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!entry) writeDraft(typed); }, [typed, entry]);

  // An item deleted since still shows when correcting an old count.
  const all = [...materials, ...(entry?.items ?? []).filter((i) => !materials.some((m) => m.id === i.materialId)).map((i): Material => ({ id: i.materialId, name: i.name ?? "Deleted item", unit: i.unit ?? "pcs", lowStockLevel: 0 }))];
  const q = search.trim().toLowerCase();
  const base = canNarrow && show !== "all" ? all.filter((m) => used.has(m.id) || typed[m.id] !== undefined) : all;
  // A search looks through every item, whichever list is showing.
  const rows = (q ? all.filter((m) => m.name.toLowerCase().includes(q)) : base).filter((m) => q || show !== "left" || typed[m.id] === undefined || typed[m.id] === "");
  const filled = Object.entries(typed).filter(([id, v]) => v.trim() !== "" && all.some((m) => m.id === id));
  const wrong = filled.filter(([, v]) => bad(v)).length;

  const set = (id: string, raw: string) => setTyped((t) => { const { [id]: _, ...rest } = t; return raw === "" ? rest : { ...rest, [id]: raw }; });
  const save = async () => {
    setBusy(true);
    try {
      const items = filled.map(([materialId, v]) => ({ materialId, qty: Number(v) }));
      let id = entry?.id;
      if (entry) await updateStockCount(entry.id, items); else { id = (await recordStockCount(items, by)).id; writeDraft(null); }
      toast.success(entry ? "Stock count corrected" : `${items.length} ${items.length === 1 ? "item" : "items"} counted`);
      onDone(id);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't save the count"); } finally { setBusy(false); }
  };

  return <div className="mt-4 space-y-3">
    <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-lg font-bold">{entry ? `Correct count of ${when(entry.at)}` : "New stock count"}</h2><p className="text-sm text-muted-foreground">Leave an item blank if you didn't count it. Type 0 if none is left.</p></div>
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative min-w-0 flex-1 basis-56"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input aria-label="Find item to count" placeholder="Find item" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full rounded-lg border border-input bg-card py-2 pl-9 pr-3 text-sm" /></label>
      <Segmented ariaLabel="Items to show" size="sm" value={show} onChange={setShow} options={[...(canNarrow ? [{ value: "use" as const, label: "In use" }] : []), { value: "left", label: "Not counted yet" }, { value: "all", label: "All items" }]} />
    </div>
    <ul className="grid overflow-hidden rounded-2xl border border-border bg-card md:grid-cols-2">{rows.map((m) => {
      const v = typed[m.id] ?? "";
      return <li key={m.id} className="border-b border-border/60 md:odd:border-r">
        <label className="flex items-center gap-3 px-3 py-2"><span className={cn("min-w-0 flex-1 text-sm", v && "font-semibold")}>{m.name}</span>
          <input data-count inputMode="decimal" enterKeyHint="next" aria-label={`${m.name}, ${m.unit}`} aria-invalid={v !== "" && bad(v)} value={v} onChange={(e) => set(m.id, e.target.value.replace(",", ".").replace(/[^0-9.]/g, "").slice(0, 9))}
            onKeyDown={(e) => { if (e.key !== "Enter") return; e.preventDefault(); const boxes = [...document.querySelectorAll<HTMLInputElement>("input[data-count]")]; boxes[boxes.indexOf(e.currentTarget) + 1]?.focus(); }}
            className={cn("h-10 w-24 rounded-lg border bg-background px-3 text-right text-sm tabular-nums", v !== "" && bad(v) ? "border-destructive" : "border-input")} />
          <span className="w-12 text-xs text-muted-foreground">{m.unit}</span></label></li>;
    })}{!rows.length ? <li className="col-span-full py-8 text-center text-sm text-muted-foreground">{show === "left" && !q ? "Everything here is counted" : "No items found"}</li> : null}</ul>
    <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 flex flex-wrap lg:bottom-2 items-center gap-2 rounded-2xl border border-border bg-card p-3 shadow-lg">
      <p className="min-w-0 flex-1 text-sm"><strong className="tabular-nums">{filled.length}</strong> counted{canNarrow && show !== "all" ? <span className="text-muted-foreground"> of {base.length}</span> : null}{wrong ? <span className="text-destructive"> · {wrong} to fix</span> : null}{!entry ? <span className="block text-xs text-muted-foreground">Kept on this device until you save.</span> : null}</p>
      {!entry && filled.length ? <ConfirmButton id="clear-count" className={buttonVariants({ variant: "ghost" })} armedClassName="!bg-destructive !text-destructive-foreground" onConfirm={() => { setTyped({}); }} confirm="Tap again to clear">Clear</ConfirmButton> : null}
      <Button variant="ghost" onClick={() => onDone()}><X />{entry ? "Cancel" : "Close"}</Button>
      <Button disabled={busy || !filled.length || wrong > 0} onClick={() => void save()}>{busy ? "Saving…" : "Save count"}</Button>
    </div>
  </div>;
}
