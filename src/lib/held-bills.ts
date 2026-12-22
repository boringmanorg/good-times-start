import { supabase } from "@/lib/supabase-app";
import type { Json } from "@/integrations/supabase/types";

/** A bill or kitchen ticket the cloud refused from a counter, waiting for an admin (migration 20261221160000). */
export interface HeldBill {
  restaurant_id: string;
  kind: "order" | "kot";
  record_id: string;
  payload: Json;
  reason: string;
  sent_by_name: string;
  updated_at: string;
}

type Table = {
  from: (t: string) => {
    select: (c: string) => { eq: (k: string, v: string) => { order: (k: string, o: { ascending: boolean }) => Promise<{ data: unknown; error: { message: string } | null }> } };
    upsert: (rows: unknown[], o: { onConflict: string }) => Promise<{ error: { message: string } | null }>;
    delete: () => { eq: (k: string, v: string) => { eq: (k: string, v: string) => { eq: (k: string, v: string) => Promise<{ error: { message: string } | null }> } } };
  };
};
const db = () => supabase as unknown as Table;

/** One card per bill: its order with its kitchen tickets, newest first. */
export interface HeldGroup { order: HeldBill | null; tickets: HeldBill[]; key: string }
export function groupHeldBills(rows: HeldBill[]): HeldGroup[] {
  const groups = new Map<string, HeldGroup>();
  for (const r of rows) {
    const p = (r.payload ?? {}) as Record<string, unknown>;
    const key = r.kind === "order" ? r.record_id : typeof p["orderUid"] === "string" ? (p["orderUid"] as string) : `kot:${r.record_id}`;
    const g = groups.get(key) ?? { order: null, tickets: [], key };
    if (r.kind === "order") g.order = r; else g.tickets.push(r);
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => ((b.order ?? b.tickets[0])?.updated_at ?? "").localeCompare((a.order ?? a.tickets[0])?.updated_at ?? ""));
}

/** Plain words for a held bill: "Table D2 · Amrudheen D · ₹0 (NC) · 46 items". */
export function heldBillLine(g: HeldGroup): string {
  const p = (g.order?.payload ?? {}) as Record<string, unknown>;
  const lines = Array.isArray(p["lines"]) ? (p["lines"] as { qty?: number }[]) : [];
  const items = lines.reduce((n, l) => n + (typeof l.qty === "number" ? l.qty : 0), 0);
  const customer = p["customer"] as { name?: string } | undefined;
  const total = typeof p["total"] === "number" ? (p["total"] as number) : null;
  const nc = typeof p["discountPct"] === "number" && (p["discountPct"] as number) >= 100;
  return [
    typeof p["tableLabel"] === "string" && p["tableLabel"] ? `Table ${p["tableLabel"] as string}` : g.order ? "Counter bill" : "Kitchen tickets",
    customer?.name,
    total === null ? null : `₹${Math.round(total).toLocaleString("en-IN")}${nc ? " (NC)" : ""}`,
    g.order ? `${items} item${items === 1 ? "" : "s"}` : `${g.tickets.length} ticket${g.tickets.length === 1 ? "" : "s"}`,
  ].filter(Boolean).join(" · ");
}

export async function loadHeldBills(restaurantId: string): Promise<HeldBill[]> {
  const { data, error } = await db().from("held_bills").select("restaurant_id,kind,record_id,payload,reason,sent_by_name,updated_at")
    .eq("restaurant_id", restaurantId).order("updated_at", { ascending: false });
  // Before the migration runs, the table is missing: nothing is held anywhere yet.
  if (error) return [];
  return dropStale(restaurantId, (data ?? []) as HeldBill[]);
}

/**
 * A held copy of a bill the cloud already has closed (or removed), or of a kitchen ticket the cloud
 * already has, is stale: accepting it would try to rewrite a closed bill (owner, 22 Dec 2026: Hut 1
 * POS/0238 was offered again after it was closed). Those are cleared, never offered.
 */
async function dropStale(restaurantId: string, rows: HeldBill[]): Promise<HeldBill[]> {
  if (!rows.length) return rows;
  const stale = new Set<string>();
  for (const kind of ["order", "kot"] as const) {
    const ids = rows.filter((r) => r.kind === kind).map((r) => r.record_id);
    if (!ids.length) continue;
    const { data, error } = await supabase.from("restaurant_records").select("record_id, payload, deleted")
      .eq("restaurant_id", restaurantId).eq("kind", kind).in("record_id", ids);
    if (error) return rows; // can't tell: show them as they are
    for (const r of (data ?? []) as { record_id: string; payload: { status?: string } | null; deleted: boolean }[]) {
      const closed = r.deleted || ["settled", "void", "cancelled"].includes(r.payload?.status ?? "");
      if (kind === "kot" || closed) stale.add(`${kind}:${r.record_id}`);
    }
  }
  // Tickets of a bill that is itself stale go with it.
  for (const r of rows) {
    const orderUid = (r.payload as Record<string, unknown> | null)?.["orderUid"];
    if (r.kind === "kot" && typeof orderUid === "string" && stale.has(`order:${orderUid}`)) stale.add(`kot:${r.record_id}`);
  }
  for (const key of stale) {
    const at = key.indexOf(":");
    await clearHeldCopy(restaurantId, key.slice(0, at), key.slice(at + 1));
  }
  return rows.filter((r) => !stale.has(`${r.kind}:${r.record_id}`));
}

/** The counter leaves a copy of what the cloud refused. Best effort: the counter keeps its own copy regardless. */
export async function sendHeldCopies(restaurantId: string, rows: { kind: string; record_id: string; payload: unknown; reason?: string }[], name: string): Promise<boolean> {
  const copies = rows.filter((r) => r.kind === "order" || r.kind === "kot").map((r) => ({
    restaurant_id: restaurantId, kind: r.kind, record_id: r.record_id, payload: r.payload,
    reason: (r.reason ?? "").slice(0, 500), sent_by_name: name.slice(0, 120), updated_at: new Date().toISOString(),
  }));
  if (!copies.length) return true;
  try {
    const { error } = await db().from("held_bills").upsert(copies, { onConflict: "restaurant_id,kind,record_id" });
    return !error;
  } catch { return false; /* table not there yet, or offline */ }
}

export async function clearHeldCopy(restaurantId: string, kind: string, recordId: string): Promise<void> {
  try { await db().from("held_bills").delete().eq("restaurant_id", restaurantId).eq("kind", kind).eq("record_id", recordId); } catch { /* best effort */ }
}
