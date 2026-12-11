import type { CartLine, Kot } from "./types";

/**
 * Lines to show when a device reopens a running bill it had a draft for: the shared bill
 * (which may hold items other devices added since), plus only the items this device added
 * and has not sent yet. The draft alone is never trusted for items already in the kitchen.
 */
export function reopenedLines(draftLines: CartLine[], draftSent: Record<string, number> | undefined, shared: CartLine[], sharedSent: Record<string, number> = {}, draftBaseLines?: CartLine[]): CartLine[] {
  // New drafts persist the shared snapshot. Only merge additions made after that
  // snapshot; legacy drafts fall back to the submitted-quantity calculation.
  const pending = draftBaseLines
    ? additionsNotInShared(draftBaseLines, draftLines)
    : unsentKitchenLines(draftLines, draftSent ?? sharedSent);
  const merged = shared.map((line) => ({ ...line }));
  for (const add of pending) {
    const existing = merged.find((line) => line.itemId === add.itemId);
    if (existing) existing.qty += add.qty;
    else merged.push({ ...add });
  }
  // Cancellations this device started but hasn't sent: only when the draft knows what it had sent.
  if (draftSent) {
    for (const [itemId, sent] of Object.entries(draftSent)) {
      const kept = draftLines.filter((line) => line.itemId === itemId).reduce((t, line) => t + line.qty, 0);
      const line = merged.find((l) => l.itemId === itemId);
      if (line && kept < sent) line.qty = Math.max(0, line.qty - (sent - kept));
    }
  }
  return merged.filter((line) => line.qty > 0);
}

/**
 * Return only positive quantity deltas that are present on this device but not
 * in the latest shared bill. This prevents reopening an unsent held bill from
 * adding its existing unsent lines to itself a second time.
 */
export function additionsNotInShared(shared: CartLine[], current: CartLine[]): CartLine[] {
  const sharedQty = new Map(shared.map((line) => [line.itemId, line.qty]));
  return current.flatMap((line) => {
    const delta = line.qty - (sharedQty.get(line.itemId) ?? 0);
    return delta > 0 ? [{ ...line, qty: delta }] : [];
  });
}

export function unsentKitchenLines(lines: CartLine[], submitted: Record<string, number> = {}): CartLine[] {
  return lines.flatMap((line) => {
    const sent = submitted[line.itemId] ?? 0;
    const remaining = Math.max(0, line.qty - sent);
    return remaining > 0 ? [{ ...line, qty: remaining }] : [];
  });
}

export function accumulateSubmittedQuantities(
  submitted: Record<string, number> = {},
  sentLines: CartLine[],
): Record<string, number> {
  return sentLines.reduce<Record<string, number>>((next, line) => {
    next[line.itemId] = (next[line.itemId] ?? submitted[line.itemId] ?? 0) + line.qty;
    return next;
  }, { ...submitted });
}
/**
 * Items already sent to the kitchen that have since been reduced or removed
 * from the bill. Each needs a cancellation ticket so the station stops cooking.
 * `known` supplies names for lines that were removed entirely.
 */
export function cancelledKitchenLines(lines: CartLine[], submitted: Record<string, number> = {}, known: CartLine[] = []): CartLine[] {
  const reference = new Map<string, CartLine>();
  for (const line of [...known, ...lines]) reference.set(line.itemId, line);
  const cancelled: CartLine[] = [];
  for (const [itemId, sent] of Object.entries(submitted)) {
    const now = lines.find((line) => line.itemId === itemId)?.qty ?? 0;
    const ref = reference.get(itemId);
    if (sent > now && ref) cancelled.push({ ...ref, qty: sent - now });
  }
  return cancelled;
}

/** Take cancelled quantities off the sent counts. */
export function subtractSubmittedQuantities(submitted: Record<string, number>, cancelled: CartLine[]): Record<string, number> {
  const next = { ...submitted };
  for (const line of cancelled) {
    const left = (next[line.itemId] ?? 0) - line.qty;
    if (left > 0) next[line.itemId] = left;
    else delete next[line.itemId];
  }
  return next;
}

/** Take cancelled quantities off the order's lines. */
export function removeCancelled(lines: CartLine[], cancelled: CartLine[]): CartLine[] {
  return lines.flatMap((line) => {
    const cut = cancelled.find((c) => c.itemId === line.itemId)?.qty ?? 0;
    const qty = line.qty - cut;
    return qty > 0 ? [{ ...line, qty }] : [];
  });
}


