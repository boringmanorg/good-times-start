import { supabase } from "@/lib/supabase-app";
import type { CartLine, Kot, Order } from "./types";
import { getDb, getSettings, markDirty } from "./db";
import { allocateRestaurantNumber } from "./restaurant-numbering";
import { newUid, type RecordKind } from "./sync-core";
import { latestHeldOrder } from "./table-actions";
import { taxOptionsFor } from "./billing-config";
import { computeTotals } from "./billing";
import { withCustomerId } from "./customer-logic";
import { rememberCustomer } from "./customer-actions";
import { setWhatsappConsent } from "./marketing-actions";
import { indiaToday } from "./front-desk/board";
import { guestAt } from "./front-desk/room-guests";
import { roomsOf } from "./front-desk/room-moves";
import { savedRoomGuests } from "./front-desk/use-room-guests";
import { billWithGuestLines, cartLinesFromGuest, needsTableOnAccept, orderTypeFor, qrOrderNote, qrSeriesLabel, roomBillMatch, splitMapPin, type GuestOrder, type GuestStatus, type RoomChoice } from "./guest-order-logic";
import { isRoomSection } from "./room-logic";
import { orderingSaveError } from "./qr-ordering";
import { syncCloudData } from "./cloud-sync";

const ACTIVE: GuestStatus[] = ["new", "accepted", "ready"];

