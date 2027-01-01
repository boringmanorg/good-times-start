import { fakeDevices } from "./fake-dexie";
import { withoutMaterialCosting, withoutMenuCosting } from "@/lib/costing-privacy";

/**
 * In-memory stand-in for the restaurant_records table and the bits of the
 * Supabase client sync uses. Like Postgres, the server stamps updated_at
 * itself; tests can move its clock, take it offline, or give a device a
 * role whose settings writes are refused (row level security).
 */

interface ServerRow {
  restaurant_id: string;
  kind: string;
  record_id: string;
  payload: unknown;
  deleted: boolean;
  updated_at: string;
  version?: number;
}

export const fakeServer = {
  rows: new Map<string, ServerRow>(),
  /** Server clock (ms). Each write moves it on by `stepMs`, like rows committing over time. */
  now: Date.parse("2026-10-17T09:00:00.000Z"),
  stepMs: 1000,
  offline: false,
  claimFails: false,
  /** Every upload fails with a server error (not a refusal). */
  pushBroken: false,
  /** The device's cloud session has lapsed (it keeps working on its remembered sign-in). */
  signedOut: false,
  heldBills: new Map<string, Record<string, unknown>>(),
  /** Bills a role rule refuses from staff devices until removed from this set. */
  refuseBills: new Set<string>(),
  /** Like the records read policy: staff logins can't read bills closed elsewhere (over 2 h ago). */
  staffCantReadClosed: false,
  privateDeleted: false,
  /** Like the role policy: the bill desk may hold full costing records only when explicitly On. */
  costingOpen: false,
  /** Devices whose role can't change restaurant settings (cashier, captain, kitchen). */
  staffOnly: new Set<string>(),
  /** Like migration 0012: bills, tickets and stock made before this moment are refused. */
  launchedAt: null as number | null,
  /** The cloud has push_restaurant_records_from (device id for the audit log). */
  deviceAware: true,
  pushDevices: [] as (string | null)[],
  requests: { upsert: 0, select: 0, rowsReturned: 0, rpc: 0 } as { upsert: number; select: number; rowsReturned: number; rpc?: number; payloadRows?: number },
  /** Like migration 0020 being applied: push_restaurant_records exists and rows carry versions. */
  versioned: false,
  /** (restaurant|submission|station|kind) -> canonical KOT record id. */
  kotLedger: new Map<string, string>(),
  /** (restaurant|order|paymentKey) -> payment. Unique like bill_payments. */
  payments: new Map<string, { mode: string; amount: number }>(),
  /** Called before each row of a push is applied; tests use it to inject a concurrent write. */
  beforeRow: null as null | ((row: { kind: string; record_id: string }) => void),
  /** Like allocate_restaurant_number: one shared POS/KOT series, idempotent per request id. Off unless a test turns it on. */
  allocator: false,
  sequences: new Map<string, number>(),
  allocations: new Map<string, number>(),
  reset() {
    this.allocator = false;
    this.sequences.clear();
    this.allocations.clear();
    this.versioned = false;
    this.kotLedger.clear();
    this.payments.clear();
    this.beforeRow = null;
    this.rows.clear();
    this.now = Date.parse("2026-10-17T09:00:00.000Z");
    this.stepMs = 1000;
    this.offline = false;
    this.claimFails = false;
    this.pushBroken = false;
    this.signedOut = false;
    this.heldBills.clear();
    this.refuseBills = new Set<string>();
    this.staffCantReadClosed = false;
    this.privateDeleted = false;
    this.costingOpen = false;
    this.staffOnly.clear();
    this.launchedAt = null;
    this.requests = { upsert: 0, select: 0, rowsReturned: 0, rpc: 0 };
    this.deviceAware = true;
    this.pushDevices = [];
  },
  /** Write a row directly with a chosen timestamp (e.g. one that committed late). */
  insertAt(row: Omit<ServerRow, "updated_at">, at: number) {
    this.rows.set(`${row.restaurant_id}|${row.kind}|${row.record_id}`, { ...structuredClone(row), updated_at: new Date(at).toISOString() });
  },
};

const offlineError = { message: "Failed to fetch", code: "NETWORK" };

type InRow = Omit<ServerRow, "updated_at" | "version">;
const rowKey = (r: { restaurant_id: string; kind: string; record_id: string }) => `${r.restaurant_id}|${r.kind}|${r.record_id}`;

