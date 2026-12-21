import type { Kot } from "./types";

/** One cancellation sent to the kitchen: which ticket, when, and what was taken off. */
export interface CancelledBatch { kotNo: string; at: number; items: { name: string; qty: number; note?: string }[] }

/** The items a bill had cancelled after the kitchen got them, from its cancel tickets, oldest first. */
export function cancelledBatches(kots: Pick<Kot, "kind" | "kotNo" | "submissionId" | "createdAt" | "lines">[]): CancelledBatch[] {
  const batches = new Map<string, CancelledBatch>();
  for (const k of kots) {
    if (k.kind !== "cancel") continue;
    const key = k.submissionId ?? k.kotNo ?? String(k.createdAt);
    const b = batches.get(key) ?? { kotNo: k.kotNo ?? "", at: k.createdAt, items: [] };
    for (const l of k.lines) {
      const same = b.items.find((i) => i.name === l.name && i.note === l.note);
      if (same) same.qty += l.qty;
      else b.items.push({ name: l.name, qty: l.qty, ...(l.note ? { note: l.note } : {}) });
    }
    batches.set(key, b);
  }
  return [...batches.values()].sort((a, b) => a.at - b.at);
}

/** "2 × Milk Chai, 1 × Naan" */
export function itemsText(items: { name: string; qty: number }[]): string {
  return items.map((i) => `${i.qty} × ${i.name}`).join(", ");
}
