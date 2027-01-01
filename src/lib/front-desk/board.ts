/**
 * Front Desk board (owner, 1 Jan 2027): the hotel's next two weeks as ZimmerStack holds them, packed
 * once a day by scripts/front-desk-board.py into front_desk_boards. This module is pure: it reads the
 * board and works out the calendar, the free rooms and the day's two lists. Tested in board.test.ts.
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
}
export interface RoomType {
  id: number;
  name: string;
  sold: "room" | "bed";
  rooms: string[];
  free: (number | null)[];
  price: (number | null)[];
}
export interface Board {
  hotel: string;
  day: string;
  made: string;
  nights: string[];
  types: RoomType[];
  closed: Record<string, string>;
  stays: Stay[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** The stored payload, or null when it isn't a board this version can read. */
export function parseBoard(raw: unknown): Board | null {
  if (
    !isObj(raw) ||
    raw["v"] !== 1 ||
    !Array.isArray(raw["stays"]) ||
    !Array.isArray(raw["nights"]) ||
    !Array.isArray(raw["types"])
  )
    return null;
  const nights = raw["nights"].filter((n): n is string => typeof n === "string" && DAY.test(n));
  if (!nights.length || typeof raw["day"] !== "string") return null;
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
        rooms: s[2].map(String),
        arrives: String(s[3]),
        leaves: String(s[4]),
        state: s[5] === "in" || s[5] === "out" ? s[5] : "due",
        via: channel(String(s[6] ?? "")),
        balance: Number(s[7]) || 0,
      },
    ];
  });
  return {
    hotel: String(raw["hotel"] ?? ""),
    day: raw["day"],
    made: String(raw["made"] ?? ""),
    nights,
    types: raw["types"] as RoomType[],
    closed: isObj(raw["closed"]) ? (raw["closed"] as Record<string, string>) : {},
    stays,
  };
}

const channel = (v: string) =>
  v === "the desk" ? "Reception" : v === "the hotel's booking page" ? "Website" : v;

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

export interface GoingOut {
  no: number;
  place: Place;
  guest: string;
}
export interface RoomChange {
  no: number;
  guest: string;
  from: Place[];
  to: Place[];
}
export interface Arrival {
  guest: string;
  places: Place[];
  nights: number;
  leaves: string;
  balance: number;
  state: StayState;
}
export interface DayLists {
  out: GoingOut[];
  changes: RoomChange[];
  arrivals: Arrival[];
  total: number;
  stayingOn: string[];
  owing: { guest: string; balance: number }[];
}

const person = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export const nightsBetween = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

interface Group {
  booking: number;
  guest: string;
  rooms: string[];
  arrives: string;
  leaves: string;
  balance: number;
  state: StayState;
}
function byBooking(stays: Stay[]): Group[] {
  const out = new Map<number, Group>();
  for (const s of stays) {
    const g = out.get(s.booking);
    if (!g) out.set(s.booking, { ...s, rooms: [...s.rooms] });
    else {
      g.rooms.push(...s.rooms);
      if (s.leaves > g.leaves) g.leaves = s.leaves;
    }
  }
  return [...out.values()];
}

/**
 * The day's two lists. Everyone booked to leave is going out, checked in or not. One booking, or one
 * guest name, leaving a bed and entering another the same day is a room change; the same bed again is
 * staying on, and on neither list. A balance belongs to the whole booking and counts once.
 */
export function dayLists(board: Board, day: string): DayLists {
  let coming = byBooking(board.stays.filter((s) => s.arrives === day));
  const going = byBooking(board.stays.filter((s) => s.leaves === day));
  const moved: { guest: string; from: string[]; to: string[] }[] = [];
  const stayingOn: string[] = [];
  coming = coming.filter((a) => {
    const d =
      going.find((g) => g.booking === a.booking) ??
      going.find((g) => person(g.guest) === person(a.guest));
    if (!d) return true;
    const same = a.rooms.filter((r) => d.rooms.includes(r) && !r.startsWith("?"));
    const to = a.rooms.filter((r) => !same.includes(r)),
      from = d.rooms.filter((r) => !same.includes(r));
    if (same.length)
      stayingOn.push(`${a.guest} (${places(board, same).map(placeText).join("; ")})`);
    if (to.length && from.length) {
      moved.push({ guest: a.guest, from, to });
      d.rooms = [];
      return false;
    }
    a.rooms = to;
    d.rooms = from;
    return to.length > 0;
  });
  const left = going.filter((g) => g.rooms.length);
  const out = left
    .flatMap((g) => places(board, g.rooms).map((place) => ({ place, guest: g.guest })))
    .sort(
      (a, b) =>
        Number(a.place.room || 9999) - Number(b.place.room || 9999) ||
        a.place.beds.replace("Beds", "Bed").localeCompare(b.place.beds.replace("Beds", "Bed")),
    )
    .map((r, i) => ({ no: i + 1, ...r }));
  const arrivals = coming
    .sort((a, b) => order([...a.rooms].sort(order)[0] ?? "", [...b.rooms].sort(order)[0] ?? ""))
    .map((a) => ({
      guest: a.guest,
      places: places(board, a.rooms),
      nights: nightsBetween(a.arrives, a.leaves),
      leaves: a.leaves,
      balance: a.balance,
      state: a.state,
    }));
  return {
    out,
    arrivals,
    stayingOn,
    changes: moved.map((m, i) => ({
      no: out.length + i + 1,
      guest: m.guest,
      from: places(board, m.from),
      to: places(board, m.to),
    })),
    total: arrivals.reduce((n, a) => n + a.balance, 0),
    owing: left.filter((g) => g.balance > 0).map((g) => ({ guest: g.guest, balance: g.balance })),
  };
}

/** One bar on the calendar. `start` and `end` are in days from the first night shown; a stay runs from the middle of one day to the middle of another. */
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
      const a = nightsBetween(first, stay.arrives) + 0.5,
        b = nightsBetween(first, stay.leaves) + 0.5;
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
/** Nights a room is taken out of use: from the left edge up to (not including) the day it opens. */
export function closedNights(board: Board, code: string, nights = board.nights): number {
  const until = board.closed[code];
  return until
    ? Math.max(0, Math.min(nights.length, nightsBetween(nights[0] ?? board.day, until)))
    : 0;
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
