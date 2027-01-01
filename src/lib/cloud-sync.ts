import { getDeviceId } from "./terminal-actions";
import { supabase } from "@/lib/supabase-app";
import { flushOfflineClaims, freshRestaurantNumber } from "@/lib/restaurant-numbering";
import { SyncScheduler } from "./sync-scheduler";
import { broadcastSyncAll, startTerminalSignals } from "./terminal-signal";
import type { Json } from "@/integrations/supabase/types";
import {
  applyEntryToLevels,
  getDb,
  kotsForBill,
  getSettings,
  markDirty,
  onLocalChange,
  unsentKeys,
  type OutboxEntry,
} from "@/lib/db";
import { deductInventory } from "@/lib/inventory";
import { withCustomerId } from "@/lib/customer-logic";
import { recordSaleConsumption } from "@/lib/stock-actions";
import {
  RECORD_KINDS,
  isCustomerPayload,
  isDayClosePayload,
  isLedgerPayload,
  isMaterialPayload,
  isStockEntryPayload,
  isSupplierPayload,
  isInventoryPayload,
  isKotPayload,
  isMenuPayload,
  isOrderPayload,
  isSettingsPayload,
  settingsForDevice,
  isTablePayload,
  outboxKey,
  pullStartFrom,
  toSharedPayload,
  type RecordKind,
} from "@/lib/sync-core";
import type { InventoryItem, Kot, Order } from "@/lib/types";
import { saveSyncError, setLiveStatus } from "@/lib/sync-status";
import { HELD_REASONS_KEY, parseHeldReasons } from "@/lib/bill-cloud-state";
import { clearHeldCopy, sendHeldCopies } from "@/lib/held-bills";
import { readRememberedStaff } from "@/lib/staff-cache";
import { repairedSettlementPayments } from "./payment-logic";
import { computeTotals } from "./billing";
import { PRIVATE_ACCOUNTS_CACHE, PRIVATE_COSTING_CACHE, scrubCostingCache } from "./private-local-data";
import { materialForRole, menuForRole } from "./costing-privacy";
import { syncDeletedGuests } from "./deleted-guests";

// Backwards-compatible exports for existing sync consumers and tests. New shell code imports
// these lightweight helpers from sync-status directly, without loading the sync engine.
export {
  clearSyncNotice,
  describeNotice,
  getLiveStatus,
  getSyncSnapshot,
  onLiveStatus,
  saveSyncError,
} from "@/lib/sync-status";
import {
  baseKey,
  buildUnits,
  isMissingRpc,
  isPushResults,
  keepsBasePayload,
  mergeOrder,
  parseBase,
  parseConflicts,
  type PushResult,
  type SyncConflict,
  type UnitRow,
} from "@/lib/record-versions";

/**
 * Live sync for a restaurant's devices.
 *
 * IndexedDB stays the source of truth for the screen, so billing and the kitchen
 * board keep working offline. Local edits go into the outbox (see markDirty);
 * a sync pushes them to restaurant_records, then pulls everything newer than
 * the last cursor. A realtime ping from Postgres triggers a pull, so a KOT sent
 * from the counter shows on the kitchen screen within seconds.
 */

const PUSH_BATCH = 200;
const PULL_PAGE = 500;

interface RemoteRow {
  kind: string;
  record_id: string;
  payload: Json;
  deleted: boolean;
  updated_at: string;
  /** Server-owned version (migration 0020); absent on servers without it. */
  version?: number;
}

/**
 * null = not probed yet, true = push_restaurant_records is deployed, false =
 * legacy server: keep the old upsert path so this build can ship before the migration.
 */
let versionedServer: boolean | null = null;
/** Test hook. */
export function resetVersionedServerProbe() {
  versionedServer = null;
}

const CONFLICTS_KEY = "syncConflicts";
const MAX_MERGES_PER_SYNC = 3;

async function readConflicts(): Promise<SyncConflict[]> {
  return parseConflicts((await getDb().meta.get(CONFLICTS_KEY))?.value);
}

async function writeConflicts(list: SyncConflict[]) {
  if (list.length) await getDb().meta.put({ key: CONFLICTS_KEY, value: JSON.stringify(list) });
  else await getDb().meta.delete(CONFLICTS_KEY);
}

async function readBaseVersion(kind: RecordKind, recordId: string) {
  return parseBase((await getDb().meta.get(baseKey(kind, recordId)))?.value);
}

async function writeBase(kind: RecordKind, recordId: string, version: number, payload: unknown) {
  await getDb().meta.put({
    key: baseKey(kind, recordId),
    value: JSON.stringify(keepsBasePayload(kind) ? { version, payload } : { version }),
  });
}

const isKind = (kind: string): kind is RecordKind =>
  (RECORD_KINDS as readonly string[]).includes(kind);

async function readLocal(kind: RecordKind, recordId: string): Promise<unknown> {
  const db = getDb();
  switch (kind) {
    case "settings": {
      const settings = await getSettings();
      return settings.name ? settings : undefined;
    }
    case "menu":
      return db.menu.get(recordId);
    case "table":
      return db.restTables.get(recordId);
    case "inventory":
      return db.inventory.get(recordId);
    case "order":
      return db.orders.where("uid").equals(recordId).first();
    case "kot":
      return db.kots.where("uid").equals(recordId).first();
    case "material":
      return db.materials.get(recordId);
    case "supplier":
      return db.suppliers.get(recordId);
    case "stock_entry":
      return db.stockEntries.get(recordId);
    case "customer":
      return db.customers.get(recordId);
    case "day_close":
      return db.dayCloses.get(recordId);
    case "ledger":
      return db.ledger.get(recordId);
  }
}

type PushRow = {
  restaurant_id: string;
  kind: string;
  record_id: string;
  payload: Json;
  deleted: boolean;
};

async function upsert(rows: PushRow[]) {
  if (!rows.length) return null;
  const { error } = await supabase
    .from("restaurant_records")
    .upsert(rows as (PushRow & { payload: NonNullable<Json> })[], { onConflict: "restaurant_id,kind,record_id" });
  return error;
}

/** The cloud said no (a role rule), as opposed to "couldn't reach the cloud". */
export function isRefusal(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === "42501" ||
    /row-level security|only the owner or a manager|made before launch/i.test(error.message ?? "") ||
    // A changed copy of a bill the cloud already has settled: retrying never helps, so the cloud's
    // copy is taken instead (owner, 22 Dec 2026: an accepted stale Hut 1 copy stuck the admin's sync).
    /a correction can change only|each correction must add one entry|corrected only within 48 hours|first settlement time must be kept/i.test(error.message ?? "")
  );
}

/**
 * Upload a batch. If the cloud refuses some rows (a cashier's device holding a
 * menu change, a changed settled bill), find them one by one so every allowed
 * change still goes through. Returns the refused rows; throws on network errors.
 */
type RefusedRow = PushRow & { prelaunch?: boolean; reason?: string };

const UNNUMBERED =
  /Update the POS app before creating numbered records|number was not allocated for this submission/i;

/**
 * The cloud refuses a bill or kitchen ticket whose number it didn't hand out: one
 * numbered by an older counter version, or a spare number used offline after the
 * numbering was reset. Instead of dropping the record, give it a fresh cloud number
 * (keeping the printed one for reference) and re-queue it so it reaches history.
 */
async function renumberStuckRecord(row: PushRow, message: string | undefined): Promise<boolean> {
  if ((row.kind !== "kot" && row.kind !== "order") || !UNNUMBERED.test(message ?? "")) return false;
  try {
    const db = getDb();
    if (row.kind === "order") {
      const local = await db.orders.where("uid").equals(row.record_id).first();
      if (!local || local.id === undefined) return false;
      const { number, requestId } = await freshRestaurantNumber("POS");
      await db.orders.put({
        ...local,
        billNo: number,
        numberRequestId: requestId,
        ...(local.billNo !== number ? { printedBillNo: local.printedBillNo ?? local.billNo } : {}),
        synced: false,
      });
      const tickets = await kotsForBill(local.uid, local.id);
      for (const k of tickets) if (k.id !== undefined) await db.kots.put({ ...k, billNo: number });
      await markDirty(
        ["order", row.record_id],
        ...tickets.map((k): [RecordKind, string] => ["kot", k.uid ?? ""]),
      );
      return true;
    }
    const local = await db.kots.where("uid").equals(row.record_id).first();
    if (!local || local.id === undefined) return false;
    const submissionId =
      local.submissionId && /^[0-9a-f-]{36}$/i.test(local.submissionId)
        ? local.submissionId
        : crypto.randomUUID();
    const { number: kotNo, requestId: numberRequestId } = await freshRestaurantNumber("KOT");
    const siblings = local.submissionId
      ? await db.kots.where("submissionId").equals(local.submissionId).toArray()
      : [local];
    for (const k of siblings) {
      if (k.id === undefined) continue;
      await db.kots.put({
        ...k,
        submissionId,
        numberRequestId,
        kotNo,
        ...(k.kotNo && k.kotNo !== kotNo ? { printedKotNo: k.printedKotNo ?? k.kotNo } : {}),
      });
    }
    await markDirty(...siblings.map((k): [RecordKind, string] => ["kot", k.uid ?? ""]));
    return true;
  } catch {
    return false;
  }
}

async function upsertAllowed(rows: PushRow[]): Promise<RefusedRow[]> {
  const error = await upsert(rows);
  if (!error) return [];
  if (!isRefusal(error)) throw error;
  const refused: RefusedRow[] = [];
  for (const row of rows) {
    const one = await upsert([row]);
    if (!one) continue;
    if (!isRefusal(one)) throw one;
    if (await renumberStuckRecord(row, one.message)) continue;
    // The launch cut-off refuses bills and tickets made before the restaurant launched.
    refused.push(/made before launch/i.test(one.message ?? "") ? { ...row, prelaunch: true } : { ...row, reason: one.message ?? "" });
  }
  return refused;
}

