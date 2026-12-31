import { supabase } from "@/lib/supabase-app";
import { getDb, getSettings } from "./db";
import { getDeviceId } from "./terminal-actions";
import { nextOfflineNumber, parseSequence, withBillPrefix, readClaims, type OfflineClaim, type OfflineSeries } from "./counter-offline-numbering";
import { reportIfStuck, STUCK_MESSAGE } from "./cloud-health";
import { consumeReservedNumber, NUMBER_RESERVE_TARGET, readNumberCache, type ReservedNumber } from "./offline-numbering";

export type RestaurantNumberSeries = "POS" | "KOT";

const online = () => typeof navigator === "undefined" || navigator.onLine;
// v3: spare numbers reserved before the Nov 2026 numbering reset (and the later 3-number
// spares) are abandoned, so no old reserve can collide with the restarted sequence.
// When a restaurant starts fresh books, numbers remembered from the old books are left behind too.
const cacheKey = async (restaurantId: string, series: RestaurantNumberSeries) => {
  const { booksFrom } = await getSettings();
  return `reservedNumbers:v3:${restaurantId}:${series}${booksFrom ? `:${booksFrom}` : ""}`;
};

async function boundRestaurant(): Promise<string> {
  const restaurantId = (await getDb().meta.get("restaurantId"))?.value;
  if (typeof restaurantId !== "string" || !restaurantId) {
    throw new Error("This POS device has not finished connecting to the restaurant. Wait for Live sync and try again.");
  }
  return restaurantId;
}

async function cloudNumber(restaurantId: string, series: RestaurantNumberSeries, requestId: string): Promise<string> {
  // RPC reads the client's REST transport through `this`; keep its receiver
  // when narrowing the signature for a function absent from generated types.
  const rpc = supabase.rpc.bind(supabase) as unknown as (
    functionName: string,
    args: Record<string, string>,
  ) => Promise<{ data: unknown; error: { message: string } | null }>;

  const { data, error } = await rpc("allocate_restaurant_number", {
    _restaurant_id: restaurantId,
    _series: series,
    _request_id: requestId,
  });

  if (error) {
    // A transport failure reads like a crash ("TypeError: Failed to fetch"); say what it means instead.
    const cause = /fetch|network|load failed/i.test(error.message) ? "no connection to the cloud right now" : error.message;
    throw new Error(`Couldn't allocate a ${series} number: ${cause}`);
  }
  if (typeof data !== "string" || !new RegExp(`^${series}/\\d{4,}$`).test(data)) {
    throw new Error(`The server returned an invalid ${series} number. Nothing was submitted.`);
  }
  await noteKnownSequence(restaurantId, series, parseSequence(data));
  return data;
}

/** How long a bill waits for the cloud number before using a spare offline number. */
const CLOUD_NUMBER_WAIT_MS = 15000;
const TIMEOUT_MESSAGE = "The cloud took too long to give a number.";

function withinWait<T>(work: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(TIMEOUT_MESSAGE)), CLOUD_NUMBER_WAIT_MS);
    work.then((value) => { clearTimeout(timer); resolve(value); }, (error: unknown) => { clearTimeout(timer); reject(error); });
  });
}

/**
 * Official numbers are reserved by the existing authenticated allocator, never invented locally.
 * Online bills take the next cloud number directly, so numbers run in order; the device's few
 * spare reserved numbers are used only when the cloud can't be reached.
 */
export async function allocateRestaurantNumber(series: RestaurantNumberSeries, requestId: string): Promise<string> {
  // The cloud and the offline counter count the POS series; bills carry the restaurant's own letters (TAB/0001).
  const number = await allocateSeriesNumber(series, requestId);
  return series === "POS" ? withBillPrefix(number, (await getSettings()).billPrefix) : number;
}

