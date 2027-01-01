import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { approvalStamp, clearSettleApproval, currentSettleApproval } from "./pin-gate";
import { billLabel, hasBillNumber, stampKotsWithBillNo, withBillNumber } from "./bill-numbering";
import { useLiveQuery } from "dexie-react-hooks";
import { toast } from "sonner";
import type { CartLine, Kot, MenuItem, Order, OrderType, PaymentMode } from "./types";
import { computeTotals, settledValueProblem } from "./billing";
import { getDb, markDirty } from "./db";
import { allocateRestaurantNumber, allocatedNumberRequestId } from "./restaurant-numbering";
import { CANCEL_WAIT_MS, withCancelsRestored, additionsNotInShared, accumulateSubmittedQuantities, cancelledKitchenLines, guestDetailsError, linesAfterSharedChange, sentCovered, removeCancelled, reopenedLines, submittedQuantitiesFromKots, subtractSettledQuantities, subtractSubmittedQuantities, unsentKitchenLines } from "./kitchen-order";
import { mergeSentLines, newUid, sameLines, type RecordKind } from "./sync-core";
import { applyLocalStockSale } from "./cloud-sync";
import { buildLine, priceFor } from "./menu-logic";
import { latestHeldOrder } from "./table-actions";
import { settledPayments, pluxeeProblem, withManualRoundOff, type Payment } from "./payment-logic";
import { splitLines } from "./bill-splitting";
import { rememberCustomer } from "./customer-actions";
import { withCustomerId } from "./customer-logic";
import { useRestaurantSettings } from "./use-settings";
import { taxOptionsFor } from "./billing-config";
import type { TaxOptions } from "./billing";
import { useStaff } from "./staff";
import { indiaToday } from "./front-desk/board";
import { fillFrom, guestAt } from "./front-desk/room-guests";
import { stayFor } from "./front-desk/room-moves";
import { useRoomGuests } from "./front-desk/use-room-guests";
import { getDeviceId } from "./terminal-actions";
import { heldTable, holdByOther, withoutHold, type HeldBy } from "./table-hold";
import { queueBillBookingCancellation } from "./booking-cancellation";
import { commitGiftCardBill, giftCardCheckBeforeNumbering } from './gift-card-checkout';
import { giftPaymentProblem } from './gift-card-checkout-logic';

function kotGroups(lines: CartLine[]) {
  const groups = new Map<string, CartLine[]>();
  for (const line of lines) groups.set(line.station, [...(groups.get(line.station) ?? []), line]);
  return groups;
}

async function tableLabelOf(tableId: string | undefined): Promise<string | undefined> {
  if (!tableId) return undefined;
  return (await getDb().restTables.get(tableId))?.label ?? tableId;
}

async function tableCapacityOf(tableId: string | undefined): Promise<number | undefined> {
  if (!tableId) return undefined;
  return (await getDb().restTables.get(tableId))?.seats;
}

async function orderByUid(uid: string): Promise<Order | null> {
  return (await getDb().orders.where("uid").equals(uid).first()) ?? null;
}

/** A bill's kitchen tickets, including ones synced before the bill reached this device (not yet linked). */
async function kotsForOrder(orderId: number, orderUid: string | undefined): Promise<Kot[]> {
  const db = getDb();
  const linked = await db.kots.where("orderId").equals(orderId).toArray();
  if (!orderUid) return linked;
  const orphans = await db.kots.where("orderId").equals(0).filter((k) => k.orderUid === orderUid).toArray();
  const own = orphans.length ? [...linked, ...orphans] : linked;
  // A bill that continues one closed elsewhere (continueClosedBills): its items went to the kitchen
  // on the closed bill's tickets, sent after that bill closed. Show them here.
  const order = await db.orders.get(orderId);
  if (!order?.continuationOf) return own;
  const closed = await orderByUid(order.continuationOf);
  const closedAt = closed?.settledAt ?? closed?.cancelledAt;
  if (!closed || closed.status === "held" || closedAt === undefined) return own;
  const later = await db.kots.where("orderUid").equals(order.continuationOf).filter((k) => k.createdAt > closedAt).toArray();
  const ids = new Set(own.map((k) => k.id));
  return [...own, ...later.filter((k) => !ids.has(k.id))];
}

async function newBillNumber(requestId: string): Promise<string> {
  return allocateRestaurantNumber("POS", requestId);
}

export { kotsForOrder };

/**
 * Drop a table's first order that never reached the kitchen: its draft and this device's hold.
 * Never touches a table with a running bill (a KOT was sent here or on another device).
 */
export async function discardUnsentTable(tableId: string, myDevice: string): Promise<number> {
  const db = getDb();
  const [draft, bill] = await Promise.all([db.drafts.get(tableId), latestHeldOrder(tableId)]);
  if (bill || draft?.orderUid) return 0;
  const dropped = draft?.lines.reduce((n, l) => n + l.qty, 0) ?? 0;
  if (draft) await db.drafts.delete(tableId);
  const table = await db.restTables.get(tableId);
  // Only this device's own hold, or a leftover with no amount and no start time: a ₹0 table with a
  // start time is another counter's NC bill this device hasn't received yet.
  if (table && (table.status === "occupied" || table.status === "billed") && (table.heldDevice ? table.heldDevice === myDevice : !table.runningTotal && !table.since)) {
    await db.restTables.put({ ...withoutHold(table), status: "free", runningTotal: 0, since: undefined });
    await markDirty(["table", tableId]);
  }
  if (dropped) toast(`${table?.label ?? "Table"}: nothing was sent to the kitchen, so ${dropped} unsent ${dropped === 1 ? "item was" : "items were"} cleared.`);
  return dropped;
}