/** Server-side write shared by both paths: versions bump, duplicate KOT tickets are skipped. */
function writeRow(r: InRow): number | null {
  const p = (r.payload ?? {}) as Record<string, unknown>;
  if (fakeServer.versioned && r.kind === "kot" && !r.deleted && typeof p["submissionId"] === "string" && !fakeServer.rows.has(rowKey(r))) {
    const k = `${r.restaurant_id}|${p["submissionId"]}|${String(p["station"] ?? "")}|${String(p["kind"] ?? "new")}`;
    const canonical = fakeServer.kotLedger.get(k);
    if (canonical && canonical !== r.record_id) return null;
    fakeServer.kotLedger.set(k, r.record_id);
  }
  fakeServer.now += fakeServer.stepMs;
  const prev = fakeServer.rows.get(rowKey(r));
  const version = prev ? (prev.version ?? 1) + 1 : 1;
  fakeServer.rows.set(rowKey(r), { ...structuredClone(r), updated_at: new Date(fakeServer.now).toISOString(), version });
  return version;
}

function prelaunchRefusal(r: InRow): string | null {
  if (fakeServer.launchedAt === null || r.deleted || !["order", "kot", "stock_entry", "day_close"].includes(r.kind)) return null;
  const at = Number((r.payload as Record<string, unknown>)?.["createdAt"] ?? (r.payload as Record<string, unknown>)?.["at"] ?? Infinity);
  return at < fakeServer.launchedAt ? `Made before launch: ${r.kind} ${r.record_id} is a pre-launch record and is not kept.` : null;
}

class UnitFailure extends Error { constructor(public result: Record<string, unknown>) { super("unit failed"); } }

/** Mirrors public.push_restaurant_records in migration 0020. */
function pushRecords(restaurantId: string, units: { rows: (InRow & { base_version: number | null })[] }[]) {
  const results: Record<string, unknown>[] = [];
  for (const unit of units) {
    // Concurrent sessions commit independently, before this unit's transaction takes its row locks.
    for (const raw of unit.rows) fakeServer.beforeRow?.({ kind: raw.kind, record_id: raw.record_id });
    const snapshotRows = new Map([...fakeServer.rows].map(([k, v]) => [k, structuredClone(v)]));
    const snapshotLedger = new Map(fakeServer.kotLedger);
    const snapshotPayments = new Map(fakeServer.payments);
    const snapshotNow = fakeServer.now;
    const unitResults: Record<string, unknown>[] = [];
    try {
      for (const raw of unit.rows) {
        const r: InRow = { restaurant_id: restaurantId, kind: raw.kind, record_id: raw.record_id, payload: raw.payload, deleted: raw.deleted };
        const id = { kind: r.kind, record_id: r.record_id };
        const p = (r.payload ?? {}) as Record<string, unknown>;
        if (r.kind === "kot" && !r.deleted && typeof p["submissionId"] === "string") {
          const canonical = fakeServer.kotLedger.get(`${restaurantId}|${p["submissionId"]}|${String(p["station"] ?? "")}|${String(p["kind"] ?? "new")}`);
          if (canonical && canonical !== r.record_id) { unitResults.push({ ...id, status: "duplicate", canonical_record_id: canonical }); continue; }
        }
        if (fakeServer.staffOnly.has(fakeDevices.current) && refusedForStaff(r)) throw new UnitFailure({ ...id, status: "error", code: "42501", message: "new row violates row-level security policy" });
        const pre = prelaunchRefusal(r);
        if (pre) throw new UnitFailure({ ...id, status: "error", code: "42501", message: pre });
        const cur = fakeServer.rows.get(rowKey(r));
        let version: number;
        if (cur) {
          const same = JSON.stringify(cur.payload) === JSON.stringify(r.payload) && cur.deleted === r.deleted;
          const stale = (raw.base_version !== null && (cur.version ?? 1) !== raw.base_version) || (raw.base_version === null && r.kind === "order");
          if (stale && !same) throw new UnitFailure({ ...id, status: "conflict", version: cur.version ?? 1, payload: structuredClone(cur.payload), deleted: cur.deleted });
          version = same ? (cur.version ?? 1) : (writeRow(r) as number);
        } else {
          const v = writeRow(r);
          if (v === null) throw new UnitFailure({ ...id, status: "conflict", race: true });
          version = v;
        }
        if (r.kind === "order" && !r.deleted && p["status"] === "settled" && Array.isArray(p["payments"])) {
          (p["payments"] as { mode: string; amount: number }[]).forEach((pay, i) => {
            const k = `${restaurantId}|${r.record_id}|${i}:${pay.mode}`;
            if (!fakeServer.payments.has(k)) fakeServer.payments.set(k, { mode: pay.mode, amount: pay.amount });
          });
        }
        unitResults.push({ ...id, status: "applied", version });
      }
      results.push(...unitResults);
    } catch (e) {
      if (!(e instanceof UnitFailure)) throw e;
      fakeServer.rows = snapshotRows; fakeServer.kotLedger = snapshotLedger; fakeServer.payments = snapshotPayments; fakeServer.now = snapshotNow;
      for (const raw of unit.rows) {
        if (raw.kind === e.result["kind"] && raw.record_id === e.result["record_id"]) results.push(e.result);
        else results.push({ kind: raw.kind, record_id: raw.record_id, status: "rolled_back" });
      }
    }
  }
  return results;
}

