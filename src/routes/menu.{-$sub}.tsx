import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { toast } from "sonner";
import { Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useRestaurantSettings } from "@/lib/use-settings";
import { SectionSwitch, SectionTimings } from "@/components/SectionTimings";
import { TandoorButton, TandoorNotice } from "@/components/TandoorSwitch";
import { MenuExcel } from "@/components/MenuExcel";
import { MenuBulkEdit } from "@/components/MenuBulkEdit";
import { Checkbox } from "@/components/ui/checkbox";
import { VegMark } from "@/components/VegMark";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { getDb, markDirty } from "@/lib/db";
import { isAdmin, useModelProfile, useStaff } from "@/lib/staff";
import { CATEGORIES } from "@/lib/seed";
import { Segmented } from "@/components/Segmented";
import { formatINR } from "@/lib/billing";
import { newUid } from "@/lib/sync-core";
import { DEFAULT_STATIONS, GST_RATES, PRICED_ORDER_TYPES, draftFromItem, itemFromDraft, inBook, orderCategories, type MenuBook, type MenuDraft } from "@/lib/menu-logic";
import { foodCostShare, recipeCost } from "@/lib/stock-logic";
import { featureOn } from "@/lib/plans";
import { useEntitlements } from "@/lib/use-entitlements";
import type { GstRate, InventoryItem, Material, MenuItem } from "@/lib/types";
import { Dropdown } from "@/components/Dropdown";
import { ConfirmButton } from "@/components/ConfirmButton";
import { cn } from "@/lib/utils";
import { can, needsPin } from "@/lib/permissions";
import { usePolicy } from "@/lib/use-policy";
import { AdminCodeGate } from "@/components/AdminCodeGate";
import { DishCosting } from "@/components/brand/DishCosting";
import { SILENT_PARAMS } from "@/lib/silent-route";

export const Route = createFileRoute("/menu/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => ({
    meta: [
      { title: "Menu — XTSY POS" },
      { name: "description", content: "Add dishes, portions, add-ons, prices, GST and stock. Changes reach every device." }, { property: "og:title", content: "Menu — XTSY POS" }, { property: "og:description", content: "Add dishes, portions, add-ons, prices, GST and stock. Changes reach every device." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },],
  }),
  component: MenuPage,
});

const inputClass = "mt-1 w-full rounded-lg border border-input bg-card px-3 py-2.5 text-sm";

interface StockDraft { tracked: boolean; quantity: string; threshold: string }

