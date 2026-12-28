/** A pretend cloud, in memory, for recording demos. The real one is never contacted. */
import { randomUUID } from "node:crypto";

const FEATURES = ["billing", "menu", "gst_reports", "manager_app", "insights", "purchases", "vendors", "recipes", "loyalty", "bookings", "admin_approval", "waiter_app", "qr_ordering", "online_ordering", "marketing", "gift_cards", "feedback", "accounting", "audit_log", "multi_outlet"];
const PRO_ONLY = ["recipes", "qr_ordering", "online_ordering", "marketing", "gift_cards", "feedback", "accounting", "audit_log", "multi_outlet"];
const USER = "00000000-0000-4000-8000-000000000001";

export class FakeCloud {
  constructor(outlet, now) {
    this.outlet = outlet; this.now = now; this.tick = 0; this.log = new Set();
    this.rid = outlet.id; this.records = new Map(); this.tables = { guest_orders: [], guest_reservations: [] };
    this.seq = { POS: outlet.lastBill ?? 0, KOT: outlet.lastKot ?? 0 }; this.numbers = new Map(); this.qr = outlet.lastQr ?? 0;
    this.sockets = new Set();
    const put = (kind, id, payload) => this.put(kind, id, payload);
    put("settings", "restaurant", { name: outlet.name, address: outlet.address, phone: outlet.phone, gstMode: "regular", gstin: outlet.gstin || "29ABCDE1234F1Z5", // the usual placeholder, nobody's number
      upiVpa: "sample@example", roundToRupee: true, kotByStation: true, paymentModes: ["cash", "upi", "card"], loyaltyPct: 2, categoryOrder: outlet.categories, ...outlet.settings });
    for (const m of outlet.menu) put("menu", m.id, m);
    for (const t of outlet.tables ?? []) put("table", t.id, t);
    for (const [kind, rows] of Object.entries(outlet.records ?? {})) for (const r of rows) put(kind, r.uid ?? r.id, r);
  }
  stamp() { this.tick += 1; return new Date(this.now() - 3000 + this.tick).toISOString().replace("Z", `${String(this.tick % 1000).padStart(3, "0")}+00:00`); }
  put(kind, id, payload, deleted = false) {
    const key = `${kind}:${id}`; const prev = this.records.get(key);
    const row = { restaurant_id: this.rid, kind, record_id: id, payload, deleted, updated_at: this.stamp(), version: (prev?.version ?? 0) + 1 };
    this.records.set(key, row); return row;
  }
  entitlements() {
    const pro = this.outlet.plan !== "basic";
    return { plan: this.outlet.plan, planName: pro ? "Pro" : "Basic", price: pro ? 699 : 299, quote: false, status: "active", paidUntil: "2027-12-31", trialEndsAt: null, live: true, complimentary: false, features: Object.fromEntries([...FEATURES.map((f) => [f, pro || !PRO_ONLY.includes(f)]), ["kds", false]]), seats: { manager: { used: 1, limit: 4 }, pos: { used: 1, limit: null }, waiter: { used: 1, limit: null } }, waiting: 0 };
  }
  storefront() {
    const o = this.outlet;
    const tables = (o.tables ?? []).filter((t) => /^room/i.test(t.section)).map(({ id, label, section }) => ({ id, label, section }));
    return { id: this.rid, slug: o.slug, name: o.name, address: o.address, phone: "", fssai: "", upiVpa: "sample@example", gstMode: "regular", pricesIncludeGst: false, categoryOrder: o.categories, qr: true, online: true, paused: false, prepMinutes: 20, minOrder: 0, message: "", live: true, menu: o.menu, tables, rooms: { on: tables.map((t) => t.id) }, branding: o.branding };
  }
  restaurant(o = this.outlet) { return { id: o.id, name: o.name, slug: o.slug, city: o.city ?? "", account_id: "acc", branding: { model: o.model, product: "restaurant_pos", ...o.branding }, ordering: { qr: true, online: true, rooms: { on: (o.tables ?? []).filter((t) => /^room/i.test(t.section)).map((t) => t.id) } }, created_at: "2026-01-01T00:00:00Z" }; }
  rpc(fn, a) {
    switch (fn) {
      case "restaurant_entitlements": return this.entitlements();
      case "account_feature": return true;
      case "touch_terminal": return "active";
      case "public_storefront": return this.storefront();
      case "guest_ordering_hours": return { hours: null, open: true };
      case "counter_state": return { is_main: true, main: true, asked: true };
      case "deleted_guest_keys": return [];
      case "closed_bill_facts": return [];
      case "allocate_restaurant_number": {
        const k = `${a._series}:${a._request_id}`;
        if (!this.numbers.has(k)) this.numbers.set(k, `${a._series}/${String(++this.seq[a._series]).padStart(4, "0")}`);
        return this.numbers.get(k);
      }
      case "push_restaurant_records_from": case "push_restaurant_records": {
        const out = [];
        for (const u of a._units) for (const r of u.rows) { const row = this.put(r.kind, r.record_id, r.payload, r.deleted); out.push({ kind: r.kind, record_id: r.record_id, status: "applied", version: row.version }); }
        this.nudge(); return out;
      }
      case "place_guest_order_v2": case "place_guest_order": {
        const t = (this.outlet.tables ?? []).find((x) => x.id === a._table_id); const byId = new Map(this.outlet.menu.map((m) => [m.id, m]));
        const lines = a._lines.map((l) => { const m = byId.get(l.itemId ?? l.id); const v = m?.variants?.find((x) => x.id === l.variantId); return { ...l, name: m?.name, price: l.price ?? v?.price ?? m?.price, veg: m?.veg }; });
        const total = lines.reduce((n, l) => n + l.price * l.qty, 0);
        const row = { id: randomUUID(), token: randomUUID(), code: `Q-${4820 + this.tables.guest_orders.length}`, restaurant_id: this.rid, status: "new", channel: a._channel, table_id: a._table_id || null, table_label: t?.label ?? null, customer_name: a._name ?? "", customer_phone: a._phone ?? "", note: a._note ?? "", lines, subtotal: total, total, payment: a._payment ?? "upi", pay_state: a._payment === "counter" ? "none" : "awaiting_confirm", qr_no: ++this.qr, order_type: a._order_type ?? "", guests: a._guests ?? null, created_at: new Date(this.now()).toISOString(), updated_at: new Date(this.now()).toISOString(), handled_by: "", order_uid: null, bill_no: null, whatsapp_opt_in: false, source: "qr", platform: null, is_test: false };
        this.tables.guest_orders.unshift(row); this.nudge(); return { id: row.id, token: row.token, code: row.code };
      }
      case "guest_order_status": { const o = this.tables.guest_orders.find((x) => x.id === a._id); return o ? { ...o } : null; }
      case "confirm_guest_order": case "request_guest_order_payment": { const o = this.tables.guest_orders.find((x) => x.id === a._id); if (o) o.pay_state = "awaiting_payment"; this.nudge(); return true; }
      case "outlet_sales": case "outlet_purchases": return ((fn === "outlet_sales" ? this.outlet.brandSales : this.outlet.brandSpend) ?? []).filter((r) => r.day >= a._from.slice(0, 10) && r.day <= a._to.slice(0, 10));
      case "push_menu": return this.outlet.menu.length;
      case "transfer_stock": return "tr-1";
      case "verify_admin_code": return true;
      case "approve_settlement": case "approve_admin_action": case "approve_bill_print": return randomUUID();
      default: this.log.add(`rpc ${fn}`); return null;
    }
  }
  rows(table) {
    switch (table) {
      case "restaurant_records": return [...this.records.values()];
      case "restaurants": return [this.outlet, ...(this.outlet.siblings ?? [])].map((o) => this.restaurant(o));
      case "restaurant_members": return [this.outlet, ...(this.outlet.siblings ?? [])].map((o) => ({ user_id: USER, restaurant_id: o.id, role: this.role ?? "owner", restaurants: { name: o.name, branding: this.restaurant(o).branding } }));
      case "profiles": return [{ id: USER, display_name: this.outlet.staff ?? "Asha" }];
      case "staff_logins": return [];
      case "accounts": return [{ id: "acc", plan_id: this.outlet.plan, status: "active", name: this.outlet.name }];
      case "plans": return [{ id: "basic", name: "Basic", sort: 1, max_outlets: 1 }, { id: "pro", name: "Pro", sort: 2, max_outlets: 50 }];
      case "restaurant_number_sequences": return Object.entries(this.seq).map(([series, last_sequence]) => ({ restaurant_id: this.rid, series, last_sequence }));
      default: if (this.tables[table]) return this.tables[table]; this.log.add(`table ${table}`); return [];
    }
  }
  /** Enough of PostgREST for the app's own queries. */
  rest(method, url, headers, body) {
    const name = url.pathname.replace("/rest/v1/", "");
    if (name.startsWith("rpc/")) return this.rpc(name.slice(4), body ?? {});
    let rows = this.rows(name);
    const cmp = (v, op, x) => { const s = typeof v === "number" ? Number(x) : x; const val = v ?? null; switch (op) { case "eq": return String(val) === x; case "neq": return String(val) !== x; case "gt": return val > s; case "gte": return val >= s; case "lt": return val < s; case "lte": return val <= s; case "is": return x === "null" ? val === null : String(val) === x; case "in": return x.slice(1, -1).split(",").map((q) => q.replace(/^"|"$/g, "")).includes(String(val)); default: return true; } };
    for (const [k, raw] of url.searchParams) {
      if (["select", "order", "limit", "offset", "on_conflict", "columns", "or", "and"].includes(k)) continue;
      const neg = raw.startsWith("not."); const v = neg ? raw.slice(4) : raw; const i = v.indexOf("."); const op = v.slice(0, i), x = v.slice(i + 1);
      const get = (r) => k.includes("->") ? k.split(/->>?/).reduce((o, p) => o?.[p], r) : r[k];
      rows = rows.filter((r) => neg !== cmp(get(r), op, x));
    }
    if (method === "PATCH") { for (const r of rows) Object.assign(r, body, { updated_at: new Date(this.now()).toISOString() }); if (rows.length) this.nudge(); }
    if (method === "POST") { const t = this.tables[name]; if (t) t.push(...[].concat(body)); return [].concat(body ?? []); }
    if (method === "DELETE") return [];
    const order = url.searchParams.get("order");
    if (order) { const [f, dir] = order.split(",")[0].split("."); rows = [...rows].sort((a, b) => (a[f] > b[f] ? 1 : a[f] < b[f] ? -1 : 0) * (dir === "desc" ? -1 : 1)); }
    const lim = Number(url.searchParams.get("limit")); const off = Number(url.searchParams.get("offset") ?? 0); if (lim) rows = rows.slice(off, off + lim);
    if ((headers.accept ?? "").includes("vnd.pgrst.object")) return rows[0] ?? null;
    return rows;
  }
  /** Wake every open screen, as realtime would. */
  nudge() { for (const f of this.sockets) f(); }
}
export { USER };
