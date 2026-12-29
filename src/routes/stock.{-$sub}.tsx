import { PayablesPanel } from "@/components/PayablesPanel";
import { creditState, owedBills, vendorPayables } from "@/lib/ledger-logic";
import { featureOn } from "@/lib/plans";
import { useEntitlements } from "@/lib/use-entitlements";
import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { toast } from "sonner";
import { Check, ChevronRight, Clock, Download, Pencil, Plus, Search, Trash2, Undo2, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { getDb } from "@/lib/db";
import { useStaff } from "@/lib/staff";
import { formatINR } from "@/lib/billing";
import { newUid } from "@/lib/sync-core";
import { STOCK_UNITS, formatQty, purchaseTotal } from "@/lib/stock-logic";
import { decidePurchase, deleteMaterial, deletePurchase, deleteSupplier, recordStockEntry, updatePurchase, saveMaterial, saveSupplier, updateMaterial } from "@/lib/stock-actions";
import { approvalStatus, billMatches, billsByDay, canRequestReturn, canReturnPurchase, correctedPurchaseAt, entriesBetween, itemPurchaseLines, itemTotals, purchaseReturnDeadline, purchaseTime, remainingPurchaseQty, spendSummary, supplierHistories } from "@/lib/purchase-logic";
import { gstinError } from "@/lib/validation";
import { downloadXlsx } from "@/lib/xlsx";
import { dayKey } from "@/lib/report-logic";
import type { Material, StockEntry, StockUnit, Supplier } from "@/lib/types";
import { Dropdown } from "@/components/Dropdown";
import { Segmented } from "@/components/Segmented";
import { inPeriod, monthPeriod, type MonthPick } from "@/lib/periods";
import { ConfirmButton } from "@/components/ConfirmButton";
import { cn } from "@/lib/utils";
import { PurchaseSpendDashboard } from "@/components/PurchaseSpendDashboard";
import { PurchasePayments, type PayRow } from "@/components/PurchasePayments";
import { PurchaseItemsList } from "@/components/PurchaseItemsList";
import { PurchaseBillCard } from "@/components/PurchaseBillCard";
import { paymentText, purchasePayProblem } from "@/lib/purchase-pay-logic";
import { can } from "@/lib/permissions";
import { SILENT_PARAMS } from "@/lib/silent-route";

export const Route = createFileRoute("/stock/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => ({
    meta: [
      { title: "Purchase — XTSY POS" },
      { name: "description", content: "Purchase items, supplier invoices, returns and purchase history across your devices." }, { property: "og:title", content: "Purchase — XTSY POS" }, { property: "og:description", content: "Purchase items, supplier invoices, returns and purchase history across your devices." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },],
  }),
  component: StockPage,
});

const inputClass = "mt-1 w-full rounded-lg border border-input bg-card px-3 py-2.5 text-sm";
type Tab = "spend" | "items" | "purchases" | "payables" | "suppliers";
/** The purchase's time for exports, or blank when only its date is known. */
const purchaseClock = (e: StockEntry) => { const t = purchaseTime(e); return t === null ? "" : new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }); };