function OptionRows({ label, hint, rows, onChange, pricePlaceholder }: {
  label: string;
  hint: string;
  rows: { id: string; name: string; price: string }[];
  onChange: (rows: { id: string; name: string; price: string }[]) => void;
  pricePlaceholder: string;
}) {
  const update = (index: number, key: "name" | "price", value: string) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
  return (
    <fieldset className="rounded-lg border border-border p-3">
      <legend className="px-1 text-sm font-semibold">{label}</legend>
      <p className="text-xs text-muted-foreground">{hint}</p>
      <div className="mt-2 space-y-2">
        {rows.map((row, index) => (
          <div key={row.id} className="flex gap-2">
            <input aria-label={`${label} name`} value={row.name} maxLength={40} onChange={(e) => update(index, "name", e.target.value)} placeholder="Name" className="min-w-0 flex-1 rounded-lg border border-input bg-card px-3 py-2 text-sm" />
            <input aria-label={`${label} price`} value={row.price} inputMode="decimal" onChange={(e) => update(index, "price", e.target.value)} placeholder={pricePlaceholder} className="w-24 rounded-lg border border-input bg-card px-3 py-2 text-right text-sm" />
            <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${row.name || label}`} onClick={() => onChange(rows.filter((_, i) => i !== index))}><X /></Button>
          </div>
        ))}
      </div>
      <Button type="button" size="sm" variant="ghost" className="mt-1" onClick={() => onChange([...rows, { id: newUid().slice(0, 8), name: "", price: "" }])}><Plus />Add</Button>
    </fieldset>
  );
}

function RecipeRows({ rows, materials, price, onChange }: {
  rows: MenuDraft["recipe"];
  materials: Material[];
  price: number;
  onChange: (rows: MenuDraft["recipe"]) => void;
}) {
  const byId = new Map(materials.map((m) => [m.id, m]));
  const cost = Math.round(rows.reduce((sum, r) => sum + (Number(r.qty) || 0) * (byId.get(r.materialId)?.costPerUnit ?? 0), 0) * 100) / 100;
  const share = foodCostShare(cost, price);
  const update = (i: number, patch: Partial<MenuDraft["recipe"][number]>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <fieldset className="rounded-lg border border-border p-3">
      <legend className="px-1 text-sm font-semibold">Recipe (per portion)</legend>
      <p className="text-xs text-muted-foreground">Purchase items one portion uses. Used for food cost only — nothing is deducted when bills settle.</p>
      {materials.length === 0 ? <p className="mt-2 text-xs text-warning">Add items in Purchase first, then pick them here.</p> : null}
      <div className="mt-2 space-y-2">
        {rows.map((r, i) => {
          const m = byId.get(r.materialId);
          return (
            <div key={i} className="flex items-end gap-2">
              <label className="min-w-0 flex-1 text-xs font-medium">Item
                <Dropdown<string> ariaLabel={`Recipe item ${i + 1}`} className="mt-1" searchable value={r.materialId} onChange={(v) => update(i, { materialId: v })}
                  options={materials.map((x) => ({ value: x.id, label: `${x.name} (${x.unit})` }))} placeholder="Choose item" />
              </label>
              <label className="w-24 text-xs font-medium">Qty{m ? ` (${m.unit})` : ""}
                <input inputMode="decimal" aria-label={`Recipe quantity ${i + 1}`} value={r.qty} onChange={(e) => update(i, { qty: e.target.value })} className="mt-1 w-full rounded-lg border border-input bg-card px-2 py-2 text-right text-sm" />
              </label>
              <Button type="button" size="icon" variant="ghost" aria-label={`Remove recipe line ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}><Trash2 /></Button>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <Button type="button" size="sm" variant="outline" disabled={materials.length === 0} onClick={() => onChange([...rows, { materialId: "", qty: "" }])}><Plus />Add ingredient</Button>
        {rows.length ? <span className="text-sm">Cost {formatINR(cost)}{price > 0 ? <> · <span className={share > 0.35 ? "font-semibold text-warning" : ""}>food cost {Math.round(share * 100)}%</span></> : null}</span> : null}
      </div>
    </fieldset>
  );
}

function ItemEditor({ item, stock, categories, stations, materials, recipesOn, onClose }: {
  recipesOn: boolean;
  item: MenuItem | null;
  stock: InventoryItem | undefined;
  categories: string[];
  stations: string[];
  materials: Material[];
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<MenuDraft>(() => draftFromItem(item ?? undefined));
  const [stockDraft, setStockDraft] = useState<StockDraft>({
    tracked: stock?.tracked ?? false,
    quantity: String(stock?.quantity ?? 0),
    threshold: String(stock?.lowStockThreshold ?? 5),
  });
  const [errors, setErrors] = useState<string[]>([]);
  const set = <K extends keyof MenuDraft>(key: K, value: MenuDraft[K]) => setDraft((prev) => ({ ...prev, [key]: value }));
  // Bar / Pub outlets price liquor under state VAT instead of GST (outlet-model.ts).
  const liquorVat = useModelProfile().liquorVat || draft.vatRate.trim() !== "";
  const underVat = draft.vatRate.trim() !== "";

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const id = item?.id ?? newUid();
    const result = itemFromDraft(id, draft);
    if ("errors" in result) { setErrors(result.errors); return; }
    const quantity = Number(stockDraft.quantity);
    const threshold = Number(stockDraft.threshold);
    if (stockDraft.tracked && (!Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(threshold) || threshold < 0)) {
      setErrors(["Stock and low-stock level must be 0 or more."]);
      return;
    }
    const db = getDb();
    await db.menu.put({ ...result.item, stockTracked: stockDraft.tracked });
    const changes: ["menu" | "inventory", string][] = [["menu", id]];
    if (stockDraft.tracked || stock) {
      await db.inventory.put({
        id, menuItemId: id, name: result.item.name, unit: "portions",
        quantity: stockDraft.tracked ? quantity : stock?.quantity ?? 0,
        lowStockThreshold: stockDraft.tracked ? threshold : stock?.lowStockThreshold ?? 5,
        tracked: stockDraft.tracked, synced: false,
      });
      changes.push(["inventory", id]);
    }
    await markDirty(...changes);
    toast.success(item ? `${result.item.name} updated` : `${result.item.name} added`);
    onClose();
  };

  const remove = async () => {
    if (!item) return;
    await getDb().menu.delete(item.id);
    await markDirty(["menu", item.id]);
    toast.success(`${item.name} deleted`);
    onClose();
  };

  return (
    <form onSubmit={(event) => void save(event)} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium sm:col-span-2">Dish name
          <input required autoFocus maxLength={80} value={draft.name} onChange={(e) => set("name", e.target.value)} className={inputClass} />
        </label>
        <label className="block text-sm font-medium">Category
          <input list="menu-categories" maxLength={40} value={draft.category} onChange={(e) => set("category", e.target.value)} placeholder="Starters" className={inputClass} />
        </label>
        <label className="block text-sm font-medium">Kitchen station
          <input list="menu-stations" maxLength={40} value={draft.station} onChange={(e) => set("station", e.target.value)} className={inputClass} />
          <span className="mt-1 block text-xs font-normal text-muted-foreground">KOTs print and show per station</span>
        </label>
        <label className="block text-sm font-medium">{underVat ? "Price (₹, before VAT)" : "Price (₹, before GST)"}
          <input inputMode="decimal" disabled={draft.variants.length > 0} value={draft.variants.length ? "" : draft.price} onChange={(e) => set("price", e.target.value)} placeholder={draft.variants.length ? "Set by portions" : "0"} className={`${inputClass} disabled:bg-secondary`} />
        </label>
        {liquorVat ? (
          <div className="block text-sm font-medium">Tax
            <div className="mt-1 grid grid-cols-2 gap-1 rounded-lg border border-input p-1" role="radiogroup" aria-label="Tax on this item">
              {([["gst", "GST (food)"], ["vat", "State VAT (liquor)"]] as const).map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={(k === "vat") === underVat}
                  onClick={() => set("vatRate", k === "vat" ? (draft.vatRate || "20") : "")}
                  className={cn("rounded-md px-2 py-1.5 text-xs font-semibold", (k === "vat") === underVat ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>{l}</button>
              ))}
            </div>
          </div>
        ) : null}
        {underVat ? (
          <label className="block text-sm font-medium">State VAT %
            <input inputMode="decimal" value={draft.vatRate} onChange={(e) => set("vatRate", e.target.value)} placeholder="20" className={inputClass} />
            <span className="mt-1 block text-xs font-normal text-muted-foreground">Your state's VAT on this drink. Billed apart from GST and left out of GST returns.</span>
          </label>
        ) : (
          <label className="block text-sm font-medium">GST
            <Dropdown<GstRate> ariaLabel="GST rate" className="mt-1" value={draft.gstRate} onChange={(rate) => set("gstRate", rate)} options={GST_RATES.map((r) => ({ value: r, label: `${r}%` }))} />
          </label>
        )}
      </div>
      <datalist id="menu-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      <datalist id="menu-stations">{stations.map((s) => <option key={s} value={s} />)}</datalist>

      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Veg or non-veg">
        {([true, false] as const).map((veg) => (
          <button key={String(veg)} type="button" role="radio" aria-checked={draft.veg === veg} onClick={() => set("veg", veg)}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold ${draft.veg === veg ? "border-primary bg-primary-tint" : "border-border"}`}>
            <VegMark veg={veg} />{veg ? "Veg" : "Non-veg"}
          </button>
        ))}
        <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold">
          <input type="checkbox" checked={draft.popular} onChange={(e) => set("popular", e.target.checked)} />Show in Popular
        </label>
        <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold">
          <Switch checked={draft.available} onCheckedChange={(v) => set("available", v)} />Available
        </label>
        <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold">
          <Checkbox checked={!draft.posOnly} onCheckedChange={(v) => set("posOnly", v !== true)} />Show on menu and QR
        </label>
        <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold">
          <Checkbox checked={draft.combo} onCheckedChange={(v) => set("combo", v === true)} />Combo
        </label>
      </div>

      {draft.posOnly ? <p className="text-xs text-muted-foreground">Only Billdesk and admin can pick this dish. It stays off the QR menu, online ordering and Waiter Pro.</p> : null}

      {draft.combo ? <p className="text-xs text-muted-foreground">Listed in the separate Combos menu. Its price is final: no other discount applies to it.</p> : null}

      <OptionRows label="Portions" hint="Like Half and Full. The cashier picks one; each has its own price." rows={draft.variants} onChange={(rows) => set("variants", rows)} pricePlaceholder="₹" />
      <OptionRows label="Add-ons" hint="Extras the cashier can tick, like Extra cheese. Price can be 0." rows={draft.addons} onChange={(rows) => set("addons", rows)} pricePlaceholder="₹ extra" />

      {draft.variants.length === 0 ? (
        <fieldset className="rounded-lg border border-border p-3">
          <legend className="px-1 text-sm font-semibold">Different prices by order type</legend>
          <p className="text-xs text-muted-foreground">Leave blank to use the main price.</p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PRICED_ORDER_TYPES.map(({ v, l }) => (
              <label key={v} className="text-xs font-medium">{l}
                <input inputMode="decimal" value={draft.prices[v] ?? ""} onChange={(e) => set("prices", { ...draft.prices, [v]: e.target.value })} placeholder={draft.price || "—"} className="mt-1 w-full rounded-lg border border-input bg-card px-2 py-2 text-right text-sm" />
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {recipesOn ? <RecipeRows rows={draft.recipe} materials={materials} price={Number(draft.variants[0]?.price ?? draft.price) || 0} onChange={(rows) => set("recipe", rows)} /> : null}

      <fieldset className="rounded-lg border border-border p-3">
        <legend className="px-1 text-sm font-semibold">Portions in stock</legend>
        <label className="flex items-center gap-2 text-sm"><Switch checked={stockDraft.tracked} onCheckedChange={(v) => setStockDraft((s) => ({ ...s, tracked: v }))} />Count portions and stop selling at zero</label>
        {stockDraft.tracked ? (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="text-xs font-medium">Portions in stock
              <input inputMode="numeric" value={stockDraft.quantity} onChange={(e) => setStockDraft((s) => ({ ...s, quantity: e.target.value }))} className="mt-1 w-full rounded-lg border border-input bg-card px-2 py-2 text-right text-sm" />
            </label>
            <label className="text-xs font-medium">Warn when at or below
              <input inputMode="numeric" value={stockDraft.threshold} onChange={(e) => setStockDraft((s) => ({ ...s, threshold: e.target.value }))} className="mt-1 w-full rounded-lg border border-input bg-card px-2 py-2 text-right text-sm" />
            </label>
          </div>
        ) : null}
      </fieldset>

      {errors.length ? <ul role="alert" className="list-disc space-y-0.5 pl-5 text-sm text-destructive">{errors.map((e) => <li key={e}>{e}</li>)}</ul> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit">{item ? "Save dish" : "Add dish"}</Button>
        <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
        {item ? <ConfirmButton id={`delete-dish-${item.id}`} className={cn(buttonVariants({ variant: "ghost" }), "ml-auto text-destructive hover:text-destructive")} armedClassName="!bg-destructive !text-destructive-foreground"
          onConfirm={remove} confirm={<><Trash2 />Tap again to delete</>}><Trash2 />Delete</ConfirmButton> : null}
      </div>
    </form>
  );
}

function MenuPage() {
  const menu = useLiveQuery(() => getDb().menu.toArray(), [], []);
  const inventory = useLiveQuery(() => getDb().inventory.toArray(), [], []);
  const materials = useLiveQuery(async () => (await getDb().materials.toArray()).filter((m) => !m.archived).sort((a, b) => a.name.localeCompare(b.name)), [], []);
  const recipesOn = featureOn(useEntitlements(), "recipes");
  const { user } = useStaff();
  const canEdit = can(user, "menu.edit");
  usePolicy();
  // Food cost is admin-only unless the admin turns on Dish costing for the bill desk (Settings → Roles).
  const costingAllowed = recipesOn && can(user, "costing.view");
  const showFoodCost = costingAllowed && !needsPin(user, "costing.view");
  const [costingOpen, setCostingOpen] = useState(false);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<MenuItem | "new" | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const pickToggle = (ids: string[], on: boolean) => setPicked((prev) => { const n = new Set(prev); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });
  const endSelect = () => { setSelecting(false); setPicked(new Set()); setBulkOpen(false); };

  const settings = useRestaurantSettings();
  const hasCombos = menu.some((m) => m.combo);
  const [bookPick, setBook] = useState<MenuBook>("menu");
  const book: MenuBook = hasCombos ? bookPick : "menu";
  const categories = useMemo(() => orderCategories(menu.map((m) => m.category), settings.categoryOrder, CATEGORIES), [menu, settings.categoryOrder]);
  const stations = useMemo(() => [...new Set([...DEFAULT_STATIONS, ...menu.map((m) => m.station)])], [menu]);
  const shown = q.trim() ? menu.filter((m) => m.name.toLowerCase().includes(q.trim().toLowerCase())) : menu.filter((m) => inBook(m, book));
  const stockFor = (id: string) => inventory.find((i) => i.menuItemId === id);

  const showToGuests = async (id: string, show: boolean) => {
    await getDb().menu.update(id, (m) => { if (show) delete m.posOnly; else m.posOnly = true; });
    await markDirty(["menu", id]);
  };
  const toggle = async (id: string, available: boolean) => {
    await getDb().menu.update(id, { available });
    await markDirty(["menu", id]);
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl p-4 lg:p-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Menu</h1>
            <p className="text-sm text-muted-foreground">{menu.length} {menu.length === 1 ? "dish" : "dishes"}. Changes reach every device within seconds.</p>
          </div>
          {costingAllowed && !isAdmin(user) ? (
            <Button variant="outline" onClick={() => setCostingOpen(true)}>Dish costing</Button>
          ) : null}
          {canEdit ? (
            <div className="flex flex-wrap gap-2">
              {isAdmin(user) ? <SectionTimings categories={categories} by={user?.displayName ?? "Admin"} /> : null}
              {isAdmin(user) ? <TandoorButton menu={menu} by={user?.displayName ?? "Admin"} /> : null}
              <MenuExcel restaurant={settings.name} menuCount={menu.length} recipesOn={recipesOn} />
              <Button variant={selecting ? "secondary" : "outline"} onClick={() => (selecting ? endSelect() : setSelecting(true))}>{selecting ? "Done selecting" : "Bulk edit"}</Button>
              {isAdmin(user) ? <Button onClick={() => setEditing("new")}><Plus />Add dish</Button> : null}
            </div>
          ) : null}
        </div>
        <TandoorNotice menu={menu} canOpen={isAdmin(user)} className="mb-5" />
        <div className="relative mb-5 max-w-md">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a dish" className="w-full rounded-lg border border-input bg-card py-2.5 pl-9 pr-3 text-sm" />
        </div>
        {hasCombos ? <Segmented className="mb-5" ariaLabel="Menu or combos" value={book} onChange={(v) => { setBook(v); setQ(""); }} options={[{ value: "menu", label: "Menu" }, { value: "combos", label: "Combos" }]} /> : null}

        {selecting ? (
          <div className="sticky top-0 z-10 mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-primary/40 bg-card p-3 shadow-sm">
            <span className="text-sm font-semibold">{picked.size} selected</span>
            <Button size="sm" variant="ghost" onClick={() => pickToggle(shown.map((m) => m.id), true)}>Select all{q ? " shown" : ""} ({shown.length})</Button>
            <Button size="sm" variant="ghost" onClick={() => setPicked(new Set())} disabled={!picked.size}>Clear</Button>
            <Button size="sm" className="ml-auto" disabled={!picked.size} onClick={() => setBulkOpen(true)}>Edit selected</Button>
          </div>
        ) : null}

        {menu.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center">
            <p className="font-semibold">No dishes yet</p>
            <p className="mt-1 text-sm text-muted-foreground">{canEdit ? "Add your first dish, load the TAB Bistro menu, or import an Excel file." : "Ask the owner or a manager to add the menu."}</p>
          </div>
        ) : null}

        {categories.map((c) => {
          const rows = shown.filter((m) => m.category === c);
          if (!rows.length) return null;
          return (
            <section key={c} className="mb-6">
              <h2 className="mb-2 flex items-center gap-2 text-base font-bold">
                {selecting ? <Checkbox aria-label={`Select all in ${c}`} checked={rows.every((m) => picked.has(m.id))} onCheckedChange={(v) => pickToggle(rows.map((m) => m.id), v === true)} /> : null}
                <span className="min-w-0 flex-1">{c}</span>
                {isAdmin(user) && !selecting ? <SectionSwitch category={c} by={user?.displayName ?? "Admin"} /> : null}
              </h2>
              <div className="divide-y divide-border rounded-xl border border-border bg-card">
                {rows.map((m) => {
                  const stock = stockFor(m.id);
                  const low = stock?.tracked && stock.quantity <= stock.lowStockThreshold;
                  return (
                    <div key={m.id} className="flex flex-wrap items-center gap-x-3 px-4 py-3 sm:flex-nowrap">
                      {selecting ? <Checkbox aria-label={`Select ${m.name}`} checked={picked.has(m.id)} onCheckedChange={(v) => pickToggle([m.id], v === true)} /> : null}
                      <VegMark veg={m.veg} />
                      <div className="min-w-0 flex-1">
                        <div className={`line-clamp-2 break-words text-sm font-semibold ${m.available ? "" : "text-muted-foreground line-through"}`}>{m.name}{m.posOnly && (!canEdit || selecting) ? <span className="ml-2 inline-block whitespace-nowrap rounded bg-secondary px-1.5 py-0.5 text-xs font-semibold text-muted-foreground">POS only</span> : null}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {m.station}, {typeof m.vatRate === "number" ? `VAT ${m.vatRate}%` : `GST ${m.gstRate}%`}
                          {m.combo ? ", no other discounts" : ""}
                          {m.variants?.length ? `, ${m.variants.map((v) => v.name).join(" / ")}` : ""}
                          {m.addons?.length ? `, ${m.addons.length} add-on${m.addons.length === 1 ? "" : "s"}` : ""}
                          {(() => {
                            if (!showFoodCost) return null; // recipes (Pro) and Dish costing allowed for this login
                            const v = m.variants?.[0];
                            const cost = recipeCost(m, materials, v?.id);
                            if (!cost) return null;
                            const share = foodCostShare(cost, v?.price ?? m.price);
                            return <span className={share > 0.35 ? "font-semibold text-warning" : ""}>, food cost {Math.round(share * 100)}%</span>;
                          })()}
                        </div>
                      </div>
                      {canEdit && !selecting ? (
                        <label className={`order-last ml-7 inline-flex basis-full cursor-pointer items-center gap-2 text-xs sm:order-none sm:ml-0 sm:basis-auto sm:shrink-0 ${m.posOnly ? "font-semibold" : "text-muted-foreground"}`}>
                          <Checkbox checked={!m.posOnly} onCheckedChange={(v) => void showToGuests(m.id, v === true)} />
                          {m.posOnly ? "POS only" : "Show on menu and QR"}
                        </label>
                      ) : null}
                      {stock?.tracked ? (
                        <span className={`hidden rounded-md px-2 py-0.5 text-xs font-semibold sm:inline ${low ? "bg-gold/25 text-warning" : "bg-secondary text-muted-foreground"}`}>
                          {stock.quantity === 0 ? "Sold out" : `${stock.quantity} left`}
                        </span>
                      ) : null}
                      <span className="shrink-0 whitespace-nowrap text-right text-sm font-semibold sm:w-24">{m.variants?.length ? `from ${formatINR(m.price, 0)}` : formatINR(m.price, 0)}</span>
                      {/* Only an admin's change to a dish is accepted by the cloud: a switch here for others flipped back by itself (1 Jan 2027). */}
                      {canEdit ? <Switch aria-label={`${m.name} available`} checked={m.available} onCheckedChange={(v) => void toggle(m.id, v)} />
                        : <span className={`shrink-0 text-xs font-semibold ${m.available ? "text-success" : "text-destructive"}`}>{m.available ? "Available" : "Off"}</span>}
                      {canEdit ? <Button size="icon" variant="ghost" aria-label={`Edit ${m.name}`} onClick={() => setEditing(m)}><Pencil /></Button> : null}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
        {q && shown.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No dishes match "{q}"</p> : null}
      </div>

      <Dialog open={editing !== null} onOpenChange={(open) => { if (!open) setEditing(null); }}>
        <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
          <DialogTitle>{editing === "new" ? "Add dish" : editing ? `Edit ${editing.name}` : ""}</DialogTitle>
          {editing !== null ? (
            <ItemEditor
              key={editing === "new" ? "new" : editing.id}
              item={editing === "new" ? null : editing}
              stock={editing === "new" ? undefined : stockFor(editing.id)}
              categories={categories}
              stations={stations}
              materials={materials}
              recipesOn={recipesOn}
              onClose={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog open={bulkOpen} onOpenChange={(open) => { if (!open) setBulkOpen(false); }}>
        <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
          <DialogTitle>Bulk edit dishes</DialogTitle>
          {bulkOpen ? (
            <MenuBulkEdit items={menu.filter((m) => picked.has(m.id))} menu={menu} categories={categories} stations={stations} onDone={endSelect} />
          ) : null}
        </DialogContent>
      </Dialog>
      {costingOpen ? (
        <Dialog open onOpenChange={(o) => { if (!o) setCostingOpen(false); }}>
          <DialogContent className="max-h-[92vh] max-w-6xl overflow-y-auto">
            <DialogTitle className="sr-only">Dish costing</DialogTitle>
            <AdminCodeGate user={user} action="costing.view" label="Opening dish costing"><DishCosting enabled={recipesOn} /></AdminCodeGate>
          </DialogContent>
        </Dialog>
      ) : null}
    </AppShell>
  );
}
