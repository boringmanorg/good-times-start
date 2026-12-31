import { duplicateInvoice } from "./purchase-logic";
import { applyEntryToLevels, getDb, markDirty } from "./db";
import { validatePurchaseReturn } from "./purchase-logic";
import { countProblem } from "./stock-count-logic";
import { purchaseCredit, recordedAgainst } from "./ledger-logic";
import { itemsTotal, purchasePayProblem, type PurchasePayment } from "./purchase-pay-logic";
import { newUid } from "./sync-core";
import type { CartLine, Material, StockEntry, Supplier } from "./types";

/** Add a stock movement to the ledger and share it. */
export async function recordStockEntry(entry: Omit<StockEntry, "id" | "at"> & { id?: string; at?: number }, request?: { by: string; login?: string }, newMaterials: Material[] = []): Promise<StockEntry> {
  const db = getDb();
  const now = Date.now();
  const saved: StockEntry = { ...entry, id: entry.id ?? newUid(), at: entry.at ?? now, items: entry.items.filter((i) => i.qty !== 0),
    ...(!request && entry.type === "purchase" ? { approvedAt: entry.approvedAt ?? now } : {}),
    // The bill desk records it; it waits for the admin's approval before it counts.
    ...(request ? { approval: { status: "pending" as const, requestedBy: request.by, ...(request.login ? { requestedLogin: request.login } : {}), requestedAt: now } } : {}) };
  await db.transaction("rw", db.stockEntries, db.materialLevels, db.materials, async () => {
    const existing = await db.stockEntries.get(saved.id);
    if (existing) {
      if (JSON.stringify(existing) !== JSON.stringify(saved)) throw new Error("Recorded purchase entries cannot be modified.");
      return;
    }
    if (saved.type === "purchase") {
      if (duplicateInvoice(await db.stockEntries.toArray(), saved)) throw new Error(`Invoice ${saved.reference} from this supplier is already recorded.`);
      if (!Number.isFinite(saved.at) || saved.at > now) throw new Error("Enter a valid purchase date, no later than today.");
      if (!saved.items.length || saved.items.some((i) => !Number.isFinite(i.qty) || i.qty <= 0 || !Number.isFinite(i.unitCost) || (i.unitCost ?? -1) < 0)) {
        throw new Error("Each purchase item needs a positive quantity and a valid unit price.");
      }
      if (saved.payments) {
        const problem = purchasePayProblem(itemsTotal(saved.items), saved.payments, saved.roundOff ?? 0);
        if (problem) throw new Error(problem);
      }
      for (const material of newMaterials) {
        if (!saved.items.some((i) => i.materialId === material.id) || !material.name.trim() || !Number.isFinite(material.costPerUnit) || (material.costPerUnit ?? -1) < 0) throw new Error("Each new item needs a name and a valid standard price.");
        if (await db.materials.get(material.id)) throw new Error("This item already exists. Choose it from the item list.");
        await db.materials.add({ ...material, name: material.name.trim() });
      }
    } else if (saved.type === "return" && saved.purchaseId) {
      const purchase = await db.stockEntries.get(saved.purchaseId);
      if (!purchase) throw new Error("Original supplier purchase not found.");
      validatePurchaseReturn(purchase, await db.stockEntries.toArray(), saved.items);
      saved.items = saved.items.map((i) => {
        const bought = purchase.items.find((p) => p.materialId === i.materialId);
        return { ...i, unitCost: bought?.unitCost ?? 0, ...(bought?.name ? { name: bought.name } : {}), ...(bought?.unit ? { unit: bought.unit } : {}) };
      });
      if (!saved.supplierName && purchase.supplierName) saved.supplierName = purchase.supplierName;
    } else {
      throw new Error("Only purchases and linked supplier returns can be recorded.");
    }
    if (saved.type === "purchase") {
      const materials = new Map((await db.materials.toArray()).map((m) => [m.id, m]));
      saved.items = saved.items.map((i) => {
        const m = materials.get(i.materialId);
        return m ? { ...i, name: i.name ?? m.name, unit: i.unit ?? m.unit } : i;
      });
    }
    await applyEntryToLevels(db, saved.id, saved);
    await db.stockEntries.add(saved);
  });
  await markDirty(...newMaterials.map((m): ["material", string] => ["material", m.id]), ["stock_entry", saved.id]);
  return saved;
}

/** Recipe management is deferred; sales never create ingredient movements. */
export async function recordSaleConsumption(_lines: CartLine[], _ref: { orderUid: string; billNo: string; by?: string | undefined }): Promise<void> {}

/** Voiding restaurant sales must not create supplier returns. */
export async function reverseSaleConsumption(_lines: CartLine[], _ref: { orderUid: string; billNo: string; by?: string | undefined }): Promise<void> {}

