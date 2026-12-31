import { useEffect, useRef, useState } from "react";
import { Minus, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { formatINR } from "@/lib/billing";
import { PAYMENT_MODES, roundOffOffer } from "@/lib/payment-logic";
import { AMEND_MODES, EDIT_ORDER_TYPES, REASON_MAX, amendDeadline, amendTotals, amendedBill, canEditItems, itemChangeText, itemEditDeadline, paymentsText, sameItems } from "@/lib/bill-amend-logic";
import { saveAmendment } from "@/lib/bill-amend";
import { buildLine } from "@/lib/menu-logic";
import { shortCode } from "@/lib/bill-view-logic";
import { getDb } from "@/lib/db";
import type { CartLine, MenuItem, Order, OrderType, PaymentMode } from "@/lib/types";
import { Dialog, DialogContent } from "./ui/dialog";
import { ItemOptions } from "./ItemOptions";
import { useLiveQuery } from "dexie-react-hooks";

const label = (m: PaymentMode) => PAYMENT_MODES.find((p) => p.v === m)?.l ?? m;
const when = (ms: number) => new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const field = "rounded-lg border border-input bg-card px-3 py-2 text-sm";

const typeLabel = (v: OrderType | undefined) => EDIT_ORDER_TYPES.find((t) => t.v === v)?.l ?? v ?? "";

/** Earlier corrections on a bill, newest last. */
export function AmendmentHistory({ order }: { order: Order }) {
  if (!order.amendments?.length) return null;
  return (
    <ul aria-label="Corrections" className="mb-3 space-y-2 text-xs">
      {order.amendments.map((a, i) => (
        <li key={i} className="rounded-lg border border-border p-2">
          <div className="font-semibold">Corrected {when(a.at)} by {a.by}</div>
          <div className="text-muted-foreground">“{a.reason}”</div>
          <div className="mt-1 tabular-nums">{paymentsText(a.from.payments, label)} ({formatINR(a.from.total, 0)}) → {paymentsText(a.to.payments, label)} ({formatINR(a.to.total, 0)})</div>
          {a.from.lines && a.to.lines ? <div className="mt-0.5">{[itemChangeText(a.from.lines, a.to.lines), a.from.orderType !== a.to.orderType ? `${typeLabel(a.from.orderType)} → ${typeLabel(a.to.orderType)}` : ""].filter(Boolean).join("; ").replace(/^./, (c) => c.toUpperCase())}</div> : null}
        </li>
      ))}
    </ul>
  );
}

/**
 * Admin correction of a settled bill's payments, discount and round-off.
 * For 45 minutes after settling the items and order type can be changed too.
 * The bill number and settlement time stay as they were.
 */
export function AmendBillForm({ order, by, onDone }: { order: Order; by: string; onDone: () => void }) {
  const [discount, setDiscount] = useState(String(order.discountPct ?? 0));
  const pct = Number(discount);
  const [lines, setLines] = useState<CartLine[]>(order.lines);
  const [orderType, setOrderType] = useState<OrderType>(order.orderType);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(t); }, []);
  const itemsOpen = canEditItems(order, now);
  const itemsEdited = !sameItems(order.lines, lines);
  const fresh = amendTotals(order, Number.isFinite(pct) ? Math.min(100, Math.max(0, pct)) : 0, lines);
  const [rows, setRows] = useState<{ mode: PaymentMode; amount: string }[]>(
    order.payments.length ? order.payments.map((p) => ({ mode: p.mode, amount: String(p.amount) })) : [{ mode: "cash", amount: "" }],
  );
  const [payTotal, setPayTotal] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const paymentTouched = useRef(false);
  useEffect(() => {
    setPayTotal(null);
    // One payment on the bill: it follows the new total until the admin types an amount.
    if (itemsEdited && !paymentTouched.current) setRows((r) => (r.length === 1 ? [{ ...r[0]!, amount: fresh.total > 0 ? String(fresh.total) : "" }] : r));
  }, [fresh.total, itemsEdited]);

  const payments = rows.map((r) => ({ mode: r.mode, amount: Number(r.amount) || 0 }));
  const offer = payTotal === null ? roundOffOffer(payments, fresh.total, fresh.roundOff) : null;
  const total = payTotal ?? fresh.total;
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  const diff = Math.round((paid - total) * 100) / 100;
  const editRows = (next: typeof rows) => { paymentTouched.current = true; setPayTotal(null); setRows(next); };
  const deadline = amendDeadline(order);

  const save = async () => {
    const result = amendedBill(order, { discountPct: pct, payments, payTotal, reason, lines, orderType }, by, true, Date.now());
    if (typeof result === "string") { toast.error(result); return; }
    setBusy(true);
    try {
      await saveAmendment(result);
      toast.success(`${order.billNo} corrected`);
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the correction");
    } finally { setBusy(false); }
  };

  return (
    <section aria-label={`Correct ${order.billNo}`} className="mb-3 space-y-3 rounded-lg border border-primary/60 p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-semibold">{itemsOpen ? "Edit bill" : "Correct payment"}</div>
          <div className="text-xs text-muted-foreground">{itemsOpen ? `Items and order type until ${when(itemEditDeadline(order)!)}. ` : "Items can be changed only for 45 minutes after settling. "}{deadline ? `Payment and discount until ${when(deadline)}. ` : ""}The bill number stays the same.</div>
        </div>
        <Button variant="ghost" size="icon" aria-label="Cancel correction" onClick={onDone}><X className="size-4" /></Button>
      </div>

      {itemsOpen || itemsEdited || orderType !== order.orderType ? (
        <>
          <label className="flex items-center justify-between gap-3">
            <span>Order type</span>
            <select aria-label="Order type" className={`${field} w-36`} value={orderType} disabled={!itemsOpen} onChange={(e) => setOrderType(e.target.value as OrderType)}>
              {EDIT_ORDER_TYPES.some((t) => t.v === order.orderType) ? null : <option value={order.orderType}>{order.orderType}</option>}
              {EDIT_ORDER_TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}
            </select>
          </label>
          <EditItems lines={lines} orderType={orderType} onChange={setLines} disabled={!itemsOpen} />
        </>
      ) : null}

      <label className="flex items-center justify-between gap-3">
        <span>Discount %</span>
        <input aria-label="Discount %" inputMode="decimal" className={`${field} w-24 text-right`} value={discount} onChange={(e) => setDiscount(e.target.value)} />
      </label>

      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="flex gap-2">
            <select aria-label="Payment mode" className={`${field} w-32 shrink-0`} value={r.mode} onChange={(e) => editRows(rows.map((x, j) => j === i ? { ...x, mode: e.target.value as PaymentMode } : x))}>
              {AMEND_MODES.map((m) => <option key={m} value={m}>{label(m)}</option>)}
            </select>
            <input aria-label="Amount" inputMode="decimal" className={`${field} min-w-0 flex-1 text-right tabular-nums`} value={r.amount} placeholder="0" onChange={(e) => editRows(rows.map((x, j) => j === i ? { ...x, amount: e.target.value } : x))} />
            <Button variant="ghost" size="icon" aria-label="Remove payment" onClick={() => editRows(rows.filter((_, j) => j !== i))}><X className="size-4" /></Button>
          </div>
        ))}
        <div className="flex flex-wrap gap-1">
          <Button type="button" variant="ghost" size="sm" className="h-auto min-h-8 whitespace-normal" onClick={() => editRows([...rows, { mode: rows.some((x) => x.mode === "cash") ? "upi" : "cash", amount: diff < 0 ? String(-diff) : "" }])}><Plus />Add payment</Button>
          {offer ? <Button type="button" variant="outline" size="sm" className="h-auto min-h-8 whitespace-normal text-left" onClick={() => setPayTotal(offer.payTotal)}>Round off {offer.adjust > 0 ? "+" : "−"}{formatINR(Math.abs(offer.adjust))} · bill {formatINR(offer.payTotal)}</Button> : null}
        </div>
      </div>

      <div className="space-y-1 rounded-lg bg-secondary p-3">
        <div className="flex justify-between text-muted-foreground"><span>Was</span><span className="tabular-nums">{formatINR(order.total)} · {paymentsText(order.payments, label)}</span></div>
        {payTotal !== null ? <div className="flex justify-between text-muted-foreground"><span>Round off <button type="button" className="inline-control ml-1 inline-flex items-center underline pointer-coarse:min-h-11 pointer-coarse:px-2" onClick={() => setPayTotal(null)}>Undo</button></span><span>{payTotal - fresh.total < 0 ? "−" : "+"}{formatINR(Math.abs(payTotal - fresh.total))}</span></div> : null}
        {itemsEdited ? <div className="text-muted-foreground">{itemChangeText(order.lines, lines).replace(/^./, (c) => c.toUpperCase())}</div> : null}
        <div className="flex justify-between font-semibold"><span>New bill</span><span className="tabular-nums">{formatINR(total)}</span></div>
        {itemsEdited && total !== order.total ? <div className="flex justify-between font-semibold"><span>{total > order.total ? "Collect from the guest" : "Give back to the guest"}</span><span className="tabular-nums">{formatINR(Math.abs(total - order.total))}</span></div> : null}
        <div className="flex justify-between"><span>Payments</span><span className="tabular-nums">{formatINR(paid)}</span></div>
        {diff !== 0 ? <div className="flex justify-between font-semibold text-destructive"><span>{diff < 0 ? "Short" : "Over"}</span><span className="tabular-nums">{formatINR(Math.abs(diff))}</span></div> : null}
      </div>

      <label className="block">
        <span className="mb-1 block">Reason <span className="text-muted-foreground">(required)</span></span>
        <textarea aria-label="Reason" maxLength={REASON_MAX} rows={2} className={`${field} w-full`} value={reason} placeholder="e.g. Guest paid by GPay, settled as cash by mistake" onChange={(e) => setReason(e.target.value)} />
      </label>

      <Button className="w-full" disabled={busy || diff !== 0 || !lines.length || reason.trim().length < 3} onClick={() => void save()}>
        {busy ? "Saving…" : `Save correction · ${formatINR(total)}`}
      </Button>
    </section>
  );
}