const ADMIN_KINDS = ["settings", "menu", "material", "supplier"];
function refusedForStaff(row: Omit<ServerRow, "updated_at">): boolean {
  if (ADMIN_KINDS.includes(row.kind)) return true;
  if (row.kind !== "order") return false;
  if (fakeServer.refuseBills.has(row.record_id)) return true;
  const before = fakeServer.rows.get(`${row.restaurant_id}|${row.kind}|${row.record_id}`)?.payload as { status?: string; total?: number; lines?: unknown } | undefined;
  if (!before || (before.status !== "settled" && before.status !== "void")) return false;
  const after = row.payload as { status?: string; total?: number; lines?: unknown };
  return row.deleted || after.status !== before.status || after.total !== before.total || JSON.stringify(after.lines) !== JSON.stringify(before.lines);
}

function isClosedRow(r: ServerRow): boolean {
  const status = (r.payload as { status?: string } | null)?.status;
  return r.kind === "order" && (status === "settled" || status === "void");
}
function readable(r: ServerRow): boolean {
  if (fakeServer.staffOnly.has(fakeDevices.current) && (r.kind === "menu" || r.kind === "material")) return false;
  if (fakeServer.privateDeleted && r.deleted) return false;
  return !(fakeServer.staffCantReadClosed && fakeServer.staffOnly.has(fakeDevices.current) && isClosedRow(r));
}

class Query implements PromiseLike<{ data: ServerRow[] | null; error: { message: string } | null }> {
  constructor(private table: string = "restaurant_records") {}
  private filters: ((r: ServerRow) => boolean)[] = [];
  cols = "*";
  private max = Infinity;
  eq(col: keyof ServerRow | string, v: unknown) {
    const path = /^payload->>(.+)$/.exec(String(col));
    this.filters.push(path ? (r) => (r.payload as Record<string, unknown> | null)?.[path[1]!] === v : (r) => r[col as keyof ServerRow] === v);
    return this;
  }
  async maybeSingle() {
    const { data, error } = await this;
    return { data: data && data.length ? data[0]! : null, error };
  }
  gte(col: keyof ServerRow, v: string) { this.filters.push((r) => String(r[col]) >= v); return this; }
  gt(col: keyof ServerRow, v: string) { this.filters.push((r) => String(r[col]) > v); return this; }
  lte(col: keyof ServerRow, v: string) { this.filters.push((r) => String(r[col]) <= v); return this; }
  in(col: keyof ServerRow, values: unknown[]) { this.filters.push((r) => values.includes(r[col])); return this; }
  order() { return this; }
  limit(n: number) { this.max = n; return this; }
  then<A, B>(ok?: ((v: { data: ServerRow[] | null; error: { message: string } | null }) => A | PromiseLike<A>) | null, fail?: ((e: unknown) => B | PromiseLike<B>) | null) {
    if (this.table === "counter_numbering") {
      return Promise.resolve({ data: [], error: fakeServer.offline ? offlineError : null }).then(ok, fail);
    }
    fakeServer.requests.select += 1;
    const result = fakeServer.offline
      ? { data: null, error: offlineError }
      : {
          data: [...fakeServer.rows.values()].filter((r) => this.filters.every((f) => f(r)) && readable(r))
            .sort((a, b) => (a.updated_at < b.updated_at ? -1 : a.updated_at > b.updated_at ? 1 : 0))
            .slice(0, this.max).map((r) => structuredClone(r)),
          error: null,
        };
    fakeServer.requests.rowsReturned += result.data?.length ?? 0;
    // Rows that carried their payload (the expensive part of egress).
    if (this.cols === "*" || this.cols.includes("payload")) fakeServer.requests.payloadRows = (fakeServer.requests.payloadRows ?? 0) + (result.data?.length ?? 0);
    return Promise.resolve(result).then(ok, fail);
  }
}