export async function saveMaterial(material: Material): Promise<void> {
  const db = getDb();
  await db.transaction("rw", db.materials, async () => {
    if (await db.materials.get(material.id)) throw new Error("Purchase items cannot be modified after adding them.");
    if (!material.name.trim() || !Number.isFinite(material.costPerUnit) || (material.costPerUnit ?? -1) < 0) throw new Error("Enter an item name and a valid standard price.");
    await db.materials.add(material);
  });
  await markDirty(["material", material.id]);
}

/**
 * Edit a purchase item's name and standard price. The unit is set when the item is added and never changes.
 * Purchase bills themselves never change; they keep the name, unit and price they were recorded with.
 */
export async function updateMaterial(material: Material): Promise<void> {
  const db = getDb();
  await db.transaction("rw", db.materials, async () => {
    const prior = await db.materials.get(material.id);
    if (!prior) throw new Error("This purchase item no longer exists.");
    if (!material.name.trim() || !Number.isFinite(material.costPerUnit) || (material.costPerUnit ?? -1) < 0) throw new Error("Enter an item name and a valid standard price.");
    if (material.unit !== prior.unit) throw new Error("The unit is fixed when an item is added. Add a new item for a different unit.");
    await db.materials.put({ ...prior, name: material.name.trim().slice(0, 60), costPerUnit: material.costPerUnit ?? 0 });
  });
  await markDirty(["material", material.id]);
}

/** Delete a purchase item from the list. Recorded purchases and returns keep their own copy of its name and unit. */
export async function deleteMaterial(id: string): Promise<void> {
  await getDb().materials.delete(id);
  await markDirty(["material", id]);
}

export async function saveSupplier(supplier: Supplier): Promise<void> {
  await getDb().suppliers.put(supplier);
  await markDirty(["supplier", supplier.id]);
}

export async function deleteSupplier(id: string): Promise<void> {
  await getDb().suppliers.delete(id);
  await markDirty(["supplier", id]);
}

async function assertEditablePurchase(id: string): Promise<StockEntry> {
  const db = getDb();
  const prior = await db.stockEntries.get(id);
  if (!prior || prior.type !== "purchase") throw new Error("This purchase bill no longer exists.");
  if ((await db.stockEntries.toArray()).some((e) => e.purchaseId === id)) throw new Error("This purchase has supplier returns, so it cannot be edited or deleted.");
  return prior;
}

/** Owners/managers correct a saved purchase bill (date, supplier, invoice, lines). Bills with returns stay locked. */
export async function updatePurchase(id: string, change: Pick<StockEntry, "items"> & { at?: number; supplierId?: string; supplierName?: string; reference?: string; payments?: PurchasePayment[]; roundOff?: number }): Promise<StockEntry> {
  const db = getDb();
  let saved!: StockEntry;
  await db.transaction("rw", db.stockEntries, db.materialLevels, db.materials, db.ledger, async () => {
    const prior = await assertEditablePurchase(id);
    const items = change.items.filter((i) => i.qty !== 0);
    if (!items.length || items.some((i) => !Number.isFinite(i.qty) || i.qty <= 0 || !Number.isFinite(i.unitCost) || (i.unitCost ?? -1) < 0)) throw new Error("Each purchase item needs a positive quantity and a valid unit price.");
    const at = change.at ?? prior.at;
    if (!Number.isFinite(at) || (at !== prior.at && at > Date.now())) throw new Error("Enter a valid purchase date, no later than today.");
    const reference = change.reference ?? prior.reference;
    if (duplicateInvoice(await db.stockEntries.toArray(), { id, supplierId: change.supplierId ?? prior.supplierId, supplierName: change.supplierName ?? prior.supplierName, reference })) throw new Error(`Invoice ${reference} from this supplier is already recorded.`);
    const materials = new Map((await db.materials.toArray()).map((m) => [m.id, m]));
    // Whichever payments the bill ends up with (new, or kept from before) must still add up to it.
    const payments = change.payments ?? prior.payments;
    const roundOff = change.payments ? change.roundOff ?? 0 : prior.roundOff ?? 0;
    if (payments) {
      const problem = purchasePayProblem(itemsTotal(items), payments, roundOff);
      if (problem) throw new Error(problem);
    }
    const { supplierId: _s, supplierName: _n, reference: _r, payments: _p, roundOff: _ro, ...base } = prior;
    saved = { ...base, at, ...(change.supplierId ? { supplierId: change.supplierId } : {}), ...(change.supplierName ? { supplierName: change.supplierName } : {}), ...(change.reference ? { reference: change.reference } : {}),
      ...(payments ? { payments, ...(roundOff ? { roundOff } : {}) } : {}),
      items: items.map((i) => { const m = materials.get(i.materialId); const old = prior.items.find((p) => p.materialId === i.materialId);
        return { ...i, ...(m ? { name: m.name, unit: m.unit } : old?.name ? { name: old.name, unit: old.unit } : {}) } as StockEntry["items"][number]; }) };
    // Paid once, recorded once (31 Dec 2026): a bill whose payment is already recorded can't also be switched
    // from Pay later to Cash/UPI, or the same money counts twice in Accounts.
    const already = recordedAgainst(id, await db.ledger.where("type").equals("vendor_payment").toArray());
    if (purchaseCredit(saved) < already && purchaseCredit(saved) < purchaseCredit(prior)) throw new Error(`₹${already.toLocaleString("en-IN")} is already recorded as paid on this bill. Leave it as Pay later: it already shows as paid. To pay it another way, void that payment first.`);
    await applyEntryToLevels(db, id, saved);
    await db.stockEntries.put(saved);
  });
  await markDirty(["stock_entry", id]);
  return saved;
}

