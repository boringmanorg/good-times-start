/**
 * Front Desk live layer (owner, 1 Jan 2027). The full board gives every booking with its room and bed.
 * Between two full boards, `front-desk-sync` brings OTA and website bookings the moment ZimmerStack has
 * them, and the free rooms every minute. This module lays them over the board. Pure; tested in live.test.ts.
 *
 * ZimmerStack sends no message for a booking typed in at its own desk. Such a booking still takes a room
 * off sale, so it shows here as a desk change (how many, which type, which nights) until the next full
 * board brings its name and bed.
 */
import { nightsBetween, type Board, type RoomType, type Stay, type StayState } from "./board";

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
  error: string | null;
}
export const NO_LIVE: Live = {
  bookings: [],
  free: null,
  base: null,
  checkedAt: null,
  error: null,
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
  const types = live.free
    ? board.types.map((t): RoomType => {
        const f = live.free?.[t.id];
        return f ? { ...t, free: board.nights.map((n, i) => f[n] ?? t.free[i] ?? null) } : t;
      })
    : board.types;
  return { ...board, types, stays: stays.sort((a, b) => a.arrives.localeCompare(b.arrives)) };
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
      const next = new Date(Date.parse(night) + 86_400_000).toISOString().slice(0, 10);
      if (count > 0 && open?.count === count) open.to = next;
      else {
        open = count > 0 ? { type, count, from: night, to: next } : null;
        if (open) out.push(open);
      }
    }
  }
  return out;
}

export interface NightTotals {
  night: string;
  taken: number;
  free: number;
  total: number;
  full: number;
}
/** House totals for each night the board covers. */
export function houseTotals(board: Board): NightTotals[] {
  const total = board.types.reduce((n, t) => n + t.rooms.length, 0);
  return board.nights.map((night, i) => {
    const taken = board.types.reduce((n, t) => n + takenOn(board, t, night), 0);
    return {
      night,
      taken,
      total,
      free: board.types.reduce((n, t) => n + (t.free[i] ?? 0), 0),
      full: total ? Math.round((taken / total) * 100) : 0,
    };
  });
}

export type RoomNow = "occupied" | "arriving" | "free" | "closed";
export interface RoomCard {
  code: string;
  type: RoomType;
  now: RoomNow;
  stay: Stay | null;
  /** Somebody checked out of it today: housekeeping goes there first. */
  leftToday: boolean;
}
/** Every room and bed as it stands today. */
export function roomCards(board: Board, today: string): RoomCard[] {
  return board.types.flatMap((type) =>
    type.rooms.map((code): RoomCard => {
      const here = board.stays.filter((s) => s.rooms.includes(code));
      const inside = here.find((s) => s.state === "in" && s.arrives <= today && s.leaves >= today);
      const due = here.find((s) => s.state === "due" && s.arrives <= today && s.leaves > today);
      const until = board.closed[code];
      return {
        code,
        type,
        stay: inside ?? due ?? null,
        now: inside ? "occupied" : due ? "arriving" : until && until > today ? "closed" : "free",
        leftToday: !inside && here.some((s) => s.state === "out" && s.leaves === today),
      };
    }),
  );
}

export type GuestFilter =
  "all" | "arriving" | "staying" | "leaving" | "left" | "upcoming" | "owing";
export interface GuestLine {
  booking: number;
  guest: string;
  via: string;
  rooms: string[];
  arrives: string;
  leaves: string;
  nights: number;
  balance: number;
  state: StayState;
}
/** One line per booking: everybody here today or still to come, and last whoever left today. */
export function guestLines(board: Board, today: string): GuestLine[] {
  const by = new Map<number, Stay[]>();
  for (const s of board.stays) by.set(s.booking, [...(by.get(s.booking) ?? []), s]);
  return [...by.values()]
    .flatMap((stays): GuestLine[] => {
      const all = [...stays].sort((a, b) => a.arrives.localeCompare(b.arrives));
      const first = all[0]!;
      const leaves = all.reduce((d, s) => (s.leaves > d ? s.leaves : d), first.leaves);
      if (leaves < today) return [];
      // After a room change, the rooms the guest has now; before arrival, the first ones; after
      // check-out, the last ones.
      const here = all.filter((s) => s.arrives <= today && s.leaves > today);
      const rooms = here.length
        ? here
        : all.filter((s) =>
            first.arrives > today ? s.arrives === first.arrives : s.leaves === leaves,
          );
      return [
        {
          booking: first.booking,
          guest: first.guest,
          via: first.via,
          rooms: [...new Set(rooms.flatMap((s) => s.rooms.filter((r) => !r.startsWith("?"))))]
            .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
            .concat(rooms.flatMap((s) => s.rooms.filter((r) => r.startsWith("?")))),
          arrives: first.arrives,
          leaves,
          nights: nightsBetween(first.arrives, leaves),
          balance: Math.max(...all.map((s) => s.balance)),
          state: rooms.some((s) => s.state === "in") ? "in" : rooms[0]!.state,
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(a.state === "out") - Number(b.state === "out") ||
        a.arrives.localeCompare(b.arrives) ||
        a.guest.localeCompare(b.guest),
    );
}
export function matchesFilter(g: GuestLine, f: GuestFilter, today: string): boolean {
  switch (f) {
    case "arriving":
      return g.arrives <= today && g.state === "due";
    case "staying":
      return g.state === "in";
    case "leaving":
      return g.leaves === today && g.state !== "out";
    case "left":
      return g.state === "out";
    case "upcoming":
      return g.arrives > today;
    case "owing":
      return g.balance > 0;
    default:
      return true;
  }
}
export const matchesSearch = (g: GuestLine, q: string) => {
  const w = person(q);
  return !w || person(g.guest).includes(w) || g.rooms.some((r) => person(r) === w);
};

/** Live bookings made today in India, newest first. */
export const bookedToday = (live: Live, today: string) =>
  live.bookings
    .filter(
      (b) =>
        new Date(Date.parse(b.bookedAt) + 5.5 * 3_600_000).toISOString().slice(0, 10) === today,
    )
    .sort((a, b) => b.bookedAt.localeCompare(a.bookedAt));