/** Put this device back in line with the cloud for records the cloud refused. */
async function restoreRefused(restaurantId: string, refused: RefusedRow[]): Promise<void> {
  const byKind = new Map<string, string[]>();
  for (const r of refused) byKind.set(r.kind, [...(byKind.get(r.kind) ?? []), r.record_id]);
  const rows: RemoteRow[] = [];
  for (const [kind, ids] of byKind) {
    const { data, error } = await supabase
      .from("restaurant_records")
      .select("kind, record_id, payload, deleted, updated_at")
      .eq("restaurant_id", restaurantId)
      .eq("kind", kind)
      .in("record_id", ids);
    if (error) throw error;
    const found = (data ?? []) as RemoteRow[];
    // A bill closed elsewhere that this counter still runs: keep the running copy for
    // continueClosedBills (after the pull), which moves its later items onto a continuing bill.
    const stillRunning = new Set<string>();
    // Closed in the cloud already (a counter may not even be able to read it): take the cloud's state.
    const closedThere = new Set<string>();
    if (kind === "order") {
      const facts = await closedBillFacts(restaurantId, ids.filter((id) => !found.some((f) => f.record_id === id)));
      for (const id of ids) {
        const f = found.find((x) => x.record_id === id);
        const fact = facts.find((x) => x.record_id === id);
        if (!f && !fact) continue;
        // Deleted for every terminal keeps its own path (restored as removed below).
        const closed = f ? !f.deleted && isClosedStatus((f.payload as unknown as Order).status) : !fact!.deleted && isClosedStatus(fact!.status);
        if (!closed) continue;
        const local = await getDb().orders.where("uid").equals(id).first();
        if (!local) continue;
        if (local.status === "held" && !local.continuationOf) stillRunning.add(id);
        else {
          await adoptClosedCopy(restaurantId, local, f ? (f.payload as unknown as Order) : null, fact);
          closedThere.add(id);
        }
      }
      if (stillRunning.size) await holdRecords("order", [...stillRunning]);
    }
    const fromCloud = found.filter((f) => !stillRunning.has(f.record_id) && !closedThere.has(f.record_id));
    // Held first (holdRefusedFirst); the cloud's copy now takes over, so they stop being held.
    if (kind === "order" || kind === "kot") await releaseHeld(kind, fromCloud.map((f) => f.record_id));
    rows.push(...fromCloud);
    // Refused new records exist only here. Bills and kitchen tickets are financial/kitchen
    // history and may already be on paper: never erase them; keep them local for recovery.
    if (kind === "order" || kind === "kot") {
      const keep = ids.filter(
        (id) =>
          !found.some((f) => f.record_id === id) &&
          !stillRunning.has(id) &&
          !closedThere.has(id) &&
          !refused.some((r) => r.record_id === id && r.prelaunch),
      );
      if (keep.length) {
        await holdRecords(kind, keep, Object.fromEntries(refused.filter((r) => keep.includes(r.record_id)).map((r) => [r.record_id, r.reason ?? ""])));
        // And leave a copy where the admin can see it and accept it (held-bills.ts): no bill stays
        // on one counter just because a rule stopped this login from uploading it.
        await sendHeldCopies(restaurantId, refused.filter((r) => r.kind === kind && keep.includes(r.record_id)), readRememberedStaff()?.displayName ?? "");
      }
      // Pre-launch test bills/KOTs are not the restaurant's books: those are still removed.
      const prelaunchIds = ids.filter((id) => !keep.includes(id) && !found.some((f) => f.record_id === id) && !stillRunning.has(id) && !closedThere.has(id));
      await releaseHeld(kind, prelaunchIds);
      for (const id of prelaunchIds)
          rows.push({
            kind,
            record_id: id,
            payload: {} as Json,
            deleted: true,
            updated_at: new Date(0).toISOString(),
          });
      continue;
    }
    for (const id of ids)
      if (!found.some((f) => f.record_id === id))
        rows.push({
          kind,
          record_id: id,
          payload: {} as Json,
          deleted: true,
          updated_at: new Date(0).toISOString(),
        });
  }
  await applyRemote(rows);
  const db = getDb();
  const prelaunch = refused.filter((r) => r.prelaunch).length;
  await db.meta.put({
    key: "syncNotice",
    value: JSON.stringify({
      at: Date.now(),
      count: refused.length - prelaunch,
      kinds: [...new Set(refused.filter((r) => !r.prelaunch).map((r) => r.kind))],
      prelaunch,
    }),
  });
}

async function push(restaurantId: string): Promise<void> {
  const db = getDb();
  // Numbers the counter gave offline are claimed in order before their bills and tickets go up.
  // A failed claim must never hold back every other upload: the bills still go up, and any
  // number the cloud won't accept is replaced with a fresh one by renumberStuckRecord.
  try {
    await flushOfflineClaims();
  } catch (error) {
    console.warn("Offline number claims will retry on the next sync", error);
  }
  for (;;) {
    const entries: OutboxEntry[] = await db.outbox.orderBy("at").limit(PUSH_BATCH).toArray();
    if (!entries.length) return;

    const rows: PushRow[] = [];
    for (const entry of entries) {
      // Older counters saved NC/empty split tenders as amount=0. Persist the safe
      // repair locally before retrying the original bill and atomic settlement unit.
      if (entry.kind === "order") {
        await db.transaction("rw", db.orders, async () => {
          const order = await db.orders.where("uid").equals(entry.recordId).first();
          if (!order || order.id === undefined) return;
          const payments = repairedSettlementPayments(order);
          if (payments) await db.orders.update(order.id, { payments, synced: false });
        });
      }
      const local = await readLocal(entry.kind, entry.recordId);
      if (entry.kind === "settings" && local === undefined) continue;
      rows.push({
        restaurant_id: restaurantId,
        kind: entry.kind,
        record_id: entry.recordId,
        payload: (local === undefined ? {} : toSharedPayload(entry.kind, local)) as Json,
        deleted: local === undefined,
      });
    }

    if (versionedServer !== false) {
      const outcome = await pushVersioned(restaurantId, entries, rows);
      if (outcome === "done") continue;
      if (outcome === "stalled") return;
    }

    // A refused change is dropped and the cloud's copy restored, never retried forever:
    // one change this device isn't allowed to make must not hold up every other change.
    const refused = await upsertAllowed(rows);
    // Hold refused bills/tickets BEFORE they leave the outbox: if anything after this fails (the
    // connection drops mid-restore), they are still offered again instead of sitting unsent.
    await holdRefusedFirst(refused);

    await db.transaction("rw", db.outbox, async () => {
      for (const entry of entries) {
        const current = await db.outbox.get(entry.key);
        if (current && current.at === entry.at) await db.outbox.delete(entry.key);
      }
    });
    for (const row of rows)
      if (!refused.some((r) => r.kind === row.kind && r.record_id === row.record_id)) await clearHeldReason(restaurantId, outboxKey(row.kind as RecordKind, row.record_id));
    if (refused.length) await restoreRefused(restaurantId, refused);
    if (entries.length < PUSH_BATCH) return;
  }
}

const mergeAttempts = new Map<string, number>();

/**
 * Versioned push (migration 0020). Returns "legacy" when the server doesn't have
 * the function yet, "stalled" when nothing could leave the outbox this round
 * (e.g. a unit waiting on a conflict), otherwise "done".
 */

/** Push with this terminal's device id, so the cloud audit log names the device; older clouds get the plain push. */
let deviceAwarePush = true;
async function pushUnits(restaurantId: string, units: unknown) {
  if (deviceAwarePush) {
    let device: string | null = null;
    try {
      device = await getDeviceId();
    } catch {
      /* storage unavailable */
    }
    const res = await supabase.rpc(
      "push_restaurant_records_from" as never,
      { _restaurant_id: restaurantId, _units: units, _device: device } as never,
    );
    // Only an older cloud without the device-aware call turns it off; any other error is the push's own.
    if (!(
      res.error &&
      isMissingRpc(res.error) &&
      /push_restaurant_records_from/.test(res.error.message ?? "")
    ))
      return res;
    deviceAwarePush = false;
  }
  return supabase.rpc(
    "push_restaurant_records" as never,
    { _restaurant_id: restaurantId, _units: units } as never,
  );
}