export async function deletePurchase(id: string): Promise<void> {
  const db = getDb();
  await db.transaction("rw", db.stockEntries, db.materialLevels, db.ledger, async () => {
    await assertEditablePurchase(id);
    if (recordedAgainst(id, await db.ledger.where("type").equals("vendor_payment").toArray()) > 0) throw new Error("A payment is recorded on this bill. Void the payment first, then delete the bill.");
    await applyEntryToLevels(db, id, null);
    await db.stockEntries.delete(id);
  });
  await markDirty(["stock_entry", id]);
}

/** Admin: approve (after checking the supplier bill) or reject a purchase or return the bill desk recorded. */
export async function decidePurchase(id: string, decision: "approved" | "rejected", admin: { name: string }, details: { billChecked?: boolean; note?: string } = {}): Promise<StockEntry> {
  const db = getDb();
  let saved!: StockEntry;
  await db.transaction("rw", db.stockEntries, async () => {
    const prior = await db.stockEntries.get(id);
    if (!prior?.approval) throw new Error("This entry doesn't need approval.");
    if (prior.approval.status !== "pending") throw new Error(prior.approval.status === "approved" ? "Already approved." : "Already rejected.");
    if (decision === "approved" && !details.billChecked) throw new Error("Check the supplier bill first, then tick \"Supplier bill checked\".");
    if (decision === "rejected" && !details.note?.trim()) throw new Error("Give a reason for rejecting.");
    saved = { ...prior, approval: { ...prior.approval, status: decision, decidedBy: admin.name, decidedAt: Date.now(),
      ...(decision === "approved" ? { billChecked: true } : {}), ...(details.note?.trim() ? { note: details.note.trim().slice(0, 200) } : {}) } };
    await db.stockEntries.put(saved);
  });
  await markDirty(["stock_entry", id]);
  return saved;
}

/** Copies each item's name and unit, so a count still reads right after an item is renamed or deleted. */
async function countLines(items: { materialId: string; qty: number }[], old: StockEntry["items"] = []): Promise<StockEntry["items"]> {
  const problem = countProblem(items);
  if (problem) throw new Error(problem);
  const materials = new Map((await getDb().materials.toArray()).map((m) => [m.id, m]));
  return items.map((i) => {
    const m = materials.get(i.materialId) ?? old.find((o) => o.materialId === i.materialId);
    return { materialId: i.materialId, qty: Math.round(i.qty * 1000) / 1000, ...(m?.name ? { name: m.name } : {}), ...(m?.unit ? { unit: m.unit } : {}) };
  });
}

/** Save what was found on the shelf. Items left blank are simply not in the count; 0 means none left. */
export async function recordStockCount(items: { materialId: string; qty: number }[], by?: string): Promise<StockEntry> {
  const now = Date.now();
  const saved: StockEntry = { id: newUid(), type: "count", at: now, recordedAt: now, items: await countLines(items), ...(by ? { by } : {}) };
  await getDb().stockEntries.add(saved);
  await markDirty(["stock_entry", saved.id]);
  return saved;
}

async function savedCount(id: string): Promise<StockEntry> {
  const prior = await getDb().stockEntries.get(id);
  if (!prior || prior.type !== "count") throw new Error("This stock count no longer exists.");
  return prior;
}

/** Owners/managers correct a count. Its date and who counted stay as they were. */
export async function updateStockCount(id: string, items: { materialId: string; qty: number }[]): Promise<void> {
  const prior = await savedCount(id);
  await getDb().stockEntries.put({ ...prior, items: await countLines(items, prior.items) });
  await markDirty(["stock_entry", id]);
}

export async function deleteStockCount(id: string): Promise<void> {
  await savedCount(id);
  await getDb().stockEntries.delete(id);
  await markDirty(["stock_entry", id]);
}
