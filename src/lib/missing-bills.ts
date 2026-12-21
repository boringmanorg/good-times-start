import type { CartLine, Kot, MenuItem, OrderType } from "./types";
import { buildLine } from "./menu-logic";

/**
 * Bills the kitchen saw but the books don't have: kitchen tickets that reached the cloud while their
 * bill never did (a counter's upload was refused, or the counter is still offline). Each ticket
 * names its bill, so a missing bill shows up on any admin terminal (owner, 21 Dec 2026).
 */
export interface MissingBill {
  orderUid: string;
  table: string;
  tickets: string[];
  items: number;
  firstAt: number;
  lastAt: number;
}

export function missingBills(kots: Pick<Kot, "orderUid" | "tableLabel" | "kotNo" | "lines" | "createdAt">[], knownBills: Set<string>): MissingBill[] {
  const byBill = new Map<string, MissingBill>();
  for (const k of kots) {
    if (!k.orderUid || knownBills.has(k.orderUid)) continue;
    const m = byBill.get(k.orderUid) ?? { orderUid: k.orderUid, table: k.tableLabel ?? "", tickets: [], items: 0, firstAt: k.createdAt, lastAt: k.createdAt };
    if (k.kotNo) m.tickets.push(k.kotNo);
    m.items += k.lines.reduce((n, l) => n + l.qty, 0);
    m.firstAt = Math.min(m.firstAt, k.createdAt);
    m.lastAt = Math.max(m.lastAt, k.createdAt);
    if (!m.table && k.tableLabel) m.table = k.tableLabel;
    byBill.set(k.orderUid, m);
  }
  return [...byBill.values()].map((m) => ({ ...m, tickets: [...new Set(m.tickets)].sort() })).sort((a, b) => a.firstAt - b.firstAt);
}

/** A missing bill is rebuilt only once the counter has had time to upload it normally. */
export const REBUILD_AFTER_MS = 15 * 60_000;

export function dueForRebuild(m: MissingBill, now: number): boolean {
  return now - m.lastAt >= REBUILD_AFTER_MS;
}

/**
 * The bill's lines from its kitchen tickets: sent items minus cancelled ones, priced from the menu.
 * Tickets carry the line key (dish, variant, add-ons), so the price is the menu's for that choice.
 */
export function linesFromTickets(
  tickets: Pick<Kot, "kind" | "lines">[],
  menu: MenuItem[],
  orderType: OrderType,
): { lines: CartLine[]; sent: Record<string, number>; unknown: string[] } {
  const qty = new Map<string, { qty: number; name: string }>();
  for (const t of tickets) {
    const sign = t.kind === "cancel" ? -1 : 1;
    for (const l of t.lines) {
      const key = l.itemId ?? `name:${l.name}`;
      const had = qty.get(key) ?? { qty: 0, name: l.name };
      had.qty += sign * l.qty;
      qty.set(key, had);
    }
  }
  const byId = new Map(menu.map((m) => [m.id, m]));
  const byName = new Map(menu.map((m) => [m.name.trim().toLowerCase(), m]));
  const lines: CartLine[] = [];
  const sent: Record<string, number> = {};
  const unknown: string[] = [];
  for (const [key, v] of qty) {
    if (v.qty <= 0) continue;
    const [id = "", ...parts] = key.startsWith("name:") ? [""] : key.split("|");
    const item = byId.get(id) ?? byName.get(v.name.trim().toLowerCase());
    if (!item) { unknown.push(v.name); continue; }
    const variant = parts.find((p) => p.startsWith("v:"))?.slice(2);
    const addons = parts.filter((p) => p.startsWith("a:")).map((p) => p.slice(2));
    const line = { ...buildLine(item, orderType, variant, addons), qty: v.qty };
    lines.push(line);
    sent[line.itemId] = (sent[line.itemId] ?? 0) + v.qty;
  }
  return { lines, sent, unknown };
}