export const supabase = {
  from(_table: string) {
    if (_table === "restaurant_members") {
      const filters: Record<string, unknown> = {};
      const query = {
        eq: (key: string, value: unknown) => { filters[key] = value; return query; },
        maybeSingle: async () => ({
          data: fakeServer.offline || fakeServer.signedOut || filters["user_id"] !== `user-${fakeDevices.current}` ? null : { role: fakeServer.staffOnly.has(fakeDevices.current) ? "cashier" : "owner" },
          error: fakeServer.offline ? offlineError : null,
        }),
      };
      return { select: () => query };
    }
    if (_table === "held_bills") {
      // Copies a counter leaves of refused records, for the admin (held-bills.ts).
      const chain = (filters: Record<string, string>) => ({
        eq: (k: string, v: string) => chain({ ...filters, [k]: v }),
        order: async () => ({ data: [...fakeServer.heldBills.values()].filter((r) => Object.entries(filters).every(([k, v]) => (r as Record<string, unknown>)[k] === v)), error: null }),
        then: (ok: (v: { error: null }) => unknown) => {
          for (const [key, r] of fakeServer.heldBills) if (Object.entries(filters).every(([k, v]) => (r as Record<string, unknown>)[k] === v)) fakeServer.heldBills.delete(key);
          return Promise.resolve({ error: null }).then(ok);
        },
      });
      return {
        async upsert(rows: Record<string, unknown>[]) {
          for (const r of rows) {
            // Like the skip_stale_held_bill trigger: a copy of a closed bill or a ticket the cloud has is dropped.
            const cloud = fakeServer.rows.get(`${r["restaurant_id"]}|${r["kind"]}|${r["record_id"]}`);
            if (cloud && (r["kind"] === "kot" || cloud.deleted || isClosedRow(cloud))) continue;
            fakeServer.heldBills.set(`${r["restaurant_id"]}|${r["kind"]}|${r["record_id"]}`, r);
          }
          return { error: null };
        },
        select: () => chain({}),
        delete: () => chain({}),
      };
    }
    return {
      async upsert(rows: Omit<ServerRow, "updated_at">[]) {
        fakeServer.requests.upsert += 1;
        if (fakeServer.offline) return { error: offlineError };
        if (fakeServer.pushBroken) return { error: { code: "XX000", message: "push failed on the server" } };
        // Like the database rules (0008): staff can't change settings, menu, materials or suppliers,
        // or alter a settled or cancelled bill. One refused row fails the whole request.
        if (fakeServer.staffOnly.has(fakeDevices.current) && rows.some((r) => refusedForStaff(r))) {
          return { error: { message: 'new row violates row-level security policy for table "restaurant_records"', code: "42501" } };
        }
        const prelaunch = rows.map(prelaunchRefusal).find(Boolean);
        if (prelaunch) return { error: { message: prelaunch, code: "42501" } };
        for (const r of rows) writeRow(r);
        return { error: null };
      },
      select(_cols: string) { const q = new Query(_table); q.cols = _cols; return q; },
    };
  },
  auth: { async getSession() { return { data: { session: fakeServer.signedOut ? null : { user: { id: `user-${fakeDevices.current}` } } } }; }, async getUser() { return { data: { user: { id: `user-${fakeDevices.current}`, email: `${fakeDevices.current}@test` } }, error: null }; } },
  channel() { const c = { on: () => c, subscribe: () => c }; return c; },
  async removeChannel() { return "ok"; },
  async rpc(name?: string, args?: { _restaurant_id: string; _units: { rows: (InRow & { base_version: number | null })[] }[] }) {
    if (name === "staff_operational_records") {
      if (fakeServer.offline) return { data: null, error: offlineError };
      const a = args as unknown as { _restaurant: string; _after?: string | null; _after_kind?: string; _after_id?: string; _limit?: number };
      const after = a._after ? new Date(a._after).toISOString() : null;
      const data = [...fakeServer.rows.values()]
        .filter((r) => r.restaurant_id === a._restaurant && (r.kind === "menu" || r.kind === "material") && !r.deleted)
        .filter((r) => !after || `${r.updated_at}|${r.kind}|${r.record_id}` > `${after}|${a._after_kind ?? ""}|${a._after_id ?? ""}`)
        .sort((a, b) => a.updated_at.localeCompare(b.updated_at) || a.kind.localeCompare(b.kind) || a.record_id.localeCompare(b.record_id))
        .slice(0, Math.min(Math.max(a._limit ?? 500, 1), 500))
        .map((r) => ({
          kind: r.kind, record_id: r.record_id, deleted: r.deleted, updated_at: r.updated_at, version: r.version ?? 1,
          payload: fakeServer.costingOpen ? structuredClone(r.payload) : r.kind === "menu"
            ? withoutMenuCosting(structuredClone(r.payload) as never)
            : withoutMaterialCosting(structuredClone(r.payload) as never),
        }));
      return { data, error: null };
    }
    if (name === "deleted_record_notices") {
      if (fakeServer.offline) return { data: null, error: offlineError };
      const a = args as unknown as { _restaurant: string; _since?: string; _offset: number };
      const data = [...fakeServer.rows.values()]
        .filter((r) => r.restaurant_id === a._restaurant && r.deleted && r.kind !== "customer" && !["ledger", "day_close"].includes(r.kind))
        .filter((r) => !a._since || r.updated_at >= a._since)
        .sort((a, b) => a.updated_at.localeCompare(b.updated_at) || a.kind.localeCompare(b.kind) || a.record_id.localeCompare(b.record_id))
        .slice(a._offset, a._offset + 500)
        .map(({ kind, record_id, updated_at, version }) => ({ kind, record_id, updated_at, version: version ?? 1 }));
      return { data, error: null };
    }
    if (name === "closed_bill_facts") {
      if (fakeServer.offline) return { data: null, error: offlineError };
      const a = args as unknown as { _restaurant: string; _ids: string[] };
      const data = [...fakeServer.rows.values()]
        .filter((r) => r.restaurant_id === a._restaurant && r.kind === "order")
        .filter((r) => a._ids.includes(r.record_id) || a._ids.includes(String((r.payload as Record<string, unknown> | null)?.["continuationOf"] ?? "")))
        .map((r) => {
          const p = (r.payload ?? {}) as Record<string, unknown>;
          return {
            record_id: r.record_id, continuation_of: (p["continuationOf"] as string) ?? null, deleted: r.deleted,
            status: (p["status"] as string) ?? null, bill_no: (p["billNo"] as string) ?? null,
            settled_at: (p["settledAt"] as number) ?? null, cancelled_at: (p["cancelledAt"] as number) ?? null,
            kot_submitted: (p["kotSubmittedQty"] as Record<string, number>) ?? {},
          };
        });
      return { data, error: null };
    }
    if (name === "claim_offline_number" && fakeServer.claimFails) return { data: null, error: { code: "P0001", message: "claim service unavailable" } };
    if (name === "allocate_restaurant_number" && fakeServer.allocator) {
      if (fakeServer.offline) return { data: null, error: offlineError };
      const a = args as unknown as { _restaurant_id: string; _series: string; _request_id: string };
      const key = `${a._restaurant_id}|${a._series}|${a._request_id}`;
      let n = fakeServer.allocations.get(key);
      if (n === undefined) {
        const seqKey = `${a._restaurant_id}|${a._series}`;
        n = (fakeServer.sequences.get(seqKey) ?? 0) + 1;
        fakeServer.sequences.set(seqKey, n);
        fakeServer.allocations.set(key, n);
      }
      return { data: `${a._series}/${String(n).padStart(4, "0")}`, error: null };
    }
    if (name === "push_restaurant_records_from") {
      if (!fakeServer.deviceAware) return { data: null, error: { code: "PGRST202", message: "Could not find the function public.push_restaurant_records_from" } };
      fakeServer.pushDevices.push((args as unknown as { _device: string | null })._device);
      name = "push_restaurant_records";
    }
    if (name !== "push_restaurant_records") return { data: null, error: null };
    fakeServer.requests.rpc = (fakeServer.requests.rpc ?? 0) + 1;
    if (fakeServer.offline) return { data: null, error: offlineError };
    if (fakeServer.pushBroken) return { data: null, error: { code: "XX000", message: "push failed on the server" } };
    if (!fakeServer.versioned) return { data: null, error: { code: "PGRST202", message: "Could not find the function public.push_restaurant_records" } };
    return { data: pushRecords(args!._restaurant_id, args!._units), error: null };
  },
};
