/**
 * The whole hotel at a glance: every room and bed, who is in it, who comes next, what is free, and what
 * the restaurant has open on it (owner, 1 Jan 2027). Pure; tested in house.test.ts.
 */
import { splitRoom, type Board, type RoomType, type Stay } from "./board";
import { dayGuests } from "./live";

export type Mark = "in" | "leaving" | "coming" | "free" | "closed";
/** Beds of one room that stand alike: one guest's beds, or the free ones. */
export interface Line {
  codes: string[];
  beds: string;
  mark: Mark;
  stay?: Stay;
  /** Who arrives today once this bed's guest has left. */
  next?: string;
  /** Free or closed: what ZimmerStack says besides, like "needs cleaning". */
  note?: string;
  closedUntil?: string;
  /** Rooms this booking holds tonight; its balance is one sum for all of them. */
  across: number;
  /** Open restaurant bills on these beds. */
  bill: number;
}
export interface RoomCard {
  room: string;
  type: RoomType;
  lines: Line[];
  size: number;
  taken: number;
}

const letters = (codes: string[]) => {
  const l = codes.map((c) => splitRoom(c).bed).filter(Boolean);
  const run =
    l.length > 2 && l.every((x, i) => !i || x.charCodeAt(0) === l[i - 1]!.charCodeAt(0) + 1);
  return run ? `${l[0]}–${l.at(-1)}` : l.join(", ");
};

export function roomCards(
  board: Board,
  bills: ReadonlyMap<string, number> = new Map(),
): RoomCard[] {
  const today = board.day;
  const cards: RoomCard[] = [];
  const roomsOf = new Map<number, Set<string>>();
  for (const s of board.stays)
    if (s.state !== "out" && s.arrives <= today && s.leaves >= today)
      for (const r of s.rooms)
        roomsOf.set(s.booking, (roomsOf.get(s.booking) ?? new Set()).add(splitRoom(r).room || r));
  for (const type of board.types) {
    const rooms = new Map<string, string[]>();
    for (const code of type.rooms) {
      const { room } = splitRoom(code);
      rooms.set(room || code, [...(rooms.get(room || code) ?? []), code]);
    }
    for (const [room, codes] of rooms) {
      const lines = new Map<string, Line>();
      for (const code of codes) {
        const here = board.stays.filter((s) => s.rooms.includes(code));
        // Someone past the check-out day and not checked out is still in the bed.
        const inside = here.find(
          (s) => s.state === "in" && s.arrives <= today && s.leaves >= today,
        );
        const coming = here.find(
          (s) => s.state === "due" && s.arrives <= today && s.leaves > today,
        );
        const until = board.closed[code] ?? "";
        const note = board.states[code];
        const stay = inside ?? coming;
        const mark: Mark = inside
          ? inside.leaves === today
            ? "leaving"
            : "in"
          : coming
            ? "coming"
            : until > today
              ? "closed"
              : "free";
        const next =
          inside && coming && coming.booking !== inside.booking ? coming.guest : undefined;
        const key = [mark, stay?.booking, stay?.leaves, next, stay ? "" : note, until].join("|");
        const line = lines.get(key);
        const bill = bills.get(code) ?? 0;
        if (line) {
          line.codes.push(code);
          line.bill += bill;
        } else
          lines.set(key, {
            codes: [code],
            beds: "",
            across: stay ? roomsOf.get(stay.booking)!.size : 0,
            mark,
            bill,
            ...(stay ? { stay } : {}),
            ...(next ? { next } : {}),
            ...(!stay && note ? { note } : {}),
            ...(mark === "closed" ? { closedUntil: until } : {}),
          });
      }
      const all = [...lines.values()].map((l) => ({ ...l, beds: letters(l.codes) }));
      cards.push({
        room,
        type,
        lines: all,
        size: codes.length,
        taken: all
          .filter((l) => l.mark === "in" || l.mark === "leaving")
          .reduce((n, l) => n + l.codes.length, 0),
      });
    }
  }
  return cards;
}