function num(raw: string): number | null {
  const value = Number(raw.trim());
  return raw.trim() !== "" && Number.isFinite(value) ? value : null;
}
function MaterialForm({ material, onDone }: { material?: Material; onDone: () => void }) {
  const [name, setName] = useState(material?.name ?? "");
  const [unit, setUnit] = useState<StockUnit>(material?.unit ?? "kg");
  const [price, setPrice] = useState(material?.costPerUnit !== undefined ? String(material.costPerUnit) : "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    try {
      const costPerUnit = num(price);
      if (costPerUnit === null || costPerUnit < 0) throw new Error("Enter a standard unit price, 0 or more.");
      if (material) { await updateMaterial({ ...material, name: name.trim(), costPerUnit }); toast.success(`${name.trim()} updated`); }
      else { await saveMaterial({ id: newUid(), name: name.trim(), unit, costPerUnit, lowStockLevel: 0 }); toast.success("Item added"); }
      onDone();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save item"); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!material) return;
    try { await deleteMaterial(material.id); toast.success(`${material.name} deleted`); onDone(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not delete item"); }
  };
  return <form className="space-y-4" onSubmit={(e) => void submit(e)}>
    <label className="block text-sm font-medium">Item name<input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={inputClass}/></label>
    <div className="grid grid-cols-2 gap-3">
      {material ? <div className="text-sm font-medium">Unit<p className="mt-1 rounded-lg border border-border bg-secondary px-3 py-2.5 text-sm">{STOCK_UNITS.find((u) => u.v === material.unit)?.l ?? material.unit}</p>
        <span className="mt-1 block text-xs font-normal text-muted-foreground">Set when the item was added.</span></div>
        : <label className="block text-sm font-medium">Unit<Dropdown ariaLabel="Unit" className="mt-1" value={unit} onChange={setUnit} options={STOCK_UNITS.map((u) => ({ value: u.v, label: u.l }))}/>
          <span className="mt-1 block text-xs font-normal text-muted-foreground">Can't be changed later.</span></label>}
      <label className="block text-sm font-medium">Standard price / {material?.unit ?? unit}<input required aria-label="Standard price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} className={inputClass}/></label>
    </div>
    {material ? <p className="text-xs text-muted-foreground">Saved purchase bills keep the name, quantity and price they were recorded with.</p> : null}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" disabled={busy}>{material ? "Save changes" : "Add item"}</Button>
      <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
      {material ? <ConfirmButton id={`delete-material-${material.id}`} className={cn(buttonVariants({ variant: "ghost" }), "ml-auto text-destructive hover:text-destructive")} armedClassName="!bg-destructive !text-destructive-foreground"
        onConfirm={remove} confirm={<><Trash2 />Tap again to delete</>}><Trash2 />Delete item</ConfirmButton> : null}
    </div>
  </form>;
}

function Kpi({ label, value, note, tone }: { label: string; value: string; note: string; tone?: "warn" | undefined }) {
  return <div className={cn("rounded-2xl border bg-card p-3 sm:p-4", tone === "warn" ? "border-gold/60" : "border-border")}>
    <p className="text-xs text-muted-foreground">{label}</p>
    <p className={cn("mt-1 text-lg font-bold tabular-nums sm:text-xl", tone === "warn" && "text-warning")}>{value}</p>
    <p className="text-xs text-muted-foreground">{note}</p>
  </div>;
}

/** Waiting / approved / rejected badge for purchases and returns the bill desk recorded. */
function ApprovalChip({ entry }: { entry: StockEntry }) {
  const a = entry.approval;
  if (!a) return null;
  const when = (t?: number) => (t ? new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");
  if (a.status === "pending") return <span className="ml-2 rounded-full bg-gold/20 px-2 py-0.5 text-[11px] font-bold text-warning">Waiting for approval · sent by {a.requestedBy}</span>;
  if (a.status === "approved") return <span title={`Approved by ${a.decidedBy ?? "admin"} ${when(a.decidedAt)}${a.billChecked ? ", supplier bill checked" : ""}`} className="ml-2 rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-bold text-success">Approved{a.billChecked ? " · bill checked" : ""}</span>;
  return <span title={a.note} className="ml-2 rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-bold text-destructive">Rejected{a.note ? `: ${a.note}` : ""}</span>;
}

/** Admin: check the supplier bill, then approve; or reject with a reason. */
function ApprovePanel({ entry }: { entry: StockEntry }) {
  const { user } = useStaff();
  const [checked, setChecked] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const decide = async (decision: "approved" | "rejected") => {
    setBusy(true);
    try {
      await decidePurchase(entry.id, decision, { name: user?.displayName ?? "Admin" }, decision === "approved" ? { billChecked: checked } : { note: reason });
      toast.success(decision === "approved" ? `${entry.purchaseId ? "Return" : "Purchase"} approved` : `${entry.purchaseId ? "Return" : "Purchase"} rejected`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); } finally { setBusy(false); }
  };
  return (
    <div className="mt-3 rounded-xl border border-gold/50 bg-gold/5 p-3">
      <p className="text-xs text-muted-foreground">Sent by <strong className="text-foreground">{entry.approval?.requestedBy}</strong> · {new Date(entry.approval?.requestedAt ?? entry.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}. Compare it with the supplier's bill: invoice no., items, quantities and prices.</p>
      {rejecting ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input autoFocus value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="Reason, e.g. price doesn't match the bill" aria-label="Reason for rejecting" className="min-w-56 flex-1 rounded-lg border border-input bg-card px-3 py-2 text-sm" />
          <Button size="sm" variant="destructive" disabled={busy || !reason.trim()} onClick={() => void decide("rejected")}><X />Reject</Button>
          <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>Back</Button>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="size-4" checked={checked} onChange={(e) => setChecked(e.target.checked)} />Supplier bill checked</label>
          <Button size="sm" disabled={busy || !checked} onClick={() => void decide("approved")}><Check />Approve</Button>
          <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setRejecting(true)}><X />Reject</Button>
        </div>
      )}
    </div>
  );
}

function PurchaseForm({ materials, suppliers, purchase, onDone }: { materials: Material[]; suppliers: Supplier[]; purchase?: StockEntry; onDone: () => void }) {
  const { user } = useStaff();
  const needsApproval = !can(user, "stock.purchase");
  const [supplierId, setSupplierId] = useState(purchase?.supplierId ?? "");
  const [reference, setReference] = useState(purchase?.reference ?? "");
  const [purchaseDate, setPurchaseDate] = useState(dayKey(purchase?.at ?? Date.now()));
  type PurchaseRow = { key: string; materialId: string; qty: string; cost: string; newItem?: { name: string; unit: StockUnit; standardPrice: string } };
  const [rows, setRows] = useState<PurchaseRow[]>(purchase ? purchase.items.map((i) => ({ key: newUid(), materialId: i.materialId, qty: String(i.qty), cost: String(i.unitCost ?? 0) })) : [{ key: newUid(), materialId: materials[0]?.id ?? "", qty: "", cost: String(materials[0]?.costPerUnit ?? 0) }]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const parsed = rows.map((r) => ({ materialId: r.materialId, qty: num(r.qty), unitCost: num(r.cost) }));
  const valid = parsed.filter((p) => p.materialId && p.qty !== null && p.qty > 0);
  const total = purchaseTotal(valid.map((p) => ({ materialId: p.materialId, qty: p.qty ?? 0, unitCost: p.unitCost ?? 0 })));
  // One payment line follows the bill total until someone types an amount or splits it.
  const [payFollows, setPayFollows] = useState(!purchase?.payments?.length);
  const [payRowsState, setPayRowsState] = useState<PayRow[]>(purchase?.payments?.length ? purchase.payments.map((p) => ({ mode: p.mode, amount: String(p.amount) })) : [{ mode: "cash", amount: "" }]);
  const payRows: PayRow[] = payFollows ? [{ mode: payRowsState[0]?.mode ?? "cash", amount: total ? String(total) : "" }] : payRowsState;
  const setPayRows = (next: PayRow[]) => { setPayFollows(false); setPayRowsState(next); };
  const [roundOff, setRoundOff] = useState(purchase?.roundOff ?? 0);
  const payments = payRows.map((r) => ({ mode: r.mode, amount: Number(r.amount) || 0 }));

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (valid.length !== rows.length || parsed.some((p) => p.unitCost === null || (p.unitCost ?? -1) < 0)) { setError("Add all items with a quantity. Costs must be numbers."); return; }
    const newMaterials: Material[] = [];
    for (const row of rows) {
      if (!row.newItem) continue;
      // Left blank, the standard price is what this bill paid per unit.
      const price = row.newItem.standardPrice.trim() ? num(row.newItem.standardPrice) : num(row.cost);
      if (!row.newItem.name.trim() || price === null || price < 0) { setError("Enter each new item's name and standard price, 0 or more."); return; }
      newMaterials.push({ id: row.materialId, name: row.newItem.name.trim(), unit: row.newItem.unit, costPerUnit: price, lowStockLevel: 0 });
    }
    // Today's bill keeps the real time; a past date keeps just the date (its time isn't known).
    const at = purchase ? correctedPurchaseAt(purchase, purchaseDate) ?? NaN : (purchaseDate === dayKey(Date.now()) ? Date.now() : new Date(`${purchaseDate}T00:00:00`).getTime());
    if (!Number.isFinite(at) || (at !== purchase?.at && at > Date.now())) { setError("Enter a valid purchase date, no later than today."); return; }
    if (needsApproval && !reference.trim()) { setError("Enter the supplier's invoice number, so the admin can check the bill."); return; }
    const payProblem = purchasePayProblem(total, payments, roundOff);
    if (payProblem) { setError(payProblem); return; }
    const paid = { payments, ...(roundOff ? { roundOff } : {}) };
    setBusy(true); setError("");
    const items = valid.map((p) => ({ materialId: p.materialId, qty: p.qty ?? 0, ...(p.unitCost !== undefined && p.unitCost !== null ? { unitCost: p.unitCost } : {}) }));
    try {
      if (purchase) {
        await updatePurchase(purchase.id, { at, items, ...paid, ...(supplierId ? { supplierId, supplierName: suppliers.find((s) => s.id === supplierId)?.name ?? "" } : {}), ...(reference.trim() ? { reference: reference.trim() } : {}) });
        toast.success("Purchase bill updated"); onDone(); return;
      }
      await recordStockEntry({ type: "purchase", at, recordedAt: Date.now(), items, ...paid, ...(supplierId ? { supplierId, supplierName: suppliers.find((s) => s.id === supplierId)?.name ?? "" } : {}), ...(reference.trim() ? { reference: reference.trim() } : {}), ...(user ? { by: user.displayName } : {}) },
        needsApproval && user ? { by: user.displayName, ...(user.login ? { login: user.login } : {}) } : undefined, newMaterials);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not record purchase"); return; } finally { setBusy(false); }
    toast.success(needsApproval ? `Purchase of ${formatINR(total + roundOff, 0)} sent to the admin for approval` : `Purchase of ${formatINR(total + roundOff, 0)} recorded`);
    onDone();
  };

  return (
    <form className="space-y-3" onSubmit={(event) => void submit(event)}>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium">Supplier
          <Dropdown ariaLabel="Supplier" className="mt-1" value={supplierId} onChange={setSupplierId}
            options={[{ value: "", label: "Not recorded" }, ...suppliers.map((s) => ({ value: s.id, label: s.name }))]} />
        </label>
        <label className="block text-sm font-medium">Invoice number<input maxLength={40} value={reference} onChange={(e) => setReference(e.target.value)} className={inputClass} /></label>
      </div>
      <label className="block text-sm font-medium">Date of purchase<input type="date" required max={dayKey(Date.now())} value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className={inputClass} />
        {purchase && purchaseDate !== dayKey(purchase.at) ? <span className="mt-1 block text-xs font-normal text-muted-foreground">Was {new Date(purchase.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}. Spend, Accounts and what you owe the vendor move to the new date.</span> : null}</label>
      <div className="space-y-2">
        {rows.map((row, index) => {
          const unit = row.newItem?.unit ?? materials.find((m) => m.id === row.materialId)?.unit ?? "";
          const update = (change: Partial<typeof row>) => setRows(rows.map((r, i) => (i === index ? { ...r, ...change } : r)));
          return (
            <div key={row.key} className="border-t border-border pt-3">
              {row.newItem ? <div className="mb-2 grid grid-cols-2 gap-2">
                <label className="col-span-2 block text-sm font-medium">New item name<input required maxLength={60} value={row.newItem.name} onChange={(e) => update({ newItem: { name: e.target.value, unit: row.newItem?.unit ?? "kg", standardPrice: row.newItem?.standardPrice ?? "" } })} className={inputClass} /></label>
                <label className="block text-sm font-medium">Unit<Dropdown ariaLabel="New item unit" className="mt-1" value={row.newItem.unit} onChange={(unit) => update({ newItem: { name: row.newItem?.name ?? "", standardPrice: row.newItem?.standardPrice ?? "", unit } })} options={STOCK_UNITS.map((u) => ({ value: u.v, label: u.l }))} /></label>
                <label className="block text-sm font-medium">Standard price / {unit}<input aria-label="New item standard price" placeholder="Same as unit price" inputMode="decimal" value={row.newItem.standardPrice} onChange={(e) => update({ newItem: { name: row.newItem?.name ?? "", unit: row.newItem?.unit ?? "kg", standardPrice: e.target.value } })} className={inputClass} /></label>
              </div> : null}
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_5rem_6rem_auto]">
              {!row.newItem ? <label className="col-span-3 block min-w-0 text-sm font-medium sm:col-span-1">Item<Dropdown ariaLabel="Item" className="mt-1" value={row.materialId} onChange={(materialId) => update({ materialId, cost: String(materials.find((m) => m.id === materialId)?.costPerUnit ?? 0) })} placeholder="Choose item"
                options={[...materials.map((m) => ({ value: m.id, label: m.name, hint: m.unit })), ...(purchase?.items ?? []).filter((i) => !materials.some((m) => m.id === i.materialId)).map((i) => ({ value: i.materialId, label: i.name ?? "Deleted item", hint: i.unit ?? "" }))]} />
              </label> : <span className="hidden text-sm font-semibold sm:block">New item</span>}
              <label className="block min-w-0 text-sm font-medium">Quantity{unit ? ` (${unit})` : ""}<input aria-label="Quantity" inputMode="decimal" value={row.qty} onChange={(e) => update({ qty: e.target.value })} className={inputClass} /></label>
              <label className="block min-w-0 text-sm font-medium">Unit price<input aria-label="Cost per unit" inputMode="decimal" value={row.cost} onChange={(e) => update({ cost: e.target.value })} className={inputClass} /></label>
              {rows.length > 1 ? <Button type="button" size="icon" variant="ghost" aria-label="Remove line" onClick={() => setRows(rows.filter((_, i) => i !== index))}><X /></Button> : null}
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex gap-2"><Button type="button" size="sm" variant="ghost" onClick={() => setRows([...rows, { key: newUid(), materialId: materials[0]?.id ?? "", qty: "", cost: String(materials[0]?.costPerUnit ?? 0) }])}><Plus />Add line</Button>
      {!purchase ? <Button type="button" size="sm" variant="outline" onClick={() => setRows([...rows.filter((r) => r.materialId || r.qty), { key: newUid(), materialId: newUid(), qty: "", cost: "", newItem: { name: "", unit: "kg", standardPrice: "" } }])}><Plus />New item</Button> : null}</div>
      <PurchasePayments total={total} rows={payRows} onRows={setPayRows} roundOff={roundOff} onRoundOff={setRoundOff} />
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <div className="flex gap-2">
        <ConfirmButton id="stock-purchase" submit disabled={busy || !valid.length} className={buttonVariants()} armedClassName="!bg-gold !text-gold-foreground" confirm={purchase ? "Tap again to save" : "Tap again to record"}>{purchase ? "Save changes" : needsApproval ? "Submit for approval" : "Record purchase"}</ConfirmButton>
        <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}

function SupplierForm({ supplier, onDone }: { supplier: Supplier | null; onDone: () => void }) {
  const [name, setName] = useState(supplier?.name ?? "");
  const [phone, setPhone] = useState(supplier?.phone ?? "");
  const [gstin, setGstin] = useState(supplier?.gstin ?? "");
  const [note, setNote] = useState(supplier?.note ?? "");
  const gstProblem = gstinError(gstin);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim() || gstProblem) return;
    await saveSupplier({ id: supplier?.id ?? newUid(), name: name.trim().slice(0, 80), ...(phone.trim() ? { phone: phone.trim() } : {}),
      ...(gstin.trim() ? { gstin: gstin.trim().toUpperCase() } : {}), ...(note.trim() ? { note: note.trim() } : {}) });
    toast.success(supplier ? `${name.trim()} updated` : `${name.trim()} added`);
    onDone();
  };
  const remove = async () => {
    if (!supplier) return;
    await deleteSupplier(supplier.id);
    onDone();
  };
  return (
    <form className="space-y-3" onSubmit={(event) => void submit(event)}>
      <label className="block text-sm font-medium">Name<input autoFocus required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium">Phone<input type="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} /></label>
        <label className="block text-sm font-medium">GSTIN<input maxLength={15} value={gstin} onChange={(e) => setGstin(e.target.value)} className={`${inputClass} uppercase`} />
          {gstProblem ? <span className="mt-1 block text-xs font-normal text-destructive">{gstProblem}</span> : null}</label>
      </div>
      <label className="block text-sm font-medium">What they supply<input maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Dairy, vegetables…" className={inputClass} /></label>
      <div className="flex gap-2">
        <Button type="submit" disabled={!name.trim() || !!gstProblem}>{supplier ? "Save supplier" : "Add supplier"}</Button>
        <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
        {supplier ? <ConfirmButton id={`delete-supplier-${supplier.id}`} className={cn(buttonVariants({ variant: "ghost" }), "ml-auto text-destructive hover:text-destructive")} armedClassName="!bg-destructive !text-destructive-foreground"
          onConfirm={remove} confirm={<><Trash2 />Tap again to delete</>}><Trash2 />Delete</ConfirmButton> : null}
      </div>
    </form>
  );
}

function ReturnForm({ purchase, entries, materials, onDone }: { purchase: StockEntry; entries: StockEntry[]; materials: Material[]; onDone: () => void }) {
  const { user } = useStaff();
  const needsApproval = !can(user, "stock.purchase");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return; setBusy(true);
    try {
      const items = [...new Set(purchase.items.map((i) => i.materialId))].flatMap((id) => {
        const raw = quantities[id] ?? "";
        if (!raw.trim()) return [];
        const qty = num(raw);
        if (qty === null || qty <= 0) throw new Error("Enter a positive return quantity.");
        return [{ materialId: id, qty: -qty }];
      });
      await recordStockEntry({ type: "return", purchaseId: purchase.id, items, ...(purchase.supplierId ? { supplierId: purchase.supplierId } : {}), ...(purchase.reference ? { reference: purchase.reference } : {}), ...(user ? { by: user.displayName } : {}) },
        needsApproval && user ? { by: user.displayName, ...(user.login ? { login: user.login } : {}) } : undefined);
      toast.success(needsApproval ? "Supplier return sent to the admin for approval" : "Supplier return recorded"); onDone();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not record return"); } finally { setBusy(false); }
  };
  return <form onSubmit={(e) => void submit(e)} className="space-y-4">
    <p className="text-sm text-muted-foreground">Return deadline (48 hours from approval): {new Date(purchaseReturnDeadline(purchase)).toLocaleString("en-IN")}</p>
    {[...new Set(purchase.items.map((i) => i.materialId))].map((id) => {
      const material = materials.find((m) => m.id === id);
      const remaining = remainingPurchaseQty(purchase, entries, id);
      return <label key={id} className="block text-sm font-medium">{material?.name ?? id}<span className="block text-xs text-muted-foreground">Remaining {formatQty(remaining, material?.unit ?? "pcs")}</span>
        <input aria-label={`Return quantity ${material?.name ?? id}`} disabled={remaining <= 0} inputMode="decimal" value={quantities[id] ?? ""} onChange={(e) => setQuantities({ ...quantities, [id]: e.target.value })} className={inputClass}/>
      </label>;
    })}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <Button type="submit" disabled={busy}>Record return</Button>
  </form>;
}

type BillFilter = "all" | "credit" | "pending" | "unpaid" | "purchases" | "returns";
type Sheet = { kind: "item"; material?: Material } | { kind: "purchase"; purchase?: StockEntry } | { kind: "supplier"; supplier: Supplier | null } | { kind: "return"; purchase: StockEntry };
const dateText = (at: number) => new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

function StockPage() {
  const { user } = useStaff();
  const plan = useEntitlements();
  const vendorsOn = featureOn(plan, "vendors");
  const admin = can(user, "stock.purchase");
  // The bill desk records purchases and returns; each waits for the admin's approval.
  const requester = !admin && can(user, "stock.request");
  const materials = useLiveQuery(() => getDb().materials.toArray(), [], []);
  const suppliers = useLiveQuery(() => getDb().suppliers.toArray(), [], []);
  const entries = useLiveQuery(() => getDb().stockEntries.orderBy("at").reverse().toArray(), [], []);
  const ledger = useLiveQuery(() => getDb().ledger.where("type").equals("vendor_payment").toArray(), [], []);
  const purchases = entries.filter((e) => e.type === "purchase");
  const history = entries.filter((e) => e.type === "purchase" || e.purchaseId);
  const active = materials.filter((m) => !m.archived).sort((a, b) => a.name.localeCompare(b.name));
  const [tab, setTab] = useState<Tab>(admin ? "spend" : "items");
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [openVendor, setOpenVendor] = useState<string | null>(null);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [billSearch, setBillSearch] = useState("");
  const [billFilter, setBillFilter] = useState<BillFilter>("all");
  const [billMonth, setBillMonth] = useState<MonthPick | "all">("all");
  const close = () => setSheet(null);
  const material = (id: string) => materials.find((m) => m.id === id);
  const lineName = (i: StockEntry["items"][number]) => i.name ?? material(i.materialId)?.name ?? "Deleted item";
  const lineUnit = (i: StockEntry["items"][number]): StockUnit => i.unit ?? material(i.materialId)?.unit ?? "pcs";
  const vendors = supplierHistories(entries, suppliers);
  // Every item ever bought shows here, even one whose item card never reached this terminal
  // (lost new items, archived or deleted cards): the purchase lines carry its name and unit.
  const listed: Material[] = [...active];
  for (const e of history) for (const i of e.items) {
    if (listed.some((m) => m.id === i.materialId)) continue;
    const known = material(i.materialId);
    listed.push(known ?? ({ id: i.materialId, name: i.name ?? "Unnamed item", unit: i.unit ?? "pcs", costPerUnit: i.unitCost } as Material));
  }
  listed.sort((a, b) => a.name.localeCompare(b.name));
  const exportPurchase = () => downloadXlsx(`purchase-${dayKey(Date.now())}`, [
    { name: "Items", title: "Purchase items", columns: [{ header: "Item" }, { header: "Unit" }, { header: "Standard price", format: "inr" }, { header: "Bought (net)", format: "qty" }, { header: "Amount", format: "inr" }, { header: "Bills" }], rows: listed.map((m) => { const t = itemTotals(itemPurchaseLines(m.id, entries, suppliers)); return [m.name, m.unit, m.costPerUnit ?? null, t.qty, t.amount, t.bills]; }) },
    { name: "Vendors", title: "Purchases by vendor and day", columns: [{ header: "Vendor" }, { header: "Day" }, { header: "Amount", format: "inr" }, { header: "Bills" }], rows: vendors.flatMap((v) => v.days.map((d) => [v.name, d.day, d.amount, d.entries.filter((e) => e.type === "purchase").length])) },
    { name: "History", title: "Purchase and return history", columns: [{ header: "Date", format: "date" }, { header: "Time" }, { header: "Type" }, { header: "Vendor" }, { header: "Invoice" }, { header: "Item" }, { header: "Quantity", format: "qty" }, { header: "Unit" }, { header: "Unit price", format: "inr" }, { header: "Amount", format: "inr" }, { header: "Paid by", width: 30 }], rows: history.flatMap((e) => e.items.map((i, n) => [e.at, purchaseClock(e), e.purchaseId ? "Supplier return" : "Purchase", e.supplierName ?? suppliers.find((s) => s.id === e.supplierId)?.name ?? "", e.reference ?? "", lineName(i), Math.abs(i.qty), lineUnit(i), i.unitCost ?? null, (e.purchaseId ? -1 : 1) * Math.abs(i.qty) * (i.unitCost ?? 0), e.purchaseId || n > 0 ? "" : `${paymentText(e)}${e.roundOff ? ` (round off ${e.roundOff})` : ""}`])) },
  ], { title: "Purchase" });

  // Items that only exist on purchase lines get their item card created first (same id, so history stays linked), then the editor opens.
  const editItem = async (m: Material) => {
    if (!materials.some((x) => x.id === m.id)) {
      try { await saveMaterial({ id: m.id, name: m.name, unit: m.unit, costPerUnit: m.costPerUnit ?? 0, lowStockLevel: 0 }); }
      catch (e) { toast.error(e instanceof Error ? e.message : "Could not add the item card"); return; }
    }
    setSheet({ kind: "item", material: m });
  };
  const thisMonth = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); })();
  const month = spendSummary(entriesBetween(entries, thisMonth, Date.now() + 1));
  const owedNow = vendorPayables(entries, ledger, suppliers).reduce((n, v) => n + v.owed, 0);
  // Where each bill's "Pay later" stands now. Only admins see vendor payments, so only they get it.
  const owedById = new Map(admin ? owedBills(entries, ledger).map((b) => [b.purchase.id, b] as const) : []);
  const pending = entries.filter((e) => approvalStatus(e) === "pending").sort((a, b) => (a.approval?.requestedAt ?? a.at) - (b.approval?.requestedAt ?? b.at));
  const vendorOf = (p: StockEntry) => p.supplierName ?? suppliers.find((x) => x.id === p.supplierId)?.name ?? "Supplier not recorded";
  const billCard = (p: StockEntry, opts: { showDate?: boolean } = {}) => {
    const canReturn = (admin ? canReturnPurchase(p) : requester && user ? canRequestReturn(p, { name: user.displayName, login: user.login ?? undefined }) : false) && p.items.some((i) => remainingPurchaseQty(p, entries, i.materialId) > 0);
    const canEdit = admin && !p.purchaseId && approvalStatus(p) !== "rejected" && !entries.some((e) => e.purchaseId === p.id);
    const original = p.purchaseId ? entries.find((e) => e.id === p.purchaseId) : undefined;
    const owedBill = owedById.get(p.id);
    return <PurchaseBillCard key={p.id} entry={p} vendor={vendorOf(p)} credit={owedBill ? creditState(owedBill) : undefined} showDate={opts.showDate ?? true} defaultOpen={approvalStatus(p) === "pending"} lineName={lineName} lineUnit={lineUnit} status={<ApprovalChip entry={p} />}
      against={p.purchaseId ? (original?.reference ? `#${original.reference}` : "without invoice no.") : undefined}
      actions={canReturn || canEdit ? <>
        {canReturn ? <Button size="sm" variant="outline" onClick={() => setSheet({ kind: "return", purchase: p })}><Undo2 />Return items</Button> : null}
        {canEdit ? <Button size="sm" variant="outline" onClick={() => setSheet({ kind: "purchase", purchase: p })}><Pencil />Edit</Button> : null}
        {canEdit ? <ConfirmButton id={`delete-purchase-${p.id}`} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-destructive hover:text-destructive")} armedClassName="!bg-destructive !text-destructive-foreground"
          onConfirm={async () => { try { await deletePurchase(p.id); toast.success("Purchase bill deleted"); } catch (e) { toast.error(e instanceof Error ? e.message : "Could not delete"); } }} confirm={<><Trash2 />Tap again to delete</>}><Trash2 />Delete</ConfirmButton> : null}
      </> : undefined}>
      {admin && approvalStatus(p) === "pending" ? <ApprovePanel entry={p} /> : null}
    </PurchaseBillCard>;
  };
  // History tab removed (owner, 10 Dec 2026): supplier returns are a filter on Purchases instead.
  const listFor = billFilter === "returns" ? history.filter((e) => e.type === "return" || !!e.purchaseId) : purchases;
  const shownBills = listFor
    .filter((e) => billMatches(e, billSearch, vendorOf(e), lineName))
    .filter((e) => billMonth === "all" || inPeriod(e.at, monthPeriod(billMonth)))
    .filter((e) => billFilter === "all" ? true
      // "Owed to vendor": Pay later bills not yet paid off (a paid one used to stay listed for ever).
      : billFilter === "credit" ? (admin ? (owedById.get(e.id)?.owed ?? 0) > 0 : !!e.payments?.some((x) => x.mode === "credit"))
      : billFilter === "pending" ? approvalStatus(e) === "pending"
      : billFilter === "unpaid" ? e.type === "purchase" && !e.payments?.length
      : billFilter === "purchases" ? e.type === "purchase" : e.type === "return");
  const billDays = billsByDay(shownBills);
  const billFilters: { v: BillFilter; l: string }[] = [{ v: "all", l: "All" }, { v: "credit", l: admin ? "Owed to vendor" : "Pay later" }, { v: "pending", l: "Waiting for approval" }, { v: "unpaid", l: "Payment not recorded" }, { v: "returns", l: "Returns" }];

  return <AppShell><div className="mx-auto max-w-6xl p-4 lg:p-6">
    <header className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold">Purchase</h1><p className="text-sm text-muted-foreground">Supplier bills, how they were paid, and what each item costs you.</p></div>
      {admin ? <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setSheet({ kind: "item" })}><Plus/>Item</Button><Button variant="outline" onClick={exportPurchase}><Download/>Excel</Button><Button onClick={() => setSheet({ kind: "purchase" })}><Plus/>Purchase</Button></div>
        : requester ? <Button onClick={() => setSheet({ kind: "purchase" })}><Plus/>Purchase (needs approval)</Button> : null}
    </header>
    <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Kpi label="Spent this month" value={formatINR(month.spend, 0)} note={`${month.bills} ${month.bills === 1 ? "bill" : "bills"}`} />
      <Kpi label="Owed to vendors" value={formatINR(owedNow, 0)} note={owedNow ? "Pay later, not yet paid" : "Nothing owed"} tone={owedNow ? "warn" : undefined} />
      <Kpi label="Waiting for approval" value={String(pending.length)} note={pending.length ? "From the bill desk" : "All clear"} tone={pending.length ? "warn" : undefined} />
      <Kpi label="Purchase items" value={String(active.length)} note={`${purchases.length} bills in all`} />
    </div>
    {(admin || requester) && pending.length ? (
      <section aria-label="Waiting for approval" className="mb-5 overflow-hidden rounded-2xl border border-gold/60 bg-card">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border bg-gold/10 px-4 py-3">
          <h2 className="flex items-center gap-2 text-base font-bold"><Clock className="size-4" />Waiting for admin approval <span className="rounded-full bg-gold px-2 text-xs text-gold-foreground">{pending.length}</span></h2>
          <p className="text-xs text-muted-foreground">{admin ? "Check each supplier bill, then approve or reject. Nothing here counts in purchases until approved." : "The admin checks the supplier bill and approves it. You'll hear a chime when they do."}</p>
        </div>
        <div className="divide-y divide-border">{pending.map((p) => billCard(p))}</div>
      </section>
    ) : null}
    <Segmented ariaLabel="Purchase view" stretch value={tab} onChange={(t) => { setTab(t); setBillFilter("all"); }} options={[...(admin ? [{ value: "spend" as const, label: "Spend" }] : []), { value: "items", label: "Items" }, { value: "purchases", label: "Purchases" }, ...(admin ? [{ value: "payables" as const, label: "Pay later" }] : []), ...(vendorsOn ? [{ value: "suppliers" as const, label: "Vendors" }] : [])]}/>

    {tab === "items" ? <PurchaseItemsList items={listed} entries={entries} suppliers={suppliers} onEdit={admin ? (m) => void editItem(m) : undefined} /> : null}

    {tab === "payables" && admin ? <PayablesPanel entries={entries} suppliers={suppliers} by={user?.displayName ?? "Admin"} /> : null}
    {tab === "spend" && admin ? <PurchaseSpendDashboard entries={entries} suppliers={suppliers} materials={materials} ledger={ledger} /> : null}
    {tab === "purchases" ? <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-60">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input aria-label="Find a bill" placeholder="Vendor, invoice no. or item" value={billSearch} onChange={(e) => setBillSearch(e.target.value)} className="w-full rounded-lg border border-input bg-card py-2 pl-9 pr-3 text-sm" />
        </label>
        <Segmented ariaLabel="Bill dates" size="sm" value={billMonth} onChange={setBillMonth} options={[{ value: "all", label: "All dates" }, { value: "this", label: "This month" }, { value: "last", label: "Last month" }]} />
        <div className="flex max-w-full gap-1.5 overflow-x-auto">
          {billFilters.map((f) => <Button key={f.v} size="sm" variant={billFilter === f.v ? "default" : "secondary"} className="shrink-0" onClick={() => setBillFilter(f.v)}>{f.l}</Button>)}
        </div>
      </div>
      {billDays.map((d) => <section key={d.day} aria-label={d.label}>
        <div className="sticky top-0 z-10 -mx-1 mb-2 flex items-baseline justify-between gap-3 bg-background/95 px-1 py-1.5">
          <h2 className="text-sm font-semibold">{d.label}<span className="ml-2 text-xs font-normal text-muted-foreground">{d.entries.length} {d.entries.length === 1 ? "bill" : "bills"}</span></h2>
          <span className="text-sm font-semibold tabular-nums">{formatINR(d.total, 0)}</span>
        </div>
        <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">{d.entries.map((p) => billCard(p, { showDate: false }))}</div>
      </section>)}
      {!billDays.length ? <p className="rounded-2xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">{listFor.length ? "No bills match" : "No purchase bills yet"}</p> : null}
    </div> : null}

    {tab === "suppliers" && vendorsOn ? <div className="mt-4 space-y-3">
      {admin ? <Button variant="outline" onClick={() => setSheet({ kind: "supplier", supplier: null })}><Plus/>Add vendor</Button> : null}
      {[...vendors, ...suppliers.filter((s) => !vendors.some((v) => v.key === s.id)).map((s) => ({ key: s.id, name: s.name, amount: 0, bills: 0, returns: 0, lastAt: 0, days: [] }))].map((v) => {
        const supplier = suppliers.find((s) => s.id === v.key);
        const open = openVendor === v.key;
        return <section key={v.key} className="overflow-hidden rounded-2xl border border-border bg-card">
          <div className="flex items-center gap-3 p-4">
            <button type="button" aria-expanded={open} disabled={!v.days.length} onClick={() => setOpenVendor(open ? null : v.key)} className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:cursor-default">
              <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-90", !v.days.length && "opacity-0")} />
              <span className="min-w-0"><span className="block font-semibold">{v.name}</span>
                <span className="block text-xs text-muted-foreground">{v.bills} {v.bills === 1 ? "bill" : "bills"}{v.returns ? ` · ${v.returns} ${v.returns === 1 ? "return" : "returns"}` : ""}{v.lastAt ? ` · last ${dateText(v.lastAt)}` : ""}{supplier ? [supplier.phone, supplier.gstin, supplier.note].filter(Boolean).map((x) => ` · ${x}`).join("") : ""}</span></span>
            </button>
            <span className="text-right text-lg font-bold tabular-nums">{formatINR(v.amount)}</span>
            {admin && supplier ? <Button size="icon" variant="ghost" aria-label={`Edit ${supplier.name}`} onClick={() => setSheet({ kind: "supplier", supplier })}><Pencil/></Button> : null}
          </div>
          {open ? <div className="border-t border-border bg-secondary/30">{v.days.map((d) => {
            const dayKeyId = `${v.key}|${d.day}`;
            const dayOpen = openDay === dayKeyId;
            return <div key={d.day} className="border-b border-border/60 last:border-b-0">
              <button type="button" aria-expanded={dayOpen} onClick={() => setOpenDay(dayOpen ? null : dayKeyId)} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm">
                <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform", dayOpen && "rotate-90")} />
                <span className="flex-1 font-medium">{dateText(d.at)}<span className="ml-2 text-xs font-normal text-muted-foreground">{d.entries.length} {d.entries.length === 1 ? "entry" : "entries"}</span></span>
                <span className="font-semibold tabular-nums">{formatINR(d.amount)}</span>
              </button>
              {dayOpen ? <div className="divide-y divide-border border-t border-border bg-card">{d.entries.map((p) => billCard(p, { showDate: false }))}</div> : null}
            </div>;
          })}</div> : null}
        </section>;
      })}
      {!vendors.length && !suppliers.length ? <p className="py-8 text-center text-sm text-muted-foreground">No vendors yet</p> : null}
    </div> : null}
  </div><Dialog open={!!sheet} onOpenChange={(open) => { if (!open) close(); }}><DialogContent className="max-h-[85dvh] max-w-lg overflow-y-auto">
    {sheet?.kind === "item" ? <><DialogTitle>{sheet.material ? "Edit purchase item" : "Add purchase item"}</DialogTitle><MaterialForm key={sheet.material?.id ?? "new"} {...(sheet.material ? { material: sheet.material } : {})} onDone={close}/></> : null}
    {sheet?.kind === "purchase" ? <><DialogTitle>{sheet.purchase ? "Edit purchase bill" : "Record purchase"}</DialogTitle><PurchaseForm key={sheet.purchase?.id ?? "new"} materials={active} suppliers={suppliers} {...(sheet.purchase ? { purchase: sheet.purchase } : {})} onDone={close}/></> : null}
    {sheet?.kind === "return" ? <><DialogTitle>Return purchased items</DialogTitle><ReturnForm purchase={sheet.purchase} entries={entries} materials={materials} onDone={close}/></> : null}
    {sheet?.kind === "supplier" ? <><DialogTitle>{sheet.supplier ? "Edit vendor" : "Add vendor"}</DialogTitle><SupplierForm supplier={sheet.supplier} onDone={close}/></> : null}
  </DialogContent></Dialog></AppShell>;
}
