/**
 * Front Desk live layer (owner, 1 Jan 2027). The full board gives every booking with its room and bed.
 * Between two full boards, `front-desk-sync` brings OTA and website bookings the moment ZimmerStack has
 * them, and the free rooms every minute. This module lays them over the board. Pure; tested in live.test.ts.
 *
 * ZimmerStack sends no message for a booking typed in at its own desk. Such a booking still takes a room
 * off sale, so it shows here as a desk change (how many, which type, which nights) until the next full
 * board brings its name and bed.
 */
import {
  addDays,
  nightsBetween,
  type Board,
  type RoomType,
  type Stay,
  type StayState,
} from "./board";

export interface LiveBooking {
  id: number;
  guest: string;
  via: string;
  arrives: string;
  leaves: string;
  rooms: [number, string, string][];
  state: StayState | "gone";
  balance: number | null;
  total: number | null;
  bookedAt: string;
  changedAt: string;
}
export type FreeCounts = Record<string, Record<string, number>>;
export interface Live {
  bookings: LiveBooking[];
  free: FreeCounts | null;
  base: FreeCounts | null;
  checkedAt: string | null;
}
export const NO_LIVE: Live = {
  bookings: [],
  free: null,
  base: null,
  checkedAt: null,
};

/** Live means the free rooms were read in the last five minutes; the job runs every minute. */
export const isLive = (live: Live, now = Date.now()) =>
  !!live.checkedAt && now - Date.parse(live.checkedAt) < 5 * 60_000;

const person = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** The stays of a live booking that has no beds yet: one per type and dates, with one code per bed. */
function newStays(board: Board, b: LiveBooking): Stay[] {
  const by = new Map<string, Stay>();
  for (const [type, arrives, leaves] of b.rooms) {
    const t = board.types.find((x) => x.id === type);
    const key = `${arrives}|${leaves}`;
    const s = by.get(key) ?? {
      booking: b.id,
      guest: b.guest,
      rooms: [],
      arrives,
      leaves,
      state: b.state === "gone" ? "due" : b.state,
      via: b.via,
      balance: b.balance ?? 0,
    };
    s.rooms.push(`?${t?.name ?? "Room"}`);
    by.set(key, s);
  }
  return [...by.values()];
}

/** The board with everything newer laid over it. */
export function withLive(board: Board, live: Live): Board {
  const made = Date.parse(board.made);
  let stays = [...board.stays];
  for (const b of live.bookings) {
    // What the full board already knew, it knows better: it has the beds.
    if (Date.parse(b.changedAt) <= made) continue;
    let mine = stays.filter((s) => s.booking === b.id);
    if (!mine.length)
      mine = stays.filter(
        (s) =>
          s.via !== "Reception" &&
          person(s.guest) === person(b.guest) &&
          s.arrives === b.arrives &&
          s.leaves === b.leaves,
      );
    if (b.state === "gone") stays = stays.filter((s) => !mine.includes(s));
    else if (!mine.length) stays.push(...newStays(board, b));
    else {
      const first = mine.reduce((d, s) => (s.arrives < d ? s.arrives : d), mine[0]!.arrives);
      const last = mine.reduce((d, s) => (s.leaves > d ? s.leaves : d), mine[0]!.leaves);
      const beds = new Set(mine.flatMap((s) => s.rooms.filter(() => s.leaves === last))).size;
      const count = b.rooms.filter((r) => r[2] === b.leaves).length;
      stays = stays.filter((s) => !mine.includes(s));
      // More or fewer rooms than before: which beds are kept is the desk's call, so none is assumed.
      if (count !== beds) stays.push(...newStays(board, b));
      else
        stays.push(
          ...mine
            .map((s) => ({
              ...s,
              guest: b.guest,
              arrives: s.arrives === first || s.arrives < b.arrives ? b.arrives : s.arrives,
              leaves: s.leaves === last || s.leaves > b.leaves ? b.leaves : s.leaves,
              state: b.state === "gone" ? s.state : b.state,
              balance: b.balance ?? s.balance,
            }))
            .filter((s) => s.arrives < s.leaves),
        );
    }
  }
  return fillFree(
    { ...board, stays: stays.sort((a, b) => a.arrives.localeCompare(b.arrives)) },
    live.free,
  );
}

/** Free rooms on every night: ZimmerStack's live count where there is one, else what the stays leave. */
function fillFree(board: Board, live: FreeCounts | null): Board {
  const first = board.nights[0] ?? board.day;
  return {
    ...board,
    types: board.types.map((t) => {
      const taken = board.nights.map(() => 0);
      for (const s of board.stays) {
        const n = s.rooms.filter((r) => r === `?${t.name}` || t.rooms.includes(r)).length;
        if (!n) continue;
        const from = Math.max(0, nightsBetween(first, s.arrives)),
          to = Math.min(taken.length, nightsBetween(first, s.leaves));
        for (let i = from; i < to; i++) taken[i]! += n;
      }
      return {
        ...t,
        free: board.nights.map((night, i) => {
          const closed =
            night < board.day ? 0 : t.rooms.filter((r) => (board.closed[r] ?? "") > night).length;
          return live?.[t.id]?.[night] ?? Math.max(0, t.rooms.length - closed - taken[i]!);
        }),
      };
    }),
  };
}

