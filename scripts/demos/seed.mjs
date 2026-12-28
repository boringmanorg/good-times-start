/** Bills and kitchen tickets for the made-up outlets, worked out by the app's own billing code (built by record.mjs). */
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
const { computeTotals } = await import(pathToFileURL(process.env.DEMO_BILLING).href);

/** Bill lines from the outlet's own menu: [dish, qty, portion?]. */
export const lines = (menu, picks) => picks.map(([id, qty, variant]) => {
  const m = menu.find((x) => x.id === id); const v = variant ? m.variants.find((x) => x.id === variant) : m.variants?.[0];
  return { itemId: v ? `${id}|${v.id}` : id, menuItemId: id, ...(v ? { variant: v.name } : {}), name: v ? `${m.name} (${v.name})` : m.name, price: v?.price ?? m.price, qty, veg: m.veg, gstRate: m.vatRate ? 0 : m.gstRate, ...(m.vatRate ? { vatRate: m.vatRate } : {}), station: m.station };
});

export function order({ no, type, table, lines: ls, at, status = "settled", mode = "upi", customer, source, qrNo, split }) {
  const t = computeTotals(ls, 0, 0, { inclusive: false, exempt: false, roundToRupee: true });
  const uid = randomUUID(); const sent = Object.fromEntries(ls.map((l) => [l.itemId, l.qty]));
  return { uid, billNo: no ? `POS/${String(no).padStart(4, "0")}` : "", orderType: type, ...(table ? { tableId: table[0], tableLabel: table[1], tableSection: table[2] } : {}), lines: ls, ...t, discountPct: 0, payments: status === "settled" ? (split ?? [{ mode, amount: t.total }]) : [], status, createdAt: at, ...(status === "settled" ? { settledAt: at + 25 * 60e3, closedBy: "Counter" } : {}), kotSubmittedQty: sent, tax: { inclusive: false, exempt: false, roundToRupee: true }, synced: true, ...(customer ? { customer, customerId: customer.phone, guestCount: 2 } : {}), ...(source ? { source } : {}), ...(qrNo ? { qrNo } : {}) };
}

export const kot = (o, no) => [...new Set(o.lines.map((l) => l.station))].map((station) => ({ uid: randomUUID(), submissionId: o.uid, kotNo: `KOT/${String(no).padStart(4, "0")}`, orderId: 0, orderUid: o.uid, billNo: o.billNo, station, kind: "order", tableId: o.tableId, tableLabel: o.tableLabel, tableSection: o.tableSection, orderType: o.orderType, lines: o.lines.filter((l) => l.station === station).map((l) => ({ itemId: l.itemId, name: l.name, qty: l.qty })), status: "new", createdAt: o.createdAt }));

/** A believable trading history: the last `days` days, busier at weekends, always the same for the same outlet. */
export function spread({ from, count, now, menu, type = "dine-in", types, mix, days = 1, open = 8, close = 13 }) {
  let s = from * 7919; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const out = []; let no = from;
  const midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
  for (let d = days - 1; d >= 0; d -= 1) {
    const dow = new Date(midnight.getTime() - d * 864e5).getDay(); const n = Math.round(count * (dow === 0 || dow === 6 ? 1.35 : 0.9 + rnd() * 0.2));
    const times = Array.from({ length: n }, () => midnight.getTime() - d * 864e5 + (open + rnd() * (close - open)) * 36e5).sort((a, b) => a - b);
    for (const at of times) {
      if (at + 26 * 60e3 > now) continue;
      const k = 1 + Math.floor(rnd() * 3); const picks = []; for (let i = 0; i < k; i += 1) { const p = mix[Math.floor(rnd() * mix.length)]; if (!picks.some((x) => x[0] === p[0])) picks.push(p); }
      const r = rnd(); out.push(order({ no: no++, type: types ? types[Math.floor(rnd() * types.length)] : type, lines: lines(menu, picks), at, mode: r < 0.62 ? "upi" : r < 0.88 ? "cash" : "card" }));
    }
  }
  return out;
}
