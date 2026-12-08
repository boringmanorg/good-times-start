/**
 * Calendar-month periods for lists that are not sales totals (purchases, guests, audit log,
 * brand). Half-open: `from` is included, `to` is not. Sales use the business day instead
 * (report-logic.ts presetRange, dashboard-logic.ts dashboardRange).
 */
export type MonthPick = "this" | "last";
export interface Period { from: number; to: number }

/** Midnight on the 1st of this month (or last month) to midnight on the 1st of the next. */
export function monthPeriod(pick: MonthPick, now = Date.now()): Period {
  const d = new Date(now);
  const shift = pick === "last" ? -1 : 0;
  return {
    from: new Date(d.getFullYear(), d.getMonth() + shift, 1).getTime(),
    to: new Date(d.getFullYear(), d.getMonth() + shift + 1, 1).getTime(),
  };
}

export function inPeriod(at: number | null | undefined, period: Period): boolean {
  return typeof at === "number" && at >= period.from && at < period.to;
}

/** "December 2026" for a period's first day. */
export function monthName(period: Period): string {
  return new Date(period.from).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}
