// The work of front-desk-sync, free of Deno and of any package, so it is tested in
// src/lib/front-desk/sync.test.ts. index.ts hands it the database and ZimmerStack.

export interface ZsBooking {
  id: number;
  version?: number;
  status: string;
  stayStatus: string;
  channel: { otaName: string };
  stay: { checkIn: string; checkOut: string };
  guest: { fullName: string; phone?: string | null };
  rooms: { roomTypeId: number; checkIn: string; checkOut: string; status: string }[];
  amounts: { currency: string; total: number; balanceDue: number; receivedCurrency?: string };
  createdAt: string;
  updatedAt: string;
}
export interface ZsEvent {
  type: string;
  mode?: string;
  occurredAt: string;
  property?: { id: number };
  data?: unknown;
}
export interface Row {
  booking_id: number;
  version: number;
  guest: string;
  via: string;
  arrives: string;
  leaves: string;
  rooms: [number, string, string][];
  state: "due" | "in" | "out" | "gone";
  balance: number | null;
  total: number | null;
  booked_at: string;
  changed_at: string;
  /** Only an Indian mobile, and only when the owner lets ZimmerStack send it. */
  phone: string | null;
}
export interface Hotel {
  restaurant_id: string;
  hotel_id: number;
  last_sequence: number;
}
export interface Db {
  keyOk(key: string): Promise<boolean>;
  hotels(): Promise<Hotel[]>;
  take(restaurant: string, rows: Row[]): Promise<void>;
  saveFree(restaurant: string, free: Record<string, Record<string, number>>): Promise<void>;
  /** The full reading's id at Claude when one may start now, else null. */
  ask(restaurant: string): Promise<string | null>;
  /** Without `checked` only the error and the place are written. */
  mark(
    restaurant: string,
    at: { last_sequence?: number; checked_at?: string; error?: string | null },
  ): Promise<void>;
}
export interface Zs {
  events(
    hotel: number,
    after: number,
  ): Promise<{ items: ZsEvent[]; more: boolean; nextAfter: number }>;
  available(
    hotel: number,
    from: string,
    to: string,
  ): Promise<{ roomTypeId: number; date: string; available: number }[]>;
}

const VIA: Record<string, string> = { BookingCom: "Booking.com", AirBNB: "Airbnb" };
const GONE = /cancel|no.?show/i;
const state = (s: string): Row["state"] =>
  GONE.test(s)
    ? "gone"
    : /checked.?in|in.?house/i.test(s)
      ? "in"
      : /checked.?out/i.test(s)
        ? "out"
        : "due";

const mobile = (p?: string | null) => {
  const d = (p ?? "").replace(/\D/g, "").replace(/^(0|91|0091)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(d) ? d : null;
};
/** What the Front Desk keeps of a booking: no email, no notes; the mobile so nobody is asked twice. */
export function rowOf(b: ZsBooking, occurredAt = b.updatedAt): Row {
  const live = b.rooms.filter((r) => !GONE.test(r.status));
  const rupees = b.amounts.currency === "INR" && !b.amounts.receivedCurrency;
  const s = b.status === "CANCELLED" ? "gone" : state(b.stayStatus);
  return {
    booking_id: b.id,
    version: b.version ?? 0,
    guest: b.guest.fullName.trim() || "Guest",
    via: VIA[b.channel.otaName] ?? b.channel.otaName,
    arrives: b.stay.checkIn.slice(0, 10),
    leaves: b.stay.checkOut.slice(0, 10),
    rooms: live.map((r) => [r.roomTypeId, r.checkIn.slice(0, 10), r.checkOut.slice(0, 10)]),
    state: s !== "gone" && !live.length ? "gone" : s,
    balance: rupees ? b.amounts.balanceDue : null,
    total: rupees ? b.amounts.total : null,
    booked_at: b.createdAt,
    changed_at: occurredAt > b.updatedAt ? occurredAt : b.updatedAt,
    phone: mobile(b.guest.phone),
  };
}
/** The booking inside an event, or null for any other kind of event. */
export function bookingOf(e: ZsEvent): Row | null {
  if (!/^(channel|direct)\.booking\./.test(e.type)) return null;
  const b = (e.data as { booking?: ZsBooking } | undefined)?.booking;
  return b && typeof b.id === "number" ? rowOf(b, e.occurredAt) : null;
}

const NIGHTS = 62;
const PAGES = 10;
const day = (ms: number) => new Date(ms + 5.5 * 3_600_000).toISOString().slice(0, 10);

async function readFree(hotel: Hotel, db: Db, zs: Zs, now: number) {
  const cells = await zs.available(hotel.hotel_id, day(now), day(now + (NIGHTS - 1) * 86_400_000));
  const free: Record<string, Record<string, number>> = {};
  for (const c of cells) (free[c.roomTypeId] ??= {})[c.date] = c.available;
  if (cells.length) await db.saveFree(hotel.restaurant_id, free);
}

/** One hotel's minute: every event since the last one applied, then the free rooms. */
export async function catchUp(hotel: Hotel, db: Db, zs: Zs, now = Date.now()): Promise<boolean> {
  let after = hotel.last_sequence;
  try {
    for (let i = 0; i < PAGES; i++) {
      const page = await zs.events(hotel.hotel_id, after);
      const rows = page.items.filter((e) => e.mode !== "test").flatMap((e) => bookingOf(e) ?? []);
      if (rows.length) await db.take(hotel.restaurant_id, rows);
      // The place moves only after the bookings are safe, so a crash repeats a page and loses none.
      if (page.nextAfter > after) {
        after = page.nextAfter;
        await db.mark(hotel.restaurant_id, { last_sequence: after });
      }
      if (!page.more) break;
    }
    await readFree(hotel, db, zs, now);
    await db.mark(hotel.restaurant_id, { checked_at: new Date(now).toISOString(), error: null });
    return true;
  } catch (e) {
    await db.mark(hotel.restaurant_id, {
      error: String((e as Error).message ?? e).slice(0, 300),
    });
    return false;
  }
}

export interface Refreshed {
  /** OTA and website bookings, cancellations and free rooms: read this second, or not set up, or failed. */
  live: "done" | "off" | "failed";
  /** Everything else (desk bookings, beds, payments, check-ins): a full reading on its way, or why not. */
  full: "started" | "recent" | "off" | "failed";
}
/**
 * Refresh on the screen. Reads what ZimmerStack tells software at once, and starts the full reading,
 * which is the only one that sees the hotel's own desk. `start` is null without its token.
 */
export async function refresh(
  hotel: Hotel,
  db: Db,
  zs: Zs | null,
  start: ((routine: string) => Promise<boolean>) | null,
): Promise<Refreshed> {
  const full = async (): Promise<Refreshed["full"]> => {
    if (!start) return "off";
    const routine = await db.ask(hotel.restaurant_id);
    if (!routine) return "recent";
    return (await start(routine).catch(() => false)) ? "started" : "failed";
  };
  const live = async (): Promise<Refreshed["live"]> =>
    !zs ? "off" : (await catchUp(hotel, db, zs)) ? "done" : "failed";
  const [l, f] = await Promise.all([live(), full()]);
  return { live: l, full: f };
}

/** A message from ZimmerStack, already checked to be theirs. True when something was saved. */
export async function receive(e: ZsEvent, db: Db): Promise<Hotel | null> {
  const row = e.mode === "test" ? null : bookingOf(e);
  if (!row) return null;
  const hotel = (await db.hotels()).find((h) => h.hotel_id === e.property?.id);
  if (!hotel) return null;
  await db.take(hotel.restaurant_id, [row]);
  return hotel;
}
