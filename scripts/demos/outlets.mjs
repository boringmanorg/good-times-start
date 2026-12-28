/** Made-up outlets, one per kind of business. Names, menus, guests and figures are all invented. */
import { lines, order, kot, spread } from "./seed.mjs";

const item = (id, name, category, price, station, extra = {}) => ({ id, name, category, price, veg: true, gstRate: 5, station, available: true, ...extra });
const opt = (id, name, price, extra = {}) => ({ id, name, price, ...extra });
const table = (id, label, section, seats) => ({ id, label, section, seats, status: "free", runningTotal: 0 });
const brand = (color, tagline) => ({ theme: "classic", color, tagline });

/** Invented guests on invented numbers. */
const WHO = [["Arjun Mehta", "9000000401"], ["Sana Khan", "9000000402"], ["Vikram Nair", "9000000403"], ["Priya Das", "9000000404"], ["Neel Joshi", "9000000405"]].map(([name, phone]) => ({ name, phone }));
const sizes = (a, b, c) => [opt("s", "Small", a), opt("r", "Regular", b), opt("l", "Large", c)];
const milk = [opt("oat", "Oat milk", 50), opt("shot", "Extra shot", 40), opt("van", "Vanilla", 30)];

export function cafe(now) {
  const menu = [
    item("capp", "Cappuccino", "Coffee", 140, "Coffee bar", { variants: sizes(140, 170, 200), addons: milk, popular: true }),
    item("latte", "Café Latte", "Coffee", 150, "Coffee bar", { variants: sizes(150, 180, 210), addons: milk }),
    item("flat", "Flat White", "Coffee", 180, "Coffee bar", { addons: milk }), item("amer", "Americano", "Coffee", 120, "Coffee bar"),
    item("cold", "Cold Brew", "Coffee", 190, "Coffee bar", { popular: true }), item("mocha", "Mocha", "Coffee", 200, "Coffee bar", { addons: milk }),
    item("filter", "Filter Coffee", "Coffee", 90, "Coffee bar"), item("masala", "Masala Chai", "Tea", 80, "Coffee bar"), item("matcha", "Iced Matcha", "Tea", 220, "Coffee bar"), item("lemon", "Lemon Iced Tea", "Tea", 140, "Coffee bar"),
    item("crois", "Butter Croissant", "Bakes", 130, "Kitchen", { popular: true }), item("choc", "Chocolate Croissant", "Bakes", 160, "Kitchen"), item("ban", "Banana Bread", "Bakes", 120, "Kitchen"), item("cook", "Sea Salt Cookie", "Bakes", 90, "Kitchen"),
    item("avo", "Avocado Toast", "Plates", 280, "Kitchen"), item("grill", "Grilled Cheese", "Plates", 220, "Kitchen"), item("bagel", "Egg & Cheese Bagel", "Plates", 240, "Kitchen", { veg: false }),
  ];
  const T = (n, m) => lines(menu, n, m);
  return {
    key: "cafe", id: "10000000-0000-4000-8000-000000000001", slug: "corner-cup", name: "Corner Cup Coffee", model: "cafe", plan: "basic", staff: "Meera", address: "Demo outlet", phone: "", gstin: "", categories: ["Coffee", "Tea", "Bakes", "Plates"], branding: brand("#7a4a2b", "Small batch, big mornings"), lastBill: 1284, lastKot: 1702, menu,
    tables: [table("t1", "T1", "Inside", 2), table("t2", "T2", "Inside", 2), table("t3", "T3", "Inside", 4), table("t4", "T4", "Window", 2), table("t5", "T5", "Window", 2)],
    records: {
      customer: [{ id: "9000000111", phone: "9000000111", name: "Rohan Iyer", pointsAdjustment: 24, pointsApproved: true, createdAt: now - 9e9, priority: true }, { id: "9000000112", phone: "9000000112", name: "Riya Shah", pointsApproved: true, createdAt: now - 7e9 }],
      order: [order({ no: 0, type: "dine-in", table: ["t2", "T2", "Inside"], lines: T([["flat", 2], ["ban", 1]]), at: now - 14 * 60e3, status: "held" }), ...[21, 14, 9, 6, 3, 1].map((d, k) => order({ no: 900 + k, type: "takeaway", lines: T([["capp", 1], ["crois", 1]]), at: now - d * 864e5, customer: { name: "Rohan Iyer", phone: "9000000111" } })), ...spread({ from: 1206, count: 78, now, menu, type: "takeaway", mix: [["capp", 1], ["cold", 1], ["crois", 1], ["filter", 2], ["latte", 1], ["cook", 2], ["avo", 1]] })],
    },
  };
}

