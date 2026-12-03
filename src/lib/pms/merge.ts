/**
 * Three-way merges for stays and room types edited on two devices (or by a device and the
 * server: sandbox, booking engine sync). Pure and tested (merge.test.ts). Used by sync instead of
 * "last writer wins", which could drop a payment, a check-in or a rate change made elsewhere.
 *
 * Stays: payments, charges and the change history are unions (they're append-only); the status
 * goes to whichever side is further on (booked → in house → out); every other field takes this
 * device's value only where this device changed it since the version it started from.
 * Room types: the same per field, and the rates calendar per night and per setting, so a rate
 * set on one device and nights sold elsewhere pulled on another both survive.
 */
import type { NightPlan, Stay, StayStatus, UnitType } from "./types";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Field by field: this device's value where it changed since base, else the cloud's. */
function pick<T extends object>(base: T | undefined, local: T, remote: T, skip: Set<string>): T {
  const out: Record<string, unknown> = { ...(remote as Record<string, unknown>) };
  const keys = new Set([...Object.keys(local), ...Object.keys(remote), ...Object.keys(base ?? {})]);
  for (const k of keys) {
    if (skip.has(k)) continue;
    const l = (local as Record<string, unknown>)[k];
    const b = base ? (base as Record<string, unknown>)[k] : undefined;
    const changedHere = !base || !same(l, b);
    if (!changedHere) continue;
    if (l === undefined) delete out[k];
    else out[k] = l;
  }
  return out as T;
}

const RANK: Record<StayStatus, number> = {
  booked: 0,
  checked_in: 1,
  checked_out: 2,
  cancelled: 2,
  no_show: 2,
};

function unionById<T extends { id: string; at: number }>(a: T[] = [], b: T[] = []): T[] {
  const seen = new Map<string, T>();
  for (const x of [...a, ...b]) if (!seen.has(x.id)) seen.set(x.id, x);
  return [...seen.values()].sort((x, y) => x.at - y.at);
}

/**
 * Payments and charges keep the cloud's order first (the cloud refuses any change to an entry
 * it already has), then this device's new ones.
 */
function appendNew<T extends { id: string }>(remote: T[] = [], local: T[] = []): T[] {
  const have = new Set(remote.map((x) => x.id));
  return [...remote, ...local.filter((x) => !have.has(x.id))];
}

export function mergeStay(base: Stay | undefined, local: Stay, remote: Stay): Stay {
  const merged = pick(
    base,
    local,
    remote,
    new Set([
      "status",
      "payments",
      "charges",
      "history",
      "cancelled",
      "checkedInAt",
      "checkedOutAt",
      "invoice",
    ]),
  );
  const pickRemoteStatus =
    RANK[remote.status] > RANK[local.status] ||
    (RANK[remote.status] === RANK[local.status] && remote.status !== local.status);
  const statusFrom = pickRemoteStatus ? remote : local;
  merged.status = statusFrom.status;
  for (const k of ["cancelled", "checkedInAt", "checkedOutAt", "invoice"] as const) {
    const v = statusFrom[k] ?? (statusFrom === local ? remote[k] : local[k]);
    if (v === undefined) delete (merged as Partial<Stay>)[k];
    else (merged as unknown as Record<string, unknown>)[k] = v;
  }
  merged.payments = appendNew(remote.payments, local.payments);
  merged.charges = appendNew(remote.charges, local.charges);
  const history = [
    ...(remote.history ?? []),
    ...(local.history ?? []).filter(
      (h) => !(remote.history ?? []).some((r) => r.at === h.at && r.what === h.what),
    ),
  ].sort((a, b) => a.at - b.at);
  if (history.length) merged.history = history;
  else delete merged.history;
  return merged;
}

function mergeNight(
  base: NightPlan | undefined,
  local: NightPlan | undefined,
  remote: NightPlan | undefined,
): NightPlan | undefined {
  const out = pick(base ?? {}, local ?? {}, remote ?? {}, new Set());
  return Object.keys(out).length ? out : undefined;
}

export function mergeUnitType(
  base: UnitType | undefined,
  local: UnitType,
  remote: UnitType,
): UnitType {
  const merged = pick(base, local, remote, new Set(["calendar"]));
  const nights = new Set([
    ...Object.keys(local.calendar ?? {}),
    ...Object.keys(remote.calendar ?? {}),
    ...Object.keys(base?.calendar ?? {}),
  ]);
  const calendar: Record<string, NightPlan> = {};
  for (const n of nights) {
    const night = base
      ? mergeNight(base.calendar?.[n], local.calendar?.[n], remote.calendar?.[n])
      : { ...(remote.calendar?.[n] ?? {}), ...(local.calendar?.[n] ?? {}) };
    if (night && Object.keys(night).length) calendar[n] = night;
  }
  if (Object.keys(calendar).length) merged.calendar = calendar;
  else delete merged.calendar;
  return merged;
}

/** Kept for completeness: unions any id/at list. */
export const _unionById = unionById;