async function allocateSeriesNumber(series: RestaurantNumberSeries, requestId: string): Promise<string> {
  const restaurantId = await boundRestaurant();
  const db = getDb();
  const key = await cacheKey(restaurantId, series);
  // A retry of the same bill or ticket always gets the number it was first given.
  const prior = readNumberCache((await db.meta.get(key))?.value).assigned[requestId];
  if (prior) return prior.number;

  let cloudFailure: unknown;
  if (online()) {
    try {
      const number = await withinWait(cloudNumber(restaurantId, series, requestId));
      // Persist even online results: retrying after a lost response/reload must reuse the same number.
      return await db.transaction("rw", db.meta, async () => {
        const cache = readNumberCache((await db.meta.get(key))?.value);
        const raced = cache.assigned[requestId];
        if (raced) return raced.number;
        cache.assigned[requestId] = { requestId, number };
        await db.meta.put({ key, value: JSON.stringify(cache) });
        return number;
      });
    } catch (failure) {
      cloudFailure = failure;
    }
  }

  const reserved = await db.transaction("rw", db.meta, async () => {
    const cache = readNumberCache((await db.meta.get(key))?.value);
    const next = consumeReservedNumber(cache, requestId);
    if (next) await db.meta.put({ key, value: JSON.stringify(cache) });
    return next;
  });
  if (reserved) return reserved.number;
  // The designated counter continues the series offline; its numbers are claimed on reconnect.
  const offline = await counterOfflineNumber(restaurantId, series, requestId);
  if (offline) return offline;
  if (cloudFailure && online()) {
    // Timed out with the internet up: if the cloud answers a plain request, this app's own
    // connection is stuck, and a reload (the shell offers "Reconnect") fixes it.
    if (cloudFailure instanceof Error && cloudFailure.message === TIMEOUT_MESSAGE && await reportIfStuck()) throw new Error(STUCK_MESSAGE);
    throw cloudFailure;
  }
  throw new Error("This device isn't set up as a counter, so it can't give bill and KOT numbers without internet. Your items are saved; send from a counter or try again when the internet is back.");
}

/** The guard validates the original cloud reservation identity, not the local bill/submission UID. */
export async function allocatedNumberRequestId(series: RestaurantNumberSeries, requestId: string): Promise<string> {
  const restaurantId = await boundRestaurant();
  const cache = readNumberCache((await getDb().meta.get(await cacheKey(restaurantId, series)))?.value);
  return cache.assigned[requestId]?.requestId ?? requestId;
}

/** Serialize refill across tabs; interrupted reservations retain their idempotency IDs. */
export async function prepareOfflineNumbers(): Promise<void> {
  await refreshNumberingState().catch(() => { /* keep the last known positions */ });
  if (!online() || NUMBER_RESERVE_TARGET <= 0) return;
  const restaurantId = await boundRestaurant();
  const refill = async () => {
    const db = getDb();
    for (const series of ["POS", "KOT"] as const) {
      const key = await cacheKey(restaurantId, series);
      for (;;) {
        if (!online()) return;
        const requestId = await db.transaction("rw", db.meta, async () => {
          const cache = readNumberCache((await db.meta.get(key))?.value);
          if (cache.available.length >= NUMBER_RESERVE_TARGET) return undefined;
          const id = cache.pending[0] ?? crypto.randomUUID();
          if (!cache.pending.includes(id)) cache.pending.push(id);
          await db.meta.put({ key, value: JSON.stringify(cache) });
          return id;
        });
        if (!requestId) break;
        const number = await cloudNumber(restaurantId, series, requestId);
        await db.transaction("rw", db.meta, async () => {
          const cache = readNumberCache((await db.meta.get(key))?.value);
          const reservation: ReservedNumber = { requestId, number };
          if (!cache.available.some((n) => n.requestId === requestId) && !Object.values(cache.assigned).some((n) => n.requestId === requestId)) cache.available.push(reservation);
          cache.pending = cache.pending.filter((id) => id !== requestId);
          await db.meta.put({ key, value: JSON.stringify(cache) });
        });
      }
    }
  };
  if (typeof navigator !== "undefined" && navigator.locks) {
    await navigator.locks.request(`offline-number-refill:${restaurantId}`, refill);
  } else {
    await refill();
  }
}

/**
 * A fresh cloud number for a record the cloud refused because its number is no
 * longer allocated (for example a spare used offline after a numbering reset).
 * A new request identity is used, so no locally cached number can be reused.
 */
export async function freshRestaurantNumber(series: RestaurantNumberSeries): Promise<{ number: string; requestId: string }> {
  const requestId = crypto.randomUUID();
  const number = await allocateRestaurantNumber(series, requestId);
  return { number, requestId: await allocatedNumberRequestId(series, requestId) };
}

const knownKey = (rid: string, series: OfflineSeries) => `knownSequence:${rid}:${series}`;
const counterKey = (rid: string) => `counterDevice:${rid}`;
/** This device's extra-counter number (2, 3…), when it is one. */
const extraCounterKey = (rid: string) => `extraCounter:${rid}`;
const claimsKey = (rid: string) => `offlineClaims:${rid}`;

async function noteKnownSequence(restaurantId: string, series: RestaurantNumberSeries, value: number) {
  if (!Number.isFinite(value) || value <= 0) return;
  const db = getDb();
  await db.transaction("rw", db.meta, async () => {
    const prior = Number((await db.meta.get(knownKey(restaurantId, series)))?.value ?? 0);
    if (value > prior) await db.meta.put({ key: knownKey(restaurantId, series), value });
  });
}