export function restaurant(now) {
  const menu = [
    item("papdi", "Papdi Chaat", "Starters", 160, "Kitchen"), item("tikka", "Paneer Tikka", "Starters", 280, "Tandoor", { popular: true }), item("chtik", "Chicken Tikka", "Starters", 320, "Tandoor", { veg: false, popular: true }), item("gobi", "Gobi 65", "Starters", 220, "Kitchen"),
    item("dal", "Dal Makhani", "Mains", 260, "Kitchen", { popular: true }), item("pbm", "Paneer Butter Masala", "Mains", 300, "Kitchen"), item("butter", "Butter Chicken", "Mains", 360, "Kitchen", { veg: false, popular: true }), item("fish", "Malabar Fish Curry", "Mains", 380, "Kitchen", { veg: false }), item("veg", "Vegetable Korma", "Mains", 240, "Kitchen"),
    item("naan", "Butter Naan", "Breads & Rice", 60, "Tandoor"), item("garlic", "Garlic Naan", "Breads & Rice", 80, "Tandoor"), item("roti", "Tandoori Roti", "Breads & Rice", 35, "Tandoor"), item("jeera", "Jeera Rice", "Breads & Rice", 150, "Kitchen"), item("biry", "Chicken Biryani", "Breads & Rice", 320, "Kitchen", { veg: false }),
    item("lime", "Fresh Lime Soda", "Drinks & Dessert", 90, "Bar"), item("lassi", "Sweet Lassi", "Drinks & Dessert", 110, "Bar"), item("gulab", "Gulab Jamun", "Drinks & Dessert", 100, "Kitchen"), item("kulfi", "Pista Kulfi", "Drinks & Dessert", 120, "Kitchen"),
  ];
  const T = (n) => lines(menu, n); const tab = (n, sec, seats) => table(n.toLowerCase(), n, sec, seats);
  const held = [["t2", "T2", "Main hall", [["butter", 1], ["dal", 1], ["naan", 4]], 32], ["t5", "T5", "Main hall", [["biry", 2], ["lime", 2]], 18], ["g1", "G1", "Garden", [["tikka", 1], ["chtik", 1], ["lassi", 3]], 46], ["g3", "G3", "Garden", [["fish", 1], ["jeera", 1]], 9]];
  return {
    key: "restaurant", id: "10000000-0000-4000-8000-000000000002", slug: "saffron-table", name: "The Saffron Table", model: "restaurant", plan: "basic", staff: "Kabir", address: "Demo outlet", categories: ["Starters", "Mains", "Breads & Rice", "Drinks & Dessert"], branding: brand("#b45309", "Family table, slow fire"), lastBill: 3410, lastKot: 5122, menu,
    tables: [tab("T1", "Main hall", 4), tab("T2", "Main hall", 4), tab("T3", "Main hall", 2), tab("T4", "Main hall", 6), tab("T5", "Main hall", 4), tab("T6", "Main hall", 2), tab("G1", "Garden", 6), tab("G2", "Garden", 4), tab("G3", "Garden", 2), tab("G4", "Garden", 4)],
    records: { order: [...held.map(([id, l, s, p, m]) => order({ type: "dine-in", table: [id, l, s], lines: T(p), at: now - m * 60e3, status: "held", customer: WHO[m % WHO.length] })), ...spread({ from: 3362, count: 48, now, menu, mix: [["butter", 1], ["dal", 1], ["naan", 3], ["biry", 1], ["tikka", 1], ["lime", 2], ["gulab", 2]], open: 12, close: 21 })] },
  };
}

