/**
 * Stock count: what is on the shelf, counted by hand. No recipes are needed: what was used is
 * the last count + what was bought since − what is there now. Pure, tested in stock-count-logic.test.ts.
 *
 * A count entry (`type: "count"`) keeps the quantity found, not a movement. An item left blank
 * isn't in the entry at all; 0 means "none left".
 */
import { counts as approved, purchaseTime } from "./purchase-logic";
import type { Material, StockEntry, StockUnit } from "./types";

const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** When an entry touched the shelf. A bill with only a date counts from the start of that day. */
const movedAt = (e: StockEntry) => (e.type === "count" ? e.at : purchaseTime(e) ?? e.at);
const isMovement = (e: StockEntry) =>
  approved(e) && (e.type === "purchase" || (e.type === "return" && !!e.purchaseId) || e.type === "transfer_in" || e.type === "transfer_out");

export const stockCounts = (entries: StockEntry[]) => entries.filter((e) => e.type === "count").sort((a, b) => b.at - a.at);

/** Why a count can't be saved, or null. */
export function countProblem(items: StockEntry["items"]): string | null {
  if (!items.length) return "Count at least one item";
  if (items.some((i) => !Number.isFinite(i.qty) || i.qty < 0 || i.qty > 1_000_000)) return "Quantities must be 0 or more";
  if (new Set(items.map((i) => i.materialId)).size !== items.length) return "An item is on this count twice";
  return null;
}

/** The unit price an item had at a time: its latest bill up to then, else its standard price. */
export function priceAt(materialId: string, entries: StockEntry[], at: number, standard = 0): number {
  let best: { t: number; price: number } | undefined;
  for (const e of entries) {
    if (e.type !== "purchase" || !approved(e)) continue;
    const t = movedAt(e);
    if (t > at || (best && t < best.t)) continue;
    const line = e.items.find((i) => i.materialId === materialId && i.unitCost !== undefined);
    if (line) best = { t, price: line.unitCost ?? 0 };
  }
  return best?.price ?? standard;
}

export interface CountLine {
  materialId: string; name: string; unit: StockUnit;
  counted: number; price: number; value: number;
  /** The count before this one that had the item. */
  before?: { at: number; qty: number };
  bought: number;
  /** before + bought − counted. Missing on the item's first count. */
  used?: number; usedValue?: number;
  /** "over": more on the shelf than the last count and the bills allow, so a bill or a count is wrong. */
  state: "first" | "ok" | "over";
}
export interface CountReport {
  lines: CountLine[]; value: number;
  /** The count just before this one; used amounts below are since then. */
  since?: number;
  used: number; over: CountLine[];
  /** On the previous count but left blank this time. */
  missed: string[];
}

export function countReport(count: StockEntry, entries: StockEntry[], materials: Pick<Material, "id" | "name" | "unit" | "costPerUnit">[]): CountReport {
  const earlier = stockCounts(entries).filter((e) => e.id !== count.id && e.at < count.at);
  const moves = entries.filter(isMovement);
  const known = new Map(materials.map((m) => [m.id, m]));
  const lines = count.items.map((i): CountLine => {
    const m = known.get(i.materialId);
    const price = priceAt(i.materialId, entries, count.at, m?.costPerUnit ?? 0);
    const base = { materialId: i.materialId, name: i.name ?? m?.name ?? "Deleted item", unit: i.unit ?? m?.unit ?? "pcs", counted: i.qty, price, value: r2(i.qty * price) };
    const from = earlier.find((e) => e.items.some((x) => x.materialId === i.materialId));
    if (!from) return { ...base, bought: 0, state: "first" };
    const beforeQty = from.items.find((x) => x.materialId === i.materialId)?.qty ?? 0;
    const bought = r3(moves.filter((e) => movedAt(e) > from.at && movedAt(e) <= count.at)
      .flatMap((e) => e.items).filter((x) => x.materialId === i.materialId).reduce((n, x) => n + x.qty, 0));
    const used = r3(beforeQty + bought - i.qty);
    return { ...base, before: { at: from.at, qty: beforeQty }, bought, used, usedValue: r2(used * price), state: used < 0 ? "over" : "ok" };
  }).sort((a, b) => Number(b.state === "over") - Number(a.state === "over") || (b.usedValue ?? 0) - (a.usedValue ?? 0) || b.value - a.value || a.name.localeCompare(b.name));
  const last = earlier[0];
  const inNow = new Set(count.items.map((i) => i.materialId));
  return {
    lines, value: r2(lines.reduce((n, l) => n + l.value, 0)),
    ...(last ? { since: last.at } : {}),
    // Only items counted both times: an item last seen several counts ago covers a longer stretch.
    used: r2(lines.filter((l) => l.state === "ok" && l.before?.at === last?.at).reduce((n, l) => n + (l.usedValue ?? 0), 0)),
    over: lines.filter((l) => l.state === "over"),
    missed: (last?.items ?? []).filter((i) => !inNow.has(i.materialId)).map((i) => i.name ?? known.get(i.materialId)?.name ?? "Deleted item").sort(),
  };
}

/** Items worth counting: bought in the last 90 days, or on the latest count. */
export function itemsInUse(entries: StockEntry[], now = Date.now()): Set<string> {
  const from = now - 90 * 86_400_000;
  const ids = new Set(stockCounts(entries)[0]?.items.map((i) => i.materialId) ?? []);
  for (const e of entries) if (e.type === "purchase" && e.at >= from && e.approval?.status !== "rejected") for (const i of e.items) ids.add(i.materialId);
  return ids;
}
