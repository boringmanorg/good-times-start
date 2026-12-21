import type { Kot } from "./types";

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