export function bakery(now) {
  const kg = (a) => [opt("h", "½ kg", a), opt("k", "1 kg", a * 2 - 50), opt("d", "2 kg", a * 4 - 150)]; const extras = [opt("egg", "Eggless", 60), opt("msg", "Name on the cake", 0), opt("cand", "Candles & knife", 40)];
  const cake = (id, name, p, x = {}) => item(id, name, "Cakes", p, "Cake kitchen", { variants: kg(p), addons: extras, veg: false, ...x });
  const menu = [cake("truffle", "Chocolate Truffle", 550, { popular: true }), cake("black", "Black Forest", 480), cake("red", "Red Velvet", 620, { popular: true }), cake("pine", "Pineapple Cream", 450), cake("butters", "Butterscotch", 480), cake("mango", "Fresh Mango", 650),
    item("sour", "Sourdough Loaf", "Breads", 180, "Oven"), item("milkb", "Milk Bread", "Breads", 60, "Oven"), item("foc", "Focaccia", "Breads", 160, "Oven"), item("puff", "Veg Puff", "Savoury", 35, "Oven", { popular: true }), item("cpuff", "Chicken Puff", "Savoury", 50, "Oven", { veg: false }), item("roll", "Paneer Roll", "Savoury", 90, "Oven"),
    item("brown", "Fudge Brownie", "Treats", 90, "Oven"), item("cup", "Vanilla Cupcake", "Treats", 70, "Oven"), item("mac", "Macarons, box of 6", "Treats", 360, "Oven"), item("cookie", "Butter Cookies, 250 g", "Treats", 180, "Oven")];
  const mats = [["flour", "Maida", "kg", 42], ["cream", "Whipping cream", "l", 210], ["choc", "Dark chocolate", "kg", 520], ["butter", "Butter", "kg", 480], ["box", "Cake boxes", "pcs", 14]].map(([id, name, unit, costPerUnit]) => ({ id, name, unit, costPerUnit, lowStockLevel: 0 }));
  return {
    key: "bakery", id: "10000000-0000-4000-8000-000000000003", slug: "sugar-lane", name: "Sugar Lane Bakery", model: "cafe", plan: "basic", staff: "Nisha", address: "Demo outlet", categories: ["Cakes", "Breads", "Savoury", "Treats"], branding: brand("#be4b77", "Baked this morning"), lastBill: 842, lastKot: 611, menu, tables: [],
    records: { material: mats, supplier: [{ id: "s1", name: "City Dairy & Cream" }, { id: "s2", name: "Golden Flour Mills" }],
      stock_entry: [{ id: "p1", type: "purchase", at: now - 3 * 864e5, recordedAt: now - 3 * 864e5, supplierId: "s2", supplierName: "Golden Flour Mills", reference: "GF-2208", items: [{ materialId: "flour", qty: 50, unitCost: 42, name: "Maida", unit: "kg" }], payments: [{ mode: "upi", amount: 2100 }], by: "Nisha" }, { id: "p2", type: "purchase", at: now - 864e5, recordedAt: now - 864e5, supplierId: "s1", supplierName: "City Dairy & Cream", reference: "CD-774", items: [{ materialId: "cream", qty: 12, unitCost: 210, name: "Whipping cream", unit: "l" }, { materialId: "butter", qty: 5, unitCost: 480, name: "Butter", unit: "kg" }], payments: [{ mode: "credit", amount: 4920 }], by: "Nisha" }],
      order: spread({ from: 770, count: 72, now, menu, type: "takeaway", mix: [["puff", 4], ["brown", 2], ["truffle", 1], ["milkb", 1], ["cpuff", 2], ["red", 1], ["cup", 3], ["cookie", 1]], open: 8, close: 17 }) },
  };
}

export function stall(now) {
  const menu = [item("vada", "Vada Pav", "Quick bites", 30, "Stall", { popular: true }), item("pav", "Pav Bhaji", "Quick bites", 90, "Stall", { popular: true }), item("cheese", "Cheese Pav Bhaji", "Quick bites", 120, "Stall"), item("dabeli", "Dabeli", "Quick bites", 40, "Stall"), item("samosa", "Samosa, 2 pcs", "Quick bites", 40, "Stall"), item("sand", "Bombay Sandwich", "Quick bites", 70, "Stall"), item("chai", "Cutting Chai", "Drinks", 15, "Stall", { popular: true }), item("butterm", "Masala Chaas", "Drinks", 30, "Stall"), item("sugar", "Sugarcane Juice", "Drinks", 50, "Stall")].map((m) => ({ ...m, gstRate: 0 }));
  return { key: "stall", id: "10000000-0000-4000-8000-000000000004", slug: "chatpata", name: "Chatpata Corner", model: "cafe", plan: "basic", staff: "Raju", address: "Demo outlet", categories: ["Quick bites", "Drinks"], branding: brand("#c2410c", "Hot, spicy, quick"), settings: { gstMode: "unregistered" }, lastBill: 6120, lastKot: 4410, menu, tables: [],
    records: { order: spread({ from: 6000, count: 120, now, menu, type: "takeaway", mix: [["vada", 2], ["chai", 2], ["pav", 1], ["cheese", 1], ["dabeli", 2], ["samosa", 1], ["butterm", 2]], open: 15, close: 20.5 }) } };
}