async function pushVersioned(
  restaurantId: string,
  entries: OutboxEntry[],
  rows: PushRow[],
): Promise<"legacy" | "stalled" | "done"> {
  const db = getDb();
  const unitRows: UnitRow[] = [];
  for (const row of rows) {
    const base = await readBaseVersion(row.kind as RecordKind, row.record_id);
    unitRows.push({
      kind: row.kind as RecordKind,
      record_id: row.record_id,
      payload: row.payload,
      deleted: row.deleted,
      base_version: base?.version ?? null,
    });
  }
  const grouped = buildUnits(unitRows);
  const units = grouped.map((unit) => ({ rows: unit }));
  const siblingsOf = new Map<string, string[]>();
  for (const unit of grouped) {
    const keys = unit.map((r) => outboxKey(r.kind, r.record_id));
    for (const k of keys)
      siblingsOf.set(
        k,
        keys.filter((x) => x !== k),
      );
  }
  const rowByKey = new Map(rows.map((r) => [outboxKey(r.kind as RecordKind, r.record_id), r]));
  const { data, error } = await pushUnits(restaurantId, units);
  if (error && isMissingRpc(error)) {
    versionedServer = false;
    return "legacy";
  }
  if (error) throw error;
  if (!isPushResults(data)) {
    versionedServer = false;
    return "legacy";
  }
  versionedServer = true;

  const results = data as PushResult[];
  const done = new Set<string>();
  const refused: RefusedRow[] = [];
  const conflicts = await readConflicts();
  let progressed = false;
  let validationError: Error | undefined;

  for (const result of results) {
    if (!isKind(result.kind)) continue;
    const key = outboxKey(result.kind, result.record_id);
    const sent = rows.find((r) => r.kind === result.kind && r.record_id === result.record_id);
    switch (result.status) {
      case "applied":
        await writeBase(result.kind, result.record_id, result.version, sent?.payload);
        await clearHeldReason(restaurantId, key);
        done.add(key);
        mergeAttempts.delete(key);
        break;
      case "duplicate": {
        // The kitchen already has this ticket from an earlier attempt: drop the local copy.
        const local = await db.kots.where("uid").equals(result.record_id).first();
        if (local?.id !== undefined) await db.kots.delete(local.id);
        done.add(key);
        break;
      }
      case "rolled_back":
        break; // stays queued; retried with its unit
      case "error":
        if (!isRefusal(result)) {
          // The server already committed unrelated units. A bad bill must remain
          // queued, but must not prevent acknowledging those successful uploads.
          validationError ??= Object.assign(new Error(result.message ?? "Sync failed"), {
            code: result.code,
          });
          break;
        }
        if (sent && (await renumberStuckRecord(sent, result.message))) {
          done.add(key);
          break;
        }
        if (sent)
          refused.push(
            /made before launch/i.test(result.message ?? "") ? { ...sent, prelaunch: true } : { ...sent, reason: result.message ?? "" },
          );
        done.add(key);
        // A settlement unit is all-or-nothing: its stock entry and table go back to the cloud copy too.
        for (const sib of siblingsOf.get(key) ?? []) {
          const r = rowByKey.get(sib);
          if (r) {
            refused.push(r);
            done.add(sib);
          }
        }
        break;
      case "conflict": {
        if (result.race || typeof result.version !== "number") break; // insert race: just retry
        const remote = {
          version: result.version,
          payload: result.payload ?? {},
          deleted: !!result.deleted,
        };
        const attempts = (mergeAttempts.get(key) ?? 0) + 1;
        mergeAttempts.set(key, attempts);
        const resolved =
          attempts <= MAX_MERGES_PER_SYNC &&
          (await tryAutoMerge(result.kind, result.record_id, remote));
        if (resolved) {
          progressed = true;
          break;
        } // re-queued against the new base
        const local = await readLocal(result.kind, result.record_id);
        const reasons =
          result.kind === "order" && isOrderPayload(local) && isOrderPayload(remote.payload)
            ? mergeOrder(
                parseBaseOrder(await readBaseVersion(result.kind, result.record_id)),
                local,
                remote.payload,
              ).conflicts
            : [`${result.kind} changed on another device`];
        const label =
          result.kind === "order" && isOrderPayload(local)
            ? `Bill ${local.billNo}`
            : `${result.kind} ${result.record_id}`;
        const next = conflicts.filter((c) => c.key !== key);
        const related = siblingsOf.get(key) ?? [];
        next.push({
          key,
          kind: result.kind,
          recordId: result.record_id,
          label,
          reasons: reasons.length ? reasons : ["Changed on another device"],
          local: local ?? null,
          remote,
          at: Date.now(),
          ...(related.length ? { related } : {}),
        });
        for (const sib of related) done.add(sib); // held back with the bill so stock/table never commit without it
        conflicts.splice(0, conflicts.length, ...next);
        done.add(key); // leaves the outbox; local copy is kept and shown in the conflict alert
        break;
      }
    }
  }
  await writeConflicts(conflicts);
  await holdRefusedFirst(refused);

  await db.transaction("rw", db.outbox, async () => {
    for (const entry of entries) {
      if (!done.has(entry.key)) continue;
      const current = await db.outbox.get(entry.key);
      if (current && current.at === entry.at) await db.outbox.delete(entry.key);
    }
  });
  if (refused.length) await restoreRefused(restaurantId, refused);
  if (validationError) throw validationError;
  return done.size || progressed ? "done" : "stalled";
}

function parseBaseOrder(base: { payload?: unknown } | null): Order | undefined {
  return base && isOrderPayload(base.payload) ? base.payload : undefined;
}

/** Merge a running bill edited on two devices; on success the merged copy is queued again. */
async function tryAutoMerge(
  kind: RecordKind,
  recordId: string,
  remote: { version: number; payload: unknown; deleted: boolean },
): Promise<boolean> {
  const db = getDb();
  if (kind !== "order") {
    // Tables, menu, stock and other records keep their established last-writer-wins rule,
    // now applied explicitly on top of the newest server version instead of blindly.
    await writeBase(kind, recordId, remote.version, undefined);
    await markDirty([kind, recordId]);
    return true;
  }
  if (remote.deleted || !isOrderPayload(remote.payload)) return false;
  const local = await db.orders.where("uid").equals(recordId).first();
  if (!local) return false;
  const base = parseBaseOrder(await readBaseVersion(kind, recordId));
  const { order } = mergeOrder(base, local, { ...remote.payload, uid: recordId });
  if (!order) return false;
  await db.orders.put({
    ...order,
    ...(local.id !== undefined ? { id: local.id } : {}),
    uid: recordId,
    synced: false,
  });
  await writeBase(kind, recordId, remote.version, remote.payload);
  await markDirty(["order", recordId]);
  return true;
}

/**
 * Staff decision on a conflict. "mine" re-sends this device's copy on top of the
 * latest cloud version; "cloud" discards the local copy and shows the cloud's.
 */
export async function resolveSyncConflict(key: string, choice: "mine" | "cloud"): Promise<void> {
  const conflicts = await readConflicts();
  const conflict = conflicts.find((c) => c.key === key);
  if (!conflict) return;
  await writeConflicts(conflicts.filter((c) => c.key !== key));
  const related = (conflict.related ?? []).map((k) => {
    const at = k.indexOf(":");
    return [k.slice(0, at), k.slice(at + 1)] as [RecordKind, string];
  });
  if (choice === "mine") {
    if (conflict.remote)
      await writeBase(
        conflict.kind,
        conflict.recordId,
        conflict.remote.version,
        conflict.remote.payload,
      );
    await markDirty([conflict.kind, conflict.recordId], ...related);
    return;
  }
  if (conflict.remote) {
    await applyRemote([
      {
        kind: conflict.kind,
        record_id: conflict.recordId,
        payload: conflict.remote.payload as Json,
        deleted: conflict.remote.deleted,
        updated_at: new Date().toISOString(),
        version: conflict.remote.version,
      },
    ]);
  }
  // Held-back stock entry / table: replace with the cloud's copies (local-only ones are removed).
  const restaurantId = (await getDb().meta.get("restaurantId"))?.value;
  if (related.length && typeof restaurantId === "string" && restaurantId) {
    await restoreRefused(
      restaurantId,
      related.map(([kind, record_id]) => ({
        restaurant_id: restaurantId,
        kind,
        record_id,
        payload: {} as Json,
        deleted: false,
      })),
    );
  }
}

export async function listSyncConflicts(): Promise<SyncConflict[]> {
  return readConflicts();
}

/**
 * Bills set aside as conflicts stop following the cloud until staff choose. Each sync
 * re-checks them against the cloud's latest copy and clears any that now merge safely
 * (for example, this device's copy holds nothing the cloud lacks), so a terminal never
 * stays stuck showing an old bill or old guest details.
 */
async function healConflicts(restaurantId: string): Promise<void> {
  const conflicts = (await readConflicts()).filter((c) => c.kind === "order");
  if (!conflicts.length) return;
  const { data, error } = await supabase
    .from("restaurant_records")
    .select("kind, record_id, payload, deleted, updated_at, version")
    .eq("restaurant_id", restaurantId)
    .eq("kind", "order")
    .in(
      "record_id",
      conflicts.map((c) => c.recordId),
    );
  if (error) return; // try again next sync
  const db = getDb();
  for (const c of conflicts) {
    const row = (data ?? []).find((r) => r.record_id === c.recordId) as RemoteRow | undefined;
    if (!row || row.deleted || !isOrderPayload(row.payload) || typeof row.version !== "number")
      continue;
    const local = await db.orders.where("uid").equals(c.recordId).first();
    const remote = { ...(row.payload as unknown as Order), uid: c.recordId };
    const merged = local
      ? mergeOrder(parseBaseOrder(await readBaseVersion("order", c.recordId)), local, remote).order
      : remote;
    if (!merged) continue; // a real clash: staff still decide
    await writeConflicts((await readConflicts()).filter((x) => x.key !== c.key));
    const { id: _localId, ...mergedShared } = merged;
    if (
      !local ||
      JSON.stringify(toSharedPayload("order", mergedShared)) ===
        JSON.stringify(toSharedPayload("order", remote))
    ) {
      await applyRemote([row]); // the cloud copy already holds everything
    } else {
      await db.orders.put({
        ...merged,
        ...(local.id !== undefined ? { id: local.id } : {}),
        uid: c.recordId,
        synced: false,
      });
      await writeBase("order", c.recordId, row.version, row.payload);
      await markDirty(["order", c.recordId]);
    }
  }
}

/**
 * Show another terminal's change the moment its realtime notice arrives, using the row the notice
 * carries, instead of waiting for a push-then-pull round trip. Only complete, versioned rows are
 * applied (applyRemote still skips local unsent edits, conflicts and older versions); the follow-up
 * sync still runs and stays the source of truth.
 */
