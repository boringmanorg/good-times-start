export type OrderType = "dine-in" | "takeaway" | "delivery" | "swiggy" | "zomato";
/** "credit" is an amount the guest pays later (a due); "points" is loyalty points spent. */
export type PaymentMode = "cash" | "upi" | "card" | "pluxee" | "wallet" | "credit" | "points" | "gift_card";
export type TableStatus = "free" | "occupied" | "billed" | "reserved";
/** "served" hides a ticket from the kitchen screen once it has left the pass. */
export type KotStatus = "new" | "preparing" | "ready" | "served";

export type GstRate = 0 | 5 | 12 | 18 | 28;

/** A priced choice such as Half / Full, or an add-on such as Extra cheese. */
export interface MenuOption {
  id: string;
  name: string;
  price: number;
  /** A portion can differ from its dish, e.g. the Veg version of a pasta. */
  veg?: boolean;
  /** Extra ingredients this portion or add-on uses, on top of the dish's own recipe. */
  recipe?: { materialId: string; qty: number }[];
}

export interface MenuItem {
  id: string;
  name: string;
  category: string;
  /** Base price, or the price of the first portion when portions exist. */
  price: number;
  veg: boolean;
  gstRate: GstRate;
  /** Kitchen station that receives this dish's KOT. */
  station: string;
  available: boolean;
  /** Internal dish ("Show on menu and QR" unticked): only Billdesk and admin can pick it. Off the QR menu, online ordering and Waiter Pro; the cloud refuses guest orders for it. */
  posOnly?: boolean;
  popular?: boolean;
  stockTracked?: boolean;
  /** Portions; when present the cashier must pick one. */
  variants?: MenuOption[];
  addons?: MenuOption[];
  /** Price overrides by order type, e.g. a higher Swiggy price. Ignored for dishes with portions. */
  prices?: Partial<Record<OrderType, number>>;
  /** Saved recipe for future recipe management; not deducted at settlement. */
  recipe?: { materialId: string; qty: number }[];
  /** What comes with the dish, e.g. a breakfast platter's contents. */
  description?: string;
  /** Served only between these times (24h "HH:MM"), e.g. breakfast. */
  hours?: { from: string; to: string };
  /** Liquor priced under state VAT (Bar / Pub model): this rate replaces GST on the dish. */
  vatRate?: number;
  /** A combo: listed in the separate Combos menu, and its price is final, so bill and guest discounts skip it (100% NC still covers it). */
  combo?: boolean;
}

export interface CartLine {
  /** Identifies the line: the menu item id, plus portion and add-ons when chosen. */
  itemId: string;
  /** Menu item this line came from (for stock); absent on plain lines where it equals itemId. */
  menuItemId?: string;
  variant?: string;
  addons?: { name: string; price: number }[];
  name: string;
  price: number;
  qty: number;
  veg: boolean;
  gstRate: number;
  /** Set on liquor billed under state VAT; the line then carries no GST. */
  vatRate?: number;
  /** Bill discounts skip this line (a combo or group price). */
  noDiscount?: boolean;
  station: string;
  note?: string;
}

