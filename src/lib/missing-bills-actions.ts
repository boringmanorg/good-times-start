import { getDb, getSettings, markDirty } from "./db";
import { computeTotals } from "./billing";
import { taxOptionsFor } from "./billing-config";
import { linesFromTickets, type MissingBill } from "./missing-bills";
import type { Order } from "./types";

/**
 * Put a bill the cloud never got back together on this admin device from its kitchen tickets, under
 * the same bill id and number, and upload it under the admin's login (owner, 21 Dec 2026: Table D2
 * stayed on the Billdesk for 10 days). Guest details and discounts were not on the tickets: the
 * admin adds them on the bill. If the counter's own copy arrives later it meets this one by id.
 */
export async function rebuildMissingBill(m: MissingBill): Promise<Order | null> {
  const db = getDb();
  if (await db.orders.where("uid").equals(m.orderUid).first()) return null; // arrived meanwhile
  const [tickets, menu, settings] = await Promise.all([
    db.kots.filter((k) => k.orderUid === m.orderUid).toArray(),
    db.menu.toArray(),
    getSettings(),
  ]);
  if (!tickets.length) return null;
  const first = tickets.reduce((a, b) => (b.createdAt < a.createdAt ? b : a));
  const orderType = first.orderType ?? "dine-in";
  const { lines, sent } = linesFromTickets(tickets, menu, orderType);
  if (!lines.length) return null;
  const table = first.tableId ? await db.restTables.get(first.tableId) : await db.restTables.filter((t) => t.label === first.tableLabel).first();
  const tax = taxOptionsFor(settings, orderType);
  const t = computeTotals(lines, 0, 0, tax);
  const order: Order = {
    uid: m.orderUid,
    billNo: first.billNo,
    orderType,
    ...(table ? { tableId: table.id, tableLabel: table.label, tableSection: table.section } : first.tableLabel ? { tableLabel: first.tableLabel } : {}),
    lines,
    subtotal: t.subtotal, discountPct: 0, discountAmt: t.discountAmt, serviceChargePct: 0, serviceCharge: t.serviceCharge,
    cgst: t.cgst, sgst: t.sgst, roundOff: t.roundOff, total: t.total, taxable: t.taxable, vatTaxable: t.vatTaxable, vat: t.vat, tax,
    payments: [], status: "held", createdAt: first.createdAt, synced: false,
    kotSubmittedQty: sent,
  };
  const id = Number(await db.orders.add(order));
  for (const k of tickets) if (k.id !== undefined && k.orderId !== id) await db.kots.update(k.id, { orderId: id });
  const changes: [Parameters<typeof markDirty>[0][0], string][] = [["order", m.orderUid]];
  if (table && table.status !== "occupied" && table.status !== "billed") {
    await db.restTables.put({ ...table, status: "occupied", runningTotal: t.total, since: first.createdAt });
    changes.push(["table", table.id]);
  }
  await markDirty(...changes);
  return { ...order, id };
}
