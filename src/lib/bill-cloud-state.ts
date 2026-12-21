/**
 * Whether a running bill on this device has actually reached the cloud. A bill the cloud refused
 * (a role rule), one stuck in a conflict, or one that has waited in the outbox for minutes exists
 * only on this device: other terminals and the admin can't see it (owner, 21 Dec 2026: a D2 NC
 * bill ran for 10 days on the counter while the admin's floor showed D2 free).
 */
export const HELD_REASONS_KEY = "heldReasons";
/** Longer than a normal sync round (2 s debounce + retries), short enough to notice within a meal. */
export const OUTBOX_STUCK_MS = 3 * 60_000;

export function parseHeldReasons(value: unknown): Record<string, string> {
  if (typeof value !== "string") return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter((e): e is [string, string] => typeof e[1] === "string"));
  } catch {
    return {};
  }
}

export interface BillCloudInput {
  uid: string | undefined;
  /** meta.heldRecords: [kind, id][] the cloud refused. */
  held: unknown;
  reasons: Record<string, string>;
  conflictKeys: string[];
  /** When this bill's pending upload was queued, if it is still in the outbox. */
  outboxAt: number | undefined;
  online: boolean;
  now: number;
}

export type BillCloudState = { kind: "refused" | "conflict" | "stuck"; text: string } | null;

export function billCloudState(i: BillCloudInput): BillCloudState {
  if (!i.uid) return null;
  const key = `order:${i.uid}`;
  // Refused: held back now, or offered again and still waiting with the cloud's last refusal on record.
  const held = (Array.isArray(i.held) && i.held.some((h) => Array.isArray(h) && h[0] === "order" && h[1] === i.uid))
    || (key in i.reasons && i.outboxAt !== undefined);
  if (held) {
    const why = (i.reasons[key] ?? "").trim();
    return { kind: "refused", text: `This bill is only on this device: the cloud refused it${why ? ` ("${why}")` : ""}. Other terminals and the admin can't see it yet. It is offered again every 5 minutes; ask the owner or a manager to fix the cause, then tap Sync now.` };
  }
  if (i.conflictKeys.includes(key)) {
    return { kind: "conflict", text: "This bill changed on another device too and hasn't synced. Open the sync alert to choose which copy to keep; until then the admin sees the older copy." };
  }
  if (i.online && i.outboxAt !== undefined && i.now - i.outboxAt > OUTBOX_STUCK_MS) {
    const mins = Math.round((i.now - i.outboxAt) / 60_000);
    return { kind: "stuck", text: `This bill's latest changes haven't reached the cloud for ${mins} minutes, so other terminals may not see them. Tap Sync now.` };
  }
  return null;
}