export interface Order {
  id?: number;
  /** Global id shared by every device of the restaurant. Local `id` differs per device. */
  uid?: string;
  billNo: string;
  /** UUID receipt key returned to the server allocator for this bill. */
  numberRequestId?: string | undefined;
  /** Settled part of a split bill: the running bill it came from. */
  splitOf?: string | undefined;
  /**
   * This running bill carries on a bill that was closed elsewhere while a counter kept adding to it
   * (owner, 21 Dec 2026: D2 and Hut 1). A counter still holding the old bill open drops its stale
   * copy and continues here (cloud-sync retireContinuedBills).
   */
  continuationOf?: string | undefined;
  /** Cloud approval for settling with the admin code (Reception set to "On with admin code"). */
  settleApproval?: string | undefined;
  /** Cloud approval for printing this running bill with the admin code (needed for its first number). */
  printApproval?: string | undefined;
  /** Cloud approval for a discount given with the admin code (cashier/captain set to "On with admin code"). */
  discountApproval?: string | undefined;
  /** Cloud approval for cancelling items the kitchen already has, with the admin code. */
  kotEditApproval?: string | undefined;
  /** Cloud approval for a cashier's or waiter's bill paid with loyalty points (always needs the admin code). */
  pointsApproval?: string | undefined;
  /** The number on an earlier printed copy, kept when the cloud had to give the bill a new one. */
  printedBillNo?: string | undefined;
  orderType: OrderType;
  tableId?: string | undefined;
  /** Table name as printed, e.g. "T4"; kept with the bill in case the table is renamed later. */
  tableLabel?: string | undefined;
  tableSection?: string | undefined;
  settledAt?: number;
  settledDeviceId?: string;
  /** Cloud-stamped at settlement: manager-entered sales count as visits but never mint loyalty points. */
  loyaltyEligible?: boolean;
  /** First settlement time, kept when an admin corrects the bill; the 48-hour window runs from it. */
  originalSettledAt?: number | undefined;
  /** Admin corrections after settlement: who, when, why, and the payments/totals before and after. */
  amendments?: import("./bill-amend-logic").Amendment[];
  lines: CartLine[];
  subtotal: number;
  discountPct: number;
  discountAmt: number;
  cgst: number;
  sgst: number;
  roundOff: number;
  total: number;
  payments: { mode: PaymentMode; amount: number; giftCardCode?: string }[];
  status: "held" | "settled" | "void";
  voidReason?: string;
  cancelledAt?: number;
  serviceChargePct?: number;
  serviceCharge?: number;
  /** Value before GST after discount (excludes service charge and liquor under VAT). */
  taxable?: number;
  /** Liquor under state VAT: value after discount, and the VAT on it (Bar / Pub). */
  vatTaxable?: number | undefined;
  vat?: number | undefined;
  /** Tax rules this bill was made under. */
  tax?: { inclusive?: boolean; exempt?: boolean; roundToRupee?: boolean };
  customer?: { name?: string; phone?: string; gstin?: string };
  /** Delivery orders: where the rider takes it (printed on the bill). */
  deliveryAddress?: string;
  /** Number of guests covered by this bill. */
  guestCount?: number | undefined;
  /** Exact guest arrival linked by explicit Start order. */
  reservationId?: string | undefined;
  /** In-house guest's booking in ZimmerStack: the bill follows it to another room (front-desk/room-moves.ts). */
  stay?: { booking: number; rooms: string[] } | undefined;
  /** Guest's phone as the last 10 digits, kept indexed so their visits load quickly. */
  customerId?: string;
  /** Who settled or voided the bill, for the staff report. */
  closedBy?: string;
  feedback?: { rating: 1 | 2 | 3 | 4 | 5; comment?: string; at: number };
  createdAt: number;
  synced: boolean;
  cloudUserId?: string;
  kotSubmittedQty?: Record<string, number>;
  /** KOT quantities already allocated to settled split bills; excluded from the remaining bill's kitchen-pending calculation. */
  kotSettledQty?: Record<string, number>;
  /** Placed by the guest: from a table QR code or the online ordering page. */
  source?: "qr" | "online" | "waiter";
  /** Guest order codes (e.g. Q-4821) that make up this bill. */
  guestCodes?: string[];
  /** QR series number (QR/0001) of the guest order that opened this QR bill; the POS number comes at settlement. */
  qrNo?: string;
}

export interface CartDraft {
  id: string;
  reservationId?: string | undefined;
  tableId?: string | undefined;
  /** The running bill this draft builds on; a draft for a bill that has since closed is discarded. */
  orderUid?: string | undefined;
  lines: CartLine[];
  discountPct: number;
  customer?: { name?: string; phone?: string; gstin?: string };
  guestCount?: number | undefined;
  updatedAt: number;
  /** What the kitchen had of this bill when the draft was saved, to tell this device's unsent items apart. */
  sentQty?: Record<string, number> | undefined;
  /** Shared order lines when this local draft was saved; distinguishes local deltas from shared unsent items. */
  baseLines?: CartLine[] | undefined;
  /** When items were first picked for cancellation and not yet sent; they go back after CANCEL_WAIT_MS. */
  cancelSince?: number | undefined;
}

export interface InventoryItem {
  id: string;
  menuItemId: string;
  name: string;
  unit: string;
  quantity: number;
  lowStockThreshold: number;
  tracked: boolean;
  synced: boolean;
}

export interface RestaurantTable {
  id: string;
  label: string;
  section: string;
  seats: number;
  status: TableStatus;
  runningTotal: number;
  since?: number | undefined;
  /** Who is taking this table's first order, on which device, since when (see table-hold.ts). */
  heldBy?: string | undefined;
  heldDevice?: string | undefined;
  heldAt?: number | undefined;
}

