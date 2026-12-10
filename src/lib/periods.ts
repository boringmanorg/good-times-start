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

/** Monday 00:00 of this week (or last week) to the next Monday. */
export function weekPeriod(pick: MonthPick, now = Date.now()): Period {
  const d = new Date(now); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - (pick === "last" ? 7 : 0));
  const to = new Date(d); to.setDate(to.getDate() + 7);
  return { from: d.getTime(), to: to.getTime() };
}

/** A custom range from two calendar dates ("YYYY-MM-DD"), both days included. Null when unusable. */
export function dayRange(fromDay: string, toDay: string): Period | null {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(fromDay) || !re.test(toDay)) return null;
  const [fy, fm, fd] = fromDay.split("-").map(Number);
  const [ty, tm, td] = toDay.split("-").map(Number);
  const from = new Date(fy!, fm! - 1, fd!).getTime();
  const to = new Date(ty!, tm! - 1, td! + 1).getTime();
  return to > from ? { from, to } : null;
}

/** The window of the same length just before this one, for "vs the period before". */
export function previousPeriod(p: Period): Period {
  return { from: p.from - (p.to - p.from), to: p.from };
}