/** The bill's items: change quantities, remove a dish, or add one from the menu at today's price. */
function EditItems({ lines, orderType, onChange, disabled }: { lines: CartLine[]; orderType: OrderType; onChange: (next: CartLine[]) => void; disabled: boolean }) {
  const [find, setFind] = useState("");
  const [choosing, setChoosing] = useState<MenuItem | null>(null);
  const menu = useLiveQuery(() => getDb().menu.toArray(), [], [] as MenuItem[]);
  const q = find.trim().toLowerCase();
  const found = q.length < 2 ? [] : menu.filter((m) => m.name.toLowerCase().includes(q) || shortCode(m.name).toLowerCase() === q).slice(0, 6);
  const setQty = (i: number, qty: number) => onChange(qty <= 0 ? lines.filter((_, j) => j !== i) : lines.map((l, j) => (j === i ? { ...l, qty } : l)));
  const add = (line: CartLine) => {
    // A dish sold at another price earlier keeps its own line: its price on this bill never changes.
    const i = lines.findIndex((l) => l.itemId === line.itemId && l.price === line.price);
    onChange(i >= 0 ? lines.map((l, j) => (j === i ? { ...l, qty: l.qty + line.qty } : l)) : [...lines, line]);
    setFind(""); setChoosing(null);
  };
  const pick = (item: MenuItem) => (item.variants?.length || item.addons?.length ? setChoosing(item) : add(buildLine(item, orderType)));
  return (
    <fieldset disabled={disabled} className="space-y-2">
      <legend className="mb-1">Items</legend>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {lines.map((l, i) => (
          <li key={`${l.itemId}|${l.price}`} className="flex items-center gap-2 px-3 py-1.5">
            <span className="min-w-0 flex-1 break-words">{l.name}<span className="block text-xs text-muted-foreground tabular-nums">{formatINR(l.price, 0)} each</span></span>
            <button type="button" aria-label={l.qty > 1 ? `One fewer ${l.name}` : `Remove ${l.name}`} className="grid size-9 place-items-center rounded-lg border border-input" onClick={() => setQty(i, l.qty - 1)}>{l.qty > 1 ? <Minus className="size-4" /> : <X className="size-4" />}</button>
            <span className="w-6 text-center font-semibold tabular-nums">{l.qty}</span>
            <button type="button" aria-label={`One more ${l.name}`} className="grid size-9 place-items-center rounded-lg border border-input" onClick={() => setQty(i, l.qty + 1)}><Plus className="size-4" /></button>
            <span className="w-16 text-right tabular-nums">{formatINR(l.price * l.qty, 0)}</span>
          </li>
        ))}
        {!lines.length ? <li className="px-3 py-2 text-destructive">Keep at least one item. To remove the whole bill, cancel it instead.</li> : null}
      </ul>
      <input aria-label="Add an item" className={`${field} w-full`} value={find} placeholder="Add an item: type its name or code" onChange={(e) => setFind(e.target.value)} />
      {found.length ? (
        <ul aria-label="Matching items" className="divide-y divide-border rounded-lg border border-border">
          {found.map((m) => <li key={m.id}><button type="button" className="flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left hover:bg-secondary" onClick={() => pick(m)}><span>{m.name}</span><span className="text-muted-foreground">{m.variants?.length ? "Choose portion" : formatINR(buildLine(m, orderType).price, 0)}</span></button></li>)}
        </ul>
      ) : q.length >= 2 ? <p className="text-xs text-muted-foreground">Nothing on the menu matches “{find.trim()}”.</p> : null}
      <p className="text-xs text-muted-foreground">Adding an item here doesn't send it to the kitchen.</p>
      <Dialog open={!!choosing} onOpenChange={(o) => { if (!o) setChoosing(null); }}>
        <DialogContent className="max-w-sm">{choosing ? <ItemOptions key={choosing.id} item={choosing} orderType={orderType} onAdd={(v, a) => add(buildLine(choosing, orderType, v, a))} /> : null}</DialogContent>
      </Dialog>
    </fieldset>
  );
}
