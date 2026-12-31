import Dexie, { type Table } from "dexie";
import type {
  CartDraft,
  Customer,
  DayClose,
  InventoryItem,
  Kot,
  LedgerEntry,
  Material,
  MenuItem,
  Order,
  RestaurantSettings,
  RestaurantTable,
  StockEntry,
  Supplier,
} from "./types";
import { kotNumber } from "./kot-history";
import { SEED_MENU, SEED_TABLES } from "./seed";
import { normalisePhone } from "./customer-logic";
import { stockLevels } from "./stock-logic";
import { financialYear } from "./billing";
import {
  SETTINGS_RECORD_ID,
  legacyKotUid,
  legacyOrderUid,
  outboxKey,
  randomDeviceCode,
  settingsForDevice,
  type RecordKind,
} from "./sync-core";

/** A record changed on this device that still has to reach the restaurant's cloud copy. */
export interface OutboxEntry {
  key: string;
  kind: RecordKind;
  recordId: string;
  at: number;
}

class RestroDB extends Dexie {
  menu!: Table<MenuItem, string>;
  orders!: Table<Order, number>;
  restTables!: Table<RestaurantTable, string>;
  kots!: Table<Kot, number>;
  meta!: Table<{ key: string; value: number | string }, string>;
  inventory!: Table<InventoryItem, string>;
  drafts!: Table<CartDraft, string>;
  outbox!: Table<OutboxEntry, string>;
  materials!: Table<Material, string>;
  suppliers!: Table<Supplier, string>;
  stockEntries!: Table<StockEntry, string>;
  customers!: Table<Customer, string>;
  dayCloses!: Table<DayClose, string>;
  ledger!: Table<LedgerEntry, string>;
  /** PMS by XTSY: room/bed types, beds and rooms, and stays (src/lib/pms). */
  /** Running stock per raw material, kept in step with stockEntries so screens never re-add the whole ledger. */
  materialLevels!: Table<{ materialId: string; qty: number }, string>;