/**
 * Guest identity and party size are required before a bill can be sent to the kitchen or settled.
 * Not for Swiggy/Zomato orders: the platform owns the guest, and gives no mobile or party size.
 */
export function guestDetailsError(customer: { name?: string; phone?: string }, guestCount?: number, tableCapacity?: number, orderType?: string): string | null {
  if (orderType === "swiggy" || orderType === "zomato") return null;
  if (!customer.name?.trim()) return "Enter the guest name.";
  const mobile = (customer.phone ?? "").replace(/\D/g, "");
  if (mobile.length !== 10) return "Enter a valid 10-digit mobile number.";
  if (!Number.isInteger(guestCount) || (guestCount ?? 0) < 1 || (guestCount ?? 0) > 50) {
    return "Select the total number of guests (1–50).";
  }
  if (tableCapacity !== undefined && guestCount! > tableCapacity) {
    return `Guest count exceeds this table's capacity (${tableCapacity}).`;
  }
  return null;
}

/**
 * KOT rows are the durable evidence of what reached the kitchen. Derive net
 * submitted quantities from them so a newly printed ticket immediately clears
 * the unsent section even if an older order snapshot has stale kotSubmittedQty.
 */
export function submittedQuantitiesFromKots(kots: Kot[]): Record<string, number> {
  const submitted: Record<string, number> = {};
  for (const kot of kots) {
    for (const line of kot.lines) {
      if (!line.itemId) continue;
      const sign = kot.kind === "cancel" ? -1 : 1;
      submitted[line.itemId] = Math.max(0, (submitted[line.itemId] ?? 0) + sign * line.qty);
    }
  }
  return Object.fromEntries(Object.entries(submitted).filter(([, qty]) => qty > 0));
}


/** Remove quantities already financially settled from the KOT quantities attributed to the remaining running bill. */
export function subtractSettledQuantities(
  submitted: Record<string, number> = {},
  settled: Record<string, number> = {},
): Record<string, number> {
  return Object.fromEntries(
    Object.entries(submitted)
      .map(([itemId, qty]) => [itemId, Math.max(0, qty - (settled[itemId] ?? 0))] as const)
      .filter(([, qty]) => qty > 0),
  );
}

/**
 * What this screen should show when the shared running bill changes: the shared lines plus items this
 * device added but hasn't sent. "Sent" counts what this screen last saw sent AND what it just sent
 * itself (ownSent), whichever is more: a device's own KOT save arrives back before its screen state
 * catches up, and counting only the older figure added the just-sent items back as new (D2, 12 Nov).
 */
export function linesAfterSharedChange(
  local: CartLine[],
  lastSeenSubmitted: Record<string, number>,
  shared: CartLine[],
  ownSent: { orderUid: string; submitted: Record<string, number> } | null,
  sharedUid: string | undefined,
): CartLine[] {
  const known: Record<string, number> = { ...lastSeenSubmitted };
  if (ownSent && sharedUid && ownSent.orderUid === sharedUid) {
    for (const [id, qty] of Object.entries(ownSent.submitted)) known[id] = Math.max(known[id] ?? 0, qty);
  }
  const merged = shared.map((line) => ({ ...line }));
  for (const add of unsentKitchenLines(local, known)) {
    const existing = merged.find((line) => line.itemId === add.itemId);
    if (existing) existing.qty += add.qty; else merged.push({ ...add });
  }
  return merged;
}

/** True once the shared bill records at least everything this device sent (its own save has come back). */
export function sentCovered(shared: Record<string, number>, own: Record<string, number>): boolean {
  return Object.entries(own).every(([id, qty]) => (shared[id] ?? 0) >= qty);
}

/**
 * Items picked for cancellation stay on the bill until the cancel is sent with the admin's approval
 * (owner, 11 Dec 2026): the bill's amount is worked out from the lines with them put back.
 */
export function withCancelsRestored(lines: CartLine[], cancelled: CartLine[]): CartLine[] {
  let next = lines.map((l) => ({ ...l }));
  for (const c of cancelled) {
    const existing = next.find((l) => l.itemId === c.itemId);
    next = existing ? next.map((l) => (l.itemId === c.itemId ? { ...l, qty: l.qty + c.qty } : l)) : [...next, { ...c }];
  }
  return next;
}

/** How long items may wait for the admin's approval before they go back on the bill by themselves. */
export const CANCEL_WAIT_MS = 15 * 60_000;