/** Rooms or beds of a type with somebody in them on a night. Each waiting code counts for itself. */
export function takenOn(board: Board, type: RoomType, night: string): number {
  const beds = new Set<string>();
  let waiting = 0;
  for (const s of board.stays) {
    if (s.arrives > night || s.leaves <= night) continue;
    for (const r of s.rooms) {
      if (r === `?${type.name}`) waiting++;
      else if (type.rooms.includes(r)) beds.add(r);
    }
  }
  return beds.size + waiting;
}

export interface DeskChange {
  type: RoomType;
  count: number;
  from: string;
  /** The morning after the last night. */
  to: string;
}
/** Rooms that went off sale since the full board with no live booking to explain them. */
export function deskChanges(board: Board, live: Live, today: string): DeskChange[] {
  if (!live.free || !live.base) return [];
  const now = withLive(board, live);
  const out: DeskChange[] = [];
  for (const type of board.types) {
    let open = null as DeskChange | null;
    for (const night of board.nights) {
      const was = live.base[type.id]?.[night],
        is = live.free[type.id]?.[night];
      const count =
        night < today || was === undefined || is === undefined
          ? 0
          : was - is - (takenOn(now, type, night) - takenOn(board, type, night));
      const next = addDays(night, 1);
      if (count > 0 && open?.count === count) open.to = next;
      else {
        open = count > 0 ? { type, count, from: night, to: next } : null;
        if (open) out.push(open);
      }
    }
  }
  return out;
}

export type RoomNow = "occupied" | "arriving" | "free" | "closed";
/** How each room or bed stands today. */
export function roomsNow(board: Board): Map<string, RoomNow> {
  const today = board.day;
  const now = new Map<string, RoomNow>();
  for (const t of board.types)
    for (const r of t.rooms) now.set(r, (board.closed[r] ?? "") > today ? "closed" : "free");
  for (const s of board.stays) {
    if (s.arrives > today || s.leaves < today) continue;
    for (const r of s.rooms) {
      if (!now.has(r)) continue;
      if (s.state === "in") now.set(r, "occupied");
      else if (s.state === "due" && s.leaves > today && now.get(r) !== "occupied")
        now.set(r, "arriving");
    }
  }
  return now;
}

/** A whole booking, for its details card and for the day's lists. */
export interface Booking {
  booking: number;
  guest: string;
  via: string;
  /** Each part of the stay: more than one when the guest changes rooms. */
  parts: { rooms: string[]; arrives: string; leaves: string }[];
  arrives: string;
  leaves: string;
  nights: number;
  balance: number;
  state: StayState;
  inAt?: string;
  outAt?: string;
}
export function bookings(stays: Stay[]): Booking[] {
  const by = new Map<number, Stay[]>();
  for (const s of stays) by.set(s.booking, [...(by.get(s.booking) ?? []), s]);
  return [...by.values()].map((all) => {
    const first = all.reduce((a, s) => (s.arrives < a.arrives ? s : a));
    const leaves = all.reduce((d, s) => (s.leaves > d ? s.leaves : d), first.leaves);
    const parts: Booking["parts"] = [];
    for (const s of [...all].sort((a, b) => a.arrives.localeCompare(b.arrives))) {
      const same = parts.find((p) => p.arrives === s.arrives && p.leaves === s.leaves);
      if (same) same.rooms.push(...s.rooms);
      else parts.push({ rooms: [...s.rooms], arrives: s.arrives, leaves: s.leaves });
    }
    const came = all.flatMap((s) => (s.state !== "due" && s.inAt ? [s.inAt] : [])).sort()[0];
    const left = all
      .flatMap((s) => (s.state === "out" && s.outAt ? [s.outAt] : []))
      .sort()
      .at(-1);
    return {
      ...(came ? { inAt: came } : {}),
      ...(left ? { outAt: left } : {}),
      booking: first.booking,
      guest: first.guest,
      via: first.via,
      parts,
      arrives: first.arrives,
      leaves,
      nights: nightsBetween(first.arrives, leaves),
      balance: Math.max(...all.map((s) => s.balance)),
      state: all.some((s) => s.state === "in")
        ? "in"
        : all.some((s) => s.state === "due")
          ? "due"
          : "out",
    };
  });
}
/** Who leaves for good and who arrives on a day, those still to go or come first. */
export function dayGuests(board: Board, day: string): { out: Booking[]; in: Booking[] } {
  const all = bookings(board.stays);
  const order = (done: (b: Booking) => boolean) => (a: Booking, b: Booking) =>
    Number(done(a)) - Number(done(b)) || a.guest.localeCompare(b.guest);
  return {
    out: all.filter((b) => b.leaves === day).sort(order((b) => b.state === "out")),
    in: all.filter((b) => b.arrives === day).sort(order((b) => b.state !== "due")),
  };
}
