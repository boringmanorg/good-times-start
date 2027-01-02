/**
 * Front Desk board (owner, 1 Jan 2027): the hotel's stays as ZimmerStack holds them, 90 days back and 90
 * ahead, read through front_desk_read. This module is pure: it works out the calendar, the free rooms
 * and the day's lists. Read-only: nothing here goes back to ZimmerStack. Tested in board.test.ts.
 */
export type StayState = "in" | "out" | "due";
export interface Stay {
  booking: number;
  guest: string;
  rooms: string[];
  arrives: string;
  leaves: string;
  state: StayState;
  via: string;
  balance: number;
  /** When the PMS recorded the check-in and the check-out; missing until read. */
  inAt?: string;
  outAt?: string;
  /** People in each private room, by room; missing until read. */
  people?: Record<string, number>;
}
export interface RoomType {
  id: number;
  name: string;
  sold: "room" | "bed";
  rooms: string[];
  /** Free on each of the board's nights; filled in by withLive. */
  free: (number | null)[];
}
export interface Board {
  hotel: string;
  /** Today in India. */
  day: string;
  /** When ZimmerStack was last read in full. */
  made: string;
  nights: string[];
  types: RoomType[];
  closed: Record<string, string>;
  /** What a free room waits for, like "needs cleaning", as of `made`. */
  states: Record<string, string>;
  stays: Stay[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export const DAYS_EACH_WAY = 90;
export const addDays = (d: string, n: number) =>
  new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);

/** The hostel's name as it writes it: the PMS says "Xtsy". */
export const hostelName = (name: string) => name.replace(/\bxtsy\b/gi, "XTSY").trim();

/** What front_desk_read answers, as a board around `today`; null before the first reading. */
export function parseBoard(raw: unknown, today: string): Board | null {
  const house = isObj(raw) ? raw["house"] : null;
  if (
    !isObj(raw) ||
    !isObj(house) ||
    !Array.isArray(house["types"]) ||
    !Array.isArray(raw["stays"])
  )
    return null;
  const stays = (raw["stays"] as unknown[]).flatMap((s): Stay[] => {
    if (
      !Array.isArray(s) ||
      !Array.isArray(s[2]) ||
      !DAY.test(String(s[3])) ||
      !DAY.test(String(s[4]))
    )
      return [];
    return [
      {
        booking: Number(s[0]),
        guest: String(s[1]),
        // "?Bed in 6 Bed Dormitory#2" is the second bed still to be given
        rooms: s[2].map((r) => String(r).replace(/^(\?.*)#\d+$/, "$1")),
        arrives: String(s[3]),
        leaves: String(s[4]),
        state: s[5] === "in" || s[5] === "out" ? s[5] : "due",
        via: String(s[6] ?? ""),
        balance: Number(s[7]) || 0,
        ...(s[8] ? { inAt: String(s[8]) } : {}),
        ...(s[9] ? { outAt: String(s[9]) } : {}),
        ...(isObj(s[10]) ? { people: s[10] as Record<string, number> } : {}),
      },
    ];
  });
  return {
    hotel: hostelName(String(house["hotel"] ?? "")),
    day: today,
    made: String(house["read_at"] ?? ""),
    nights: Array.from({ length: DAYS_EACH_WAY * 2 + 1 }, (_, i) =>
      addDays(today, i - DAYS_EACH_WAY),
    ),
    types: (house["types"] as Omit<RoomType, "free">[]).map((t) => ({ ...t, free: [] })),
    states: isObj(house["states"]) ? (house["states"] as Record<string, string>) : {},
    closed: isObj(house["closed"]) ? (house["closed"] as Record<string, string>) : {},
    stays,
  };
}
/** The earlier days laid under the current ones; a stay in both is taken from the newer reading. */
export function withPast(board: Board, past: Board | null | undefined): Board {
  if (!past) return board;
  const key = (s: Stay) => `${s.booking}|${s.arrives}`;
  const known = new Set(board.stays.map(key));
  return { ...board, stays: [...past.stays.filter((s) => !known.has(key(s))), ...board.stays] };
}

/** "4A" → room "4", bed "A". A room with no letter is a private room; "?…" has no room yet. */
export function splitRoom(code: string): { room: string; bed: string } {
  const m = /^(\d+)(.*)$/.exec(code);
  return m ? { room: m[1] ?? "", bed: m[2] ?? "" } : { room: "", bed: "" };
}
const order = (a: string, b: string) => {
  const x = splitRoom(a),
    y = splitRoom(b);
  return Number(x.room || 9999) - Number(y.room || 9999) || x.bed.localeCompare(y.bed);
};

/** A private room whose type is a name of its own (not a "… Room") goes by that name on paper. */
export function roomName(board: Board, room: string): string {
  if (!room) return "Not given yet";
  const type = board.types.find((t) => t.rooms.includes(room));
  return type && type.sold === "room" && type.rooms.length === 1 && !/room/i.test(type.name)
    ? type.name
    : `Room ${room}`;
}
export interface Place {
  room: string;
  name: string;
  beds: string;
}
/** ["4B","4A","1"] → Room 1 (Private room), Room 4 (Beds A, B). */
export function places(board: Board, codes: string[]): Place[] {
  const by = new Map<string, string[]>();
  for (const c of [...new Set(codes)].sort(order)) {
    const { room, bed } = splitRoom(c);
    by.set(room, [...(by.get(room) ?? []), bed]);
  }
  return [...by].map(([room, beds]) => ({
    room,
    name: roomName(board, room),
    beds: !room
      ? ""
      : !beds[0]
        ? "Private room"
        : `${beds.length > 1 ? "Beds" : "Bed"} ${beds.join(", ")}`,
  }));
}
export const placeText = (p: Place) => (p.beds.startsWith("Bed") ? `${p.name}, ${p.beds}` : p.name);

/** How many people these rooms and beds are for: a bed is one guest, a private room as many as the PMS says; 0 when it isn't known. */
export function headCount(
  board: Board,
  codes: string[],
  people: Record<string, number> = {},
): number {
  let all = 0;
  for (const c of codes) {
    const bed = c.startsWith("?")
      ? board.types.some((t) => t.sold === "bed" && c === `?${t.name}`)
      : !!splitRoom(c).bed;
    const n = bed ? 1 : (people[c] ?? 0);
    if (!n) return 0;
    all += n;
  }
  return all;
}

export interface GoingOut {
  no: number;
  place: Place;
  guest: string;
  /** People in this room, 0 when not known. */
  heads: number;
  /** The time they checked out, or "". */
  left: string;
}
export interface RoomChange {
  no: number;
  guest: string;
  heads: number;
  from: Place[];
  to: Place[];
  /** The time they checked in to the new room, or "". */
  moved: string;
}
export interface Arrival {
  guest: string;
  /** People on the whole booking, 0 when not known. */
  heads: number;
  places: Place[];
  nights: number;
  leaves: string;
  /** Where it was booked, as shown. */
  via: string;
  balance: number;
  state: StayState;
  /** The time they checked in, "Partly" while some of the beds wait, or "". */
  came: string;
}
/** One guest in one room who sleeps here on. */
export interface InHouse {
  place: Place;
  guest: string;
  heads: number;
  leaves: string;
}
export interface DayLists {
  out: GoingOut[];
  /** Guests in the house who are not going out that day. */
  inHouse: InHouse[];
  changes: RoomChange[];
  arrivals: Arrival[];
  total: number;
  stayingOn: string[];
  owing: { guest: string; balance: number }[];
}

/** "11:53 AM" in India. */
export const clockTime = (at: string) =>
  new Date(at)
    .toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
    .toUpperCase();
/** What a list says once it is done: the time, or "Yes" while only the fact is known. Empty before, to write in by hand. */
const doneAt = (done: boolean, at: string | undefined) =>
  done ? (at ? clockTime(at) : "Yes") : "";

/** Where a booking came from, in the owner's words (2 Jan 2027): one taken at the desk is "Direct". It is stored as "Reception". */
export const viaLabel = (via: string) => (!via || via === "Reception" ? "Direct" : via);

const person = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export const nightsBetween = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

interface Group {
  booking: number;
  guest: string;
  rooms: string[];
  arrives: string;
  leaves: string;
  via: string;
  balance: number;
  state: StayState;
  /** Beds still to check in, beds not checked out yet. */
  due: number;
  staying: number;
  inAt?: string;
  outAt?: string;
  people?: Record<string, number>;
}
function byBooking(stays: Stay[]): Group[] {
  const out = new Map<number, Group>();
  for (const s of stays) {
    const g = out.get(s.booking);
    const due = Number(s.state === "due"),
      staying = Number(s.state !== "out");
    if (!g) out.set(s.booking, { ...s, rooms: [...s.rooms], due, staying });
    else {
      g.due += due;
      g.staying += staying;
      if (s.inAt && (!g.inAt || s.inAt < g.inAt)) g.inAt = s.inAt;
      if (s.outAt && (!g.outAt || s.outAt > g.outAt)) g.outAt = s.outAt;
      g.rooms.push(...s.rooms);
      if (s.people) g.people = { ...g.people, ...s.people };
      if (s.leaves > g.leaves) g.leaves = s.leaves;
    }
  }
  return [...out.values()];
}

const byRoom = (a: { place: Place }, b: { place: Place }) =>
  Number(a.place.room || 9999) - Number(b.place.room || 9999) ||
  a.place.beds.replace("Beds", "Bed").localeCompare(b.place.beds.replace("Beds", "Bed"));

/**
 * The day's two lists. Everyone booked to leave is going out, checked in or not. One booking, or one
 * guest name, leaving a bed and entering another the same day is a room change; the same bed again is
 * staying on, and on neither list. A balance belongs to the whole booking and counts once.
 */
export function dayLists(board: Board, day: string): DayLists {
  let coming = byBooking(board.stays.filter((s) => s.arrives === day));
  const going = byBooking(board.stays.filter((s) => s.leaves === day));
  const moved: { guest: string; heads: number; from: string[]; to: string[]; at: string }[] = [];
  const stayingOn: string[] = [];
  type Here = { guest: string; rooms: string[]; leaves: string; people?: Record<string, number> };
  const on: Here[] = [];
  const inPlace = (g: { rooms: string[]; people?: Record<string, number> }, p: Place) =>
    headCount(
      board,
      g.rooms.filter((r) => splitRoom(r).room === p.room),
      g.people,
    );
  coming = coming.filter((a) => {
    const d =
      going.find((g) => g.booking === a.booking) ??
      going.find((g) => person(g.guest) === person(a.guest));
    if (!d) return true;
    const same = a.rooms.filter((r) => d.rooms.includes(r) && !r.startsWith("?"));
    const to = a.rooms.filter((r) => !same.includes(r)),
      from = d.rooms.filter((r) => !same.includes(r));
    if (same.length)
      on.push({
        guest: a.guest,
        rooms: same,
        leaves: a.leaves,
        ...(a.people ? { people: a.people } : {}),
      });
    if (same.length)
      stayingOn.push(`${a.guest} (${places(board, same).map(placeText).join("; ")})`);
    if (to.length && from.length) {
      moved.push({
        guest: a.guest,
        heads: headCount(board, to, a.people),
        from,
        to,
        at: doneAt(!a.due, a.inAt),
      });
      d.rooms = [];
      return false;
    }
    a.rooms = to;
    d.rooms = from;
    return to.length > 0;
  });
  const left = going.filter((g) => g.rooms.length);
  // Today: whoever is checked in. Another day: whoever sleeps there the night before and the night after.
  const now = day === board.day;
  const taken = new Set(on.flatMap((g) => g.rooms));
  const houseGroups: Here[] = [
    ...on,
    ...byBooking(
      board.stays
        .filter((s) =>
          now ? s.state === "in" && s.leaves !== day : s.arrives < day && s.leaves > day,
        )
        .map((s) => ({ ...s, rooms: s.rooms.filter((r) => !taken.has(r) && !r.startsWith("?")) })),
    ),
  ];
  const inHouse = houseGroups
    .flatMap((g) =>
      places(board, g.rooms).map((place) => ({
        place,
        guest: g.guest,
        heads: inPlace(g, place),
        leaves: g.leaves,
      })),
    )
    .sort(byRoom);
  const out = left
    .flatMap((g) =>
      places(board, g.rooms).map((place) => ({
        place,
        guest: g.guest,
        heads: inPlace(g, place),
        left: doneAt(!g.staying, g.outAt),
      })),
    )
    .sort(byRoom)
    .map((r, i) => ({ no: i + 1, ...r }));
  const arrivals = coming
    .sort((a, b) => order([...a.rooms].sort(order)[0] ?? "", [...b.rooms].sort(order)[0] ?? ""))
    .map((a) => ({
      guest: a.guest,
      heads: headCount(board, a.rooms, a.people),
      places: places(board, a.rooms),
      nights: nightsBetween(a.arrives, a.leaves),
      leaves: a.leaves,
      via: viaLabel(a.via),
      balance: a.balance,
      state: a.state,
      came: a.due && a.inAt ? "Partly" : doneAt(!a.due, a.inAt),
    }));
  return {
    out,
    inHouse,
    arrivals,
    stayingOn,
    changes: moved.map((m, i) => ({
      no: out.length + i + 1,
      guest: m.guest,
      heads: m.heads,
      from: places(board, m.from),
      to: places(board, m.to),
      moved: m.at,
    })),
    total: arrivals.reduce((n, a) => n + a.balance, 0),
    owing: left.filter((g) => g.balance > 0).map((g) => ({ guest: g.guest, balance: g.balance })),
  };
}

/** One bar on the calendar. `start` and `end` are in days from the first night shown; a stay fills the columns of its nights: in on the 1st and out on the 2nd sits wholly under the 1st (owner, 1 Jan 2027). */
export interface Bar {
  stay: Stay;
  start: number;
  end: number;
  cutLeft: boolean;
  cutRight: boolean;
}
export function bars(board: Board, code: string, nights = board.nights): Bar[] {
  const first = nights[0] ?? board.day;
  return board.stays
    .filter((s) => s.rooms.includes(code))
    .flatMap((stay): Bar[] => {
      const a = nightsBetween(first, stay.arrives),
        b = nightsBetween(first, stay.leaves);
      if (b <= 0 || a >= nights.length) return [];
      return [
        {
          stay,
          start: Math.max(0, a),
          end: Math.min(nights.length, b),
          cutLeft: a < 0,
          cutRight: b > nights.length,
        },
      ];
    })
    .sort((x, y) => x.start - y.start);
}
/** Where a room is out of use among the nights shown: from today until the day it opens. The past isn't marked: when a block began isn't known. */
export function closedSpan(
  board: Board,
  code: string,
  nights = board.nights,
): { start: number; end: number } | null {
  const until = board.closed[code],
    first = nights[0] ?? board.day;
  if (!until) return null;
  const start = Math.max(0, nightsBetween(first, board.day)),
    end = Math.min(nights.length, nightsBetween(first, until));
  return end > start ? { start, end } : null;
}
/** Stays whose room isn't given yet, for a line of their own under their type. */
export const unplaced = (board: Board, type: RoomType) =>
  board.stays.filter((s) => s.rooms.includes(`?${type.name}`));

/** Free rooms and beds on one night, as the hotel's system counts them. */
export function freeOn(board: Board, day: string): { rooms: number; beds: number } {
  const i = board.nights.indexOf(day);
  const sum = (sold: "room" | "bed") =>
    i < 0
      ? 0
      : board.types.filter((t) => t.sold === sold).reduce((n, t) => n + (t.free[i] ?? 0), 0);
  return { rooms: sum("room"), beds: sum("bed") };
}

export const typeName = (t: RoomType) => t.name.replace(/^Bed in /, "").replace(/ with .*$/, "");
export const dayLabel = (d: string, style: "long" | "short" = "short") =>
  new Date(`${d}T12:00:00`).toLocaleDateString(
    "en-IN",
    style === "long"
      ? { weekday: "long", day: "numeric", month: "long", year: "numeric" }
      : { weekday: "short", day: "numeric", month: "short" },
  );
export const rupees = (n: number) =>
  n
    ? `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 })}`
    : "Nil";
/** Today in India, where the boards' days are counted. */
export const indiaToday = (now = Date.now()) =>
  new Date(now + 5.5 * 3_600_000).toISOString().slice(0, 10);