export interface Kot {
  id?: number;
  /** Global id shared by every device of the restaurant. */
  uid?: string;
  orderId: number;
  orderUid?: string;
  tableId?: string | undefined;
  tableLabel?: string | undefined;
  tableSection?: string | undefined;
  submissionId?: string;
  /** UUID receipt key returned to the server allocator for this KOT submission. */
  numberRequestId?: string | undefined;
  kotNo?: string;
  /** Number printed on paper by an older counter before the cloud assigned `kotNo`. */
  printedKotNo?: string;
  orderType?: OrderType;
  billNo: string;
  station: string;
  /** "cancel" tickets tell the station to stop making these items. */
  kind?: "order" | "cancel";
  /** Guest QR order this ticket came from (QR/0023), printed at the top, never on an item. */
  qrNo?: string | undefined;
  /** The order's own note (pickup time, delivery address, the guest's message); item notes stay on items. */
  orderNote?: string | undefined;
  lines: { itemId?: string; name: string; qty: number; note?: string | undefined }[];
  status: KotStatus;
  createdAt: number;
}

export interface RestaurantSettings {
  name: string;
  businessType?: "hotel" | "restaurant";
  legalName?: string;
  address?: string;
  phone?: string;
  gstin?: string;
  fssai?: string;
  upiVpa?: string;
  billFooter?: string;
  /** Optional service charge %, offered per dine-in bill and off by default. */
  serviceChargePct?: number;
  /** Highest discount % cashiers and captains can give. */
  staffDiscountLimit?: number;
  /** GST registration type; regular charges CGST + SGST. */
  gstMode?: "regular" | "composition" | "unregistered";
  /** Menu prices already include GST. */
  pricesIncludeGst?: boolean;
  /** Swiggy/Zomato pay GST on their orders (section 9(5)); bills for them carry no GST. Default on. */
  aggregatorGstByOperator?: boolean;
  /** Round bill totals to the rupee (default on). */
  roundToRupee?: boolean;
  /** SAC code for restaurant service, printed on GSTR-1 HSN summary. */
  sac?: string;
  /** Send unsent items to the kitchen automatically when a bill is settled. */
  autoKotOnSettle?: boolean;
  /** Payment buttons shown when settling. */
  paymentModes?: PaymentMode[];
  /** KOT: one ticket per kitchen station (default) or one combined ticket. */
  kotByStation?: boolean;
  /** Text printed at the top of every KOT, e.g. "Kitchen copy". */
  kotHeader?: string;
  /** Menu sections in the order they appear on the printed menu. */
  categoryOrder?: string[];
  /** Letters bill numbers start with ("TAB" → TAB/0001); set in the cloud, POS when missing. */
  billPrefix?: string;
  /** When the current books started (ms); set in the cloud by a fresh start. */
  booksFrom?: number;
  /** Loyalty: % of each bill earned back as points (1 point = ₹1). 0 turns loyalty off. */
  loyaltyPct?: number;
  /** What Reception and Waiter may do (Settings → Roles); missing parts use the defaults. */
  rolePolicy?: import("./role-policy").SavedRolePolicy;
  /** Retired fixed admin PIN (kept so old settings still read); "On with admin code" uses adminCode. */
  adminPin?: import("./role-policy").PinHash;
  /** Secret for the 30-second admin code (Settings → Roles). Codes are made and checked on each device, offline. */
  adminCode?: import("./admin-code").AdminCodeKey;
  /** Terminals (device ids) the admin has enabled for Marketing; no other terminal may open it. */
  marketingDevices?: string[];
  /** Tandoor closed from the Menu page: when, by whom, and the dishes it switched off (missing = open). */
  tandoorClosed?: { at: number; by: string; ids: string[] };
  /** The admin's ticks from the last time the tandoor was closed, by dish id. */
  tandoorPicks?: Record<string, boolean>;
  /** Menu sections' own timings and hand switches (section-hours.ts). */
  sectionHours?: Record<string, import("./section-hours").SectionWindow[]>;
  sectionOverride?: Record<string, import("./section-hours").SectionOverride>;
  /** WhatsApp number the closing report goes to. */
  closingReportPhone?: string;
  updatedAt?: number;
}

export type StockUnit = "kg" | "g" | "l" | "ml" | "pcs" | "dozen" | "packet";

/** A raw material such as Paneer or Basmati rice. Stock comes from the ledger, not a stored number. */
export interface Material {
  id: string;
  name: string;
  unit: StockUnit;
  /** Warn when stock falls to or below this. */
  lowStockLevel: number;
  /** Last known cost per unit, for valuing stock. */
  costPerUnit?: number;
  archived?: boolean;
}

export interface Supplier {
  id: string;
  name: string;
  phone?: string;
  gstin?: string;
  note?: string;
}

/**
 * One append-only stock movement. Quantities are signed: purchases add, sales
 * and wastage subtract, and counts add the difference to what was on the books.
 */
