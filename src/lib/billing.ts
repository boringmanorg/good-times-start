import type { CartLine } from "./types";

/** Indian number format: ₹1,23,456.00 */
export function formatINR(n: number, decimals = 2): string {
  if (Math.abs(n) < 0.5 / 10 ** decimals) n = 0; // never "₹-0"
  return (
    "₹" +
    n.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  );
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface BillTotals {
  /** Sum of line amounts as printed on the menu (with GST when prices include it). */
  subtotal: number;
  discountAmt: number;
  /** Value before GST, after discount, excluding service charge. */
  taxable: number;
  serviceCharge: number;
  cgst: number;
  sgst: number;
  roundOff: number;
  total: number;
  /** Liquor priced under state VAT (Bar / Pub): its value after discount, outside GST. Absent with no such lines. */
  vatTaxable: number | undefined;
  /** State VAT on that liquor. Absent with no such lines. */
  vat: number | undefined;
}

/** A line taxed under state VAT (liquor), not GST. */
export const isVatLine = (l: Pick<CartLine, "vatRate">): boolean => typeof l.vatRate === "number" && Number.isFinite(l.vatRate) && l.vatRate >= 0;

/**
 * What is left of a line after the bill's discount, as a fraction. Combos and group prices are final,
 * so a discount skips them; 100% is NC (complimentary), which covers the whole bill.
 */
export function discountFactor(line: Pick<CartLine, "noDiscount">, discountPct = 0): number {
  const pct = Math.min(Math.max(discountPct, 0), 100);
  return line.noDiscount && pct < 100 ? 1 : 1 - pct / 100;
}

/** True when a discounted bill has items the discount skipped, so the bill can say so. */
export const discountSkipsSome = (o: { lines: Pick<CartLine, "noDiscount">[]; discountPct?: number }): boolean =>
  (o.discountPct ?? 0) > 0 && (o.discountPct ?? 0) < 100 && o.lines.some((l) => l.noDiscount);

export interface TaxOptions {
  /** Menu prices already include GST; tax is worked out backwards from them. */
  inclusive?: boolean;
  /** No GST on this bill: composition scheme, unregistered, or GST paid by Swiggy/Zomato. */
  exempt?: boolean;
  /** Round the total to the nearest rupee (default) or keep paise. */
  roundToRupee?: boolean;
}

/**
 * Bill maths. Discount applies pro-rata to every line except combos (`noDiscount`); an optional service
 * charge applies to the discounted value before GST and is taxed at the
 * bill's own effective rate (it follows the food it's charged on). Tax splits
 * equally into CGST + SGST (intra-state restaurant supply).
 */
export function computeTotals(lines: CartLine[], discountPct = 0, serviceChargePct = 0, options: TaxOptions = {}): BillTotals {
  const { inclusive = false, exempt = false, roundToRupee = true } = options;
  const subtotal = r2(lines.reduce((s, l) => s + l.price * l.qty, 0));
  // The cloud checks this the same way (guard_staff_bill_changes): percentage of the items a discount covers.
  const covered = r2(lines.reduce((s, l) => s + (discountFactor(l, discountPct) === 1 ? 0 : l.price * l.qty), 0));
  const discountAmt = r2(covered - covered * (1 - Math.min(Math.max(discountPct, 0), 100) / 100));

  let taxableExact = 0;
  let tax = 0;
  // Liquor under state VAT (Bar / Pub) stays outside GST: its own value and tax, never in `taxable`.
  let vatValue = 0;
  let vatTax = 0;
  let hasVat = false;
  for (const l of lines) {
    const gross = l.price * l.qty * discountFactor(l, discountPct);
    if (isVatLine(l)) {
      hasVat = true;
      const v = (l.vatRate as number) / 100;
      const value = inclusive ? gross / (1 + v) : gross;
      vatValue += value;
      vatTax += value * v;
      continue;
    }
    const rate = exempt ? 0 : l.gstRate / 100;
    const value = inclusive && !exempt ? gross / (1 + rate) : gross;
    taxableExact += value;
    tax += value * rate;
  }
  const taxable = r2(taxableExact);
  const serviceCharge = r2((taxableExact + vatValue) * Math.min(Math.max(serviceChargePct, 0), 20) / 100);
  // GST on the service charge follows the food's share of the bill, at the food's own rate.
  if (serviceCharge > 0 && taxableExact > 0) tax += serviceCharge * (taxableExact / (taxableExact + vatValue)) * (tax / taxableExact);
  const half = r2(tax / 2);
  const vat = r2(vatTax);
  const raw = r2(taxableExact + serviceCharge + half * 2 + vatValue + vat);
  const total = roundToRupee ? Math.round(raw) : raw;
  return {
    subtotal, discountAmt, taxable, serviceCharge, cgst: half, sgst: half, roundOff: r2(total - raw), total,
    vatTaxable: hasVat ? r2(vatValue) : undefined, vat: hasVat ? vat : undefined,
  };
}

/** Indian financial year label, e.g. Oct 2026 -> "26-27", Feb 2026 -> "25-26". */
export function financialYear(d: Date): string {
  const y = d.getFullYear();
  const start = d.getMonth() >= 3 ? y : y - 1;
  return `${String(start).slice(-2)}-${String(start + 1).slice(-2)}`;
}

/** Bill number in the restaurant's sequential series. Legacy/custom device codes retain the XTSY namespace. */
export function billNumber(seq: number, _d: Date, device = "D1"): string {
  const raw = device.trim().toUpperCase();
  const series = raw === "D1" || raw === "SJT" || raw === "POS" ? "POS" : raw;
  const prefix = series === "POS" || /^POS\d+$/.test(series) ? "" : "XTSY/";
  return `${prefix}${series}/${String(seq).padStart(4, "0")}`;
}

export function upiLink(opts: { vpa: string; name: string; amount: number; billNo: string }): string {
  const p = new URLSearchParams({
    pa: opts.vpa,
    pn: opts.name,
    am: opts.amount.toFixed(2),
    cu: "INR",
    tn: `Bill ${opts.billNo}`,
  });
  return `upi://pay?${p.toString()}`;
}

/** Most a bill may be rounded either way; the cloud refuses more (guard_settled_bill_points_value). */
export const MAX_ROUND_OFF = 100;

/**
 * The cloud's settled-bill value rule, run before a bill takes its number so a
 * bill the cloud would refuse never leaves the counter. The bill's own round-off
 * is allowed: ₹1163.40 rounded to ₹1163 is a normal bill, not "₹0.40 over".
 */
export function settledValueProblem(bill: { total: number; taxable?: number; subtotal?: number; discountAmt?: number; roundOff?: number }): string | null {
  const round = Number.isFinite(bill.roundOff) ? (bill.roundOff as number) : 0;
  if (Math.abs(round) > MAX_ROUND_OFF) return `Round-off can't be more than ₹${MAX_ROUND_OFF} either way`;
  const allow = Math.abs(round) + 0.01;
  if (Number.isFinite(bill.taxable)) {
    if ((bill.taxable as number) > bill.total + allow) return "Bill value is more than the settled total";
  } else if (Number.isFinite(bill.subtotal) && (bill.subtotal as number) - (bill.discountAmt ?? 0) > bill.total + Math.max(1, allow)) {
    return "Bill value is more than the settled total";
  }
  return null;
}