  constructor() {
    // One offline database per device ("restro-pos"); Hostel POS no longer has its own (3 Dec 2026).
    super("restro-pos");
    this.version(1).stores({
      menu: "id, category, name",
      orders: "++id, billNo, status, createdAt, tableId",
      restTables: "id, section, status",
      kots: "++id, orderId, status, createdAt",
      meta: "key",
    });
    this.version(2).stores({
      menu: "id, category, name",
      orders: "++id, billNo, status, createdAt, tableId",
      restTables: "id, section, status",
      kots: "++id, orderId, status, createdAt",
      meta: "key",
      inventory: "id, menuItemId, tracked, synced",
    });
    this.version(3).stores({
      menu: "id, category, name",
      orders: "++id, billNo, status, createdAt, tableId",
      restTables: "id, section, status",
      kots: "++id, orderId, status, createdAt",
      meta: "key",
      inventory: "id, menuItemId, tracked, synced",
      drafts: "id, tableId, updatedAt",
    });
    // XTSY POS: shared ids for bills and KOTs, per-device bill series and the sync outbox.
    this.version(4)
      .stores({
        menu: "id, category, name",
        orders: "++id, billNo, status, createdAt, tableId, uid",
        restTables: "id, section, status",
        kots: "++id, orderId, status, createdAt, uid",
        meta: "key",
        inventory: "id, menuItemId, tracked, synced",
        drafts: "id, tableId, updatedAt",
        outbox: "key, kind, at",
      })
      .upgrade(async (tx) => {
        const orders = tx.table<Order, number>("orders");
        const kots = tx.table<Kot, number>("kots");
        const meta = tx.table<{ key: string; value: number | string }, string>("meta");

        await orders.toCollection().modify((order) => {
          if (!order.uid) order.uid = legacyOrderUid(order);
        });
        const uidByOrderId = new Map<number, string>();
        for (const order of await orders.toArray())
          if (order.id !== undefined && order.uid) uidByOrderId.set(order.id, order.uid);
        await kots.toCollection().modify((kot) => {
          if (!kot.uid) kot.uid = legacyKotUid(kot);
          if (!kot.orderUid) {
            const orderUid = uidByOrderId.get(kot.orderId);
            if (orderUid) kot.orderUid = orderUid;
          }
        });

        // Devices already billing keep their current series so bill numbers stay continuous.
        if (!(await meta.get("deviceCode"))) {
          await meta.put({
            key: "deviceCode",
            value: (await meta.get("billSeq")) ? "D1" : randomDeviceCode(),
          });
        }

        // Queue this device's existing data once, so it reaches the restaurant on first sync.
        const at = Date.now();
        const entries: OutboxEntry[] = [];
        const queue = (kind: RecordKind, recordId: string) =>
          entries.push({ key: outboxKey(kind, recordId), kind, recordId, at });
        for (const key of await tx.table<MenuItem, string>("menu").toCollection().primaryKeys())
          queue("menu", String(key));
        for (const key of await tx
          .table<RestaurantTable, string>("restTables")
          .toCollection()
          .primaryKeys())
          queue("table", String(key));
        for (const item of await tx.table<InventoryItem, string>("inventory").toArray())
          if (item.tracked) queue("inventory", item.id);
        for (const order of await orders.toArray()) if (order.uid) queue("order", order.uid);
        const recent = at - 2 * 24 * 60 * 60 * 1000;
        for (const kot of await kots.where("createdAt").aboveOrEqual(recent).toArray())
          if (kot.uid) queue("kot", kot.uid);
        await tx.table<OutboxEntry, string>("outbox").bulkPut(entries);
      });
    // XTSY POS: stock ledger and customer directory.
    this.version(5).stores({
      menu: "id, category, name",
      orders: "++id, billNo, status, createdAt, tableId, uid",
      restTables: "id, section, status",
      kots: "++id, orderId, status, createdAt, uid",
      meta: "key",
      inventory: "id, menuItemId, tracked, synced",
      drafts: "id, tableId, updatedAt",
      outbox: "key, kind, at",
      materials: "id, name",
      suppliers: "id, name",
      stockEntries: "id, type, at",
      customers: "id, phone, name",
    });
    this.version(6).stores({
      menu: "id, category, name",
      orders: "++id, billNo, status, createdAt, tableId, uid",
      restTables: "id, section, status",
      kots: "++id, orderId, status, createdAt, uid",
      meta: "key",
      inventory: "id, menuItemId, tracked, synced",
      drafts: "id, tableId, updatedAt",
      outbox: "key, kind, at",
      materials: "id, name",
      suppliers: "id, name",
      stockEntries: "id, type, at",
      customers: "id, phone, name",
      dayCloses: "id, day",
    });
    // Speed: running bill per table by index, guest visits by index, cached stock levels.
    this.version(7)
      .stores({
        menu: "id, category, name",
        orders: "++id, billNo, status, createdAt, tableId, uid, customerId, [tableId+status]",
        restTables: "id, section, status",
        kots: "++id, orderId, status, createdAt, uid",
        meta: "key",
        inventory: "id, menuItemId, tracked, synced",
        drafts: "id, tableId, updatedAt",
        outbox: "key, kind, at",
        materials: "id, name",
        suppliers: "id, name",
        stockEntries: "id, type, at",
        customers: "id, phone, name",
        dayCloses: "id, day",
        materialLevels: "materialId",
      })
      .upgrade(async (tx) => {
        await tx
          .table<Order, number>("orders")
          .toCollection()
          .modify((order) => {
            const id = normalisePhone(order.customer?.phone);
            if (id) order.customerId = id;
          });
        const levels = stockLevels(await tx.table<StockEntry, string>("stockEntries").toArray());
        await tx
          .table<{ materialId: string; qty: number }, string>("materialLevels")
          .bulkPut([...levels].map(([materialId, qty]) => ({ materialId, qty })));
      });
    this.version(8).stores({
      orders:
        "++id, billNo, status, createdAt, settledAt, tableId, uid, customerId, [tableId+status]",
    });
    // Durability: a bill's tickets and a KOT's sibling stations by index, not by scanning every
    // KOT the counter has ever printed (settling, printing and table moves did, ~1 in 3 actions).
    this.version(9).stores({
      kots: "++id, orderId, status, createdAt, uid, orderUid, submissionId",
    });
    // Accounts: vendor payments, expenses and other income (ledger-logic.ts).
    this.version(10).stores({
      ledger: "id, type, at, supplierId",
    });
    // PMS by XTSY (Hotel / Hostel / Resort POS): the front desk's rooms, beds and stays.
    this.version(11).stores({
      unitTypes: "id",
      units: "id, typeId",
      stays: "id, status, checkIn, checkOut, reference",
    });
    // Night audits: one closed day per record (Hostel POS, removed 3 Dec 2026).
    this.version(12).stores({
      nightAudits: "id, date",
    });
    // Hostel POS removed (owner, 3 Dec 2026): its tables are dropped from every device.
    this.version(13).stores({ unitTypes: null, units: null, stays: null, nightAudits: null });
  }
}