export async function applyLiveChange(change: {
  eventType?: string;
  new?: unknown;
}): Promise<boolean> {
  if (change.eventType !== "INSERT" && change.eventType !== "UPDATE") return false;
  const row = change.new as Partial<RemoteRow> | null | undefined;
  if (
    !row ||
    typeof row.kind !== "string" ||
    typeof row.record_id !== "string" ||
    typeof row.version !== "number" ||
    typeof row.deleted !== "boolean" ||
    row.payload === undefined ||
    row.payload === null
  )
    return false;
  if (!isKind(row.kind)) return false;
  await applyRemote([row as RemoteRow]);
  return true;
}

/** Fetch one bill (and its KOTs) from the cloud for a link opened on a device that doesn't have it yet. RLS limits it to the member's restaurant. */
export async function fetchBillFromCloud(billUid: string): Promise<boolean> {
  if (!navigator.onLine || !/^[0-9a-f-]{36}$/i.test(billUid)) return false;
  const { data, error } = await supabase
    .from("restaurant_records")
    .select("kind, record_id, payload, deleted, updated_at, version")
    .eq("kind", "order")
    .eq("record_id", billUid)
    .limit(1);
  if (error || !data?.length) return false;
  await applyRemote(data as unknown as RemoteRow[]);
  return true;
}

async function applyRemote(rows: RemoteRow[]): Promise<void> {
  const db = getDb();
  const rememberedRole = readRememberedStaff()?.role;
  const settings = await getSettings();
  // The outbox is read inside the same transaction, so a local edit can't slip in between the check and the write.
  await db.transaction(
    "rw",
    [
      db.outbox,
      db.menu,
      db.restTables,
      db.inventory,
      db.orders,
      db.kots,
      db.meta,
      db.materials,
      db.suppliers,
      db.stockEntries,
      db.customers,
      db.dayCloses,
      db.materialLevels,
      db.ledger,
    ],
    async () => {
      const pending = new Set((await db.outbox.toCollection().primaryKeys()).map(String));
      const conflicted = new Set(
        parseConflicts((await db.meta.get(CONFLICTS_KEY))?.value).map((c) => c.key),
      );
      // Bills the cloud refused stay as this counter has them until they're sorted out (continueClosedBills).
      const heldBack = new Set((await readHeld()).map(([k, r]) => outboxKey(k, r)));
      for (const row of rows) {
        if (!isKind(row.kind)) continue;
        if ((row.kind === "ledger" || row.kind === "day_close") && rememberedRole && rememberedRole !== "owner" && rememberedRole !== "manager") continue;
        const key = outboxKey(row.kind, row.record_id);
        // Local edits that haven't been pushed yet win; they'll be pushed against their recorded base version.
        // Records awaiting a staff conflict decision keep this device's copy on screen.
        if (pending.has(key) || conflicted.has(key) || (row.kind === "order" && heldBack.has(key))) continue;
        if (typeof row.version === "number") {
          // Realtime and pulls can arrive out of order: never let an older copy replace a newer one.
          const known = parseBase((await db.meta.get(baseKey(row.kind, row.record_id)))?.value);
          if (known && known.version > row.version) continue;
          await db.meta.put({
            key: baseKey(row.kind, row.record_id),
            value: JSON.stringify(
              keepsBasePayload(row.kind)
                ? { version: row.version, payload: row.payload }
                : { version: row.version },
            ),
          });
        }
        const payload: unknown = row.payload;
        const id = row.record_id;

        switch (row.kind) {
          case "settings":
            if (!row.deleted && isSettingsPayload(payload))
              await db.meta.put({ key: "restaurantSettings", value: JSON.stringify(settingsForDevice(payload)) });
            break;
          case "menu":
            if (row.deleted) await db.menu.delete(id);
            else if (isMenuPayload(payload)) await db.menu.put({ ...menuForRole(payload, rememberedRole, settings), id });
            break;
          case "table":
            if (row.deleted) await db.restTables.delete(id);
            else if (isTablePayload(payload)) await db.restTables.put({ ...payload, id });
            break;
          case "inventory":
            if (row.deleted) await db.inventory.delete(id);
            else if (isInventoryPayload(payload)) {
              const item: InventoryItem = { ...payload, id, synced: true };
              await db.inventory.put(item);
            }
            break;
          case "order": {
            const existing = await db.orders.where("uid").equals(id).first();
            if (row.deleted) {
              if (existing?.id !== undefined) await db.orders.delete(existing.id);
              break;
            }
            if (!isOrderPayload(payload)) break;
            const { id: _ignored, ...rest } = payload;
            // Bills from older app versions may lack the guest index; add it so guest lookups stay indexed.
            const order: Order = withCustomerId(
              existing?.id !== undefined
                ? { ...rest, id: existing.id, uid: id, synced: true }
                : { ...rest, uid: id, synced: true },
            );
            const orderId = Number(await db.orders.put(order));
            // Tickets can arrive before their bill (they are older); link them now, otherwise
            // the counter would treat already-sent items as "not sent" and offer to send them again.
            await db.kots
              .where("orderId")
              .equals(0)
              .filter((k) => k.orderUid === id)
              .modify((k) => {
                k.orderId = orderId;
              });
            break;
          }
          case "kot": {
            const existing = await db.kots.where("uid").equals(id).first();
            if (row.deleted) {
              if (existing?.id !== undefined) await db.kots.delete(existing.id);
              break;
            }
            if (!isKotPayload(payload)) break;
            const parent = payload.orderUid
              ? await db.orders.where("uid").equals(payload.orderUid).first()
              : undefined;
            const { id: _ignored, ...rest } = payload;
            const kot: Kot =
              existing?.id !== undefined
                ? { ...rest, id: existing.id, uid: id, orderId: parent?.id ?? existing.orderId }
                : { ...rest, uid: id, orderId: parent?.id ?? 0 };
            await db.kots.put(kot);
            break;
          }
          case "material":
            if (row.deleted) await db.materials.delete(id);
            else if (isMaterialPayload(payload)) await db.materials.put({ ...materialForRole(payload, rememberedRole, settings), id });
            break;
          case "supplier":
            if (row.deleted) await db.suppliers.delete(id);
            else if (isSupplierPayload(payload)) await db.suppliers.put({ ...payload, id });
            break;
          case "stock_entry":
            // Ledger entries also move the cached stock levels; re-applying the same entry is a no-op.
            if (row.deleted) {
              await applyEntryToLevels(db, id, null);
              await db.stockEntries.delete(id);
            } else if (isStockEntryPayload(payload)) {
              const entry = { ...payload, id };
              await applyEntryToLevels(db, id, entry);
              await db.stockEntries.put(entry);
            }
            break;
          case "customer":
            if (row.deleted) await db.customers.delete(id);
            else if (isCustomerPayload(payload)) await db.customers.put({ ...payload, id });
            break;
          case "day_close":
            if (row.deleted) await db.dayCloses.delete(id);
            else if (isDayClosePayload(payload)) await db.dayCloses.put({ ...payload, id });
            break;
          case "ledger":
            if (row.deleted) await db.ledger.delete(id);
            else if (isLedgerPayload(payload)) await db.ledger.put({ ...payload, id });
            break;
        }
      }
    },
  );
}

/** Keys of rows already applied inside the safety overlap: `kind:record_id@updated_at`. */
const PULL_SEEN = "pullSeen";
const seenKey = (r: { kind: string; record_id: string; updated_at: string }) => `${r.kind}:${r.record_id}@${r.updated_at}`;

/** Removed payloads stay private; the normal apply path consumes content-free tombstones. */
async function pullDeletedRecords(restaurantId: string): Promise<void> {
  const role = readRememberedStaff()?.role;
  if (role === "owner" || role === "manager") return; // Admins already read full tombstones.
  const db = getDb();
  const key = `deletedRecords:${restaurantId}`;
  const stored = (await db.meta.get(key))?.value;
  const cursor = typeof stored === "string" ? stored : null;
  const since = cursor ? pullStartFrom(cursor) ?? cursor : null;
  let offset = 0;
  let newest = cursor;
  let blocked = false;
  for (;;) {
    const { data, error } = await supabase.rpc("deleted_record_notices", {
      _restaurant: restaurantId, _offset: offset, ...(since ? { _since: since } : {}),
    });
    if (error?.code === "PGRST202") return; // Rollout: older servers still return normal tombstones.
    if (error) throw error;
    const rows = data ?? [];
    if (!rows.length) break;
    await applyRemote(rows.map((row) => ({ ...row, payload: {}, deleted: true })));
    await db.transaction("rw", db.meta, db.outbox, async () => {
      const pending = new Set(await unsentKeys());
      if (rows.some((row) => pending.has(`${row.kind}:${row.record_id}`))) blocked = true;
    });
    for (const row of rows) if (!newest || row.updated_at > newest) newest = row.updated_at;
    offset += rows.length;
  }
  // Revisit any skipped local change even after its timestamp leaves the overlap window.
  if (newest && !blocked) await db.meta.put({ key, value: newest });
}

