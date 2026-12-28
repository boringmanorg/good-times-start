/**
 * The films: what each kind of outlet does differently, played on the real app with made-up outlets.
 * `say` starts a beat (its caption); `hold` is how long a screen stays, in seconds.
 */
const COUNTER = "/restaurant/tables?app=pos";
const A = { focus: "bill" };
const NAME = "[placeholder^='Guest name']", MOBILE = "[placeholder^='Mobile']", COUNT = "select[aria-label^='Total number']";

export const FILMS = {
  cafe: { outlet: "cafe", time: "10:40", title: "Cafés and coffee shops", line: "The queue moves fast, so the counter comes first.", chips: ["Counter first", "Sizes and extras", "Points for regulars"], plan: "Basic", accent: "#8a5a34", async play(f) {
    const pos = await f.on("pos", "computer", COUNTER, { role: "cashier" }); await pos.ready(/^New takeaway bill/);
    f.say("Opens on the counter, not on tables"); await pos.shot(1); await pos.tap(/^New takeaway bill/, { hold: 0.4, settle: 900 });
    f.say("Size, milk and extras in a few taps"); await pos.tap("Coffee", { hold: 0.3 }); await pos.tap(/^Cappuccino/, { focus: "[role=dialog]" }); await pos.tap(/^Large/, { focus: "[role=dialog]", hold: 0.4 }); await pos.tap(/^Oat milk/, { focus: "[role=dialog]" }); await pos.tap(/^Add to bill/, { ...A, hold: 0.7 });
    f.say("Three letters bring back a regular"); await pos.type(NAME, "Roh", { step: 1, ...A }); await pos.tap(/Rohan Iyer/, { ...A, hold: 0.9 }); await pos.pick(COUNT, "1", A);
    f.say("Drinks go to the coffee bar"); await pos.tap(/^KOT/, { ...A, hold: 0.3 }); await pos.tap(/^Tap to send/, { ...A, hold: 0.4, settle: 1300 }); await pos.slips(1.6);
    f.say("UPI for the exact amount, then done"); await pos.toasts(false); await pos.tap("UPI", { hold: 1.1, settle: 900, focus: "[role=dialog]" }); await pos.tap("Payment received", { hold: 1.5, settle: 1300, focus: "[role=dialog]" });
  } },
  restaurant: { outlet: "restaurant", time: "20:45", title: "Small restaurants", line: "Every table, every waiter and the kitchen, in step.", chips: ["Live tables", "Waiters on phones", "Split bills"], plan: "Basic", accent: "#b45309", async play(f) {
    const pos = await f.on("pos", "computer", COUNTER, { role: "cashier" }); await pos.ready(/^Table T2/); const way = await f.on("way", "phone", "/restaurant/waiter?app=waiter", { role: "captain" }); await way.ready(/^T4/);
    f.say("The whole floor, live"); await pos.shot(1.6);
    f.say("The waiter takes the order at the table"); await way.shot(0.5); await way.tap(/^T4/, { hold: 0.4 }); await way.tap(/Paneer Tikka/, { hold: 0.3 }); await way.tap("Mains", { hold: 0.3 }); await way.tap(/Butter Chicken/, { hold: 0.3 }); await way.tap("Breads & Rice", { hold: 0.3 }); await way.tap(/Garlic Naan/, { hold: 0.3 });
    await way.tap(/^Order/, { hold: 0.4 }); await way.type(NAME, "Imran", { step: 5, hold: 0.15 }); await way.type(MOBILE, "9000000131", { step: 10, hold: 0.15 }); await way.pick(COUNT, "4", { hold: 0.25 }); await way.tap(/^Send/, { hold: 0.35 }); await way.tap(/^Tap again to send/, { settle: 1500, hold: 0.5 });
    f.say("Each kitchen station gets its own ticket"); await way.slips(2);
    f.say("The counter sees the table fill up"); await pos.settle(2500); await pos.shot(1.2); await pos.tap(/^Table T4/, { settle: 1500, ...A, hold: 1 });
    f.say("Four friends, one table, separate bills"); await pos.tap("Split", { hold: 0.35 }); await pos.tap("Split the bill", { hold: 0.35, focus: "[role=dialog]" }); await pos.tap(/^(More|Add one|One more|Add) Paneer Tikka/, { hold: 0.35, focus: "[role=dialog]" }); await pos.shot(1.3, "[role=dialog]");
  } },
  bakery: { outlet: "bakery", time: "16:40", title: "Cake shops and bakeries", line: "One cake, many ways, on a tablet by the display.", chips: ["Weights and extras", "Bills on WhatsApp", "Supplier bills"], plan: "Basic", accent: "#be4b77", async play(f) {
    const tab = await f.on("tab", "tablet", COUNTER, { role: "cashier" }); await tab.ready(/^New takeaway bill/); await tab.tap(/^New takeaway bill/, { quiet: true, settle: 900 }); await tab.tap("Cakes", { quiet: true });
    const o = await f.on("mgr", "tablet", "/stock?app=manager"); await o.ready("Spent this month"); const r = await f.on("rep", "tablet", "/reports?app=manager"); await r.ready("Items");
    f.say("Your cakes on a tablet at the counter"); await tab.shot(1.2);
    f.say("Weight, eggless, a name on top"); await tab.tap(/^Chocolate Truffle/, { focus: "[role=dialog]" }); await tab.tap(/^1 kg/, { focus: "[role=dialog]", hold: 0.4 }); await tab.tap(/^Eggless/, { focus: "[role=dialog]", hold: 0.4 }); await tab.tap(/^Name on the cake/, { focus: "[role=dialog]" }); await tab.tap(/^Add to bill/, { ...A, hold: 0.6 });
    await tab.type(NAME, "Asha", { step: 4, ...A, hold: 0.2 }); await tab.type(MOBILE, "9000000121", { step: 10, ...A, hold: 0.2 }); await tab.pick(COUNT, "1", { ...A, hold: 0.2 }); await tab.tap(/^KOT/, { quiet: true }); await tab.tap(/^Tap to send/, { quiet: true, settle: 1300 });
    f.say("Paid, and the bill goes on WhatsApp"); await tab.toasts(false); await tab.tap("Cash", { ...A, hold: 0.35 }); await tab.tap(/^Settle/, { settle: 1500, hold: 0.5, focus: "[role=dialog]" }); await tab.scroll("Send bill on WhatsApp", 1.4, "[role=dialog]");
    f.say("Know what is owed to suppliers"); await o.tap("Pay later", { hold: 1.7 });
    f.say("And what sold best today"); await r.tap("Items", { settle: 900, quiet: true }); await r.scroll("Items sold", 1.7);
  } },
  stall: { outlet: "stall", time: "19:30", title: "Street food and stalls", line: "No computer, no printer. Just your phone.", chips: ["Bills on a phone", "UPI or cash", "No printer needed"], plan: "Basic", accent: "#c2410c", async play(f) {
    const ph = await f.on("pho", "phone", COUNTER, { role: "cashier" }); await ph.ready(/^New takeaway bill/); await ph.tap(/^New takeaway bill/, { quiet: true, settle: 900 });
    f.say("Your phone is the counter"); await ph.shot(0.9); await ph.tap(/^Vada Pav/, { hold: 0.3 }); await ph.tap(/^1?\s?Vada Pav/, { hold: 0.3 }); await ph.tap(/Cutting Chai/, { hold: 0.3 }); await ph.tap(/Pav Bhaji/, { hold: 0.6 });
    f.say("The total adds itself up"); await ph.tap(/View bill/, { hold: 0.6 }); await ph.type(NAME, "Amit", { step: 4, hold: 0.2 }); await ph.type(MOBILE, "9000000117", { step: 10, hold: 0.2 }); await ph.pick(COUNT, "1", { hold: 0.2 }); await ph.tap(/^KOT/, { quiet: true }); await ph.tap(/^Tap to send/, { settle: 1300, quiet: true }); await ph.shot(0.5);
    f.say("The guest scans and pays"); await ph.toasts(false); await ph.tap("UPI", { settle: 900, hold: 1.4 });
    f.say("The bill goes on WhatsApp"); await ph.tap("Payment received", { settle: 1500, hold: 1.7 });
    f.say("Every sale of the evening, counted"); await ph.tap("Close", { quiet: true, settle: 800 }); await ph.tap("Summary", { settle: 2800, hold: 1.7 });
  } },
  bar: { outlet: "bar", time: "21:40", title: "Pubs and bars", line: "Long tabs, food and liquor taxed their own way.", chips: ["Running tabs", "GST and liquor VAT", "Split by item"], plan: "Pro", accent: "#92400e", async play(f) {
    const m = await f.on("mgr", "computer", "/reports?app=manager", { role: "owner" }); await m.ready("GST"); await m.tap("GST", { settle: 900, quiet: true });
    const pos = await f.on("pos", "computer", COUNTER, { role: "cashier" }); await pos.ready(/^Table H1/);
    f.say("Every open tab, and how long it has run"); await pos.shot(1.5);
    f.say("One more round"); await pos.tap(/^Table H1/, { settle: 1200, ...A, hold: 0.6 }); await pos.tap("Beer", { hold: 0.35 }); await pos.tap(/House Lager/, { hold: 0.4, ...A }); await pos.tap(/^\+? ?Peri Peri Fries/, { ...A, hold: 0.4 }); await pos.tap(/^KOT/, { ...A, hold: 0.3 }); await pos.tap(/^Tap to send/, { ...A, settle: 1300, hold: 0.4 });
    f.say("Drinks to the bar, food to the kitchen"); await pos.slips(2);
    f.say("Split by who had what"); await pos.tap("Split", { hold: 0.35 }); await pos.tap("Split the bill", { hold: 0.35, focus: "[role=dialog]" }); await pos.tap(/^(More|Add one|One more|Add) Craft IPA/, { hold: 0.3, focus: "[role=dialog]" }); await pos.tap(/^(More|Add one|One more|Add) Craft IPA/, { hold: 0.3, focus: "[role=dialog]" }); await pos.tap(/^(More|Add one|One more|Add) Smoked/, { hold: 1, focus: "[role=dialog]" });
    f.say("GST on food, VAT on liquor, kept apart"); await m.scroll(/^Liquor under state VAT/, 2);
  } },
  hotel: { outlet: "hotel", time: "20:10", title: "Hotels with a restaurant", line: "Dinner starts with a scan in Room 204.", chips: ["A QR in every room", "Added to the room's bill", "Settled at check-out"], plan: "Pro", accent: "#0f5e59", async play(f) {
    const g = await f.on("gst", "phone", "/order/palm-court?table=r204", { signedIn: false }); await g.ready("Add Dal Khichdi"); const pos = await f.on("pos", "computer", COUNTER, { role: "cashier" }); await pos.ready(/^Table Room 204/);
    f.say("The guest scans the code in the room"); await g.shot(1.3);
    f.say("No app to install. Pick and order"); await g.scroll("Add Dal Khichdi", 0.4); await g.tap("Add Dal Khichdi", { hold: 0.35 }); await g.tap("Add Sweet Lassi", { hold: 0.4 }); await g.tap(/Review order/, { hold: 0.5 });
    await g.type("[role=dialog] input:not([type=checkbox])", "Ananya Rao", { step: 5, hold: 0.2 }); await g.type("[role=dialog] input[inputmode], [role=dialog] input[type=tel]", "9000000204", { step: 10, hold: 0.2 }); await g.tap(/^Place order/, { settle: 1800, hold: 1 });
    f.say("It rings at the counter"); await pos.settle(2500); await pos.shot(0.7); await pos.tap(/^Bookings/, { hold: 1, focus: "[role=dialog]" });
    f.say("Added to the room, paid at check-out"); await pos.tap("Pay later", { settle: 1200, hold: 0.7, focus: "[role=dialog]" }); await pos.tap(/^Add to Room 204/, { settle: 1200, hold: 1.2, focus: "[role=dialog]" }); await pos.tap(/^Confirm merge/, { settle: 1500, hold: 0.4 });
    f.say("And the kitchen knows which room"); await pos.slips(1.9);
  } },
  hostel: { outlet: "hostel", time: "15:20", title: "Hostels with a café", line: "Some guests walk in. Some order from their bunk.", chips: ["Counter and bed orders", "Pay now or later", "The café's own sales"], plan: "Pro", accent: "#3f6212", async play(f) {
    const pos = await f.on("pos", "computer", COUNTER, { role: "cashier" }); await pos.ready(/^New takeaway bill/); const g = await f.on("gst", "phone", "/order/pinewood?table=r2b", { signedIn: false }); await g.ready("Add Banana Pancakes"); const r = await f.on("rep", "computer", "/reports?app=manager", { role: "owner" }); await r.ready("Items");
    f.say("Counter, café tables and rooms in one place"); await pos.shot(1.7);
    f.say("Room 2, Bed B is hungry"); await g.shot(1.1); await g.scroll("Add Banana Pancakes", 0.3); await g.tap("Add Banana Pancakes", { hold: 0.35 }); await g.tap("Add Ginger Chai", { hold: 0.35 }); await g.tap(/Review order/, { hold: 0.4 });
    await g.type("[role=dialog] input:not([type=checkbox])", "Jonas", { step: 5, hold: 0.2 }); await g.type("[role=dialog] input[inputmode], [role=dialog] input[type=tel]", "9000000302", { step: 10, hold: 0.2 }); await g.tap(/^Place order/, { settle: 1800, hold: 0.9 });
    f.say("Ask for UPI now, or put it on their bill"); await pos.settle(2500); await pos.tap(/^Bookings/, { hold: 1.3, focus: "[role=dialog]" }); await pos.tap("Pay later", { settle: 1200, hold: 0.7, focus: "[role=dialog]" }); await pos.tap(/^Accept & send/, { settle: 700, hold: 0.35, focus: "[role=dialog]" }); await pos.tap(/^(Tap|Confirm)/, { settle: 1600, hold: 0.4 });
    f.say("The kitchen ticket names the bed"); await pos.slips(1.8);
    f.say("The café's sales, apart from room rent"); await r.shot(1.9);
  } },
  brand: { outlet: "brandHQ", time: "12:00", title: "Brands with several outlets", line: "Four kitchens, one screen.", chips: ["Sales together", "One menu everywhere", "Stock between outlets"], plan: "Pro", accent: "#a32444", async play(f) {
    const m = await f.on("mgr", "computer", "/brand?app=manager"); await m.ready("Sales together");
    f.say("Every outlet's sales, side by side"); await m.shot(1.5); await m.tap("This month", { hold: 1 });
    f.say("What each one has left after purchases"); await m.scroll("Sales less purchases", 1.8);
    f.say("Send stock from one outlet to another"); await m.scroll("Send the stock", 0.4); await m.pick("select", "10000000-0000-4000-8000-000000000081", { hold: 0.35 }); await m.pick("select", "rice", { nth: 1, hold: 0.35 }); await m.type(/^Quantity/, "40", { step: 1, hold: 0.5 }); await m.tap("Send the stock", { hold: 1.1, settle: 1000 }); 
    f.say("Change the menu once, copy it to all"); await m.scroll("Copy the menu across", 0.4); for (const nth of [0, 1, 2]) await m.tap("input[type=checkbox]", { nth, hold: 0.3 }); await m.tap(/^Copy the menu/, { hold: 1.4, settle: 1000 });
  } },
  owner: { outlet: "owner", time: "21:50", title: "The owner's view", line: "The day's sales, wherever you are.", chips: ["Sales as they happen", "Advice from your bills", "Profit after costs"], plan: "Pro", accent: "#a32444", async play(f) {
    const d = await f.on("dsh", "computer", "/dashboard?app=manager"); await d.ready("Total sales"); const i = await f.on("ins", "computer", "/reports?app=manager"); await i.ready("Insights"); await i.tap("This month", { settle: 1500, quiet: true }); await i.tap("Insights", { settle: 1500, quiet: true });
    const l = await f.on("los", "computer", "/reports?app=manager"); await l.ready("Loss watch"); await l.tap("Loss watch", { settle: 1500, quiet: true }); const b = await f.on("buy", "computer", "/stock?app=manager"); await b.ready("Spent this month"); const a = await f.on("acc", "computer", "/accounts?app=manager"); await a.ready("Profit & loss"); await a.page.waitForFunction(() => /Sales before GST\s+₹[1-9]/.test(document.body.innerText), { timeout: 20000 }); await a.settle(1500); // sales arrive after purchases
    f.say("Today at a glance"); await d.shot(2);
    f.say("What to push, price or pair next"); await i.scroll("What to try next", 2);
    f.say("A bill cancelled after payment? You'll know"); await l.scroll(/^Check today/, 2);
    f.say("See which supplier costs more this month"); await b.scroll("What stands out", 2);
    f.say("And what the month really made"); await a.shot(2.2);
  } },
};