/** `onMoved`: the open bill went to another room with its guest; show that table instead. */
export function useCart(initialTableId?: string, onMoved?: (tableId: string, label: string) => void) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [orderType, setOrderType] = useState<OrderType>("dine-in");
  const [tableId, setTableIdState] = useState<string | undefined>(initialTableId);
  const [discountPct, setDiscountPct] = useState(0);
  const [serviceChargePct, setServiceChargePct] = useState(0);
  const [customer, setCustomer] = useState<{ name?: string; phone?: string; gstin?: string }>({});
  const [guestCount, setGuestCount] = useState<number | undefined>();
  const [reservationId, setReservationId] = useState<string | undefined>();
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [submittedOverride, setSubmittedOverride] = useState<{ orderUid: string; quantities: Record<string, number> } | null>(null);
  /** What this device last sent to the kitchen, set before the save so the screen never re-adds it. */
  const ownSentRef = useRef<{ orderUid: string; submitted: Record<string, number> } | null>(null);
  const storedKots = useLiveQuery(async () => activeOrder?.id === undefined ? [] : kotsForOrder(activeOrder.id, activeOrder.uid), [activeOrder?.id, activeOrder?.uid], [] as Kot[]);
  const persistedSubmitted = useMemo(() => submittedQuantitiesFromKots(storedKots), [storedKots]);
  const settledQty = activeOrder?.kotSettledQty;
  const persistedEffectiveSubmitted = useMemo(() => subtractSettledQuantities(persistedSubmitted, settledQty ?? {}), [persistedSubmitted, settledQty]);
  useEffect(() => {
    if (!submittedOverride || submittedOverride.orderUid !== activeOrder?.uid) return;
    const keys = new Set([...Object.keys(persistedSubmitted), ...Object.keys(submittedOverride.quantities)]);
    if ([...keys].every((key) => (persistedSubmitted[key] ?? 0) === (submittedOverride.quantities[key] ?? 0))) {
      setSubmittedOverride(null);
    }
  }, [persistedSubmitted, activeOrder?.uid, submittedOverride]);
  const [draftReady, setDraftReady] = useState(false);
  /** When the items now waiting for a cancel approval were first picked (see CANCEL_WAIT_MS). */
  const [cancelSince, setCancelSince] = useState<number | undefined>();
  /** The bill's amount with items waiting for a cancel approval still on it (set each render). */
  const committedTotal = useRef(0);
  const settings = useRestaurantSettings();
  const { user } = useStaff();
  const staffName = user?.displayName ?? "";
  const [myDevice, setMyDevice] = useState("");
  useEffect(() => { void getDeviceId().then(setMyDevice).catch(() => setMyDevice("")); }, []);
  // A running bill keeps the tax rules it started with; new bills follow current settings.
  // Keyed by its contents, so the tax rules only count as "changed" when they really change.
  const taxKey = JSON.stringify(activeOrder?.tax ?? taxOptionsFor(settings, orderType));
  const tax = useMemo(() => JSON.parse(taxKey) as TaxOptions, [taxKey]);

  // Each load (a table's draft, or a bill opened by hand) takes a ticket; a slower, older load never overwrites a newer one.
  const loadTicket = useRef(0);
  const restoreDraft = useCallback(async (id: string | undefined) => {
    const ticket = ++loadTicket.current;
    setDraftReady(false);
    setActiveOrder(null);
    const stored = await getDb().drafts.get(id ?? "walkin");
    const openOrder = id ? await latestHeldOrder(id) : null;
    if (ticket !== loadTicket.current) return;
    // A draft built on a bill that has since been settled, cancelled or replaced elsewhere is stale:
    // its "sent" items would look unsent and could reach the kitchen twice.
    const draft = stored && (!stored.orderUid || stored.orderUid === openOrder?.uid) ? stored : undefined;
    if (stored && !draft) void getDb().drafts.delete(stored.id);
    // A table opened on this device for the first time shows what other devices already sent.
    // Start from the shared bill: other devices may have added to it since this draft was saved.
    setLines(draft?.lines.length
      ? (openOrder ? reopenedLines(draft.lines, draft.sentQty, openOrder.lines, openOrder.kotSubmittedQty, draft.baseLines) : draft.lines)
      : openOrder?.lines ?? []);
    setDiscountPct(draft?.discountPct ?? openOrder?.discountPct ?? 0);
    setServiceChargePct(openOrder?.serviceChargePct ?? 0);
    // Field by field: an empty local draft must never hide guest details saved on the shared bill.
    const pick = (a?: string, b?: string) => (a?.trim() ? a : b?.trim() ? b : undefined);
    const dc = draft?.customer, oc = openOrder?.customer;
    const name = pick(dc?.name, oc?.name), phone = pick(dc?.phone, oc?.phone), gstin = pick(dc?.gstin, oc?.gstin);
    setCustomer({ ...(name ? { name } : {}), ...(phone ? { phone } : {}), ...(gstin ? { gstin } : {}) });
    setGuestCount(draft?.guestCount || openOrder?.guestCount);
    setCancelSince(draft?.cancelSince);
    setReservationId(draft?.reservationId ?? openOrder?.reservationId);
    setActiveOrder(openOrder);
    if (id) setOrderType("dine-in");
    setDraftReady(true);
  }, []);

  // The link decides the table: when it changes on an open bill screen (a bill link redirecting to its
  // table, Bookings → Open bill), switch tables too, or the bill loads under "Choose a table".
  useEffect(() => {
    setTableIdState(initialTableId);
    void restoreDraft(initialTableId);
  }, [initialTableId, restoreDraft]);

  useEffect(() => {
    if (!draftReady) return;
    const timeout = window.setTimeout(() => {
      void getDb().drafts.put({ id: tableId ?? "walkin", tableId, reservationId, orderUid: activeOrder?.uid, sentQty: activeOrder?.kotSubmittedQty, baseLines: activeOrder?.lines ?? [], lines, discountPct, customer, guestCount, cancelSince, updatedAt: Date.now() });
      if (tableId && lines.length) {
        const total = committedTotal.current;
        void getDb().restTables.get(tableId).then(async (table) => {
          if (!table) return;
          const now = Date.now();
          // Someone else is taking this table's first order: leave their hold alone.
          if (holdByOther(table, myDevice, !!activeOrder, now)) return;
          let next: typeof table;
          if (activeOrder) next = withoutHold({ ...table, status: table.status === "billed" ? "billed" : "occupied", runningTotal: total, since: table.since ?? now });
          else if (myDevice) next = heldTable(table, myDevice, staffName, total, table.heldDevice === myDevice && table.runningTotal === total ? table.heldAt ?? now : now);
          else next = { ...table, status: "occupied", runningTotal: total, since: table.since ?? now };
          if (JSON.stringify(next) === JSON.stringify(table)) return;
          await getDb().restTables.put(next);
          await markDirty(["table", tableId]);
        });
      } else if (tableId && !activeOrder && myDevice) {
        // The first order was emptied before reaching the kitchen: free the table again.
        void getDb().restTables.get(tableId).then(async (table) => {
          if (!table || table.heldDevice !== myDevice || table.status !== "occupied") return;
          await getDb().restTables.put({ ...withoutHold(table), status: "free", runningTotal: 0, since: undefined });
          await markDirty(["table", tableId]);
        });
      }
    }, 150);
    return () => window.clearTimeout(timeout);
  }, [draftReady, tableId, lines, discountPct, customer, guestCount, reservationId, serviceChargePct, activeOrder, tax, myDevice, staffName, cancelSince]);

  // A bill starts at its first KOT (owner, 11 Dec 2026): leaving a table that never sent anything
  // to the kitchen clears its unsent dishes and frees the table, so nothing shows in Orders or on the
  // floor. A reload or crash runs no cleanup, so a power cut still keeps the order being taken.
  const leaving = useRef({ hasBill: false, myDevice: "" });
  useEffect(() => { leaving.current = { hasBill: !!activeOrder, myDevice }; });
  useEffect(() => {
    if (!tableId) return;
    return () => {
      const { hasBill, myDevice: device } = leaving.current;
      if (hasBill) return;
      void discardUnsentTable(tableId, device);
    };
  }, [tableId]);

  // Who else is taking this table's first order, if anyone.
  const liveTable = useLiveQuery(async () => (tableId ? getDb().restTables.get(tableId) : undefined), [tableId]);
  // A room's table starts with the guest ZimmerStack has in that room (owner, 1 Jan 2027): once per
  // guest and bill, so staff can still put another name.
  const { guests: roomGuests, keepPhone } = useRoomGuests();
  const roomGuest = useMemo(() => guestAt(roomGuests, liveTable, indiaToday()), [roomGuests, liveTable]);
  const filledFor = useRef("");
  useEffect(() => {
    if (!draftReady || !roomGuest || liveTable?.id !== tableId) return;
    const key = [loadTicket.current, roomGuest.booking, roomGuest.phone].join("|");
    if (filledFor.current === key) return;
    filledFor.current = key;
    const next = fillFrom(roomGuest, customer, !!activeOrder || lines.length > 0);
    if (!next) return;
    setCustomer(next);
    setGuestCount((n) => n ?? liveTable?.seats);
  }, [draftReady, roomGuest, liveTable, tableId, activeOrder, customer, lines.length]);
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setClock(Date.now()), 30_000); return () => window.clearInterval(t); }, []);
  const hold: HeldBy | null = holdByOther(liveTable, myDevice, !!activeOrder, clock);
  const holdRef = useRef(hold);
  holdRef.current = hold;
  /** Take over a table someone else is holding (their unsent order stays on their device). */
  const takeOver = useCallback(async () => {
    if (!tableId || !myDevice) return;
    const table = await getDb().restTables.get(tableId);
    if (!table) return;
    await getDb().restTables.put(heldTable(table, myDevice, staffName, table.runningTotal, Date.now()));
    await markDirty(["table", tableId]);
    setClock(Date.now());
  }, [tableId, myDevice, staffName]);

  // Follow the shared copy of the running order: another device may add items or settle it.
  const activeUid = activeOrder?.uid;
  const liveOrder = useLiveQuery(
    async () => (tableId ? latestHeldOrder(tableId) : activeUid ? orderByUid(activeUid) : null),
    [tableId, activeUid],
  );
  useEffect(() => {
    if (!draftReady || liveOrder === undefined) return;
    if (liveOrder === null || liveOrder.status !== "held") {
      if (!activeOrder) return;
      const ticket = loadTicket.current, from = tableId, uid = activeOrder.uid;
      void (async () => {
        const now = from && uid && liveOrder === null ? await orderByUid(uid) : null;
        if (ticket !== loadTicket.current) return;
        // Moved, by hand or with its guest: this screen and its unsent dishes go along.
        if (now?.status === "held" && now.tableId && now.tableId !== from) {
          const db = getDb();
          await db.drafts.put({ id: now.tableId, tableId: now.tableId, reservationId, orderUid: uid, sentQty: activeOrder.kotSubmittedQty, baseLines: activeOrder.lines, lines, discountPct, customer, guestCount, cancelSince, updatedAt: Date.now() });
          if (from) await db.drafts.delete(from);
          if (ticket !== loadTicket.current) return;
          setTableIdState(now.tableId);
          await restoreDraft(now.tableId);
          onMoved?.(now.tableId, now.tableLabel ?? now.tableId);
          return;
        }
        // Settled or voided on another device.
        setActiveOrder(null);
        setLines([]);
        setDiscountPct(0);
        void getDb().drafts.delete(from ?? "walkin");
      })();
      return;
    }
    // Guest details renamed on another terminal: adopt them unless this terminal has its own unsaved edit.
    if (activeOrder && liveOrder.uid === activeOrder.uid) {
      const key = (c?: { name?: string; phone?: string }, g?: number) => JSON.stringify([c?.name?.trim() ?? "", (c?.phone ?? "").replace(/\D/g, ""), g ?? 0]);
      const remoteChanged = key(liveOrder.customer, liveOrder.guestCount) !== key(activeOrder.customer, activeOrder.guestCount);
      const localUntouched = key(customer, guestCount) === key(activeOrder.customer, activeOrder.guestCount);
      if (remoteChanged && localUntouched) {
        setCustomer(liveOrder.customer ?? {});
        setGuestCount(liveOrder.guestCount);
        setActiveOrder(liveOrder);
      }
    }
    if (activeOrder && liveOrder.uid === activeOrder.uid && sameLines(liveOrder.lines, activeOrder.lines) &&
      JSON.stringify(liveOrder.kotSubmittedQty ?? {}) === JSON.stringify(activeOrder.kotSubmittedQty ?? {})) return;
    // Items this device hasn't sent yet stay on top of whatever the shared order now holds; what this
    // device has just sent itself never comes back as "new".
    const next = linesAfterSharedChange(lines, activeOrder?.kotSubmittedQty ?? {}, liveOrder.lines, ownSentRef.current, liveOrder.uid);
    // Once the shared bill shows this device's own send, forget it: later cancels from other devices count again.
    if (ownSentRef.current && ownSentRef.current.orderUid === liveOrder.uid && sentCovered(liveOrder.kotSubmittedQty ?? {}, ownSentRef.current.submitted)) ownSentRef.current = null;
    setActiveOrder(liveOrder);
    if (!sameLines(next, lines)) setLines(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- react only to changes in the shared order
  }, [liveOrder, draftReady]);

  // Renaming the guest on an open bill saves to the shared bill at once, so every terminal updates.
  useEffect(() => {
    if (!draftReady || !activeOrder?.id || activeOrder.status !== "held") return;
    const name = customer.name?.trim() ?? "", phone = (customer.phone ?? "").replace(/\D/g, "");
    if (!name || phone.length !== 10) return;
    const same = (activeOrder.customer?.name?.trim() ?? "") === name && (activeOrder.customer?.phone ?? "").replace(/\D/g, "") === phone && (activeOrder.guestCount ?? 0) === (guestCount ?? 0);
    if (same) return;
    const timer = window.setTimeout(() => {
      void (async () => {
        const db = getDb();
        const current = activeOrder.id === undefined ? undefined : await db.orders.get(activeOrder.id);
        if (!current || current.status !== "held") return;
        const updated = { ...current, customer: { ...current.customer, ...customer }, guestCount, synced: false };
        await db.orders.put(updated);
        await markDirty(["order", current.uid ?? ""]);
        void rememberCustomer(customer);
        keepPhone(roomGuest, customer);
        setActiveOrder(updated);
      })();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [customer, guestCount, activeOrder, draftReady, roomGuest, keepPhone]);

  /** Add one of a dish, with an optional portion and add-ons, priced for the current order type. */
  const addItem = useCallback((item: MenuItem, variantId?: string, addonIds: string[] = []) => {
    if (activeOrder?.source === "qr" || activeOrder?.source === "online") { toast.error("Guest orders can only be placed through QR Scan & Order."); return; }
    const held = holdRef.current;
    if (held) { toast.error(`${held.by} is taking this table's order. It opens for everyone once it reaches the kitchen.`); return; }
    const line = buildLine(item, orderType, variantId, addonIds);
    setLines((prev) => {
      const index = prev.findIndex((existing) => existing.itemId === line.itemId);
      if (index >= 0) {
        const next = [...prev];
        const current = next[index];
        if (current) next[index] = { ...current, qty: current.qty + 1 };
        return next;
      }
      return [...prev, line];
    });
  }, [orderType, activeOrder?.source]);

  /** Switching to takeaway, delivery or an aggregator reprices plain dishes not yet sent to the kitchen. */
  const changeOrderType = useCallback((next: OrderType) => {
    setOrderType(next);
    if (activeOrder) return;
    void getDb().menu.toArray().then((menu) => {
      const byId = new Map(menu.map((item) => [item.id, item]));
      setLines((prev) => prev.map((line) => {
        const item = line.menuItemId ? undefined : byId.get(line.itemId);
        return item ? { ...line, price: priceFor(item, next) } : line;
      }));
    });
  }, [activeOrder]);

  const setQty = useCallback((itemId: string, qty: number) => {
    if (activeOrder?.source === "qr" || activeOrder?.source === "online") return;
    setLines((prev) => (qty <= 0 ? prev.filter((line) => line.itemId !== itemId) : prev.map((line) => (line.itemId === itemId ? { ...line, qty } : line))));
  }, [activeOrder?.source]);

  /** Put back items marked for cancellation before the cancel ticket goes out. */
  const restoreLine = useCallback((line: CartLine) => {
    setLines((prev) => {
      const existing = prev.find((l) => l.itemId === line.itemId);
      return existing ? prev.map((l) => (l.itemId === line.itemId ? { ...l, qty: l.qty + line.qty } : l)) : [...prev, { ...line }];
    });
  }, []);

  const setNote = useCallback((itemId: string, note: string) => {
    setLines((prev) => prev.map((line) => (line.itemId === itemId ? { ...line, note } : line)));
  }, []);

  const setTableId = useCallback((id: string | undefined) => {
    if (id === tableId) return;
    setTableIdState(id);
    if (id) setOrderType("dine-in");
    void restoreDraft(id);
  }, [restoreDraft, tableId]);

  /** Open a running bill that has no table (a pickup or takeaway order) to add to it or settle it. */
  const openOrder = useCallback((order: Order) => {
    // A table's QR bill opens on its own, like a pickup order, so it never mixes with the staff bill.
    if (order.tableId && order.source !== "qr") { setTableId(order.tableId); return; }
    loadTicket.current += 1;
    setTableIdState(undefined);
    setActiveOrder(order);
    setLines(order.lines);
    setDiscountPct(order.discountPct);
    setServiceChargePct(order.serviceChargePct ?? 0);
    setCustomer(order.customer ?? {});
    setGuestCount(order.guestCount);
    setReservationId(order.reservationId);
    setOrderType(order.orderType);
    setDraftReady(true);
  }, [setTableId]);

  /** Start a fresh bill. A table with items already in the kitchen keeps its running order. */
  const clear = useCallback(() => {
    void getDb().drafts.delete(tableId ?? "walkin");
    if (tableId && !activeOrder) {
      void getDb().restTables.update(tableId, { status: "free", runningTotal: 0, since: undefined, heldBy: undefined, heldDevice: undefined, heldAt: undefined })
        .then(() => markDirty(["table", tableId]));
    }
    setLines([]);
    setDiscountPct(0);
    setServiceChargePct(0);
    setCustomer({});
    setGuestCount(undefined);
    setReservationId(undefined);
    setTableIdState(undefined);
    setActiveOrder(null);
    setDraftReady(true);
  }, [activeOrder, tableId]);

  const submitted = useMemo(() => submittedOverride !== null && submittedOverride.orderUid === activeOrder?.uid
    ? subtractSettledQuantities(submittedOverride.quantities, activeOrder?.kotSettledQty ?? {})
    : storedKots.length ? persistedEffectiveSubmitted : activeOrder?.kotSubmittedQty ?? {},
  [submittedOverride, activeOrder, storedKots.length, persistedEffectiveSubmitted]);
  const pendingKitchenLines = unsentKitchenLines(lines, submitted);
  const pendingCancelLines = cancelledKitchenLines(lines, submitted, activeOrder?.lines ?? []);
  // Items picked for cancellation stay on the bill until the cancel is sent with the admin's
  // approval (owner, 11 Dec 2026): the amount shown, printed and saved never drops before that.
  const totals = computeTotals(withCancelsRestored(lines, pendingCancelLines), discountPct, serviceChargePct, tax);
  committedTotal.current = totals.total;
  const cancelKey = pendingCancelLines.map((l) => `${l.itemId}:${l.qty}`).join(",");
  const cancelsRef = useRef(pendingCancelLines);
  cancelsRef.current = pendingCancelLines;
  useEffect(() => {
    if (!draftReady) return;
    if (!cancelKey) setCancelSince(undefined);
    else setCancelSince((since) => since ?? Date.now());
  }, [cancelKey, draftReady]);
  // Not approved within 15 minutes: the items go back on the bill by themselves.
  useEffect(() => {
    if (!cancelKey || cancelSince === undefined) return;
    const timer = window.setTimeout(() => {
      const back = cancelsRef.current;
      if (!back.length) return;
      setLines((prev) => withCancelsRestored(prev, back));
      setCancelSince(undefined);
      const n = back.reduce((s, l) => s + l.qty, 0);
      toast(`The cancel of ${n} ${n === 1 ? "item" : "items"} wasn't approved within 15 minutes, so ${n === 1 ? "it is" : "they are"} back on the bill.`);
    }, Math.max(0, cancelSince + CANCEL_WAIT_MS - Date.now()));
    return () => window.clearTimeout(timer);
  }, [cancelKey, cancelSince]);

  /** Shared bookkeeping once a bill leaves the table: free the table, forget the draft, reset the screen. */
  const finishTable = useCallback(async (changes: [RecordKind, string][]) => {
    const db = getDb();
    if (tableId) {
      await db.restTables.update(tableId, { status: "free", runningTotal: 0, since: undefined, heldBy: undefined, heldDevice: undefined, heldAt: undefined });
      changes.push(["table", tableId]);
    }
    await db.drafts.delete(tableId ?? "walkin");
    await markDirty(...changes);
    setLines([]);
    setDiscountPct(0);
    setServiceChargePct(0);
    setCustomer({});
    setGuestCount(undefined);
    setReservationId(undefined);
    setActiveOrder(null);
    setTableIdState(undefined);
  }, [tableId]);

  /** Send unsent items (and cancellations) to the kitchen; returns the tickets and the saved running bill. */
  const sendKitchenWithOrder = useCallback(async (): Promise<{ kots: Kot[]; order: Order } | null> => {
    if (!pendingKitchenLines.length && !pendingCancelLines.length) return null;
    const detailsError = guestDetailsError(customer, guestCount, activeOrder?.stay ? undefined : await tableCapacityOf(tableId), orderType);
    if (detailsError) { toast.error(detailsError); return null; }
    const db = getDb();
    const now = Date.now();
    // Re-read the shared order: another device may have sent items for this table meanwhile.
    const latest = activeOrder?.uid ? await orderByUid(activeOrder.uid) : tableId ? await latestHeldOrder(tableId) : null;
    const base = latest && latest.status === "held" ? latest : null;
    const localAdditions = base ? additionsNotInShared(base.lines, lines) : pendingKitchenLines;
    // Saved kitchen tickets are the evidence of what reached the kitchen — the same rule
    // the screen uses to show "not sent". The bill's own counter can be ahead of the
    // tickets (a ticket the cloud refused), which used to make KOT send nothing.
    const baseKots = base?.id !== undefined ? await kotsForOrder(base.id, base.uid) : [];
    const baseRawSubmitted = baseKots.length ? submittedQuantitiesFromKots(baseKots) : base?.kotSubmittedQty ?? {};
    const baseSubmitted = baseKots.length
      ? subtractSettledQuantities(baseRawSubmitted, base?.kotSettledQty ?? {})
      : baseRawSubmitted;
    const ticketsToSend = base
      ? [...unsentKitchenLines(base.lines, baseSubmitted), ...localAdditions]
      : pendingKitchenLines;
    if (!ticketsToSend.length && !pendingCancelLines.length) {
      toast.error("Nothing new to send — refresh the table and try again.");
      return null;
    }
    const merged = base ? removeCancelled(mergeSentLines(base.lines, localAdditions), pendingCancelLines) : lines;
    const t = computeTotals(merged, discountPct, serviceChargePct, tax);
    const tableLabel = await tableLabelOf(tableId);
    const tableSection = tableId ? (await db.restTables.get(tableId))?.section : base?.tableSection;
    const extras = { serviceChargePct, tableSection, tax, taxable: t.taxable, guestCount, customer, reservationId: base?.reservationId ?? reservationId };
    const pendingOrderKey = `pendingOrderUid:${tableId ?? "walkin"}`;
    const storedPendingOrderUid = (await db.meta.get(pendingOrderKey))?.value;
    const newOrderUid = base?.uid ?? (typeof storedPendingOrderUid === "string" ? storedPendingOrderUid : newUid());
    if (!base && typeof storedPendingOrderUid !== "string") {
      await db.meta.put({ key: pendingOrderKey, value: newOrderUid });
    }
    // An in-house guest's bill is tied to the booking, so it can follow them to another room.
    const stay = base?.stay ?? stayFor(roomGuest, customer, roomGuests);
    const order: Order = withCustomerId(base
      ? { ...base, lines: merged, ...t, discountPct, ...extras, status: "held" as const }
      : {
          // Official POS numbers are given at settlement or first print (bill-numbering.ts).
          uid: newOrderUid, billNo: "", orderType, tableId, tableLabel, lines: merged,
          ...(user?.login === "waiter" ? { source: "waiter" as const } : {}),
          subtotal: t.subtotal, discountPct, discountAmt: t.discountAmt, cgst: t.cgst, sgst: t.sgst, vatTaxable: t.vatTaxable, vat: t.vat,
          roundOff: t.roundOff, total: t.total, payments: [], status: "held", createdAt: now, synced: false, ...extras,
        });
    const orderUid = order.uid ?? newUid();
    order.uid = orderUid;
    if (stay) order.stay = stay;
    const nextSubmitted = subtractSubmittedQuantities(accumulateSubmittedQuantities(base ? baseRawSubmitted : {}, ticketsToSend), pendingCancelLines);
    const allCancelled = merged.length === 0;
    ownSentRef.current = { orderUid, submitted: { ...nextSubmitted } };
    const saved: Order = {
      ...order, ...approvalStamp(), kotSubmittedQty: nextSubmitted, synced: false,
      ...(allCancelled ? { status: "void" as const, cancelledAt: now, voidReason: "All items cancelled before billing" } : {}),
    };

    let kots: Kot[] = [];
    const submissionKey = `pendingKotSubmission:${orderUid}`;
    const existingSubmission = (await db.meta.get(submissionKey))?.value;
    const submissionId = typeof existingSubmission === "string" ? existingSubmission : newUid();
    if (typeof existingSubmission !== "string") await db.meta.put({ key: submissionKey, value: submissionId });
    let kotNo: string;
    let numberRequestId: string;
    try {
      kotNo = await allocateRestaurantNumber("KOT", submissionId);
      numberRequestId = await allocatedNumberRequestId("KOT", submissionId);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't get a KOT number. Check the internet and try again.");
      return null;
    }
    void rememberCustomer(customer);
    keepPhone(roomGuest, customer);
    await db.transaction("rw", db.orders, db.kots, db.meta, async () => {
      const id = saved.id ?? Number(await db.orders.add(saved));
      saved.id = id;
      await db.orders.put(saved);
      const ticket = (kind: "order" | "cancel") => ([station, stationLines]: [string, CartLine[]]): Kot => ({
        uid: newUid(), submissionId, numberRequestId, kotNo, tableSection: saved.tableSection, orderId: id, orderUid, billNo: saved.billNo, station, kind, tableId: saved.tableId, tableLabel: saved.tableLabel ?? tableLabel, orderType,
        lines: stationLines.map((line) => ({ itemId: line.itemId, name: line.name, qty: line.qty, note: line.note })),
        status: "new", createdAt: now,
      });
      kots = [
        ...Array.from(kotGroups(ticketsToSend), ticket("order")),
        ...Array.from(kotGroups(pendingCancelLines), ticket("cancel")),
      ];
      await db.kots.bulkAdd(kots);
      if (allCancelled && user?.restaurantId) await queueBillBookingCancellation(user.restaurantId, saved);
      await db.meta.delete(submissionKey);
      if (!base) await db.meta.delete(pendingOrderKey);
    });
    await markDirty(["order", orderUid], ...kots.map((kot): [RecordKind, string] => ["kot", kot.uid ?? ""]));
    const persistedOverride = { ...nextSubmitted };
    for (const [itemId, qty] of Object.entries(base?.kotSettledQty ?? {})) {
      persistedOverride[itemId] = (persistedOverride[itemId] ?? 0) + qty;
    }
    setSubmittedOverride({ orderUid, quantities: persistedOverride });
    if (allCancelled) {
      await finishTable([]);
      toast.success(`Cancellation sent to the kitchen; ${hasBillNumber(saved) ? `bill ${saved.billNo}` : "the bill"} closed with nothing to pay`);
      return { kots, order: saved };
    }
    setActiveOrder(saved);
    setLines(merged);
    toast.success(`${kots.length} kitchen ticket${kots.length === 1 ? "" : "s"} sent`);
    return { kots, order: saved };
  }, [activeOrder, customer, discountPct, finishTable, lines, orderType, pendingCancelLines, pendingKitchenLines, reservationId, serviceChargePct, tableId, tax, guestCount, user?.login, user?.restaurantId, roomGuest, roomGuests, keepPhone]);

  const sendKitchen = useCallback(async (): Promise<Kot[]> => (await sendKitchenWithOrder())?.kots ?? [], [sendKitchenWithOrder]);

  /** Re-read the shared order before closing it, in case another device already did. */
  const checkStillOpen = useCallback(async (): Promise<Order | null | false> => {
    const detailsError = guestDetailsError(customer, guestCount, activeOrder?.stay ? undefined : await tableCapacityOf(tableId), orderType);
    if (detailsError) { toast.error(detailsError); return false; }
    const latest = activeOrder?.uid ? await orderByUid(activeOrder.uid) : null;
    if (activeOrder?.uid && !latest) {
      toast.error("This bill is no longer available. Refresh the table before settling.");
      return false;
    }
    if (latest && latest.status !== "held") {
      toast.error(`${billLabel(latest)} was already ${latest.status === "settled" ? "settled" : "voided"} on another device`);
      return false;
    }
    const latestKots = latest?.id === undefined
      ? storedKots
      : await kotsForOrder(latest.id, latest.uid);
    const rawSubmitted = latestKots.length
      ? submittedQuantitiesFromKots(latestKots)
      : latest?.kotSubmittedQty ?? submitted;
    const effectiveSubmitted = latestKots.length
      ? subtractSettledQuantities(rawSubmitted, latest?.kotSettledQty ?? {})
      : rawSubmitted;
    if (unsentKitchenLines(lines, effectiveSubmitted).length || cancelledKitchenLines(lines, effectiveSubmitted, latest?.lines ?? activeOrder?.lines).length) {
      toast.error("Send the kitchen ticket before settling this bill");
      return false;
    }
    return latest;
  }, [activeOrder, customer, guestCount, lines, orderType, storedKots, submitted, tableId]);

  const settle = useCallback(async (
    payment: PaymentMode | Payment[],
    closedBy?: string,
    options: { autoKot?: boolean; onKots?: (kots: Kot[]) => void; roundTo?: { seen: number; pay: number } } = {},
  ): Promise<Order | null> => {
    if (!lines.length) return null;
    if (Array.isArray(payment) && giftPaymentProblem(payment)) { toast.error(giftPaymentProblem(payment)); return null; }
    const detailsError = guestDetailsError(customer, guestCount, activeOrder?.stay ? undefined : await tableCapacityOf(tableId), orderType);
    if (detailsError) { toast.error(detailsError); return null; }
    // A cancel waiting for the admin's approval must be sent (or put back) before settling,
    // even with auto-KOT: settling would otherwise send it without the code.
    if (pendingCancelLines.length) { toast.error("Send the cancel with the admin code first, or put the items back."); return null; }
    let latest: Order | null;
    let billLines = lines;
    const unsent = pendingKitchenLines.length > 0;
    if (unsent && options.autoKot) {
      // Quick-service flow: send what's left to the kitchen, then settle the bill it produced.
      const sent = await sendKitchenWithOrder();
      if (!sent || sent.order.status !== "held") return null;
      options.onKots?.(sent.kots);
      latest = sent.order;
      billLines = sent.order.lines;
    } else {
      const checked = await checkStillOpen();
      if (checked === false) return null;
      latest = checked;
    }
    let t = computeTotals(billLines, discountPct, serviceChargePct, tax);
    if (options.roundTo) {
      const rounded = withManualRoundOff(t, options.roundTo.seen, options.roundTo.pay);
      if (typeof rounded === "string") { toast.error(rounded); return null; }
      t = rounded;
    }
    const payments = settledPayments(Array.isArray(payment) ? payment : [{ mode: payment, amount: t.total }], t.total);
    const noDiscount = pluxeeProblem(payments, t.discountAmt);
    if (noDiscount) { toast.error(noDiscount); return null; }
    const received = payments.reduce((sum, p) => sum + p.amount, 0);
    if (received + 0.01 < t.total) {
      // Another device added to this table after payment was entered: never record a short payment.
      toast.error(`This bill is now ${t.total.toLocaleString("en-IN")}. Take payment again.`);
      return null;
    }
    const newOrderUid = latest?.uid ?? newUid();
    const order: Order = withCustomerId({
      ...(latest ?? ({} as Order)),
      uid: newOrderUid,
      billNo: latest?.billNo ?? "",
      numberRequestId: latest?.numberRequestId,
      orderType, tableId: tableId ?? latest?.tableId, tableLabel: latest?.tableLabel ?? await tableLabelOf(tableId), lines: billLines, subtotal: t.subtotal, discountPct, discountAmt: t.discountAmt,
      serviceChargePct, serviceCharge: t.serviceCharge, cgst: t.cgst, sgst: t.sgst, roundOff: t.roundOff, total: t.total,
      taxable: t.taxable, vatTaxable: t.vatTaxable, vat: t.vat, tax,
      payments, status: "settled", settledAt: Date.now(), settledDeviceId: await getDeviceId(), ...(user?.id ? { cloudUserId: user.id } : {}), createdAt: latest?.createdAt ?? Date.now(), synced: false,
      tableSection: latest?.tableSection ?? (tableId ? (await getDb().restTables.get(tableId))?.section : undefined),
      customer, guestCount, reservationId: latest?.reservationId ?? reservationId,
      ...(closedBy ? { closedBy } : {}),
      ...(currentSettleApproval() ? { settleApproval: currentSettleApproval() } : {}),
      ...approvalStamp(),
    });
    clearSettleApproval();
    const valueProblem = settledValueProblem(t);
    if (valueProblem) { toast.error(valueProblem); return null; }
    const giftProblem = await giftCardCheckBeforeNumbering(payments, user?.restaurantId);
    if (giftProblem) { toast.error(giftProblem); return null; }
    let numbered: Order;
    try {
      numbered = await withBillNumber(order);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't get a bill number. Check the internet and try again.");
      return null;
    }
    Object.assign(order, numbered);
    if (payments.some(p => p.mode === 'gift_card')) {
      try { await commitGiftCardBill(order, user?.restaurantId); }
      catch (e) { toast.error(e instanceof Error ? e.message : 'Gift card payment could not be confirmed'); return null; }
    }
    const db = getDb();
    const id = order.id ? await db.orders.put(order) : Number(await db.orders.add(order));
    order.id = id;
    // Queue the settled bill at once, so a later step failing can never leave it unsynced.
    await markDirty(["order", order.uid ?? ""]);
    const ticketChanges = await stampKotsWithBillNo(order);
    await applyLocalStockSale(billLines, { orderUid: order.uid ?? "", billNo: order.billNo, by: closedBy });
    await rememberCustomer(order.customer);
    await finishTable([["order", order.uid ?? ""], ...ticketChanges]);
    toast.success(`Bill ${order.billNo} settled`);
    return order;
  }, [checkStillOpen, customer, guestCount, discountPct, finishTable, lines, orderType, pendingCancelLines, pendingKitchenLines, reservationId, sendKitchenWithOrder, serviceChargePct, tableId, tax, user?.restaurantId, user?.id]);

  /**
   * Settle part of a running bill now (guests paying separately). The chosen
   * quantities become their own settled bill; the rest stays on the table.
   */
  const settlePart = useCallback(async (quantities: Record<string, number>, payment: Payment[], closedBy?: string, roundTo?: { seen: number; pay: number }): Promise<Order | null> => {
    if (payment.some(p => p.mode === 'gift_card')) { toast.error('Use Whole bill with a gift card; the remaining amount can be paid by Cash, UPI or Card'); return null; }
    if (pendingCancelLines.length) { toast.error("Send the cancel with the admin code first, or put the items back."); return null; }
    const latest = await checkStillOpen();
    if (latest === false) return null;
    if (!latest) { toast.error("This running bill is no longer available. Refresh the table before splitting payment."); return null; }
    const { split, remaining } = splitLines(lines, quantities);
    if (!split.length) { toast.error("Choose at least one item to split off"); return null; }
    if (!remaining.length) return settle(payment, closedBy, roundTo ? { roundTo } : {});

    const db = getDb();
    const latestKots = latest.id === undefined ? [] : await kotsForOrder(latest.id, latest.uid);
    const latestRawSubmitted = latestKots.length ? submittedQuantitiesFromKots(latestKots) : undefined;
    const now = Date.now();
    let t = computeTotals(split, discountPct, serviceChargePct, tax);
    if (roundTo) {
      const rounded = withManualRoundOff(t, roundTo.seen, roundTo.pay);
      if (typeof rounded === "string") { toast.error(rounded); return null; }
      t = rounded;
    }
    const valueProblem = settledValueProblem(t);
    const partProblem = valueProblem ?? pluxeeProblem(payment, t.discountAmt);
    if (partProblem) { toast.error(partProblem); return null; }
    const label = latest?.tableLabel ?? await tableLabelOf(tableId);
    const partUid = newUid();
    const part: Order = withCustomerId({
      uid: partUid, billNo: await newBillNumber(partUid), numberRequestId: await allocatedNumberRequestId("POS", partUid), orderType, tableId: tableId ?? latest.tableId, tableLabel: label, lines: split,
      subtotal: t.subtotal, discountPct, discountAmt: t.discountAmt, serviceChargePct, serviceCharge: t.serviceCharge,
      cgst: t.cgst, sgst: t.sgst, roundOff: t.roundOff, total: t.total, payments: settledPayments(payment, t.total),
      taxable: t.taxable, vatTaxable: t.vatTaxable, vat: t.vat, tax,
      status: "settled", settledAt: now, settledDeviceId: await getDeviceId(), ...(user?.id ? { cloudUserId: user.id } : {}), tableSection: latest?.tableSection ?? (tableId ? (await getDb().restTables.get(tableId))?.section : undefined), createdAt: now, synced: false,
      kotSubmittedQty: Object.fromEntries(split.map((l) => [l.itemId, l.qty])),
      customer, guestCount,
      ...(closedBy ? { closedBy } : {}),
      ...(latest.uid ? { splitOf: latest.uid } : {}),
      ...(currentSettleApproval() ? { settleApproval: currentSettleApproval() } : {}),
      ...approvalStamp(),
    });
    part.id = Number(await db.orders.add(part));
    const changes: [RecordKind, string][] = [["order", part.uid ?? ""]];

    const rest = computeTotals(remaining, discountPct, serviceChargePct, tax);
    if (latest?.id !== undefined) {
      const effectiveSent = latestRawSubmitted
        ? subtractSettledQuantities(latestRawSubmitted, latest.kotSettledQty ?? {})
        : { ...(latest.kotSubmittedQty ?? {}) };
      const sent: Record<string, number> = { ...effectiveSent };
      const kotSettledQty: Record<string, number> = { ...(latest.kotSettledQty ?? {}) };
      for (const line of split) {
        const previouslySent = Math.max(0, sent[line.itemId] ?? 0);
        const allocatedFromKitchen = Math.min(previouslySent, line.qty);
        if (allocatedFromKitchen > 0) kotSettledQty[line.itemId] = (kotSettledQty[line.itemId] ?? 0) + allocatedFromKitchen;
        const stillSent = previouslySent - line.qty;
        if (stillSent > 0) sent[line.itemId] = stillSent;
        else delete sent[line.itemId];
      }
      const updated: Order = { ...latest, ...approvalStamp(), lines: remaining, kotSubmittedQty: sent, kotSettledQty, subtotal: rest.subtotal, discountAmt: rest.discountAmt,
        serviceCharge: rest.serviceCharge, taxable: rest.taxable, vatTaxable: rest.vatTaxable, vat: rest.vat, cgst: rest.cgst, sgst: rest.sgst, roundOff: rest.roundOff, total: rest.total, synced: false };
      await db.orders.put(updated);
      setActiveOrder(updated);
      if (updated.uid) changes.push(["order", updated.uid]);
    }
    if (tableId) {
      await db.restTables.update(tableId, { runningTotal: rest.total });
      changes.push(["table", tableId]);
    }
    await markDirty(...changes);
    await applyLocalStockSale(split, { orderUid: part.uid ?? "", billNo: part.billNo, by: closedBy });
    await rememberCustomer(part.customer);
    setLines(remaining);
    toast.success(`Bill ${part.billNo} settled; the rest stays on the table`);
    return part;
  }, [checkStillOpen, pendingCancelLines, customer, guestCount, discountPct, lines, orderType, serviceChargePct, settle, tableId, tax, user?.id]);

  /** Cancel a running order (nothing was paid). Kept as a void bill with the reason. */
  const cancelOrder = useCallback(async (reason: string, closedBy?: string) => {
    const latest = activeOrder?.uid ? await orderByUid(activeOrder.uid) : null;
    const changes: [RecordKind, string][] = [];
    if (latest?.id !== undefined && latest.status === "held") {
      const db = getDb();
      const id = latest.id;
      await db.transaction("rw", db.orders, db.meta, async () => {
        await db.orders.update(id, { status: "void", cancelledAt: Date.now(), voidReason: reason, synced: false, ...(closedBy ? { closedBy } : {}) });
        if (user?.restaurantId) await queueBillBookingCancellation(user.restaurantId, { ...latest, status: "void" });
      });
      if (latest.uid) changes.push(["order", latest.uid]);
    }
    await finishTable(changes);
    toast.success(latest ? `${hasBillNumber(latest) ? `Bill ${latest.billNo}` : "Running bill"} cancelled` : "Bill cleared");
  }, [activeOrder, finishTable, user?.restaurantId]);

  return {
    lines, orderType, setOrderType: changeOrderType, tableId, setTableId, discountPct, setDiscountPct, tax,
    roomGuest, serviceChargePct, setServiceChargePct, customer, setCustomer, guestCount, setGuestCount, addItem, setQty, setNote, clear, totals,
    settle, settlePart, cancelOrder, sendKitchen, pendingKitchenLines, pendingCancelLines, cancelSince, activeOrder, openOrder, restoreLine,
    hold, takeOver,
  };
}