async function pull(restaurantId: string): Promise<void> {
  const db = getDb();
  await syncDeletedGuests(restaurantId);
  await pullDeletedRecords(restaurantId);
  const stored = (await db.meta.get("pullCursor"))?.value;
  const cursor = typeof stored === "string" && stored ? stored : null;
  const storedSeen = (await db.meta.get(PULL_SEEN))?.value;
  const seen = new Set<string>(typeof storedSeen === "string" ? (JSON.parse(storedSeen) as string[]) : []);
  const columns = () => (versionedServer === false ? "kind,record_id,payload,deleted,updated_at" : "kind,record_id,payload,deleted,updated_at,version");
  let newest = cursor;
  const applied: RemoteRow[] = [];

  // 1. The 10-second safety overlap behind the cursor catches a row that committed late with an
  //    earlier timestamp. Check it by keys only (a few bytes a row) and download just the rows this
  //    device hasn't applied yet. It used to re-download every recent bill on every poll, which was
  //    most of an idle counter's data use (free plan egress, 11 Dec 2026).
  if (cursor) {
    const overlapFrom = pullStartFrom(cursor) ?? cursor;
    const { data: keys, error: keyError } = await supabase
      .from("restaurant_records")
      .select("kind,record_id,updated_at")
      .eq("restaurant_id", restaurantId)
      .gte("updated_at", overlapFrom)
      .lte("updated_at", cursor)
      .order("updated_at", { ascending: true })
      .limit(PULL_PAGE);
    if (keyError) throw keyError;
    const missed = ((keys ?? []) as unknown as { kind: string; record_id: string; updated_at: string }[]).filter((k) => !seen.has(seenKey(k)));
    if (missed.length) {
      const ids = [...new Set(missed.map((m) => m.record_id))];
      const { data: full, error: fullError } = await supabase
        .from("restaurant_records")
        .select(columns())
        .eq("restaurant_id", restaurantId)
        .in("record_id", ids)
        .gte("updated_at", overlapFrom)
        .lte("updated_at", cursor);
      if (fullError) throw fullError;
      const want = new Set(missed.map(seenKey));
      const rows = ((full ?? []) as unknown as RemoteRow[]).filter((r) => want.has(seenKey(r)));
      if (rows.length) { await applyRemote(rows); applied.push(...rows); }
    }
  }

  // 2. Everything after the cursor, in pages. The first page starts strictly after it (rows at the
  //    cursor were covered above); later pages re-read their boundary timestamp and skip what's applied.
  let from = cursor;
  let strict = !!cursor;
  let seenAtFrom = new Set<string>();
  for (;;) {
    let query = supabase
      .from("restaurant_records")
      .select(columns())
      .eq("restaurant_id", restaurantId)
      .order("updated_at", { ascending: true })
      .limit(PULL_PAGE);
    if (from) query = strict ? query.gt("updated_at", from) : query.gte("updated_at", from);
    const { data, error } = await query;
    if (error && error.code === "42703" && versionedServer !== false) {
      versionedServer = false;
      continue;
    } // column not deployed yet
    if (error) throw error;
    const page = (data ?? []) as unknown as RemoteRow[];
    const rows = page.filter(
      (r) => !(r.updated_at === from && seenAtFrom.has(`${r.kind}:${r.record_id}`)),
    );
    if (rows.length) {
      await applyRemote(rows);
      applied.push(...rows);
      const last = rows[rows.length - 1]!.updated_at;
      if (!newest || last > newest) newest = last;
      const nextSeen = last === from ? seenAtFrom : new Set<string>();
      for (const r of rows) if (r.updated_at === last) nextSeen.add(`${r.kind}:${r.record_id}`);
      seenAtFrom = nextSeen;
      from = last;
      strict = false;
    }
    if (page.length < PULL_PAGE || !rows.length) break;
  }
  if (newest) {
    await db.meta.put({ key: "pullCursor", value: newest });
    // Remember what's applied inside the next overlap window, so the next poll skips it.
    const windowFrom = pullStartFrom(newest) ?? newest;
    for (const r of applied) seen.add(seenKey(r));
    const keep = [...seen].filter((k) => k.slice(k.lastIndexOf("@") + 1) >= windowFrom).slice(-2000);
    await db.meta.put({ key: PULL_SEEN, value: JSON.stringify(keep) });
  }
  await pullOperationalRecords(restaurantId);
}

type OperationalCursor = { at: string; kind: string; id: string; seen?: string[] };
const operationalCursorKey = (restaurantId: string) => `operationalPull:${restaurantId}`;

/**
 * Non-admin devices cannot select menu/material rows directly: their payloads may contain recipes
 * and standard costs. This security-definer read returns the same records, cleaned unless the
 * outlet explicitly turned Dish costing On for the bill desk. A separate cursor keeps the normal
 * bill pull from skipping these rows and keeps their traffic out of every other device's sync.
 */
async function pullOperationalRecords(restaurantId: string): Promise<void> {
  const role = readRememberedStaff()?.role;
  if (!role || role === "unknown" || role === "owner" || role === "manager") return;
  const db = getDb();
  const raw = (await db.meta.get(operationalCursorKey(restaurantId)))?.value;
  let cursor: OperationalCursor | null = null;
  if (typeof raw === "string") {
    try { const parsed = JSON.parse(raw) as OperationalCursor; if (typeof parsed.at === "string" && typeof parsed.kind === "string" && typeof parsed.id === "string") cursor = parsed; } catch { cursor = null; }
  }
  const seen = new Set<string>(cursor?.seen ?? []);
  const overlap = cursor ? pullStartFrom(cursor.at) ?? cursor.at : null;
  let after = overlap;
  let afterKind = "";
  let afterId = "";
  let newest = cursor;
  const rpc = supabase.rpc as unknown as (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message?: string; code?: string } | null }>;
  for (;;) {
    const { data, error } = await rpc("staff_operational_records", {
      _restaurant: restaurantId, _after: after, _after_kind: afterKind, _after_id: afterId, _limit: PULL_PAGE,
    });
    // An older cloud has no restriction either, so its ordinary member read remains the fallback.
    if (error && isMissingRpc(error)) return;
    if (error) throw error;
    const page = (Array.isArray(data) ? data : []) as RemoteRow[];
    const fresh = page.filter((row) => !seen.has(seenKey(row)));
    if (fresh.length) await applyRemote(fresh);
    for (const row of page) {
      seen.add(seenKey(row));
      if (!newest || row.updated_at > newest.at || (row.updated_at === newest.at && `${row.kind}:${row.record_id}` > `${newest.kind}:${newest.id}`))
        newest = { at: row.updated_at, kind: row.kind, id: row.record_id };
    }
    if (page.length < PULL_PAGE) break;
    const last = page[page.length - 1]!;
    after = last.updated_at;
    afterKind = last.kind;
    afterId = last.record_id;
  }
  if (newest) {
    const windowFrom = pullStartFrom(newest.at) ?? newest.at;
    const keep = [...seen].filter((key) => key.slice(key.lastIndexOf("@") + 1) >= windowFrom).slice(-2000);
    await db.meta.put({ key: operationalCursorKey(restaurantId), value: JSON.stringify({ ...newest, seen: keep }) });
  }
}

const HISTORY_RETRY_MS = 6 * 60 * 60_000;

/** Refill only the private accounts removed on role change, including pre-fix devices. */
async function restorePrivateAccounts(restaurantId: string): Promise<void> {
  const role = readRememberedStaff()?.role;
  if (role !== "owner" && role !== "manager") return;
  const db = getDb();
  const state = (await db.meta.get(PRIVATE_ACCOUNTS_CACHE))?.value;
  if (state === "ready") return;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error(NOT_SIGNED_IN_TO_CLOUD);
  const { data: member, error: memberError } = await supabase.from("restaurant_members")
    .select("role").eq("restaurant_id", restaurantId).eq("user_id", session.user.id).maybeSingle();
  if (memberError) throw memberError;
  if (member?.role !== "owner" && member?.role !== "manager") return;
  for (const kind of ["ledger", "day_close"] as const) {
    let after = "";
    for (;;) {
      const { data, error } = await supabase.from("restaurant_records")
        .select(versionedServer === false ? "kind,record_id,payload,deleted,updated_at" : "kind,record_id,payload,deleted,updated_at,version")
        .eq("restaurant_id", restaurantId).eq("kind", kind)
        .gt("record_id", after).order("record_id", { ascending: true }).limit(PULL_PAGE);
      if (error) throw error;
      const rows = (data ?? []) as unknown as RemoteRow[];
      // A role change while downloading invalidates this restoration, never its new marker.
      const currentRole = readRememberedStaff()?.role;
      if (currentRole !== "owner" && currentRole !== "manager") return;
      if ((await db.meta.get(PRIVATE_ACCOUNTS_CACHE))?.value !== state) return;
      if (!rows.length) break;
      await applyRemote(rows);
      after = rows[rows.length - 1]!.record_id;
    }
  }
  await db.transaction("rw", db.meta, async () => {
    if ((await db.meta.get(PRIVATE_ACCOUNTS_CACHE))?.value === state)
      await db.meta.put({ key: PRIVATE_ACCOUNTS_CACHE, value: "ready" });
  });
}

/** Refill recipes and standard costs after an admin signs back into a shared device. */
async function restorePrivateCosting(restaurantId: string): Promise<void> {
  const role = readRememberedStaff()?.role;
  if (role !== "owner" && role !== "manager") return;
  const db = getDb();
  const state = (await db.meta.get(PRIVATE_COSTING_CACHE))?.value;
  if (state === undefined || state === "ready") return;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error(NOT_SIGNED_IN_TO_CLOUD);
  for (const kind of ["menu", "material"] as const) {
    let after = "";
    for (;;) {
      const { data, error } = await supabase.from("restaurant_records")
        .select(versionedServer === false ? "kind,record_id,payload,deleted,updated_at" : "kind,record_id,payload,deleted,updated_at,version")
        .eq("restaurant_id", restaurantId).eq("kind", kind)
        .gt("record_id", after).order("record_id", { ascending: true }).limit(PULL_PAGE);
      if (error) throw error;
      const rows = (data ?? []) as unknown as RemoteRow[];
      const currentRole = readRememberedStaff()?.role;
      if (currentRole !== "owner" && currentRole !== "manager") return;
      if ((await db.meta.get(PRIVATE_COSTING_CACHE))?.value !== state) return;
      if (!rows.length) break;
      await applyRemote(rows);
      after = rows[rows.length - 1]!.record_id;
      if (rows.length < PULL_PAGE) break;
    }
  }
  await db.transaction("rw", db.meta, async () => {
    if ((await db.meta.get(PRIVATE_COSTING_CACHE))?.value === state)
      await db.meta.put({ key: PRIVATE_COSTING_CACHE, value: "ready" });
  });
}