export function bar(now) {
  const drink = (id, name, category, price, extra = {}) => item(id, name, category, price, "Bar", { gstRate: 0, vatRate: 20, ...extra });
  const menu = [drink("ipa", "Craft IPA, pint", "Beer", 320, { popular: true }), drink("lager", "House Lager, pint", "Beer", 260, { popular: true }), drink("wheat", "Belgian Wheat, pint", "Beer", 340), drink("pitch", "Lager Pitcher", "Beer", 890), drink("oldf", "Old Fashioned", "Cocktails", 480, { popular: true }), drink("negr", "Negroni", "Cocktails", 460), drink("marg", "Margarita", "Cocktails", 440), drink("gt", "Gin & Tonic", "Cocktails", 390), drink("whis", "Single Malt, 30 ml", "Spirits", 420), drink("rum", "Dark Rum, 30 ml", "Spirits", 220),
    item("wings", "Smoked Chicken Wings", "Bar food", 340, "Kitchen", { veg: false, popular: true }), item("nach", "Loaded Nachos", "Bar food", 280, "Kitchen"), item("fries", "Peri Peri Fries", "Bar food", 180, "Kitchen"), item("slide", "Lamb Sliders", "Bar food", 420, "Kitchen", { veg: false }), item("olive", "Olives & Feta", "Bar food", 220, "Kitchen"), item("tonic", "Tonic Water", "Soft drinks", 90, "Bar"), item("moj", "Virgin Mojito", "Soft drinks", 190, "Bar")];
  const T = (n) => lines(menu, n);
  const held = [["b1", "B1", "Bar counter", [["oldf", 2]], 22], ["b3", "B3", "Bar counter", [["lager", 1], ["fries", 1]], 12], ["h1", "H1", "High tables", [["ipa", 4], ["wings", 1], ["nach", 1]], 64], ["h3", "H3", "High tables", [["pitch", 2], ["slide", 1]], 41], ["l2", "L2", "Lounge", [["negr", 2], ["olive", 1]], 35]];
  return { key: "bar", id: "10000000-0000-4000-8000-000000000005", slug: "copper-tap", name: "The Copper Tap", model: "bar", plan: "pro", staff: "Dev", address: "Demo outlet", categories: ["Beer", "Cocktails", "Spirits", "Bar food", "Soft drinks"], branding: brand("#92400e", "Good pours, good company"), lastBill: 2207, lastKot: 4015, menu,
    tables: [table("b1", "B1", "Bar counter", 1), table("b2", "B2", "Bar counter", 1), table("b3", "B3", "Bar counter", 1), table("b4", "B4", "Bar counter", 1), table("h1", "H1", "High tables", 4), table("h2", "H2", "High tables", 4), table("h3", "H3", "High tables", 4), table("l1", "L1", "Lounge", 6), table("l2", "L2", "Lounge", 6)],
    records: { order: [...held.map(([id, l, s, p, m]) => order({ type: "dine-in", table: [id, l, s], lines: T(p), at: now - m * 60e3, status: "held", customer: WHO[m % WHO.length] })), ...spread({ from: 2170, count: 38, now, menu, mix: [["ipa", 2], ["lager", 3], ["wings", 1], ["fries", 1], ["oldf", 2], ["gt", 1], ["nach", 1]], open: 17, close: 21.4 })] } };
}

const roomMenu = [
  item("masd", "Masala Dosa", "Breakfast", 160, "Kitchen", { popular: true }), item("poha", "Kanda Poha", "Breakfast", 120, "Kitchen"), item("eggs", "Eggs to Order", "Breakfast", 180, "Kitchen", { veg: false }), item("panc", "Banana Pancakes", "Breakfast", 210, "Kitchen", { popular: true }),
  item("club", "Club Sandwich", "All day", 290, "Kitchen", { veg: false, popular: true }), item("pasta", "Penne Arrabbiata", "All day", 320, "Kitchen"), item("khich", "Dal Khichdi", "All day", 240, "Kitchen", { popular: true }), item("thali", "House Thali", "All day", 340, "Kitchen"), item("fried", "Veg Fried Rice", "All day", 220, "Kitchen"),
  item("coffee", "Filter Coffee", "Drinks", 80, "Kitchen", { popular: true }), item("chai", "Ginger Chai", "Drinks", 60, "Kitchen"), item("juice", "Fresh Orange Juice", "Drinks", 160, "Kitchen"), item("lassi", "Sweet Lassi", "Drinks", 120, "Kitchen"),
];