async function counterOfflineNumber(restaurantId: string, series: RestaurantNumberSeries, requestId: string): Promise<string | null> {
  const db = getDb();
  const counter = (await db.meta.get(counterKey(restaurantId)))?.value;
  const isMain = typeof counter === "string" && counter === (await getDeviceId());
  const extraNo = Number((await db.meta.get(extraCounterKey(restaurantId)))?.value ?? 0);
  if (!isMain && !(extraNo >= 2)) return null;
  // Two counters continuing POS offline would give the same number twice, so an extra counter
  // numbers in its own series. Nobody else writes it, so it can start at 1.
  const own: OfflineSeries = isMain ? series : `${series}-C${extraNo}`;
  const key = await cacheKey(restaurantId, series);
  return db.transaction("rw", db.meta, async () => {
    const cache = readNumberCache((await db.meta.get(key))?.value);
    if (cache.assigned[requestId]) return cache.assigned[requestId].number;
    const synced = await db.meta.get(knownKey(restaurantId, own));
    if (!synced && isMain) return null; // never synced the series: can't continue it safely
    const known = Number(synced?.value ?? 0); // 0 = new books, no bill yet
    const claims = readClaims((await db.meta.get(claimsKey(restaurantId)))?.value);
    const { number, value } = nextOfflineNumber(own, known);
    cache.assigned[requestId] = { requestId, number };
    claims.push({ series: own, requestId, number: value });
    await db.meta.bulkPut([
      { key, value: JSON.stringify(cache) },
      { key: knownKey(restaurantId, own), value },
      { key: claimsKey(restaurantId), value: JSON.stringify(claims) },
    ]);
    return number;
  });
}

/** Latest series positions and the designated counter, kept for offline use. */
export async function refreshNumberingState(): Promise<void> {
  if (!online()) return;
  const restaurantId = await boundRestaurant();
  const [seq, route, extra] = await Promise.all([
    supabase.from("restaurant_number_sequences").select("series,last_sequence").eq("restaurant_id", restaurantId),
    supabase.from("counter_print_routes").select("device_id").eq("restaurant_id", restaurantId).maybeSingle(),
    supabase.from("offline_counters" as never).select("counter_no").eq("restaurant_id", restaurantId).eq("device_id", await getDeviceId()).eq("active", true).maybeSingle() as unknown as Promise<{ data: { counter_no: number } | null; error: unknown }>,
  ]);
  // Pending offline claims mean this device is ahead of the cloud; keep its own position.
  const pending = readClaims((await getDb().meta.get(claimsKey(restaurantId)))?.value).length;
  if (!seq.error && !pending) {
    for (const row of seq.data ?? []) {
      if (/^(POS|KOT)(-C\d+)?$/.test(row.series)) await getDb().meta.put({ key: knownKey(restaurantId, row.series as OfflineSeries), value: Number(row.last_sequence) });
    }
  }
  if (!route.error) {
    if (route.data?.device_id) await getDb().meta.put({ key: counterKey(restaurantId), value: route.data.device_id });
    else await getDb().meta.delete(counterKey(restaurantId));
  }
  if (!extra.error) {
    if (extra.data?.counter_no) await getDb().meta.put({ key: extraCounterKey(restaurantId), value: extra.data.counter_no });
    else await getDb().meta.delete(extraCounterKey(restaurantId));
  }
}

/** Claim offline numbers in the order they were given; a taken number is left for sync to renumber. */
export async function flushOfflineClaims(): Promise<void> {
  if (!online()) return;
  const restaurantId = await boundRestaurant();
  const db = getDb();
  const rpc = supabase.rpc.bind(supabase) as unknown as (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  const device = await getDeviceId();
  // Each series is confirmed in order; a refusal in one (this device changed from main to extra
  // counter) must not hold up the other.
  const failed = new Map<string, string>();
  for (;;) {
    const claims: OfflineClaim[] = readClaims((await db.meta.get(claimsKey(restaurantId)))?.value);
    const next = claims.find((c) => !failed.has(c.series));
    if (!next) break;
    const { error } = await rpc("claim_offline_number", { _restaurant_id: restaurantId, _series: next.series, _request_id: next.requestId, _number: next.number, _device: device });
    if (error) { failed.set(next.series, error.message); continue; }
    await db.transaction("rw", db.meta, async () => {
      const fresh = readClaims((await db.meta.get(claimsKey(restaurantId)))?.value).filter((c) => c.requestId !== next.requestId);
      await db.meta.put({ key: claimsKey(restaurantId), value: JSON.stringify(fresh) });
    });
  }
  const [first] = failed;
  if (first) throw new Error(`Couldn't confirm offline ${first[0]} numbers: ${first[1]}`);
}