/**
 * Every login of a restaurant sees all its bills (owner, 23 Dec 2026). Until then staff logins
 * could not read older closed bills, and those sit behind the pull cursor, so a staff device
 * fetches the full bill history once. Done when an older closed bill has come through; if the
 * cloud returned none (rule not live yet, or a new restaurant) it looks again later.
 */
export async function fetchBillHistory(restaurantId: string): Promise<void> {
  const role = readRememberedStaff()?.role;
  if (!role || role === "owner" || role === "manager") return;
  const db = getDb();
  const key = `billHistory:${restaurantId}`;
  const state = (await db.meta.get(key))?.value;
  if (state === "done" || (typeof state === "number" && Date.now() - state < HISTORY_RETRY_MS)) return;
  const oldEnough = Date.now() - 3 * 24 * 60 * 60_000;
  let after = "";
  let found = false;
  for (;;) {
    const { data, error } = await supabase
      .from("restaurant_records")
      .select(versionedServer === false ? "kind,record_id,payload,deleted,updated_at" : "kind,record_id,payload,deleted,updated_at,version")
      .eq("restaurant_id", restaurantId)
      .eq("kind", "order")
      .gt("record_id", after)
      .order("record_id", { ascending: true })
      .limit(PULL_PAGE);
    if (error) throw error;
    const rows = (data ?? []) as unknown as RemoteRow[];
    if (!rows.length) break;
    await applyRemote(rows);
    found ||= rows.some((r) => ["settled", "void", "cancelled"].includes(String((r.payload as { status?: unknown } | null)?.status)) && Date.parse(r.updated_at) < oldEnough);
    if (rows.length < PULL_PAGE) break;
    after = rows[rows.length - 1]!.record_id;
  }
  await db.meta.put({ key, value: found ? "done" : Date.now() });
}

export const NOT_SIGNED_IN_TO_CLOUD =
  "This terminal is not signed in to the cloud, so it isn't receiving other terminals' bills or sending its own. Sign out and sign in again. Bills on this device stay safe.";

async function requireCloudSession(): Promise<void> {
  const auth = (supabase as unknown as { auth?: { getSession?: () => Promise<{ data: { session: unknown } }> } }).auth;
  if (typeof auth?.getSession !== "function") return;
  const { data } = await auth.getSession();
  if (!data.session) throw new Error(NOT_SIGNED_IN_TO_CLOUD);
}

async function syncOnce(restaurantId: string): Promise<void> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    throw new Error("No internet connection. Orders remain safely stored on this device.");
  }
  const db = getDb();
  const bound = (await db.meta.get("restaurantId"))?.value;
  if (typeof bound === "string" && bound && bound !== restaurantId) {
    throw new Error(
      "This device holds another restaurant's data. An owner can reset this device in Settings to switch restaurants.",
    );
  }
  if (!bound) await db.meta.put({ key: "restaurantId", value: restaurantId });

  // The app stays open on its remembered sign-in when the cloud session lapses (billing never
  // stops), but the cloud then answers every read with nothing and no error: the terminal said
  // "Last synced" while receiving no one's bills (owner, 21 Dec 2026: the admin terminal froze on
  // 8 Dec). Say so instead of reporting a sync that didn't happen. Bills stay safe on this device.
  await requireCloudSession();

  // No bill may be left behind: one the cloud refused is offered again every few minutes (not
  // only on reconnect or Sync now), so it arrives as soon as whatever blocked it is put right.
  const lastRetry = (await db.meta.get("heldRetryAt"))?.value;
  if (typeof lastRetry !== "number" || Date.now() - lastRetry >= HELD_RETRY_MS) {
    await db.meta.put({ key: "heldRetryAt", value: Date.now() });
    await requeueHeldRecords();
  }

  // Fetch owner-issued numbering before pushing so old offline copies cannot
  // put the retained invoice back under its previous number.
  const numbering = await supabase
    .from("counter_numbering")
    .select("*")
    .eq("restaurant_id", restaurantId);
  if (numbering.error) throw numbering.error;
  for (const rule of numbering.data ?? []) {
    await db.transaction("rw", db.meta, db.orders, db.kots, async () => {
      const key = `billSeries:${rule.source_series}:${rule.financial_year}`;
      const already = (await db.meta.get(key))?.value;
      const source = (await db.meta.get("deviceCode"))?.value;
      await db.meta.put({ key, value: rule.series });
      if (source === rule.source_series || source === rule.series) {
        await db.meta.put({
          key: `billSeries:${rule.series}:${rule.financial_year}`,
          value: rule.series,
        });
        const seq = (await db.meta.get("billSeq"))?.value;
        await db.meta.put({
          key: "billSeq",
          value: already
            ? Math.max(typeof seq === "number" ? seq : 0, rule.last_sequence)
            : rule.last_sequence,
        });
      }
      if (rule.retained_uid) {
        const billNo = `${rule.series}/${rule.financial_year}/0001`;
        await db.orders.where("uid").equals(rule.retained_uid).modify({ billNo });
        await db.kots
          .toCollection()
          .filter((kot) => kot.orderUid === rule.retained_uid)
          .modify({ billNo });
      }
    });
  }

  // A bill this device can't upload (an old copy the cloud rejects, a server error) must never stop
  // it receiving everyone else's bills: download anyway, then report the upload problem (owner,
  // 21 Dec 2026: the admin terminal showed none of the counter's running bills).
  let pushError: unknown;
  try {
    await push(restaurantId);
  } catch (error) {
    pushError = error;
  }
  await pull(restaurantId);
  // Role-policy changes can revoke costing without changing the menu/material rows themselves.
  await scrubCostingCache(readRememberedStaff()?.role);
  await restorePrivateAccounts(restaurantId);
  await restorePrivateCosting(restaurantId);
  await continueClosedBills(restaurantId);
  await healConflicts(restaurantId);
  await reportSyncHealth(restaurantId).catch(() => undefined);
  if (pushError) {
    await db.meta.put({ key: "lastPullAt", value: Date.now() });
    throw pushError;
  }
  // History is a convenience: failing to fetch it must never report billing sync as broken.
  await fetchBillHistory(restaurantId).catch(() => undefined);
  await db.meta.put({ key: "lastSyncAt", value: Date.now() });
  await db.meta.put({ key: "syncError", value: "" });
}

/**
 * Tell the cloud how many bills and kitchen tickets this terminal still holds that the cloud hasn't
 * accepted, and since when (migration 20261222090000): the admin's bell names the terminal while it
 * has any. Sent when the number changes, else at most every 5 minutes. Best effort.
 */
const REPORT_EVERY_MS = 5 * 60_000;
async function reportSyncHealth(restaurantId: string): Promise<void> {
  const { unsentBillCount } = await import("@/lib/db");
  const db = getDb();
  const count = await unsentBillCount();
  const raw = (await db.meta.get("syncReport"))?.value;
  let last: { count?: number; at?: number; since?: number } | undefined;
  try { last = typeof raw === "string" ? JSON.parse(raw) : undefined; } catch { last = undefined; }
  const since = count > 0 ? (last?.since ?? Date.now()) : undefined;
  if (last && last.count === count && typeof last.at === "number" && Date.now() - last.at < REPORT_EVERY_MS) return;
  const { getDeviceId } = await import("@/lib/terminal-actions");
  const rpc = supabase.rpc as unknown as (fn: string, args: Record<string, unknown>) => Promise<{ error: unknown }>;
  const { error } = await rpc("report_terminal_sync", {
    _restaurant: restaurantId, _device: await getDeviceId(), _unsent: count, _oldest: since ? new Date(since).toISOString() : null,
  });
  if (!error) await db.meta.put({ key: "syncReport", value: JSON.stringify({ count, at: Date.now(), ...(since ? { since } : {}) }) });
}

let inFlight: Promise<void> | null = null;
let queued = false;

/**
 * One sync at a time per device. Tabs share this device's database, so a Web
 * Lock keeps two open tabs from pushing and pulling over each other.
 */
function withDeviceLock<T>(restaurantId: string, work: () => Promise<T>): Promise<T> {
  // The real Web Locks signature resolves to the callback's own result; typing it as Promise<T>
  // made the return Promise<Promise<T>>. Await it so the awaited type is T either way.
  const locks =
    typeof navigator !== "undefined"
      ? (
          navigator as Navigator & {
            locks?: { request: (name: string, cb: () => Promise<T>) => Promise<Awaited<T>> };
          }
        ).locks
      : undefined;
  return locks ? (locks.request(`xtsy-sync-${restaurantId}`, work) as Promise<T>) : work();
}