/** Guest orders still needing attention, plus today's finished ones. */
export async function loadGuestOrders(restaurantId: string): Promise<GuestOrder[]> {
  const since = new Date(Date.now() - 18 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase.from("guest_orders").select("*")
    .eq("restaurant_id", restaurantId).gte("created_at", since)
    .order("created_at", { ascending: false }).limit(200);
  if (error) throw error;
  return (data ?? []) as unknown as GuestOrder[];
}

/** Guest QR and pickup orders placed in a date range, oldest first, for the Bookings history. */
export async function loadGuestOrderHistory(restaurantId: string, from: number, to: number): Promise<GuestOrder[]> {
  const { data, error } = await supabase.from("guest_orders").select("*")
    .eq("restaurant_id", restaurantId).gte("created_at", new Date(from).toISOString()).lt("created_at", new Date(to).toISOString())
    .order("created_at", { ascending: true }).limit(500);
  if (error) throw error;
  return (data ?? []) as unknown as GuestOrder[];
}

export function isActiveGuestOrder(order: GuestOrder): boolean {
  return ACTIVE.includes(order.status);
}

/**
 * Accept a guest order: claim it in the cloud (so two counters can't both
 * accept it), then add it to the table's running bill or open a pickup bill,
 * and create the kitchen tickets. Returns the tickets to print.
 */
export async function acceptGuestOrder(guest: GuestOrder, staffName: string, seatAt?: string, roomChoice?: RoomChoice): Promise<{ order: Order; kots: Kot[]; missing: string[] } | null> {
  // A public dine-in guest is seated by staff: accepting needs the table they're given.
  if (needsTableOnAccept(guest) && !seatAt) throw new Error("Choose the table to seat this guest at.");
  await ensureReadyForBilling(guest.restaurant_id);
  // Decide where a room order goes before claiming it, so a missing choice never strands the order.
  await roomPlacement(guest, seatAt, roomChoice);
  const { data: claimed, error } = await supabase.from("guest_orders")
    .update({ status: "accepted", handled_by: staffName })
    .eq("id", guest.id).eq("status", "new").select("id");
  if (error) throw new Error("Couldn't reach the cloud to accept this order. Check the internet and try again.");
  if (!claimed?.length) return null; // accepted, rejected or cancelled meanwhile
  try {
    return await openBillFor(guest, seatAt, roomChoice);
  } catch (failure) {
    // Never release a claim once tickets are durable, even if a later optional step failed.
    // A finished or linked order can never be reopened by this cleanup.
    const saved = await getDb().kots.where("submissionId").equals(guest.id).count();
    if (!saved) await supabase.from("guest_orders").update({ status: "new", handled_by: "" })
      .eq("id", guest.id).eq("status", "accepted").is("order_uid", null);
    throw failure;
  }
}

/**
 * A device that hasn't received the restaurant's menu and tax settings yet
 * (fresh install, just cleared) would open a bill without GST. Catch up first,
 * and refuse, without claiming the order, if it still isn't ready.
 */
async function ensureReadyForBilling(restaurantId: string): Promise<void> {
  const ready = async () => (await getSettings()).name.trim() !== "" && (await getDb().menu.count()) > 0;
  if (await ready()) return;
  try { await syncCloudData(restaurantId); } catch { /* reported below */ }
  if (await ready()) return;
  // A brand-new outlet whose Set up was never saved has no name or GST settings to bill with:
  // say so, rather than "still loading" for ever.
  if ((await getDb().menu.count()) > 0 && (await getSettings()).name.trim() === "") {
    throw new Error("Save the restaurant's details in Set up (name and GST) before accepting orders, so the bill carries them.");
  }
  throw new Error("This device is still loading the menu and tax settings. Wait a moment and accept again.");
}

/**
 * Where a room QR order goes (roomBillMatch): its mobile's running bill on the room, a new room
 * bill, or what the bill desk chose when the mobiles didn't match. Null for non-room orders.
 */
async function roomPlacement(guest: GuestOrder, seatAt?: string, roomChoice?: RoomChoice): Promise<{ tableId: string; base: Order | null } | null> {
  if (guest.channel !== "table" || !guest.table_id) return null;
  const db = getDb();
  const room = await db.restTables.get(guest.table_id);
  if (!room || !isRoomSection(room.section)) return null;
  const held = await db.orders.where("[tableId+status]").equals([guest.table_id, "held"]).toArray();
  const match = roomBillMatch(guest.customer_phone, held);
  if (match.kind === "new") return { tableId: guest.table_id, base: null };
  // A room with a running bill: the bill desk always confirms the merge, seeing both amounts
  // (owner, 11 Dec 2026), even when the mobile matches.
  if (roomChoice === "merge") return { tableId: guest.table_id, base: held.find((b) => b.uid === match.billUid) ?? null };
  if (roomChoice === "seat" && seatAt) return { tableId: seatAt, base: await latestHeldOrder(seatAt, "qr") };
  throw new Error(`${room.label} has a running bill. Confirm adding this order to it, or seat the guest elsewhere.`);
}

export interface RoomMergePreview {
  roomLabel: string;
  billUid: string;
  billName?: string | undefined;
  /** The running bill's mobile (masked by the screen); empty when the bill has none. */
  billPhone: string;
  phoneMatches: boolean;
  billTotal: number;
  orderTotal: number;
  mergedTotal: number;
}

/** What merging this room QR order into the room's running bill would do, for the desk to confirm. Null when the room has no running bill. */
export async function roomMergePreview(guest: GuestOrder): Promise<RoomMergePreview | null> {
  if (guest.status !== "new" || guest.channel !== "table" || !guest.table_id) return null;
  const db = getDb();
  const room = await db.restTables.get(guest.table_id);
  if (!room || !isRoomSection(room.section)) return null;
  const held = await db.orders.where("[tableId+status]").equals([guest.table_id, "held"]).toArray();
  const match = roomBillMatch(guest.customer_phone, held);
  if (match.kind === "new") return null;
  const base = held.find((b) => b.uid === match.billUid);
  if (!base) return null;
  const [menu, settings] = await Promise.all([db.menu.toArray(), getSettings()]);
  const orderType = orderTypeFor(guest.channel, guest.order_type);
  const { lines } = cartLinesFromGuest(guest.lines, menu, guest.channel, guest.order_type, orderType);
  const orderTotal = computeTotals(lines, 0, 0, taxOptionsFor(settings, orderType)).total;
  const merged = billWithGuestLines(base, lines, {} as never, guest.code);
  return {
    roomLabel: room.label, billUid: match.billUid, billName: base.customer?.name,
    billPhone: (base.customer?.phone ?? "").replace(/\D/g, "").slice(-10), phoneMatches: match.kind === "match",
    billTotal: base.total, orderTotal, mergedTotal: merged.total,
  };
}

/** Bill desk: ask an in-house guest to pay for this order first, on the QR page (screenshot, then Payment received). */
export async function requestGuestPayment(guest: GuestOrder): Promise<void> {
  const { error } = await (supabase.rpc as unknown as (fn: string, args: Record<string, unknown>) => Promise<{ error: { message: string } | null }>)("request_guest_order_payment", { _id: guest.id });
  if (error) throw new Error(/function|schema cache/i.test(error.message) ? "Asking for payment isn't set up in the cloud yet." : error.message);
}

async function openBillFor(guest: GuestOrder, seatAt?: string, roomChoice?: RoomChoice): Promise<{ order: Order; kots: Kot[]; missing: string[] }> {
  const db = getDb();
  const [menu, settings] = await Promise.all([db.menu.toArray(), getSettings()]);
  const orderType = orderTypeFor(guest.channel, guest.order_type);
  const { lines, missing } = cartLinesFromGuest(guest.lines, menu, guest.channel, guest.order_type, orderType);
  const now = Date.now();
  // Table/room QR: its own table. Public dine-in: the table staff chose when accepting.
  const room = await roomPlacement(guest, seatAt, roomChoice);
  const tableId = room ? room.tableId : guest.channel === "table" ? guest.table_id ?? undefined : needsTableOnAccept(guest) ? seatAt : undefined;
  // Rooms: the guest's own running bill (matched by mobile, or the desk's choice). Tables: that
  // table's QR bill, never the waiter's or counter's bill.
  const base = room ? room.base : tableId ? await latestHeldOrder(tableId, "qr") : null;
  const table = tableId ? await db.restTables.get(tableId) : undefined;
  const customer = guest.customer_name || guest.customer_phone
    ? { ...(guest.customer_name ? { name: guest.customer_name } : {}), ...(guest.customer_phone ? { phone: guest.customer_phone } : {}) }
    : undefined;

  // Reuse the order UID as the allocator idempotency key.
  // Guest-order UUID is stable across a failed acceptance retry.
  const orderUid = base?.uid ?? guest.id;
  // A new QR bill gets its official POS number at settlement or first print.
  const billNo = base ? base.billNo : "";
  const order = withCustomerId(billWithGuestLines(base, lines, {
    uid: orderUid,
    billNo,
    numberRequestId: base?.numberRequestId,
    orderType, tableId, tableLabel: table?.label ?? guest.table_label ?? undefined, tableSection: table?.section,
    discountPct: 0, serviceChargePct: 0, tax: taxOptionsFor(settings, orderType),
    payments: [], status: "held", createdAt: now, synced: false,
    source: guest.channel === "table" || tableId ? "qr" : "online",
    ...(customer ? { customer } : {}),
    ...(guest.order_type === "delivery" && guest.delivery_address
      ? { deliveryAddress: [splitMapPin(guest.delivery_address).address, guest.delivery_landmark ? `near ${guest.delivery_landmark}` : ""].filter(Boolean).join(", ") }
      : {}),
  }, guest.code));
  if (base && customer && !base.customer) order.customer = customer;
  // A room's QR bill belongs to whoever is checked in there, so it follows them too.
  const inRoom = base || !table ? null : guestAt(await savedRoomGuests(), table, indiaToday());
  if (inRoom?.state === "in") order.stay = { booking: inRoom.booking, rooms: roomsOf(await savedRoomGuests(), inRoom.booking) };
  const qrNo = qrSeriesLabel(guest.qr_no);
  if (!order.qrNo && qrNo) order.qrNo = qrNo;

  const byStation = new Map<string, CartLine[]>();
  for (const line of lines) byStation.set(line.station, [...(byStation.get(line.station) ?? []), line]);
  const orderNote = qrOrderNote(guest);
  const qrLabel = qrNo ?? guest.code;

  let kots: Kot[] = [];
  // A guest order UUID is stable across acceptance retries and cloud response loss.
  const submissionId = guest.id;
  const kotNo = await allocateRestaurantNumber("KOT", submissionId);
  await db.transaction("rw", db.orders, db.kots, db.meta, async () => {
    const id = order.id ?? Number(await db.orders.add(order));
    order.id = id;
    await db.orders.put(order);
    kots = Array.from(byStation, ([station, stationLines], index): Kot => ({
      uid: newUid(), submissionId, numberRequestId: submissionId, kotNo, tableSection: order.tableSection, orderId: id, orderUid: order.uid ?? "", billNo: order.billNo, station, kind: "order",
      tableId: order.tableId, tableLabel: order.tableLabel ?? (guest.channel === "online" ? `${guest.code} ${guest.customer_name}`.trim() : undefined), orderType,
      qrNo: qrLabel, ...(orderNote ? { orderNote } : {}),
      lines: stationLines.map((l) => ({ itemId: l.itemId, name: l.name, qty: l.qty, note: l.note })),
      status: "new", createdAt: now,
    }));
    await db.kots.bulkAdd(kots);
  });
  const changes: [RecordKind, string][] = [["order", order.uid ?? ""], ...kots.map((k): [RecordKind, string] => ["kot", k.uid ?? ""])];
  // The table's own record belongs to the staff bill; the floor shows the QR bill from the bill itself.
  await markDirty(...changes);
  if (customer) await rememberCustomer(customer);
  // A guest who ticked "send me offers on WhatsApp" is recorded as agreeing.
  if (guest.whatsapp_opt_in && guest.customer_phone) await setWhatsappConsent(guest.customer_phone, true, guest.source || (guest.channel === "table" ? "qr" : "online"), guest.customer_name || undefined);

  // Link the QR order to its bill so it closes (and gets its POS number) when the bill is settled.
  // The bill and KOTs are already saved locally; a lost link is retried once rather than failing the accept.
  const link = { order_uid: order.uid ?? null, bill_no: order.billNo || null };
  const { error: linkError } = await supabase.from("guest_orders").update(link).eq("id", guest.id);
  if (linkError) await supabase.from("guest_orders").update(link).eq("id", guest.id);
  return { order, kots, missing };
}

export async function setGuestOrderStatus(guest: GuestOrder, status: GuestStatus, staffName: string, reason = "", extra?: { bill_no?: string }): Promise<void> {
  const { data, error } = await supabase.from("guest_orders")
    .update({ status, handled_by: staffName, ...(reason ? { reason } : {}), ...(extra?.bill_no ? { bill_no: extra.bill_no } : {}) })
    .eq("id", guest.id).eq("restaurant_id", guest.restaurant_id).eq("status", guest.status).select("id");
  if (error) throw new Error("Couldn't update the order. Check the internet and try again.");
  if (!data?.length) throw new Error("This guest order changed on another device. Refresh before continuing.");
}

/** Owner or manager: change the outlet's guest ordering switches. The QR address (slug) is XTSY's to change (console only). */
export async function saveOrderingConfig(restaurantId: string, changes: { ordering?: Record<string, unknown> }): Promise<string | null> {
  const { data, error } = await supabase.from("restaurants").update(changes as never).eq("id", restaurantId).select("id");
  return orderingSaveError(error, data);
}
