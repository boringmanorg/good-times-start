import type { Order } from "./types";

export const RECEIPT_WINDOW_MS = 36 * 60 * 60_000;
export type ReceiptUser = { id: string; role: string } | null | undefined;

/** UI privacy for offline copies; the database independently enforces download access. */
export function canReadLocalReceipt(order: Order, user: ReceiptUser, now = Date.now()): boolean {
  if (!user) return false;
  if (user.role === "owner" || user.role === "manager" || order.status === "held") return true;
  const at = order.originalSettledAt ?? order.settledAt ?? order.cancelledAt;
  return order.cloudUserId === user.id && at !== undefined && at <= now && now - at < RECEIPT_WINDOW_MS;
}

export interface ReceiptState { uid: string; version: number; closed: boolean; readable: boolean; closedAt: number | null }
export function parseReceiptStates(data: unknown): ReceiptState[] {
  if (!Array.isArray(data)) throw new Error("Receipt access could not be checked.");
  return data.map((value: unknown) => {
    const r = value as Partial<ReceiptState> | null;
    if (!r || typeof r.uid !== "string" || typeof r.version !== "number" || !Number.isFinite(r.version)
      || typeof r.closed !== "boolean" || typeof r.readable !== "boolean" || !(r.closedAt === null || typeof r.closedAt === "number" && Number.isFinite(r.closedAt))) {
      throw new Error("Receipt access could not be checked.");
    }
    return r as ReceiptState;
  });
}

/** Never retire an unsynced bill, a pending write, a conflict or a bill with a durable draft. */
export function mayRetireReceipt(order: Order, state: ReceiptState, protectedWork: boolean, baseVersion: number): boolean {
  return !!order.synced && !protectedWork && state.closed && !state.readable && state.version >= baseVersion;
}