/** Push local changes and pull the latest restaurant data. Concurrent calls share one run. */
export function syncCloudData(restaurantId: string): Promise<void> {
  if (inFlight) {
    queued = true;
    return inFlight;
  }
  inFlight = (async () => {
    try {
      do {
        queued = false;
        await withDeviceLock(restaurantId, () => syncOnce(restaurantId));
      } while (queued);
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/**
 * Keeps this device in step with the restaurant. Syncs on start; within two
 * seconds of local edits (however busy the counter is); within a quarter
 * second of a change on another device; when the connection returns or the
 * app comes back to the screen; after failures with growing retry gaps; and
 * by polling (every 15 s while the live connection is down, 60 s while up).
 * The live connection reconnects itself. Returns a stop function.
 */
export function startLiveSync(restaurantId: string): () => void {
  let stopped = false;
  let operationalChange = false;
  const scheduler = new SyncScheduler(
    async () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) throw new Error("offline");
      try {
        await syncCloudData(restaurantId);
        if (operationalChange) {
          operationalChange = false;
          void broadcastSyncAll("records");
        }
      } catch (error) {
        await saveSyncError(error);
        throw error;
      }
    },
    {
      now: () => Date.now(),
      setTimeout: (fn, ms) => window.setTimeout(fn, ms),
      clearTimeout: (h) => window.clearTimeout(h as number),
    },
  );

  // Kitchen tickets push at once so the kitchen screen updates instantly; offline they stay in the outbox until "online" fires.
  const stopLocal = onLocalChange((kinds) => {
    if (kinds.some((kind) => kind === "menu" || kind === "material")) operationalChange = true;
    scheduler.request(kinds.includes("kot") || kinds.includes("order") ? 0 : 250);
  });
  const wake = () => scheduler.request(0);
  const onOnline = () => {
    void requeueHeldRecords().finally(wake);
  };
  // Another terminal tapped Sync now (or found a new app version): sync this one at once too.
  const stopSignals = startTerminalSignals(restaurantId, () => {
    void requeueHeldRecords().finally(wake);
  });
  void requeueHeldRecords();
  const onVisible = () => {
    if (document.visibilityState === "visible") wake();
  };
  window.addEventListener("online", onOnline);
  window.addEventListener("focus", wake);
  window.addEventListener("pageshow", wake);
  document.addEventListener("visibilitychange", onVisible);

  // Realtime: a change on another device triggers a pull. If the socket drops, resubscribe with growing gaps.
  let channel: ReturnType<typeof supabase.channel> | null = null;
  let reconnectTimer: number | undefined;
  let attempts = 0;
  const connect = () => {
    if (stopped) return;
    setLiveStatus(attempts ? "reconnecting" : "connecting");
    const current = supabase
      .channel(`restaurant-records-${restaurantId}-${Date.now()}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "restaurant_records",
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        (change) => {
          // Paint the change at once from the notice itself, then confirm with a full sync.
          void applyLiveChange(change as { eventType?: string; new?: unknown })
            .catch(() => undefined)
            .finally(() => scheduler.request(0));
        },
      );
    channel = current;
    current.subscribe((status: string) => {
      if (stopped || channel !== current) return;
      if (status === "SUBSCRIBED") {
        attempts = 0;
        setLiveStatus("live");
        scheduler.setLive(true);
        scheduler.request(0); // catch up on anything missed while disconnected
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        scheduler.setLive(false);
        setLiveStatus("reconnecting");
        attempts += 1;
        window.clearTimeout(reconnectTimer);
        reconnectTimer = window.setTimeout(
          () => {
            if (stopped || channel !== current) return;
            void supabase.removeChannel(current);
            connect();
          },
          Math.min(30_000, 1_000 * 2 ** Math.min(attempts, 5)),
        );
      }
    });
  };
  connect();
  scheduler.request(0);

  return () => {
    stopped = true;
    scheduler.stop();
    window.clearTimeout(reconnectTimer);
    window.removeEventListener("online", onOnline);
    window.removeEventListener("focus", wake);
    window.removeEventListener("pageshow", wake);
    document.removeEventListener("visibilitychange", onVisible);
    stopLocal();
    stopSignals();
    if (channel) void supabase.removeChannel(channel);
    channel = null;
    setLiveStatus("off");
  };
}

/**
 * Deduct stock for a settled bill: portions of dishes counted directly, and
 * raw materials from each dish's recipe (as a ledger entry tied to the bill).
 */
export async function applyLocalStockSale(
  soldLines: Order["lines"],
  ref?: { orderUid: string; billNo: string; by?: string | undefined },
): Promise<void> {
  const db = getDb();
  const items = await db.inventory.toArray();
  const changed = deductInventory(soldLines, items).filter((item) => item.synced === false);
  if (changed.length) {
    await db.inventory.bulkPut(changed);
    await markDirty(...changed.map((item): [RecordKind, string] => ["inventory", item.id]));
  }
  if (ref) await recordSaleConsumption(soldLines, ref);
}

/* Bills and kitchen tickets the cloud refused stay on this device and are re-sent on Retry/reconnect. */
const HELD_KEY = "heldRecords";
const HELD_RETRY_MS = 5 * 60_000;
async function readHeld(): Promise<[RecordKind, string][]> {
  const v = (await getDb().meta.get(HELD_KEY))?.value;
  try {
    return typeof v === "string" ? (JSON.parse(v) as [RecordKind, string][]) : [];
  } catch {
    return [];
  }
}
async function holdRecords(kind: "order" | "kot", ids: string[], reasons: Record<string, string> = {}) {
  const held = await readHeld();
  for (const id of ids) if (!held.some(([k, r]) => k === kind && r === id)) held.push([kind, id]);
  await getDb().meta.put({ key: HELD_KEY, value: JSON.stringify(held) });
  // Why the cloud said no, per record, so the bill itself can say it (BillCloudNotice).
  const saved = parseHeldReasons((await getDb().meta.get(HELD_REASONS_KEY))?.value);
  for (const id of ids) saved[`${kind}:${id}`] = (reasons[id] ?? "").slice(0, 300);
  await getDb().meta.put({ key: HELD_REASONS_KEY, value: JSON.stringify(saved) });
}
async function holdRefusedFirst(refused: RefusedRow[]) {
  for (const kind of ["order", "kot"] as const) {
    const rows = refused.filter((r) => r.kind === kind && !r.prelaunch);
    if (rows.length) await holdRecords(kind, rows.map((r) => r.record_id), Object.fromEntries(rows.map((r) => [r.record_id, r.reason ?? ""])));
  }
}
/** Stop holding records the cloud's copy has taken over (no cloud call: the held copy is cleared elsewhere). */
async function releaseHeld(kind: "order" | "kot", ids: string[]) {
  if (!ids.length) return;
  const db = getDb();
  const drop = new Set(ids);
  await db.meta.put({ key: HELD_KEY, value: JSON.stringify((await readHeld()).filter(([k, r]) => !(k === kind && drop.has(r)))) });
  const saved = parseHeldReasons((await db.meta.get(HELD_REASONS_KEY))?.value);
  for (const id of ids) delete saved[`${kind}:${id}`];
  await db.meta.put({ key: HELD_REASONS_KEY, value: JSON.stringify(saved) });
}
/**
 * A counter that kept a bill open after it was closed elsewhere (owner, 21 Dec 2026: D2 and Hut 1
 * were closed by the admin while the Billdesk kept adding to them for 11 days, and the cloud refused
 * every change to the closed bills). For each running bill here that the cloud has closed: items this
 * counter sent to the kitchen beyond the closed bill go on a continuing bill (one per closed bill,
 * shared by every counter), and the stale copy is replaced by the cloud's closed one.
 */
export async function continueClosedBills(restaurantId: string): Promise<void> {
  const db = getDb();
  const pending = new Set((await db.outbox.toCollection().primaryKeys()).map(String));
  const conflicted = new Set(parseConflicts((await db.meta.get(CONFLICTS_KEY))?.value).map((c) => c.key));
  const held = new Set((await readHeld()).filter(([k]) => k === "order").map(([, r]) => r));
  const waiting = (uid: string) => held.has(uid) || conflicted.has(outboxKey("order", uid)) || pending.has(outboxKey("order", uid));
  const candidates = (await db.orders.toArray()).filter((o) => o.uid && waiting(o.uid));
  if (!candidates.length) return;
  // A counter cannot read bills an admin closed hours ago: the cloud then answers in facts only.
  const missing: string[] = [];
  const cloudCopies = new Map<string, { payload: Order; deleted: boolean }>();
  for (const o of candidates) {
    const { data } = await supabase.from("restaurant_records").select("payload, deleted")
      .eq("restaurant_id", restaurantId).eq("kind", "order").eq("record_id", o.uid!).maybeSingle();
    if (data) cloudCopies.set(o.uid!, { payload: data.payload as unknown as Order, deleted: !!data.deleted });
    else missing.push(o.uid!);
  }
  const facts = await closedBillFacts(restaurantId, candidates.map((o) => o.uid!));
  for (const stale of candidates) {
    const uid = stale.uid!;
    const copy = cloudCopies.get(uid);
    const fact = facts.find((f) => f.record_id === uid);
    const status = copy ? copy.payload.status : fact?.status;
    const deleted = copy ? copy.deleted : !!fact?.deleted;
    if (!copy && !fact) continue;
    // Deleted for every terminal is its own case: staff are asked (conflict "Remove from this device").
    if (deleted || !isClosedStatus(status)) continue;
    const changed: [RecordKind, string][] = [];
    // A running bill here that the cloud has closed: items sent beyond the closed bill go on a
    // continuing bill. A continuing bill itself, or a copy this counter closed too, just takes the
    // cloud's closed state: the admin's close wins.
    if (stale.status === "held" && !stale.continuationOf) {
      const cloudSent = copy ? copy.payload.kotSubmittedQty ?? {} : fact?.kot_submitted ?? {};
      const { data: others } = await supabase.from("restaurant_records").select("record_id, payload, deleted")
        .eq("restaurant_id", restaurantId).eq("kind", "order").eq("payload->>continuationOf", uid);
      const readable = ((others ?? []) as { record_id: string; payload: unknown; deleted: boolean }[]).filter((o) => !o.deleted);
      const continued = new Map<string, Record<string, number>>();
      for (const o of readable) continued.set(o.record_id, ((o.payload as Order).kotSubmittedQty ?? {}));
      for (const f of facts) if (f.continuation_of === uid && !f.deleted && !continued.has(f.record_id)) continued.set(f.record_id, f.kot_submitted ?? {});
      // The continuing bill this counter can still add to: running, readable, on the device or brought here.
      const open = readable.find((o) => (o.payload as Order).status === "held");
      let next = open ? await db.orders.where("uid").equals(open.record_id).first() : undefined;
      if (open && !next) {
        await applyRemote([{ kind: "order", record_id: open.record_id, payload: open.payload as Json, deleted: false, updated_at: new Date().toISOString() }]);
        next = await db.orders.where("uid").equals(open.record_id).first();
      }
      const extra: Record<string, number> = {};
      for (const [item, qty] of Object.entries(stale.kotSubmittedQty ?? {})) {
        let left = qty - (cloudSent[item] ?? 0);
        for (const sent of continued.values()) left -= sent[item] ?? 0;
        if (left > 0) extra[item] = left;
      }
      const extraLines = Object.entries(extra).flatMap(([item, qty]) => {
        const source = stale.lines.find((l) => l.itemId === item);
        return source ? [{ ...source, qty }] : [];
      });
      if (extraLines.length) {
        if (next && next.id !== undefined && next.status === "held") {
          const lines = [...next.lines];
          for (const l of extraLines) {
            const at = lines.findIndex((x) => x.itemId === l.itemId);
            if (at >= 0) lines[at] = { ...lines[at]!, qty: lines[at]!.qty + l.qty }; else lines.push(l);
          }
          const sent = { ...(next.kotSubmittedQty ?? {}) };
          for (const l of extraLines) sent[l.itemId] = (sent[l.itemId] ?? 0) + l.qty;
          const t = computeTotals(lines, next.discountPct, next.serviceChargePct ?? 0, next.tax ?? {});
          await db.orders.update(next.id, { lines, kotSubmittedQty: sent, subtotal: t.subtotal, discountAmt: t.discountAmt, total: t.total, taxable: t.taxable, cgst: t.cgst, sgst: t.sgst, roundOff: t.roundOff, synced: false });
          changed.push(["order", next.uid!]);
        } else {
          const t = computeTotals(extraLines, stale.discountPct, stale.serviceChargePct ?? 0, stale.tax ?? {});
          const newUid = crypto.randomUUID();
          const { id: _id, billNo: _no, numberRequestId: _req, printApproval: _pa, settleApproval: _sa, ...rest } = stale;
          await db.orders.add({
            ...rest, uid: newUid, billNo: "", continuationOf: uid, lines: extraLines,
            kotSubmittedQty: Object.fromEntries(extraLines.map((l) => [l.itemId, l.qty])), kotSettledQty: {},
            subtotal: t.subtotal, discountAmt: t.discountAmt, total: t.total, taxable: t.taxable, cgst: t.cgst, sgst: t.sgst, roundOff: t.roundOff,
            payments: [], status: "held", createdAt: Date.now(), synced: false,
          });
          changed.push(["order", newUid]);
        }
      }
    }
    await adoptClosedCopy(restaurantId, stale, copy ? copy.payload : null, fact);
    if (changed.length) await markDirty(...changed);
  }
}

/** Facts the cloud gives a member about bills it holds, even ones its login can no longer read. */
interface ClosedFact {
  record_id: string;
  continuation_of: string | null;
  deleted: boolean;
  status: string | null;
  bill_no: string | null;
  settled_at: number | null;
  cancelled_at: number | null;
  kot_submitted: Record<string, number> | null;
}
async function closedBillFacts(restaurantId: string, ids: string[]): Promise<ClosedFact[]> {
  if (!ids.length) return [];
  const out: ClosedFact[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const rpc = supabase.rpc as unknown as (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
    const { data, error } = await rpc("closed_bill_facts", { _restaurant: restaurantId, _ids: ids.slice(i, i + 200) });
    // Before the migration runs, the function is missing: behave as before.
    if (error) return out;
    out.push(...((data ?? []) as ClosedFact[]));
  }
  return out;
}
function isClosedStatus(status: string | null | undefined): boolean {
  return status === "settled" || status === "void" || status === "cancelled";
}
/**
 * The cloud has this bill closed (or removed): this device stops offering its own copy and takes the
 * cloud's. Without the cloud's full copy (a counter can't read old closed bills), the local copy
 * keeps its lines and takes the cloud's status, number and times.
 */
async function adoptClosedCopy(restaurantId: string, stale: Order, cloud: Order | null, fact: ClosedFact | undefined) {
  const db = getDb();
  const uid = stale.uid!;
  const key = outboxKey("order", uid);
  await db.transaction("rw", [db.orders, db.outbox, db.meta], async () => {
    const current = stale.id !== undefined ? await db.orders.get(stale.id) : undefined;
    // A void or payment correction still waiting to upload is this device's newer change, not a
    // stale running copy. Never discard it for the cloud's older closed state. Running bills are
    // the exception: continueClosedBills moves their extra sent items before adopting the close.
    if ((await db.outbox.get(key)) && current?.status !== "held") return;
    await db.outbox.delete(key);
    if (stale.id !== undefined) {
      if (cloud) await db.orders.put({ ...cloud, id: stale.id, uid, synced: true });
      else if (fact)
        await db.orders.put({
          ...stale,
          status: fact.status === "cancelled" ? "void" : ((fact.status ?? stale.status) as Order["status"]),
          billNo: fact.bill_no || stale.billNo,
          ...(fact.settled_at ? { settledAt: fact.settled_at } : {}),
          ...(fact.cancelled_at ? { cancelledAt: fact.cancelled_at } : {}),
          ...(fact.kot_submitted ?? stale.kotSubmittedQty ? { kotSubmittedQty: (fact.kot_submitted ?? stale.kotSubmittedQty)! } : {}),
          synced: true,
        });
    }
    const conflicts = parseConflicts((await db.meta.get(CONFLICTS_KEY))?.value).filter((c) => c.key !== key);
    await db.meta.put({ key: CONFLICTS_KEY, value: JSON.stringify(conflicts) });
    await db.meta.put({ key: HELD_KEY, value: JSON.stringify((await readHeld()).filter(([k, r]) => !(k === "order" && r === uid))) });
  });
  await clearHeldReason(restaurantId, key);
  await clearHeldCopy(restaurantId, "order", uid);
}

async function clearHeldReason(restaurantId: string, key: string) {
  const db = getDb();
  const saved = parseHeldReasons((await db.meta.get(HELD_REASONS_KEY))?.value);
  if (!(key in saved)) return;
  delete saved[key];
  await db.meta.put({ key: HELD_REASONS_KEY, value: JSON.stringify(saved) });
  const at = key.indexOf(":");
  await clearHeldCopy(restaurantId, key.slice(0, at), key.slice(at + 1));
}

/**
 * The admin accepts bills a counter couldn't upload (held-bills.ts): they are written on this
 * admin device and uploaded under the admin's login, so they reach every terminal. Bills first,
 * so their kitchen tickets find them.
 */
export async function adoptHeldRecords(restaurantId: string, rows: { kind: "order" | "kot"; record_id: string; payload: Json }[]): Promise<void> {
  const ordered = [...rows].sort((a, b) => Number(a.kind === "kot") - Number(b.kind === "kot"));
  await applyRemote(ordered.map((r) => ({ kind: r.kind, record_id: r.record_id, payload: r.payload, deleted: false, updated_at: new Date().toISOString() })));
  await markDirty(...ordered.map((r): [RecordKind, string] => [r.kind, r.record_id]));
  await syncCloudData(restaurantId);
  for (const r of ordered) await clearHeldCopy(restaurantId, r.kind, r.record_id);
}
/**
 * Before a device with unsent bills is cleared on purpose (Settings → This device), every bill and
 * kitchen ticket the cloud doesn't have goes to the admin's "held back" list, so clearing a device
 * can never lose a bill. Returns how many copies were handed over.
 */
export async function handOverUnsentBills(restaurantId: string): Promise<number> {
  const { unsentKeys } = await import("@/lib/db");
  const db = getDb();
  const rows: { kind: string; record_id: string; payload: unknown; reason: string }[] = [];
  for (const key of await unsentKeys()) {
    const at = key.indexOf(":");
    const kind = key.slice(0, at);
    const id = key.slice(at + 1);
    const local = kind === "order" ? await db.orders.where("uid").equals(id).first() : kind === "kot" ? await db.kots.where("uid").equals(id).first() : undefined;
    if (local) rows.push({ kind, record_id: id, payload: toSharedPayload(kind as RecordKind, local), reason: "Left on a device that was cleared before it synced" });
  }
  // Bills first, so their tickets find them when the admin accepts.
  rows.sort((a, b) => Number(a.kind === "kot") - Number(b.kind === "kot"));
  if (!(await sendHeldCopies(restaurantId, rows, readRememberedStaff()?.displayName ?? ""))) throw new Error("The unsent bills couldn't reach the admin. Check the internet and try again; nothing was cleared.");
  return rows.length;
}
export async function heldRecordCount(): Promise<number> {
  return (await readHeld()).length;
}
/** Re-queue held bills/KOTs so the next sync tries again (and renumbers them if needed). */
export async function requeueHeldRecords(): Promise<number> {
  const held = await readHeld();
  if (!held.length) return 0;
  await getDb().meta.delete(HELD_KEY);
  // The reasons stay until the cloud accepts the record, so the bill keeps saying why meanwhile.
  await markDirty(...held);
  return held.length;
}
