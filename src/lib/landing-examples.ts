/*
 * What makes each keyword page its own page (owner, 25 Dec 2026: ranking work): a worked example
 * with sums the reader can check, and how a day runs on XTSY POS in that kind of outlet.
 * Only what the product does today; figures are always labelled as an example, never as results.
 */
export interface PageExample {
  h2: string;
  intro: string;
  rows: [label: string, amount: string][];
  /** The last line, shown in bold. */
  total: [label: string, amount: string];
  note: string;
  dayTitle: string;
  day: { step: string; text: string }[];
}

export const LANDING_EXAMPLES: Record<string, PageExample> = {
  "/restaurant-billing-software": {
    h2: "How a GST restaurant bill adds up",
    intro: "A table of three orders two paneer butter masala and four butter naan, and gets a 10% discount. The discount comes off first, then 5% GST is worked out on what is left.",
    rows: [["Paneer butter masala, 2 × ₹240", "₹480.00"], ["Butter naan, 4 × ₹40", "₹160.00"], ["Discount, 10%", "−₹64.00"], ["Taxable value", "₹576.00"], ["CGST 2.5%", "₹14.40"], ["SGST 2.5%", "₹14.40"], ["Round-off", "₹0.20"]],
    total: ["To pay", "₹605.00"],
    note: "Example prices. If your menu prices already include GST, the software works the tax out from inside the price instead.",
    dayTitle: "A bill, start to finish",
    day: [
      { step: "Open the table", text: "Tap the table and add dishes by name, by section or by search." },
      { step: "Send the KOT", text: "The kitchen gets a numbered ticket at its own station. Anything added later goes on a new KOT." },
      { step: "Print or show the bill", text: "The GST bill prints at the counter, or goes to the guest on WhatsApp as a picture." },
      { step: "Take the payment", text: "UPI, card, cash or a mix. The table clears for the next guests." },
      { step: "Close the day", text: "See the day's sales by payment mode, and check the cash figure against your drawer." },
    ],
  },
  "/restaurant-billing-app": {
    h2: "Which app goes on which device",
    intro: "One outlet, three apps, each on the device that person already uses. This is a typical set-up for a restaurant with one counter and two waiters.",
    rows: [["Counter computer or tablet", "POS Billdesk"], ["First waiter's phone", "Waiter Pro"], ["Second waiter's phone", "Waiter Pro"], ["Owner's phone", "POS Manager"]],
    total: ["Devices in all", "4, on the Basic plan"],
    note: "Basic includes 2 waiter devices. Pro has no limit on waiter phones.",
    dayTitle: "How to install it",
    day: [
      { step: "Open the link we send", text: "On the phone, tablet or computer, in Chrome or Safari." },
      { step: "Add it to the home screen", text: "It then opens like any other app, full screen, with its own icon." },
      { step: "Sign in with the staff login", text: "Each login opens only the screens that person's role allows." },
      { step: "The owner approves the device", text: "A new device can't bill until the owner says yes." },
    ],
  },
  "/cafe-pos": {
    h2: "A café bill, worked out",
    intro: "Two cappuccinos and a sandwich, taken at the counter and paid by UPI.",
    rows: [["Cappuccino, 2 × ₹160", "₹320"], ["Grilled sandwich", "₹180"], ["GST 5%", "₹25"]],
    total: ["To pay by UPI", "₹525"],
    note: "Example prices. One order makes two tickets: the coffees go to the coffee bar, the sandwich to the kitchen.",
    dayTitle: "A morning at a café counter",
    day: [
      { step: "Before opening", text: "Mark what's sold out, so nobody orders it." },
      { step: "The rush", text: "Tap the drink, pick size and milk, take UPI. The next guest is already ordering." },
      { step: "A regular walks in", text: "Find them by mobile number: their points and standing discount come up on the bill." },
      { step: "A supplier arrives", text: "Enter the milk bill at the counter; the owner approves it from their phone." },
      { step: "Closing", text: "See which drinks sold, by day and by item, and count the drawer against the cash sales." },
    ],
  },
  "/pos/small-restaurant": {
    h2: "Splitting a table's bill",
    intro: "Three friends eat together and each pays for their own dishes. Pick the dishes for one guest, take that payment, and the rest stays on the table. Each amount includes 5% GST.",
    rows: [["First guest, dishes of ₹480", "₹504"], ["Second guest, dishes of ₹380", "₹399"], ["Third guest, dishes of ₹400", "₹420"]],
    total: ["The whole table", "₹1,323"],
    note: "Example prices. Each guest can pay a different way: one by UPI, one by card, one in cash. A single bill can also be paid in several modes.",
    dayTitle: "An evening service",
    day: [
      { step: "Guests sit down", text: "The waiter opens the table on their own phone and takes the order there." },
      { step: "The kitchen starts", text: "Each station prints only its own dishes." },
      { step: "Guests move tables", text: "The running bill moves with them, or two tables are merged into one." },
      { step: "The bill is asked for", text: "The counter sees everything the waiter sent and prints one bill." },
      { step: "After service", text: "The owner checks sales, discounts and cancellations from home." },
    ],
  },
  "/pos/bakery": {
    h2: "What a one-kilo cake costs to make",
    intro: "On Pro, recipe costing works this out from your own supplier bills, so it moves when the price of cream moves.",
    rows: [["Flour and sugar", "₹45"], ["Cream and butter", "₹130"], ["Eggs and fruit", "₹60"], ["Box and board", "₹35"], ["Cost to make", "₹270"], ["Selling price before tax", "₹750"]],
    total: ["Left after ingredients", "₹480 (cost is 36% of the price)"],
    note: "Example figures. Wages, rent and power come out of what is left. Try your own numbers in our free food cost calculator.",
    dayTitle: "A day at a cake shop",
    day: [
      { step: "Morning bake", text: "Set what's on the shelf today and mark the rest sold out." },
      { step: "Counter sales", text: "Tap the cake, choose flavour and size, take the payment, hand over the bill." },
      { step: "Pre-orders (Pro)", text: "A customer orders from your QR menu with a pickup time; you confirm before baking." },
      { step: "Supplies come in", text: "Enter the supplier's bill and mark it paid or Pay later." },
      { step: "Evening", text: "See which cakes sold, so tomorrow's bake is planned on numbers." },
    ],
  },
  "/pos/street-food": {
    h2: "A stall's day in four lines",
    intro: "This is what an owner can see at closing time without a notebook.",
    rows: [["UPI sales", "₹3,100"], ["Cash sales", "₹2,400"], ["Total sales", "₹5,500"], ["Supplies bought", "₹1,900"]],
    total: ["Left before rent and wages", "₹3,600"],
    note: "Example figures, not a promise of earnings.",
    dayTitle: "A day at the stall",
    day: [
      { step: "Set up", text: "Open POS Billdesk on your phone. No computer, no printer, no cables." },
      { step: "Serve", text: "Tap the plates ordered and take UPI or cash." },
      { step: "Send the bill", text: "If a customer wants one, it goes to them on WhatsApp as a picture." },
      { step: "Signal drops", text: "Keep billing. The sales sync when the network is back." },
      { step: "Pack up", text: "Check the cash in hand against the cash sales on the phone." },
    ],
  },
  "/pos/bar": {
    h2: "One tab, two taxes",
    intro: "A table orders food and drinks. Food carries GST, liquor carries state VAT, and the bill keeps the two apart.",
    rows: [["Food", "₹800"], ["GST on food, 5%", "₹40"], ["Liquor", "₹1,200"], ["VAT on liquor, 20% in this example", "₹240"]],
    total: ["To pay", "₹2,280"],
    note: "Example prices. Liquor VAT is set by each state, so 20% is only for illustration. Ask your CA for your state's rate.",
    dayTitle: "A night behind the bar",
    day: [
      { step: "Open the tab", text: "One running bill per table for the whole evening." },
      { step: "Every round", text: "Drinks go to the bar's ticket, food to the kitchen's." },
      { step: "A drink is sent back", text: "Cancelling it needs the admin code, and the audit log keeps who and when (Pro)." },
      { step: "Last orders", text: "Split the tab by drinks and dishes, each part paid by UPI, card or cash." },
      { step: "Month end", text: "Liquor VAT totals stand on their own, away from the GST figures." },
    ],
  },
  "/pos/hotel-restaurant": {
    h2: "A room's running bill",
    intro: "Room 204 orders three times in a day. Each order goes to the kitchen by itself, and all three wait on one bill.",
    rows: [["Breakfast", "₹360"], ["Evening tea and snacks", "₹240"], ["Dinner", "₹620"]],
    total: ["Food so far, before tax", "₹1,220"],
    note: "Example prices. A restaurant inside a hotel can fall under a different GST rate depending on the hotel, so confirm yours with your CA.",
    dayTitle: "From the room to the bill",
    day: [
      { step: "The guest scans the room's QR", text: "Your menu opens in the phone's browser, with the room already known." },
      { step: "The kitchen gets the KOT", text: "The room number is on the ticket, so the tray goes to the right door." },
      { step: "The bill waits", text: "It sits beside the restaurant's open tables, so staff see it all evening." },
      { step: "Before check-out", text: "The front desk asks, the counter prints one bill, and the guest pays once." },
    ],
  },
  "/pos/hostel-cafe": {
    h2: "A hostel café's week",
    intro: "Keeping the café apart from the beds shows whether the café pays for itself.",
    rows: [["Orders from room QR codes", "₹8,400"], ["Orders at the counter", "₹11,600"], ["Café sales", "₹20,000"], ["Purchases for the café", "₹7,000"]],
    total: ["Left before wages and power", "₹13,000"],
    note: "Example figures, not results from a real hostel.",
    dayTitle: "A day at the hostel café",
    day: [
      { step: "Breakfast", text: "Guests order at the counter or from the QR code in their room." },
      { step: "During the day", text: "Travellers pay as they go, or let it run on the room's bill." },
      { step: "Someone new walks in", text: "They order and pay like in any café. No room needed." },
      { step: "Check-out morning", text: "Open room bills are settled at the counter before the guest leaves." },
    ],
  },
  "/pos/multi-outlet": {
    h2: "Two outlets, side by side",
    intro: "Outlet A sells more, but the useful number is what each keeps after purchases.",
    rows: [["Outlet A sales", "₹4,20,000"], ["Outlet A purchases", "₹1,47,000 (35%)"], ["Outlet A keeps", "₹2,73,000"], ["Outlet B sales", "₹3,10,000"], ["Outlet B purchases", "₹1,24,000 (40%)"], ["Outlet B keeps", "₹1,86,000"]],
    total: ["Together, before wages and rent", "₹4,59,000"],
    note: "Example figures. B spends 40 paise of each rupee on purchases against A's 35, so B's suppliers and wastage are the place to look first.",
    dayTitle: "Opening the next outlet",
    day: [
      { step: "Copy the first outlet", text: "Menu, settings, purchase items and suppliers carry over." },
      { step: "Set its own tables and staff", text: "Each outlet has its own counters, logins and bill numbers." },
      { step: "Push price changes", text: "Change a dish once and send it to the outlets you choose." },
      { step: "Move stock", text: "A transfer leaves one outlet and arrives at the other in one entry." },
      { step: "Compare", text: "Rank outlets over 7, 30 or 90 days." },
    ],
  },
};