/** A bill's kitchen tickets, by its uid and/or local id (indexed; older tickets may carry only one). */
export async function kotsForBill(
  orderUid: string | undefined,
  orderId?: number | undefined,
): Promise<Kot[]> {
  const db = getDb();
  const [byUid, byId] = await Promise.all([
    orderUid ? db.kots.where("orderUid").equals(orderUid).toArray() : Promise.resolve([] as Kot[]),
    orderId !== undefined
      ? db.kots.where("orderId").equals(orderId).toArray()
      : Promise.resolve([] as Kot[]),
  ]);
  const seen = new Set<number | string>();
  return [...byUid, ...byId].filter((k) => {
    const key = k.id ?? k.uid ?? "";
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Keep cached stock levels in step with one ledger entry being added,
 * replaced or removed. Call inside a transaction that includes
 * stockEntries and materialLevels, before writing the entry itself.
 */
export async function applyEntryToLevels(
  db: RestroDB,
  entryId: string,
  next: StockEntry | null,
): Promise<void> {
  const previous = await db.stockEntries.get(entryId);
  // A count says what is on the shelf; it isn't a movement.
  const moves = (e: StockEntry | null | undefined) => (e && e.type !== "count" ? e.items : []);
  const deltas = new Map<string, number>();
  for (const item of moves(previous))
    deltas.set(item.materialId, (deltas.get(item.materialId) ?? 0) - item.qty);
  for (const item of moves(next))
    deltas.set(item.materialId, (deltas.get(item.materialId) ?? 0) + item.qty);
  for (const [materialId, delta] of deltas) {
    if (!delta) continue;
    const current = (await db.materialLevels.get(materialId))?.qty ?? 0;
    await db.materialLevels.put({ materialId, qty: r3(current + delta) });
  }
}

/** Current stock of every raw material, from the cache. */
export async function getMaterialLevels(): Promise<Map<string, number>> {
  return new Map((await getDb().materialLevels.toArray()).map((l) => [l.materialId, l.qty]));
}

let _db: RestroDB | null = null;
export function getDb(): RestroDB {
  if (!_db) _db = new RestroDB();
  return _db;
}

/* ---------- change tracking ---------- */

const listeners = new Set<(kinds: RecordKind[]) => void>();
let tick = 0;

/** Subscribe to local edits that need syncing. Returns an unsubscribe function. */
export function onLocalChange(listener: (kinds: RecordKind[]) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Record that these shared records changed on this device. */
export async function markDirty(...changes: [RecordKind, string][]): Promise<void> {
  if (!changes.length) return;
  const base = Date.now() * 1000;
  const entries = changes.map(([kind, recordId]): OutboxEntry => {
    tick = (tick + 1) % 1000;
    return { key: outboxKey(kind, recordId), kind, recordId, at: base + tick };
  });
  await getDb().outbox.bulkPut(entries);
  const kinds = changes.map(([kind]) => kind);
  for (const listener of listeners) listener(kinds);
}

/* ---------- device bill series ---------- */

export async function getDeviceCode(): Promise<string> {
  const db = getDb();
  const stored = (await db.meta.get("deviceCode"))?.value;
  if (typeof stored === "string" && stored) {
    const mapped = (await db.meta.get(`billSeries:${stored}:${financialYear(new Date())}`))?.value;
    return typeof mapped === "string" && mapped ? mapped : stored;
  }
  const code = randomDeviceCode();
  await db.meta.put({ key: "deviceCode", value: code });
  return code;
}

/**
 * A new device code starts a new bill series. The counter restarts so the new
 * series reads INV/26-27/C1/0001, and the old series is never reused.
 */
export async function setDeviceCode(code: string): Promise<void> {
  const db = getDb();
  await db.transaction("rw", db.meta, async () => {
    const current = (await db.meta.get("deviceCode"))?.value;
    if (current === code) return;
    await db.meta.put({ key: "deviceCode", value: code });
    await db.meta.put({ key: "billSeq", value: 0 });
  });
}

export async function nextSeq(): Promise<number> {
  const db = getDb();
  const code = await getDeviceCode();
  return db.transaction("rw", db.meta, db.orders, async () => {
    // Rebuild from bills that still exist. This deliberately ignores a stale
    // counter left behind by deleted/test bills, so the next live bill is contiguous.
    const orders = await db.orders.toArray();
    const floor = orders.reduce((max, order) => {
      const parts = order.billNo.split("/");
      const canonicalSeries = code === "D1" || code === "SJT" || code === "POS" ? "POS" : code;
      const belongsToSeries =
        order.billNo.startsWith(`XTSY/${code.slice(0, 4)}/`) ||
        parts[0] === code ||
        parts[0] === canonicalSeries;
      const suffix = Number(parts.at(-1));
      return belongsToSeries && Number.isSafeInteger(suffix) ? Math.max(max, suffix) : max;
    }, 0);
    const next = floor + 1;
    await db.meta.put({ key: "billSeq", value: next });
    return next;
  });
}

/** Call inside the same rw transaction as the KOT write, including meta. */
export async function nextKotNumber(deviceId: string, at: number): Promise<string> {
  const db = getDb();
  const existing = await db.kots.toArray();
  const submissions = new Set(
    existing.map(
      (kot) => kot.submissionId ?? `legacy:${kot.orderUid ?? kot.billNo}:${kot.createdAt}`,
    ),
  );
  const printedMax = existing.reduce((max, kot) => {
    const match = /^KOT\/(\d+)$/.exec(kot.kotNo ?? "");
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  // Count surviving historical submissions (not station rows) to seed the new
  // compact series, and ignore stale local counters from deleted test tickets.
  const seq = Math.max(submissions.size, printedMax) + 1;
  await db.meta.put({ key: "kotSeq", value: seq });
  return kotNumber(deviceId, new Date(at).toISOString().slice(0, 10), seq);
}

/* ---------- restaurant settings ---------- */

export const EMPTY_SETTINGS: RestaurantSettings = { name: "" };

export async function getSettings(): Promise<RestaurantSettings> {
  const raw = (await getDb().meta.get("restaurantSettings"))?.value;
  if (typeof raw !== "string" || !raw) return EMPTY_SETTINGS;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || typeof (parsed as RestaurantSettings).name !== "string") return EMPTY_SETTINGS;
    const settings = settingsForDevice(parsed as RestaurantSettings);
    if ("adminCode" in parsed || "adminPin" in parsed) {
      try { await getDb().meta.put({ key: "restaurantSettings", value: JSON.stringify(settings) }); } catch { /* still return the scrubbed copy */ }
    }
    return settings;
  } catch {
    return EMPTY_SETTINGS;
  }
}

/** Save locally; `share` queues the change for the other devices (owners and managers). */
export async function saveSettings(settings: RestaurantSettings, share = true): Promise<void> {
  await getDb().meta.put({
    key: "restaurantSettings",
    value: JSON.stringify({ ...settingsForDevice(settings), updatedAt: Date.now() }),
  });
  if (share) await markDirty(["settings", SETTINGS_RECORD_ID]);
}

/* ---------- sample data and device reset ---------- */

/** Loads the sample menu and floor plan into an empty restaurant and shares it. */
export async function loadSampleData(): Promise<void> {
  const db = getDb();
  // A device that hasn't loaded the restaurant yet only looks empty; the sample would overwrite the real menu.
  if (typeof (await db.meta.get("lastSyncAt"))?.value !== "number") {
    throw new Error(
      "This device is still loading your restaurant. Wait until it shows Live, then check again.",
    );
  }
  const changes: [RecordKind, string][] = [];
  if ((await db.menu.count()) === 0) {
    await db.menu.bulkPut(SEED_MENU);
    changes.push(...SEED_MENU.map((item): [RecordKind, string] => ["menu", item.id]));
  }
  if ((await db.restTables.count()) === 0) {
    await db.restTables.bulkPut(SEED_TABLES);
    changes.push(...SEED_TABLES.map((table): [RecordKind, string] => ["table", table.id]));
  }
  await markDirty(...changes);
}

/**
 * Everything on this device the cloud hasn't accepted: queued changes, bills and tickets the cloud
 * refused (held here until they get through) and changes waiting on a staff decision. Held and
 * conflicted records leave the upload queue, so counting the queue alone said "nothing unsent"
 * while bills were still only on this device (audit, 22 Dec 2026). Every path that clears a
 * device checks this first.
 */
export async function unsentKeys(): Promise<string[]> {
  const db = getDb();
  const [queued, held, conflicts] = await Promise.all([
    db.outbox.toCollection().primaryKeys(),
    db.meta.get("heldRecords"),
    db.meta.get("syncConflicts"),
  ]);
  const list = (v: unknown): unknown[] => {
    try { const a = typeof v === "string" ? JSON.parse(v) : v; return Array.isArray(a) ? a : []; } catch { return []; }
  };
  const keys = new Set(queued.map(String));
  for (const h of list(held?.value)) if (Array.isArray(h) && h.length === 2) keys.add(`${String(h[0])}:${String(h[1])}`);
  for (const c of list(conflicts?.value)) if (c && typeof c === "object" && typeof (c as { key?: unknown }).key === "string") keys.add((c as { key: string }).key);
  return [...keys];
}
export async function unsentCount(): Promise<number> {
  return (await unsentKeys()).length;
}
/** Bills and kitchen tickets among them: the ones that must never be lost. */
export async function unsentBillCount(): Promise<number> {
  return (await unsentKeys()).filter((k) => k.startsWith("order:") || k.startsWith("kot:")).length;
}

/**
 * Clears this device so it can join a different restaurant. Keeps the bill
 * series counter so this device never prints a bill number twice.
 */
export async function resetDevice(): Promise<void> {
  const db = getDb();
  await db.transaction(
    "rw",
    [
      db.menu,
      db.orders,
      db.restTables,
      db.kots,
      db.inventory,
      db.drafts,
      db.outbox,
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
      await Promise.all([
        db.ledger.clear(),
        db.materialLevels.clear(),
        db.menu.clear(),
        db.orders.clear(),
        db.restTables.clear(),
        db.kots.clear(),
        db.inventory.clear(),
        db.drafts.clear(),
        db.outbox.clear(),
        db.materials.clear(),
        db.suppliers.clear(),
        db.stockEntries.clear(),
        db.customers.clear(),
        db.dayCloses.clear(),
      ]);
      for (const key of [
        "restaurantId",
        "pullCursor",
        "pullSeen",
        "restaurantSettings",
        "lastSyncAt",
        "syncError",
      ])
        await db.meta.delete(key);
    },
  );
}