export interface StockEntry {
  id: string;
  /** transfer_out / transfer_in are the two sides of a brand stock transfer (transfer_stock). */
  type: "purchase" | "sale" | "wastage" | "count" | "return" | "transfer_out" | "transfer_in";
  at: number;
  /** When it was entered on the POS. `at` is the bill's date (midnight for a past date), so this gives the time. */
  recordedAt?: number;
  /** name and unit are copied when the entry is recorded, so history still reads correctly after an item is renamed or deleted. */
  items: { materialId: string; qty: number; unitCost?: number; name?: string; unit?: StockUnit }[];
  supplierId?: string;
  /** Supplier invoice number, or the bill number for sales. */
  reference?: string;
  note?: string;
  by?: string;
  /** Original supplier purchase; only linked returns use this field. */
  purchaseId?: string;
  /** Both sides of a brand stock transfer share this id. */
  transferId?: string;
  /** The outlet at the other end of a transfer. */
  otherOutlet?: string;
  otherOutletName?: string;
  supplierName?: string;
  /** Direct admin purchases are approved when recorded, independently of the supplier purchase date. */
  approvedAt?: number;
  /** Purchases and returns recorded by the bill desk wait for an admin's approval; none = recorded by an admin (approved). */
  approval?: PurchaseApproval;
  /** How a purchase was paid (split allowed). Older purchases have none: "payment not recorded". */
  payments?: import("./purchase-pay-logic").PurchasePayment[];
  /** Paid total minus the items total, within ±₹100 (₹1,248.60 paid as ₹1,249 → +0.40). */
  roundOff?: number;
}

/** How a ledger entry was paid. "Pay later" isn't one: a ledger entry is money that moved. */
export type LedgerMode = "cash" | "upi" | "card" | "bank";

/**
 * Money outside bills and purchases (ledger-logic.ts): paying a vendor for "Pay later" bills,
 * an expense, or other income. Append-only; a mistake is voided with a reason, never edited.
 */
export interface LedgerEntry {
  id: string;
  type: "vendor_payment" | "expense" | "income";
  /** When the money moved. */
  at: number;
  recordedAt: number;
  by: string;
  amount: number;
  mode: LedgerMode;
  /** Expense or income category (EXPENSE_CATEGORIES / INCOME_CATEGORIES). */
  category?: string;
  supplierId?: string;
  supplierName?: string;
  /** A vendor payment set against "Pay later" bills; any rest is an advance to that vendor. */
  allocations?: { purchaseId: string; amount: number }[];
  reference?: string;
  note?: string;
  void?: { at: number; by: string; reason: string };
}

export interface PurchaseApproval {
  status: "pending" | "approved" | "rejected";
  /** Display name and login of who recorded it. */
  requestedBy: string;
  requestedLogin?: string;
  requestedAt: number;
  decidedBy?: string;
  decidedAt?: number;
  /** The admin checked the supplier bill (invoice no., items, quantities, prices) before approving. */
  billChecked?: boolean;
  /** Reason for a rejection, or a note with the approval. */
  note?: string;
}

export interface Customer {
  /** Phone number with country code stripped to digits, e.g. "9876543210". */
  id: string;
  phone: string;
  name?: string;
  /** Loyalty points balance comes from bills; this holds manual adjustments only. */
  pointsAdjustment?: number;
  /** False until an owner/manager approves a counter-added guest for points. Missing = existing guest. */
  pointsApproved?: boolean;
  /** Payments received against amounts the guest owed (bills paid as "Due"). */
  duesPaid?: { id: string; amount: number; mode: PaymentMode; at: number; by?: string }[];
  note?: string;
  createdAt: number;
  /** WhatsApp consent. Offers only ever go to guests with optIn true. */
  whatsapp?: { optIn: boolean; at: number; source?: string; lastMessagedAt?: number };
  /** Bill and visit messages on WhatsApp: on unless set to false for this guest (offers stay opt-in). */
  billMessages?: boolean;
  /** Priority guest: starred in the directory, in name suggestions and on their bill. */
  priority?: boolean;
  /** Standing discount the admin set for this guest, applied when they're picked on a bill. */
  discountPct?: number;
}

/** One counter's cash drawer closed at the end of a day. Id is `${YYYY-MM-DD}:${series}`. */
export interface DayClose {
  id: string;
  day: string;
  series: string;
  deviceId?: string;
  openingCash: number;
  expectedCash: number;
  countedCash: number;
  note?: string;
  bills: number;
  net: number;
  closedBy?: string;
  at: number;
}
