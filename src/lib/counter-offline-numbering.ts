/** "POS" / "KOT" on the main counter; an extra counter has its own series, "POS-C2" / "KOT-C2". */
export type OfflineSeries = "POS" | "KOT" | `${"POS" | "KOT"}-C${number}`;
export interface OfflineClaim { series: OfflineSeries; requestId: string; number: number }

export function parseSequence(number: string): number {
  const m = /\/(\d+)$/.exec(number);
  return m ? Number(m[1]) : NaN;
}

/** Next number continuing the last synced series, formatted like the cloud allocator. */
export function nextOfflineNumber(series: OfflineSeries, lastKnown: number): { number: string; value: number } {
  const value = lastKnown + 1;
  return { value, number: `${series}/${String(value).padStart(4, "0")}` };
}

export function readClaims(value: unknown): OfflineClaim[] {
  if (typeof value !== "string") return [];
  try { const v = JSON.parse(value); return Array.isArray(v) ? v : []; } catch { return []; }
}

/** "POS/0001" with the restaurant's own letters: "TAB/0001", "TAB-C2/0001". Other numbers are left alone. */
export function withBillPrefix(number: string, prefix: string | undefined): string {
  return prefix && /^[A-Z]{2,6}$/.test(prefix) ? number.replace(/^POS(?=(-C\d+)?\/)/, prefix) : number;
}
