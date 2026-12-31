import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDevices } from "./fakes/fake-dexie";
vi.mock("dexie", async () => ({ default: (await import("./fakes/fake-dexie")).default }));
let db: typeof import("@/lib/db");
let actions: typeof import("@/lib/stock-actions");
beforeAll(async () => { db = await import("@/lib/db"); actions = await import("@/lib/stock-actions"); });
beforeEach(() => fakeDevices.reset());
describe("immutable purchase records", () => {
  it("adds a standard-priced item without quantity; adding the same id twice is refused", async () => {
    const material = { id: "rice", name: "Rice", unit: "kg" as const, costPerUnit: 80, lowStockLevel: 0 };
    await actions.saveMaterial(material);
    await expect(actions.saveMaterial({ ...material, costPerUnit: 90 })).rejects.toThrow(/cannot be modified/);
    expect(await db.getDb().materials.get("rice")).toEqual(material);
  });
  it("edits only name and standard price; the unit never changes; delete keeps history readable", async () => {
    const material = { id: "dal", name: "Dal", unit: "kg" as const, costPerUnit: 100, lowStockLevel: 0 };
    await actions.saveMaterial(material);
    await expect(actions.updateMaterial({ ...material, unit: "g" })).rejects.toThrow(/unit is fixed/);
    await actions.updateMaterial({ ...material, name: "Toor dal ", costPerUnit: 120 });
    expect(await db.getDb().materials.get("dal")).toMatchObject({ name: "Toor dal", costPerUnit: 120, unit: "kg" });
    const bill = await actions.recordStockEntry({ type: "purchase", supplierName: "Lyngdoh Traders", items: [{ materialId: "dal", qty: 5, unitCost: 118 }] });
    expect(bill.items[0]).toMatchObject({ name: "Toor dal", unit: "kg" });
    const back = await actions.recordStockEntry({ type: "return", purchaseId: bill.id, items: [{ materialId: "dal", qty: -1 }] });
    expect(back.items[0]).toMatchObject({ name: "Toor dal", unit: "kg", unitCost: 118 });
    expect(back.supplierName).toBe("Lyngdoh Traders");
    await actions.updateMaterial({ ...material, name: "Arhar dal", costPerUnit: 125 });
    expect((await db.getDb().stockEntries.get(bill.id))?.items[0]?.name).toBe("Toor dal");
    await actions.deleteMaterial("dal");
    expect(await db.getDb().materials.get("dal")).toBeUndefined();
    expect(await db.getDb().stockEntries.get(bill.id)).toBeDefined();
  });
  it("preserves the original invoice when an item is returned", async () => {
    const purchase = await actions.recordStockEntry({ id: "p1", type: "purchase", items: [{ materialId: "rice", qty: 5, unitCost: 80 }] });
    await expect(actions.recordStockEntry({ ...purchase, items: [{ materialId: "rice", qty: 9, unitCost: 80 }] })).rejects.toThrow(/cannot be modified/);
    await actions.recordStockEntry({ type: "return", purchaseId: "p1", items: [{ materialId: "rice", qty: -2 }] });
    expect(await db.getDb().stockEntries.get("p1")).toEqual(purchase);
    await expect(actions.recordStockEntry({ type: "return", purchaseId: "p1", items: [{ materialId: "rice", qty: -4 }] })).rejects.toThrow(/remaining/);
  });
  it("never deducts or reverses recipe ingredients on customer sales", async () => {
    await db.getDb().menu.put({ id: "dish", name: "Dish", price: 100, category: "Food", veg: true, gstRate: 0, available: true, station: "Kitchen", recipe: [{ materialId: "rice", qty: 1 }] });
    const lines = [{ itemId: "dish", name: "Dish", qty: 2, price: 100, veg: true, gstRate: 0, station: "Kitchen" }];
    await actions.recordSaleConsumption(lines, { orderUid: "bill1", billNo: "POS/0001" });
    await actions.reverseSaleConsumption(lines, { orderUid: "bill1", billNo: "POS/0001" });
    expect(await db.getDb().stockEntries.count()).toBe(0);
    expect(await db.getDb().outbox.count()).toBe(0);
  });
});
describe("bill desk purchases wait for the admin", () => {
  it("submits new items with a backdated purchase, pending until approval, then permits returns from that approval", async () => {
    const at = Date.now() - 7 * 86400000;
    const item = { id: "new-oil", name: "Groundnut oil", unit: "l" as const, costPerUnit: 140, lowStockLevel: 0 };
    const p = await actions.recordStockEntry({ type: "purchase", at, reference: "NEW-1", items: [{ materialId: item.id, qty: 5, unitCost: 150 }] }, { by: "Billdesk", login: "billdesk" }, [item]);
    expect(await db.getDb().materials.get(item.id)).toEqual(item);
    expect(p.at).toBe(at);
    expect(p.approval?.status).toBe("pending");
    expect(p.items[0]).toMatchObject({ name: "Groundnut oil", unit: "l", qty: 5, unitCost: 150 });
    await expect(actions.recordStockEntry({ type: "return", purchaseId: p.id, items: [{ materialId: item.id, qty: -1 }] }, { by: "Billdesk" })).rejects.toThrow(/admin approval/);
    const approved = await actions.decidePurchase(p.id, "approved", { name: "Admin" }, { billChecked: true });
    expect(approved.approval?.decidedAt).toBeGreaterThan(at + 48 * 3600000);
    const returned = await actions.recordStockEntry({ type: "return", purchaseId: p.id, items: [{ materialId: item.id, qty: -1 }] }, { by: "Billdesk" });
    expect(returned.items[0]?.unitCost).toBe(150);
    expect(returned.approval?.status).toBe("pending");
    expect((await db.getDb().outbox.toArray()).map((o) => o.kind)).toContain("material");
  });
  it("preserves a separate recording-time approval for a backdated admin purchase", async () => {
    const at = Date.now() - 7 * 86400000;
    const p = await actions.recordStockEntry({ type: "purchase", at, items: [{ materialId: "rice", qty: 5, unitCost: 80 }] });
    expect(p.approvedAt).toBeGreaterThan(at + 48 * 3600000);
    const r = await actions.recordStockEntry({ type: "return", purchaseId: p.id, items: [{ materialId: "rice", qty: -1 }] });
    expect(r.items[0]?.unitCost).toBe(80);
  });
  it("records a purchase as waiting, then an admin approves it only after checking the bill, or rejects it with a reason", async () => {
    await actions.saveMaterial({ id: "oil", name: "Oil", unit: "l", costPerUnit: 150, lowStockLevel: 0 });
    const p = await actions.recordStockEntry({ type: "purchase", reference: "INV-9", items: [{ materialId: "oil", qty: 5, unitCost: 150 }] }, { by: "Billdesk", login: "billdesk" });
    expect(p.approval).toMatchObject({ status: "pending", requestedBy: "Billdesk", requestedLogin: "billdesk" });
    await expect(actions.decidePurchase(p.id, "approved", { name: "Admin" })).rejects.toThrow(/Supplier bill checked/);
    await expect(actions.decidePurchase(p.id, "rejected", { name: "Admin" })).rejects.toThrow(/reason/);
    const ok = await actions.decidePurchase(p.id, "approved", { name: "Admin" }, { billChecked: true });
    expect(ok.approval).toMatchObject({ status: "approved", decidedBy: "Admin", billChecked: true });
    await expect(actions.decidePurchase(p.id, "rejected", { name: "Admin" }, { note: "late" })).rejects.toThrow(/Already approved/);
    const q = await actions.recordStockEntry({ type: "purchase", reference: "INV-10", items: [{ materialId: "oil", qty: 1, unitCost: 999 }] }, { by: "Billdesk" });
    const no = await actions.decidePurchase(q.id, "rejected", { name: "Admin" }, { note: "Price doesn't match the bill" });
    expect(no.approval).toMatchObject({ status: "rejected", note: "Price doesn't match the bill" });
  });
});
describe("an admin corrects a saved purchase's date", () => {
  const items = [{ materialId: "rice", qty: 2, unitCost: 80 }];
  const payments = [{ mode: "credit" as const, amount: 160 }];
  it("moves only the date; items, payment, approval and entry time stay, and the change syncs", async () => {
    const p = await actions.recordStockEntry({ type: "purchase", recordedAt: Date.now(), reference: "D-1", items, payments });
    const at = Date.now() - 5 * 86400000;
    await db.getDb().outbox.clear();
    const saved = await actions.updatePurchase(p.id, { at, items, reference: "D-1", payments });
    expect(saved).toEqual({ ...p, at });
    expect(await db.getDb().stockEntries.get(p.id)).toEqual(saved);
    expect(await db.getDb().outbox.count()).toBe(1);
  });
  it("keeps the date when it isn't given, and refuses a future or broken one", async () => {
    const p = await actions.recordStockEntry({ type: "purchase", at: Date.now() - 86400000, items });
    expect((await actions.updatePurchase(p.id, { items })).at).toBe(p.at);
    await expect(actions.updatePurchase(p.id, { at: Date.now() + 86400000, items })).rejects.toThrow(/no later than today/);
    await expect(actions.updatePurchase(p.id, { at: NaN, items })).rejects.toThrow(/valid purchase date/);
    expect((await db.getDb().stockEntries.get(p.id))?.at).toBe(p.at);
  });
  it("stays locked once goods were returned against the bill", async () => {
    const p = await actions.recordStockEntry({ type: "purchase", items });
    await actions.recordStockEntry({ type: "return", purchaseId: p.id, items: [{ materialId: "rice", qty: -1 }] });
    await expect(actions.updatePurchase(p.id, { at: p.at - 86400000, items })).rejects.toThrow(/supplier returns/);
  });
});
describe("stock counts and paid bills", () => {
  it("saves zero as a count, corrects and deletes it, and never moves stock levels", async () => {
    await actions.saveMaterial({ id: "rice", name: "Rice", unit: "kg", costPerUnit: 80, lowStockLevel: 0 });
    const c = await actions.recordStockCount([{ materialId: "rice", qty: 0 }], "Billdesk");
    expect(c.items).toEqual([{ materialId: "rice", qty: 0, name: "Rice", unit: "kg" }]);
    await actions.updateStockCount(c.id, [{ materialId: "rice", qty: 2.5 }]);
    expect(await db.getDb().stockEntries.get(c.id)).toMatchObject({ at: c.at, by: "Billdesk", items: [{ qty: 2.5 }] });
    await db.applyEntryToLevels(db.getDb(), "other", c);
    expect(await db.getDb().materialLevels.count()).toBe(0);
    await actions.deleteStockCount(c.id);
    expect(await db.getDb().stockEntries.get(c.id)).toBeUndefined();
    await expect(actions.recordStockCount([])).rejects.toThrow(/at least one/);
  });
  it("refuses to switch a paid Pay later bill to UPI or delete it, until the payment is voided", async () => {
    const ledger = await import("@/lib/ledger-actions");
    const items = [{ materialId: "w", qty: 1, unitCost: 1140 }];
    const p = await actions.recordStockEntry({ type: "purchase", items, payments: [{ mode: "credit", amount: 1140 }] });
    const pay = await ledger.recordLedgerEntry({ type: "vendor_payment", at: Date.now(), by: "Admin", amount: 1140, mode: "upi", supplierId: "s", allocations: [{ purchaseId: p.id, amount: 1140 }] });
    await expect(actions.updatePurchase(p.id, { items, payments: [{ mode: "upi", amount: 1140 }] })).rejects.toThrow(/already recorded as paid/);
    await actions.updatePurchase(p.id, { items, reference: "77", payments: [{ mode: "credit", amount: 1140 }] });
    await expect(actions.deletePurchase(p.id)).rejects.toThrow(/Void the payment/);
    await ledger.voidLedgerEntry(pay.id, "Admin", "wrong entry");
    await actions.updatePurchase(p.id, { items, payments: [{ mode: "upi", amount: 1140 }] });
  });
});
