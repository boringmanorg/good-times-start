/**
 * Bills follow the guest (owner, 1 Jan 2027): when ZimmerStack has a booking in another room, its open
 * restaurant bill goes there too. Pure; tested in room-moves.test.ts. room-moves-run.ts does the work.
 *
 * A bill knows its booking (`stay`, set when the bill is opened for the in-house guest). Names are never
 * used to guess: a bill opened for somebody else, or before this existed, stays where it is.
 */
import { isRoomSection } from "../room-logic";
import type { Order, RestaurantTable } from "../types";
import { roomCode, sameGuest, type RoomGuest, type Who } from "./room-guests";

export interface Stay {
  booking: number;
  /** The booking's rooms when the bill was last tied to it. */
  rooms: string[];
}
export const roomsOf = (guests: readonly RoomGuest[], booking: number): string[] =>
  guests
    .filter((g) => g.booking === booking && g.state === "in")
    .map((g) => g.room)
    .sort();

/** What ties a new bill to its booking: the guest checked in to that room, billed in their own name. */
export function stayFor(g: RoomGuest | null, who: Who, guests: readonly RoomGuest[]): Stay | null {
  return g && g.state === "in" && sameGuest(g, who)
    ? { booking: g.booking, rooms: roomsOf(guests, g.booking) }
    : null;
}

export interface Target {
  tableId: string;
  label: string;
  room: string;
  /** free: the bill can go there. join: the same booking already has a bill there. */
  kind: "free" | "join";
}
export interface Move {
  uid: string;
  billNo: string;
  total: number;
  booking: number;
  guest: string;
  from: string;
  fromLabel: string;
  rooms: string[];
  /** Exactly one place it can belong: done without asking. */
  auto: Target | null;
  /** Otherwise the desk chooses, or `blocked` says what is in the way. */
  options: Target[];
  blocked: string | null;
}

const side = (o: Pick<Order, "source">) => (o.source === "qr" ? "qr" : "staff");

/** The open bills that are no longer where their guest is. */
export function planMoves(
  bills: readonly Order[],
  guests: readonly RoomGuest[],
  tables: readonly RestaurantTable[],
): Move[] {
  const byId = new Map(tables.map((t) => [t.id, t]));
  const byRoom = new Map<string, RestaurantTable>();
  for (const t of tables) {
    const code = isRoomSection(t.section) ? roomCode(t.label) : null;
    if (code) byRoom.set(code, t);
  }
  const held = bills.filter((b) => b.status === "held" && b.tableId);
  const taken = new Set<string>(); // places given out in this very plan
  const out: Move[] = [];
  for (const b of [...held].sort((x, y) => x.createdAt - y.createdAt)) {
    const at = byId.get(b.tableId!);
    const from = at && isRoomSection(at.section) ? roomCode(at.label) : null;
    if (!b.stay || !b.uid || !at || !from || !b.lines.length) continue;
    const now = roomsOf(guests, b.stay.booking);
    // Nobody in house: checked out, or between two rooms. The bill waits where it is.
    if (!now.length || now.includes(from)) continue;
    const gained = now.filter((r) => !b.stay!.rooms.includes(r));
    const places = gained.length ? gained : now;
    const options: Target[] = [];
    const full: string[] = [];
    for (const room of places) {
      const t = byRoom.get(room);
      if (!t) {
        full.push(`Room ${room} isn't on the floor plan`);
        continue;
      }
      const there = held.find((x) => x.tableId === t.id && x.uid !== b.uid && side(x) === side(b));
      // A QR bill never touches the table's own status: that belongs to the staff bill.
      const busy = side(b) === "staff" && (t.status === "occupied" || t.status === "billed");
      const target = { tableId: t.id, label: t.label, room };
      if (there && side(b) === "staff" && there.stay?.booking === b.stay.booking)
        options.push({ ...target, kind: "join" });
      else if (there || busy || taken.has(`${side(b)}|${t.id}`))
        full.push(`${t.label} has another bill open`);
      else options.push({ ...target, kind: "free" });
    }
    const auto = places.length === 1 && options[0]?.kind === "free" ? options[0] : null;
    if (auto) taken.add(`${side(b)}|${auto.tableId}`);
    out.push({
      uid: b.uid,
      billNo: b.billNo,
      total: b.total,
      booking: b.stay.booking,
      guest:
        guests.find((g) => g.booking === b.stay!.booking)?.guest ?? b.customer?.name ?? "Guest",
      from,
      fromLabel: at.label,
      rooms: now,
      auto,
      options,
      blocked: options.length ? null : full.join(". "),
    });
  }
  return out;
}

export interface LeftBill {
  uid: string;
  tableId: string;
  label: string;
  qr: boolean;
  guest: string;
  phone: string;
  total: number;
  /** Who ZimmerStack has in that room now, if anybody. */
  now: string | null;
}
/**
 * Open bills whose guest has checked out of ZimmerStack (owner, 1 Jan 2027: a bill ends only when it is
 * paid). Nothing here closes, frees or hides anything: it only names what is still to collect.
 */
export function unpaidAfterCheckout(
  bills: readonly Order[],
  guests: readonly RoomGuest[],
  tables: readonly RestaurantTable[],
): LeftBill[] {
  const byId = new Map(tables.map((t) => [t.id, t]));
  return bills.flatMap((b): LeftBill[] => {
    const t = b.tableId ? byId.get(b.tableId) : undefined;
    if (b.status !== "held" || !b.stay || !b.uid || !t || !b.lines.length || b.total <= 0)
      return [];
    if (guests.some((g) => g.booking === b.stay!.booking)) return [];
    const code = roomCode(t.label);
    return [
      {
        uid: b.uid,
        tableId: t.id,
        label: t.label,
        qr: b.source === "qr",
        guest: b.customer?.name?.trim() || "Guest",
        phone: b.customer?.phone ?? "",
        total: b.total,
        now: guests.find((g) => g.room === code && g.state === "in")?.guest ?? null,
      },
    ];
  });
}
