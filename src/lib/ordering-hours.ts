/*
 * QR ordering hours (owner, 12 Dec 2026): guest QR codes take orders only during the outlet's
 * service windows, set per outlet by its owner or manager (Settings → Guest ordering), never by
 * XTSY. Times are India time. A window may cross midnight (18:00–01:00). No hours set, or hours
 * switched off, means always open (as before). The cloud enforces the same rule on every new
 * guest order (guard_qr_ordering_hours, supabase/migrations/20261212090000). Pure; tested.
 */

export interface OrderingWindow { label: string; from: string; to: string }
export interface OrderingHours { on: boolean; windows: OrderingWindow[] }

export const SUGGESTED_WINDOWS: OrderingWindow[] = [
  { label: "Breakfast", from: "08:45", to: "12:00" },
  { label: "Dinner", from: "16:00", to: "23:00" },
];
export const MAX_WINDOWS = 4;

/** "16:00" → 960; anything else → null. */
export function minutesOf(hhmm: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Minutes past midnight in India (UTC+5:30), whatever the device's own time zone. */
export function indiaMinutes(now: Date): number {
  return Math.floor(((now.getTime() / 60_000 + 330) % 1440 + 1440) % 1440);
}

const active = (hours: OrderingHours | null | undefined): OrderingWindow[] | null =>
  hours?.on && hours.windows?.length ? hours.windows.filter((w) => minutesOf(w.from) !== null && minutesOf(w.to) !== null) : null;

function inWindow(w: OrderingWindow, at: number): boolean {
  const from = minutesOf(w.from)!, to = minutesOf(w.to)!;
  return from < to ? at >= from && at < to : at >= from || at < to;
}

export function isOrderingOpen(hours: OrderingHours | null | undefined, now = new Date()): boolean {
  const list = active(hours);
  if (!list?.length) return true;
  const at = indiaMinutes(now);
  return list.some((w) => inWindow(w, at));
}

/** Why these hours can't be saved, or null. */
export function hoursProblem(hours: OrderingHours | null | undefined): string | null {
  if (!hours?.on) return null;
  if (!hours.windows.length) return "Add at least one ordering window, or switch ordering hours off.";
  if (hours.windows.length > MAX_WINDOWS) return `Up to ${MAX_WINDOWS} windows.`;
  for (const w of hours.windows) {
    const from = minutesOf(w.from), to = minutesOf(w.to);
    if (from === null || to === null) return `${w.label || "A window"}: use times like 08:45 and 23:00.`;
    if (from === to) return `${w.label || "A window"}: the start and end can't be the same.`;
    if (w.label.length > 30) return "Keep window names short.";
  }
  return null;
}

/** "4 pm", "8:45 am", "12 pm". */
export function clockText(hhmm: string): string {
  const m = minutesOf(hhmm);
  if (m === null) return hhmm;
  const h = Math.floor(m / 60), min = m % 60, h12 = h % 12 || 12;
  return `${h12}${min ? `:${String(min).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}

/** "Breakfast 8:45 am–12 pm · Dinner 4 pm–11 pm" (empty when always open). */
export function hoursText(hours: OrderingHours | null | undefined): string {
  const list = active(hours);
  if (!list?.length) return "";
  return list.map((w) => `${w.label ? `${w.label} ` : ""}${clockText(w.from)}–${clockText(w.to)}`).join(" · ");
}

/** When ordering opens next, for the guest page: "Ordering opens at 4 pm (Dinner)". Null when open now. */
export function nextOpeningText(hours: OrderingHours | null | undefined, now = new Date()): string | null {
  const list = active(hours);
  if (!list?.length || isOrderingOpen(hours, now)) return null;
  const at = indiaMinutes(now);
  const next = [...list].sort((a, b) => ((minutesOf(a.from)! - at + 1440) % 1440) - ((minutesOf(b.from)! - at + 1440) % 1440))[0]!;
  const tomorrow = minutesOf(next.from)! < at;
  return `Ordering opens ${tomorrow ? "tomorrow " : ""}at ${clockText(next.from)}${next.label ? ` (${next.label})` : ""}`;
}

export function asOrderingHours(raw: unknown): OrderingHours | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { on?: unknown; windows?: unknown };
  const windows = Array.isArray(r.windows) ? r.windows.filter((w): w is OrderingWindow => !!w && typeof w === "object" && typeof (w as OrderingWindow).from === "string" && typeof (w as OrderingWindow).to === "string").map((w) => ({ label: String(w.label ?? ""), from: w.from, to: w.to })) : [];
  return { on: r.on === true, windows };
}