export function hotel(now) {
  const rooms = ["201", "202", "203", "204", "205", "206"].map((n) => table(`r${n}`, `Room ${n}`, "Rooms", 2));
  const T = (n) => lines(roomMenu, n);
  return { key: "hotel", id: "10000000-0000-4000-8000-000000000006", slug: "palm-court", name: "Palm Court Restaurant", model: "hotel_restaurant", plan: "pro", staff: "Farah", address: "Demo outlet", categories: ["Breakfast", "All day", "Drinks"], branding: brand("#0f5e59", "In-house dining"), lastBill: 1920, lastKot: 2604, lastQr: 311, menu: roomMenu,
    tables: [...rooms, ...[1, 2, 3, 4, 5].map((n) => table(`t${n}`, `T${n}`, "Restaurant", 4))],
    records: { order: [order({ type: "dine-in", table: ["r204", "Room 204", "Rooms"], lines: T([["masd", 2], ["coffee", 2]]), at: now - 11 * 36e5, status: "held", customer: { name: "Ananya Rao", phone: "9000000204" } }), order({ type: "dine-in", table: ["r201", "Room 201", "Rooms"], lines: T([["thali", 1]]), at: now - 3 * 36e5, status: "held", customer: { name: "J. Thomas", phone: "9000000201" } }), order({ type: "dine-in", table: ["t2", "T2", "Restaurant"], lines: T([["pasta", 1], ["club", 1], ["juice", 2]]), at: now - 26 * 60e3, status: "held" }), ...spread({ from: 1890, count: 30, now, menu: roomMenu, mix: [["masd", 1], ["coffee", 2], ["thali", 2], ["club", 1], ["juice", 1]], open: 8, close: 19 })] } };
}

export function hostel(now) {
  const beds = [table("r1", "Room 1", "Rooms", 2), ...["A", "B", "C", "D", "E", "F"].map((b) => table(`r2${b.toLowerCase()}`, `2${b}`, "Rooms", 1)), ...["A", "B", "C", "D"].map((b) => table(`r3${b.toLowerCase()}`, `3${b}`, "Rooms", 1)), table("r4", "Room 4", "Rooms", 2)];
  const T = (n) => lines(roomMenu, n);
  return { key: "hostel", id: "10000000-0000-4000-8000-000000000007", slug: "pinewood", name: "Pinewood Café", model: "hostel_cafe", plan: "pro", staff: "Tashi", address: "Demo outlet", categories: ["Breakfast", "All day", "Drinks"], branding: brand("#3f6212", "Backpackers' kitchen"), lastBill: 733, lastKot: 1190, lastQr: 88, menu: roomMenu,
    tables: [...beds, ...[1, 2, 3, 4].map((n) => table(`c${n}`, `C${n}`, "Café", 4))],
    records: { order: [order({ type: "dine-in", table: ["r1", "Room 1", "Rooms"], lines: T([["panc", 1], ["coffee", 1]]), at: now - 60 * 60e3, status: "held", customer: { name: "Lena", phone: "9000000301" } }), ...spread({ from: 690, count: 43, now, menu: roomMenu, types: ["takeaway", "dine-in", "dine-in"], mix: [["panc", 1], ["coffee", 2], ["chai", 2], ["khich", 1], ["fried", 1], ["poha", 1]], open: 7.5, close: 15, days: 1 })] } };
}

export function brandHQ(now) {
  const sib = (n, name, city) => ({ id: `10000000-0000-4000-8000-0000000000${n}`, slug: name.toLowerCase().replace(/\W+/g, "-"), name, city, model: "restaurant", branding: brand("#a32444", "") });
  const base = restaurant(now); const main = { ...base, key: "brand", ...sib(80, "Biryani House · Indiranagar", "Bengaluru"), plan: "pro", staff: "Zoya", categories: base.categories, menu: base.menu, tables: base.tables };
  const siblings = [sib(81, "Biryani House · Koramangala", "Bengaluru"), sib(82, "Biryani House · Whitefield", "Bengaluru"), sib(83, "Biryani House · Mysuru", "Mysuru")];
  const day = (i) => new Date(now - i * 864e5).toISOString().slice(0, 10); const sales = [], spend = [];
  [[main, 41000], [siblings[0], 52500], [siblings[1], 33800], [siblings[2], 27400]].forEach(([o, avg], k) => { for (let i = 0; i < 30; i += 1) { const w = [1.35, 0.85, 0.88, 0.94, 1, 1.12, 1.4][new Date(now - i * 864e5).getDay()]; const net = Math.round(avg * w * (0.94 + ((i * 7 + k * 5) % 11) / 90)); sales.push({ restaurant_id: o.id, day: day(i), bills: Math.round(net / 640), net, tax: Math.round(net * 0.05), dine_in: net * 0.6, takeaway: net * 0.25, delivery: net * 0.15, aggregator: 0, guest_ordered: net * 0.1 }); if (i % 2 === 0) spend.push({ restaurant_id: o.id, day: day(i), entries: 2, spend: Math.round(net * (0.62 + k * 0.05)) }); } });
  return { ...main, siblings, brandSales: sales, brandSpend: spend, records: { ...base.records, material: [["rice", "Basmati rice", "kg", 118], ["chick", "Chicken", "kg", 240], ["saff", "Saffron", "g", 310]].map(([id, name, unit, costPerUnit]) => ({ id, name, unit, costPerUnit, lowStockLevel: 0 })), stock_entry: [{ id: "x1", type: "purchase", at: now - 2 * 864e5, recordedAt: now - 2 * 864e5, items: [{ materialId: "rice", qty: 200, unitCost: 118, name: "Basmati rice", unit: "kg" }], payments: [{ mode: "bank", amount: 23600 }], reference: "BR-51" }] } };
}

