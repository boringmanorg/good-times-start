/**
 * Menu sections that open and close (owner, 31 Dec 2026): every section can have its own timings
 * (up to four a day, India time) and can be opened or closed by hand. A hand change on a section
 * with timings lasts until its next opening time, then the timings take over again; without
 * timings it lasts until someone changes it back. Kept in the shared settings
 * (`sectionHours`, `sectionOverride`), so nothing has to run at the moment a section opens.
 * The cloud applies the same rule to guest orders (menu_section_open). Pure; tested.
 */
import { outsideHours } from "./menu-logic";
import { clockText, hoursProblem, indiaMinutes, isOrderingOpen, minutesOf } from "./ordering-hours";
import type { MenuItem } from "./types";

export interface SectionWindow { from: string; to: string }
export interface SectionOverride { state: "open" | "closed"; at: number; by?: string; /** When the timings take over again. */ until?: number }
export interface SectionRules { sectionHours?: Record<string, SectionWindow[]> | undefined; sectionOverride?: Record<string, SectionOverride> | undefined }

const windowsOf = (rules: SectionRules, category: string): SectionWindow[] =>
  (rules.sectionHours?.[category] ?? []).filter((w) => minutesOf(w.from) !== null && minutesOf(w.to) !== null);
const scheduled = (windows: SectionWindow[], now: number) => isOrderingOpen({ on: true, windows: windows.map((w) => ({ label: "", ...w })) }, new Date(now));
const live = (o: SectionOverride | undefined, now: number) => (o && (o.until === undefined || now < o.until) ? o : undefined);

/** The next time one of these windows starts, after now. */
export function nextOpening(windows: SectionWindow[], now: number): number | undefined {
  const at = indiaMinutes(new Date(now));
  const waits = windows.map((w) => ((minutesOf(w.from)! - at + 1440) % 1440) || 1440);
  return waits.length ? (Math.floor(now / 60_000) + Math.min(...waits)) * 60_000 : undefined;
}

export interface SectionState { open: boolean; byHand: boolean; /** "Opens at 4:30 pm"; empty when open. */ note: string }

const clockAt = (ms: number) => { const m = indiaMinutes(new Date(ms)); return clockText(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`); };

export function sectionState(category: string, rules: SectionRules, now: number): SectionState {
  const windows = windowsOf(rules, category);
  const hand = live(rules.sectionOverride?.[category], now);
  const open = hand ? hand.state === "open" : scheduled(windows, now);
  const next = open ? undefined : hand ? hand.until : nextOpening(windows, now);
  const tomorrow = next !== undefined && indiaMinutes(new Date(next)) <= indiaMinutes(new Date(now));
  return { open, byHand: !!hand, note: open ? "" : next === undefined ? "Closed" : `Opens ${tomorrow ? "tomorrow " : ""}at ${clockAt(next)}` };
}

/** Why a dish can't be ordered now, or null. Section timings replace the dish's own serving time. */
export function dishClosed(item: Pick<MenuItem, "category" | "hours">, rules: SectionRules, now: number): { note: string; byHand: boolean } | null {
  if (windowsOf(rules, item.category).length || live(rules.sectionOverride?.[item.category], now)) {
    const s = sectionState(item.category, rules, now);
    return s.open ? null : { note: s.note, byHand: s.byHand };
  }
  return item.hours && outsideHours(item, new Date(now)) ? { note: `Served ${clockText(item.hours.from)}–${clockText(item.hours.to)}`, byHand: false } : null;
}

/** Open sections first, each group in its usual order. */
export function openFirst(categories: string[], rules: SectionRules, now: number): string[] {
  const open = (c: string) => sectionState(c, rules, now).open;
  return [...categories.filter(open), ...categories.filter((c) => !open(c))];
}

/** Open or close sections by hand. Going back to what the timings say simply removes the hand change. */
export function withSections(rules: SectionRules, categories: string[], open: boolean, by: string, now: number): Record<string, SectionOverride> {
  const next = Object.fromEntries(Object.entries(rules.sectionOverride ?? {}).filter(([, o]) => live(o, now)));
  for (const c of categories) {
    const windows = windowsOf(rules, c);
    if (scheduled(windows, now) === open) { delete next[c]; continue; }
    const until = nextOpening(windows, now);
    next[c] = { state: open ? "open" : "closed", at: now, by, ...(until !== undefined ? { until } : {}) };
  }
  return next;
}

export const windowsProblem = (windows: SectionWindow[]): string | null => (windows.length ? hoursProblem({ on: true, windows: windows.map((w, i) => ({ label: `Timing ${i + 1}`, ...w })) }) : null);
/** "8:45 am–11:15 am, 4:30 pm–10:30 pm"; "Always open" with no timings. */
export const windowsText = (windows: SectionWindow[] | undefined): string => (windows?.length ? windows.map((w) => `${clockText(w.from)}–${clockText(w.to)}`).join(", ") : "Always open");

/** What the guest page reads from the cloud; anything malformed counts as no rule. */
export function asSectionRules(raw: unknown): SectionRules {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as { hours?: unknown; override?: unknown };
  const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
  return {
    sectionHours: Object.fromEntries(Object.entries(obj(r.hours)).filter((e): e is [string, SectionWindow[]] => Array.isArray(e[1]) && e[1].every((w) => typeof w?.from === "string" && typeof w?.to === "string"))),
    sectionOverride: Object.fromEntries(Object.entries(obj(r.override)).filter((e): e is [string, SectionOverride] => ["open", "closed"].includes(String((e[1] as SectionOverride | null)?.state)))),
  };
}