export type Filter = "all" | "in" | "out" | "coming" | "free" | "money" | "bills";
export const shows = (l: Line, f: Filter): boolean =>
  f === "all" ||
  (f === "in" && (l.mark === "in" || l.mark === "leaving")) ||
  (f === "out" && l.mark === "leaving") ||
  (f === "coming" && (l.mark === "coming" || !!l.next)) ||
  (f === "free" && l.mark === "free") ||
  (f === "money" && !!l.stay && l.stay.balance > 0) ||
  (f === "bills" && l.bill > 0);

export interface Totals {
  taken: number;
  size: number;
  out: { all: number; left: number };
  coming: { all: number; left: number };
  freeRooms: number;
  freeBeds: number;
  /** Balances of everyone in house or due today, each booking once. */
  money: number;
  owing: number;
  bills: number;
}
/** The line of figures above the rooms. Free is for tonight, as the hotel's system counts it. */
export function houseTotals(board: Board, cards: RoomCard[]): Totals {
  const g = dayGuests(board, board.day);
  const due = new Map<number, number>();
  for (const s of board.stays)
    if (s.balance > 0 && s.arrives <= board.day && s.leaves >= board.day && s.state !== "out")
      due.set(s.booking, s.balance);
  const at = board.nights.indexOf(board.day);
  const free = (sold: "room" | "bed") =>
    board.types.filter((t) => t.sold === sold).reduce((n, t) => n + (t.free[at] ?? 0), 0);
  return {
    taken: cards.reduce((n, c) => n + c.taken, 0),
    size: cards.reduce((n, c) => n + c.size, 0),
    out: { all: g.out.length, left: g.out.filter((b) => b.state !== "out").length },
    coming: { all: g.in.length, left: g.in.filter((b) => b.state === "due").length },
    freeRooms: free("room"),
    freeBeds: free("bed"),
    money: [...due.values()].reduce((a, b) => a + b, 0),
    owing: due.size,
    bills: cards.reduce((n, c) => n + c.lines.reduce((m, l) => m + l.bill, 0), 0),
  };
}

export type Category = "all" | "private" | "mixed" | "standard" | "other";
/** The owner's categories: every private room together, then the dormitories by kind. */
export const categoryOf = (t: RoomType): Exclude<Category, "all"> =>
  t.sold === "room"
    ? "private"
    : /female|women|ladies/i.test(t.name)
      ? "other"
      : /mixed/i.test(t.name)
        ? "mixed"
        : /standard/i.test(t.name)
          ? "standard"
          : "other";
const CATEGORY: Record<Category, string> = {
  all: "All rooms",
  private: "Private rooms",
  mixed: "Mixed dormitory",
  standard: "Standard dormitory",
  other: "Other dormitories",
};
/** The choices to offer. A category whose rooms are all closed is left to "All rooms". */
export function categories(board: Board): { value: Category; label: string }[] {
  const open = new Set(
    board.types
      .filter((t) => t.rooms.some((r) => !((board.closed[r] ?? "") > board.day)))
      .map(categoryOf),
  );
  return (["all", "private", "mixed", "standard", "other"] as const)
    .filter((c) => c === "all" || open.has(c))
    .map((value) => ({ value, label: CATEGORY[value] }));
}
/** The board with one category's rooms only, and of each stay only its part in them. */
export function inCategory(board: Board, c: Category): Board {
  if (c === "all") return board;
  const types = board.types.filter((t) => categoryOf(t) === c);
  const codes = new Set(types.flatMap((t) => [...t.rooms, `?${t.name}`]));
  return {
    ...board,
    types,
    stays: board.stays.flatMap((s) => {
      const rooms = s.rooms.filter((r) => codes.has(r));
      return rooms.length ? [{ ...s, rooms }] : [];
    }),
  };
}