/** A restaurant with a month behind it, for the owner's screens: sales, purchases, rent and one cancelled bill to look into. */
export function owner(now) {
  const base = restaurant(now); const day = 864e5;
  const buy = (n, d, sid, name, ref, items, mode) => ({ id: `b${n}`, type: "purchase", at: now - d * day, recordedAt: now - d * day, supplierId: sid, supplierName: name, reference: ref, items: items.map(([materialId, label, unit, qty, unitCost]) => ({ materialId, qty, unitCost, name: label, unit })), payments: [{ mode, amount: items.reduce((t, i) => t + i[3] * i[4], 0) }], by: "Kabir" });
  const mats = [["chick", "Chicken", "kg", 240], ["paneer", "Paneer", "kg", 340], ["rice", "Basmati rice", "kg", 118], ["oil", "Cooking oil", "l", 150], ["veg", "Vegetables", "kg", 45]];
  const M = (id, qty, cost) => { const m = mats.find((x) => x[0] === id); return [m[0], m[1], m[2], qty, cost ?? m[3]]; };
  const month = spread({ from: 2050, count: 44, now, menu: base.menu, days: 28, types: ["dine-in", "dine-in", "dine-in", "takeaway", "delivery"], mix: [["butter", 1], ["dal", 1], ["naan", 3], ["biry", 1], ["tikka", 1], ["lime", 2], ["gulab", 2], ["pbm", 1], ["chtik", 1]], open: 12, close: 21.5 });
  const bad = month[month.length - 9]; Object.assign(bad, { status: "void", voidedAt: bad.settledAt + 11 * 60e3, voidReason: "Guest left", voidedBy: "Counter" });
  const fresh = [15, 14, 13, 12, 10, 8, 7, 5, 3, 2, 1];
  return { ...base, plan: "pro", lastBill: 2050 + month.length, records: { material: mats.map(([id, name, unit, costPerUnit]) => ({ id, name, unit, costPerUnit, lowStockLevel: 0 })), supplier: [{ id: "s1", name: "Fresh Farm Poultry" }, { id: "s2", name: "Sri Balaji Provisions" }, { id: "s3", name: "Green Basket" }],
    stock_entry: fresh.flatMap((d, i) => [buy(i * 3, d, "s1", "Fresh Farm Poultry", `FF-${410 + i}`, [M("chick", 18 + (i * 5) % 11, d < 6 ? 268 : 240)], i % 3 ? "upi" : "credit"), ...(i % 2 ? [buy(i * 3 + 1, d, "s2", "Sri Balaji Provisions", `SB-${88 + i}`, [M("rice", 25), M("oil", 12 + i), M("paneer", 8 + (i % 4))], i % 4 === 1 ? "credit" : "bank")] : [buy(i * 3 + 2, d, "s3", "Green Basket", `GB-${230 + i}`, [M("veg", 48 + i * 3)], "cash")])]),
    ledger: [["rent", 45000, 14, "bank"], ["gas", 8400, 9, "upi"], ["utilities", 11200, 6, "upi"]].map(([category, amount, d, mode], i) => ({ id: `e${i}`, type: "expense", at: now - d * day, recordedAt: now - d * day, by: "Kabir", amount, mode, category })),
    order: [...base.records.order.filter((o) => o.status === "held"), ...month] } };
}
