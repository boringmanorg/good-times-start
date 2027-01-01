/**
 * In-house guests for the restaurant (owner, 1 Jan 2027): picking a room's table fills the guest's name
 * and mobile from ZimmerStack, and a mobile is typed only when ZimmerStack has none, once per stay.
 * Pure; tested in room-guests.test.ts. The reading is use-room-guests.ts.
 */
import { isRoomSection } from "../room-logic";

export interface RoomGuest {
  /** ZimmerStack's room or bed: "1", "4A". */
  room: string;
  booking: number;
  guest: string;
  phone: string | null;
  leaves: string;
  state: "in" | "due";
}
export interface Who {
  name?: string;
  phone?: string;
  gstin?: string;
}

/** "Room 4A" on the floor plan is bed "4A" in ZimmerStack. Anything else is no room of the hotel. */
export function roomCode(label: string): string | null {
  const m = /^room\s*(\d+)\s*-?\s*([a-z])?$/i.exec(label.trim());
  return m ? `${m[1]}${(m[2] ?? "").toUpperCase()}` : null;
}
/** Who is in the room a table stands for. Guests whose check-out day has passed are left out. */
export function guestAt(
  rows: readonly RoomGuest[],
  table: { label: string; section: string } | undefined,
  today: string,
): RoomGuest | null {
  if (!table || !isRoomSection(table.section)) return null;
  const code = roomCode(table.label);
  return (code && rows.find((r) => r.room === code && r.leaves >= today)) || null;
}

const plain = (s: string | undefined) => (s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export const sameGuest = (g: RoomGuest, who: Who) =>
  !!plain(g.guest) && plain(g.guest) === plain(who.name);
const digits = (p: string | undefined) => (p ?? "").replace(/\D/g, "");

/**
 * What a room's bill should start with, or null to leave it alone. A bill already started keeps its
 * guest; only a missing mobile of the same guest is added.
 */
export function fillFrom(g: RoomGuest | null, who: Who, started: boolean): Who | null {
  if (!g) return null;
  if (started && (who.name?.trim() || digits(who.phone)))
    return sameGuest(g, who) && g.phone && !digits(who.phone) ? { ...who, phone: g.phone } : null;
  // The same guest with a mobile typed a moment ago: keep it.
  const phone = g.phone ?? (sameGuest(g, who) ? digits(who.phone) : "");
  return {
    ...(who.gstin && sameGuest(g, who) ? { gstin: who.gstin } : {}),
    name: g.guest,
    ...(phone ? { phone } : {}),
  };
}
/** The mobile worth keeping for the stay: typed for this very guest, and not known yet. */
export function phoneToKeep(g: RoomGuest | null, who: Who): string | null {
  const phone = digits(who.phone).slice(-10);
  return g && sameGuest(g, who) && /^[6-9]\d{9}$/.test(phone) && phone !== g.phone ? phone : null;
}
export function parseRoomGuests(raw: unknown): RoomGuest[] {
  return Array.isArray(raw)
    ? raw.flatMap((r: Record<string, unknown>): RoomGuest[] =>
        r && typeof r["room"] === "string" && typeof r["guest"] === "string"
          ? [
              {
                room: r["room"],
                booking: Number(r["booking"]),
                guest: r["guest"].trim().slice(0, 60),
                phone: typeof r["phone"] === "string" ? r["phone"] : null,
                leaves: String(r["leaves"]),
                state: r["state"] === "due" ? "due" : "in",
              },
            ]
          : [],
      )
    : [];
}
